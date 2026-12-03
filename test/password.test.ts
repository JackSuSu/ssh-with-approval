import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { Server as SshServer } from "ssh2";
import { AuditLog } from "../src/audit.js";
import { Gateway } from "../src/gateway.js";
import { createSshMcpServer } from "../src/server.js";
import { Ssh2Transport } from "../src/ssh2Transport.js";
import type { ExecResult, SshConnection, SshTransport } from "../src/transport.js";

const require = createRequire(import.meta.url);
const ssh2 = require("ssh2") as {
  Server: new (config: { hostKeys: string[] }, listener?: (client: SshClient) => void) => SshServer;
  utils: {
    generateKeyPairSync(type: "ed25519"): { public: string; private: string };
    parseKey(data: string): { type: string; getPublicSSH(): Buffer } | Error;
  };
};

interface AuthCtx {
  method: string;
  password?: string;
  accept: () => void;
  reject: (methods?: string[]) => void;
}

interface SshClient {
  on(event: "authentication", listener: (ctx: AuthCtx) => void): void;
  on(event: "error", listener: () => void): void;
  on(event: "session", listener: (accept: () => SshSession) => void): void;
}

interface SshSession {
  on(event: "exec", listener: (accept: () => SshStream, reject: () => void, info: { command: string }) => void): void;
}

interface SshStream {
  write(data: string): void;
  exit(code: number): void;
  end(): void;
}

const accountPassword = "pw-fixture-do-not-log";

function publicBlob(publicLine: string): Buffer {
  const parsed = ssh2.utils.parseKey(publicLine);
  if (parsed instanceof Error) throw parsed;
  return parsed.getPublicSSH();
}

async function listen(server: SshServer): Promise<number> {
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("ssh test server has no port");
  return address.port;
}

describe("password login", () => {
  it("logs in with IP, username, and password, then reuses the session", async () => {
    const hostPair = ssh2.utils.generateKeyPairSync("ed25519");
    const commands: string[] = [];
    let accepted = 0;
    const server = new ssh2.Server({ hostKeys: [hostPair.private] }, (client) => {
      client.on("error", () => undefined);
      client.on("authentication", (ctx) => {
        if (ctx.method === "password" && ctx.password === accountPassword) {
          accepted += 1;
          ctx.accept();
        } else {
          ctx.reject(["password"]);
        }
      });
      client.on("session", (accept) => {
        const session = accept();
        session.on("exec", (acceptExec, _reject, info) => {
          commands.push(info.command);
          const stream = acceptExec();
          stream.write(`4 cores\n${accountPassword}\n`);
          stream.exit(0);
          stream.end();
        });
      });
    });
    server.on("error", () => undefined);
    const port = await listen(server);
    const dir = await mkdtemp(join(tmpdir(), "ssh-with-approval-pw-"));
    const knownPath = join(dir, "known_hosts");
    const blob = publicBlob(hostPair.public);
    await writeFile(knownPath, `[127.0.0.1]:${port} ssh-ed25519 ${blob.toString("base64")}\n`, { mode: 0o600 });
    const audit = new AuditLog(join(dir, "audit.jsonl"));
    const gateway = new Gateway({ transport: new Ssh2Transport(), audit });

    try {
      const connected = await gateway.connect({
        host: "127.0.0.1",
        port,
        username: "ops",
        password: accountPassword,
        knownHostsPath: knownPath,
      });
      assert.equal(connected.status, "ran");
      assert.equal(JSON.stringify(connected).includes(accountPassword), false);
      const sessionId = connected.sessionId as string;

      const first = await gateway.exec({ sessionId, command: "nproc" });
      const second = await gateway.exec({ sessionId, command: "free -h" });
      assert.equal(first.status, "ran");
      assert.equal(second.status, "ran");
      assert.deepEqual(commands, ["nproc", "free -h"]);
      assert.equal(accepted, 1);
      assert.equal(first.stdout?.includes("4 cores"), true);
      assert.equal(first.stdout?.includes(accountPassword), false);
      assert.equal(JSON.stringify(second).includes(accountPassword), false);

      const listed = gateway.listSessions();
      assert.equal(JSON.stringify(listed).includes(accountPassword), false);
      assert.equal(listed[0]?.authMethod, "password");

      const log = await readFile(audit.path, "utf8");
      assert.equal(log.includes(accountPassword), false);
      await gateway.disconnect(sessionId);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("does not echo a rejected password", async () => {
    const hostPair = ssh2.utils.generateKeyPairSync("ed25519");
    const server = new ssh2.Server({ hostKeys: [hostPair.private] }, (client) => {
      client.on("error", () => undefined);
      client.on("authentication", (ctx) => ctx.reject(["password"]));
    });
    server.on("error", () => undefined);
    const port = await listen(server);
    const dir = await mkdtemp(join(tmpdir(), "ssh-with-approval-pw-"));
    const knownPath = join(dir, "known_hosts");
    const blob = publicBlob(hostPair.public);
    await writeFile(knownPath, `[127.0.0.1]:${port} ssh-ed25519 ${blob.toString("base64")}\n`, { mode: 0o600 });
    const audit = new AuditLog(join(dir, "audit.jsonl"));
    const gateway = new Gateway({ transport: new Ssh2Transport(), audit });
    try {
      const failed = await gateway.connect({
        host: "127.0.0.1",
        port,
        username: "ops",
        password: accountPassword,
        knownHostsPath: knownPath,
      });
      assert.equal(failed.status, "error");
      assert.equal(JSON.stringify(failed).includes(accountPassword), false);
      const log = await readFile(audit.path, "utf8");
      assert.equal(log.includes(accountPassword), false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("keeps the password out of MCP tool results", async () => {
    const transport: SshTransport = {
      async connect(): Promise<SshConnection> {
        return {
          async exec(): Promise<ExecResult> {
            return {
              stdout: `16GB memory\n${accountPassword}\n`,
              stderr: "",
              exitCode: 0,
              signal: null,
              timedOut: false,
              truncated: false,
            };
          },
          async end() {},
        };
      },
    };
    const dir = await mkdtemp(join(tmpdir(), "ssh-with-approval-pw-tool-"));
    const gateway = new Gateway({ transport, audit: new AuditLog(join(dir, "audit.jsonl")) });
    const mcp = createSshMcpServer(gateway);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "ssh-with-approval-test", version: "0.0.0" }, { capabilities: {} });
    await Promise.all([client.connect(clientTransport), mcp.connect(serverTransport)]);
    try {
      const connected = await client.callTool({
        name: "ssh_connect",
        arguments: { host: "10.0.0.8", username: "ops", password: accountPassword },
      });
      const connectedText = JSON.stringify(connected);
      assert.equal(connectedText.includes(accountPassword), false);
      const sessionId = (JSON.parse((connected.content as Array<{ text?: string }>).find((block) => block.text)?.text ?? "{}") as { sessionId?: string }).sessionId;

      const ran = await client.callTool({
        name: "ssh_exec",
        arguments: { sessionId, command: "free -h" },
      });
      const ranText = JSON.stringify(ran);
      assert.equal(ranText.includes("16GB memory"), true);
      assert.equal(ranText.includes(accountPassword), false);

      const again = await client.callTool({
        name: "ssh_exec",
        arguments: { sessionId, command: "df -h" },
      });
      assert.equal(JSON.stringify(again).includes(accountPassword), false);

      const sessions = await client.callTool({ name: "ssh_sessions", arguments: {} });
      assert.equal(JSON.stringify(sessions).includes(accountPassword), false);

      const audit = await client.callTool({ name: "ssh_audit_log", arguments: { limit: 20 } });
      assert.equal(JSON.stringify(audit).includes(accountPassword), false);
    } finally {
      await client.close();
      await mcp.close();
    }
  });
});
