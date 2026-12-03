import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { Server as SshServer } from "ssh2";
import { Ssh2Transport } from "../src/ssh2Transport.js";

const require = createRequire(import.meta.url);
const ssh2 = require("ssh2") as {
  Server: new (config: { hostKeys: string[] }, listener?: (client: SshClient) => void) => SshServer;
  utils: {
    generateKeyPairSync(type: "ed25519"): { public: string; private: string };
    parseKey(data: string): { type: string; getPublicSSH(): Buffer } | Error;
  };
};

interface SshClient {
  on(event: "authentication", listener: (ctx: { method: string; accept: () => void; reject: (methods?: string[]) => void }) => void): void;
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

describe("real SSH transport", () => {
  it("connects when the host key matches and runs a command", async () => {
    const hostPair = ssh2.utils.generateKeyPairSync("ed25519");
    const userPair = ssh2.utils.generateKeyPairSync("ed25519");
    const commands: string[] = [];
    const server = new ssh2.Server({ hostKeys: [hostPair.private] }, (client) => {
      client.on("authentication", (ctx) => {
        if (ctx.method === "publickey") ctx.accept();
        else ctx.reject(["publickey"]);
      });
      client.on("session", (accept) => {
        const session = accept();
        session.on("exec", (acceptExec, _reject, info) => {
          commands.push(info.command);
          const stream = acceptExec();
          stream.write("hello-from-ssh\n");
          stream.exit(0);
          stream.end();
        });
      });
    });
    const port = await listen(server);
    const dir = await mkdtemp(join(tmpdir(), "ssh-with-approval-ssh-"));
    const keyPath = join(dir, "id_ed25519");
    const knownPath = join(dir, "known_hosts");
    await writeFile(keyPath, userPair.private, { mode: 0o600 });
    const blob = publicBlob(hostPair.public);
    await writeFile(knownPath, `[127.0.0.1]:${port} ssh-ed25519 ${blob.toString("base64")}\n`, { mode: 0o600 });

    const transport = new Ssh2Transport();
    try {
      const connection = await transport.connect({
        host: "127.0.0.1",
        port,
        username: "sre",
        privateKeyPath: keyPath,
        knownHostsPath: knownPath,
      });
      const result = await connection.exec("echo hello-from-ssh", 5_000);
      assert.equal(result.exitCode, 0);
      assert.match(result.stdout, /hello-from-ssh/);
      assert.deepEqual(commands, ["echo hello-from-ssh"]);
      await connection.end();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("refuses a host key that is missing or does not match", async () => {
    const hostPair = ssh2.utils.generateKeyPairSync("ed25519");
    const otherPair = ssh2.utils.generateKeyPairSync("ed25519");
    const userPair = ssh2.utils.generateKeyPairSync("ed25519");
    const server = new ssh2.Server({ hostKeys: [hostPair.private] }, (client) => {
      client.on("error", () => undefined);
      client.on("authentication", (ctx) => ctx.accept());
    });
    server.on("error", () => undefined);
    const port = await listen(server);
    const dir = await mkdtemp(join(tmpdir(), "ssh-with-approval-ssh-"));
    const keyPath = join(dir, "id_ed25519");
    const knownPath = join(dir, "known_hosts");
    await writeFile(keyPath, userPair.private, { mode: 0o600 });
    const wrong = publicBlob(otherPair.public);
    await writeFile(knownPath, `[127.0.0.1]:${port} ssh-ed25519 ${wrong.toString("base64")}\n`);
    const transport = new Ssh2Transport();
    try {
      await assert.rejects(
        () => transport.connect({
          host: "127.0.0.1",
          port,
          username: "sre",
          privateKeyPath: keyPath,
          knownHostsPath: knownPath,
        }),
        /does not match|StrictHostKeyChecking/,
      );

      await writeFile(knownPath, "other.internal ssh-ed25519 AAAA\n");
      await assert.rejects(
        () => transport.connect({
          host: "127.0.0.1",
          port,
          username: "sre",
          privateKeyPath: keyPath,
          knownHostsPath: knownPath,
        }),
        /not in known_hosts/,
      );
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
