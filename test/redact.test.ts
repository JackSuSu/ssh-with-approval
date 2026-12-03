import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { AuditLog } from "../src/audit.js";
import { Gateway } from "../src/gateway.js";
import { redact } from "../src/redact.js";
import type { ExecResult, SshConnection, SshConnectOptions, SshTransport } from "../src/transport.js";

const begin = "-----BEGIN " + "OPENSSH PRIVATE KEY-----";
const end = "-----END " + "OPENSSH PRIVATE KEY-----";

describe("redact", () => {
  it("removes private keys, tokens, and password assignments", () => {
    const pem = `${begin}\nabc\n${end}`;
    const input = [
      pem,
      "password=hunter2",
      "Authorization: Bearer abcdefghijklmnop",
      "AKIAIOSFODNN7EXAMPLE",
    ].join("\n");
    const output = redact(input);
    assert.equal(output.includes("hunter2"), false);
    assert.equal(output.includes("abcdefghijklmnop"), false);
    assert.equal(output.includes("AKIAIOSFODNN7EXAMPLE"), false);
    assert.equal(output.includes(begin), false);
    assert.match(output, /redacted/);
  });

  it("redacts secret command output before it is returned or audited", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ssh-with-approval-redact-"));
    const secret = "hunter2";
    const transport: SshTransport = {
      async connect(_options: SshConnectOptions): Promise<SshConnection> {
        return {
          async exec(): Promise<ExecResult> {
            return {
              stdout: `password=${secret}\n${begin}\nline\n${end}\n`,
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
    const audit = new AuditLog(join(dir, "audit.jsonl"));
    const gateway = new Gateway({ transport, audit });
    const connected = await gateway.connect({ host: "app.internal", username: "sre", privateKeyPath: "/keys/id" });
    const result = await gateway.exec({ sessionId: connected.sessionId as string, command: "cat /var/log/app.log" });
    assert.equal(result.stdout?.includes(secret), false);
    assert.equal(result.stdout?.includes(begin), false);
    const entries = await gateway.readAudit(20);
    const rendered = JSON.stringify(entries);
    assert.equal(rendered.includes(secret), false);
    assert.equal(rendered.includes(begin), false);
  });
});
