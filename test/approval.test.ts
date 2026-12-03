import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { AuditLog } from "../src/audit.js";
import { Gateway } from "../src/gateway.js";
import type { ExecResult, SshConnection, SshConnectOptions, SshTransport } from "../src/transport.js";

class FakeTransport implements SshTransport {
  readonly commands: string[] = [];
  stdout = "ok\n";

  async connect(_options: SshConnectOptions): Promise<SshConnection> {
    return {
      exec: async (command: string): Promise<ExecResult> => {
        this.commands.push(command);
        return {
          stdout: this.stdout,
          stderr: "",
          exitCode: 0,
          signal: null,
          timedOut: false,
          truncated: false,
        };
      },
      end: async () => undefined,
    };
  }
}

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), "ssh-with-approval-"));
  const transport = new FakeTransport();
  let now = new Date("2026-06-01T00:00:00.000Z");
  const audit = new AuditLog(join(dir, "audit.jsonl"));
  const gateway = new Gateway({
    transport,
    audit,
    now: () => now,
    approvalTtlMs: 1_000,
  });
  const connected = await gateway.connect({ host: "db.internal", port: 22, username: "sre", privateKeyPath: "/keys/id_ed25519" });
  assert.equal(connected.status, "ran");
  const sessionId = connected.sessionId as string;
  return {
    gateway,
    transport,
    auditPath: audit.path,
    sessionId,
    advance(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}

describe("approval gate", () => {
  it("runs a read-only command and audits it without approval", async () => {
    const { gateway, transport, auditPath, sessionId } = await setup();
    const result = await gateway.exec({ sessionId, command: "ls /var/log" });
    assert.equal(result.status, "ran");
    assert.equal(result.approval, "not_required");
    assert.equal(result.risk, "read-only");
    assert.deepEqual(transport.commands, ["ls /var/log"]);
    const log = await readFile(auditPath, "utf8");
    assert.match(log, /"approval":"not_required"/);
    assert.match(log, /ls \/var\/log/);
  });

  it("does not run a destructive command until it is approved", async () => {
    const { gateway, transport, sessionId } = await setup();
    const command = "rm -rf /tmp/ssh-with-approval-test";
    const pending = await gateway.exec({ sessionId, command });
    assert.equal(pending.status, "approval_required");
    assert.equal(pending.risk, "destructive");
    assert.equal(transport.commands.length, 0);
    assert.ok(pending.approvalId);

    const ran = await gateway.approve(pending.approvalId, "approve");
    assert.equal(ran.status, "ran");
    assert.equal(ran.approval, "approved");
    assert.deepEqual(transport.commands, [command]);

    const again = await gateway.approve(pending.approvalId, "approve");
    assert.equal(again.status, "error");
    assert.deepEqual(transport.commands, [command]);
  });

  it("does not run a mutating command without approval", async () => {
    const { gateway, transport, sessionId } = await setup();
    const pending = await gateway.exec({ sessionId, command: "systemctl restart nginx" });
    assert.equal(pending.status, "approval_required");
    assert.equal(pending.risk, "mutate");
    assert.equal(transport.commands.length, 0);
  });

  it("does not run a denied command", async () => {
    const { gateway, transport, sessionId } = await setup();
    const pending = await gateway.exec({ sessionId, command: "reboot" });
    assert.equal(pending.status, "approval_required");
    const denied = await gateway.approve(pending.approvalId as string, "deny");
    assert.equal(denied.status, "denied");
    assert.equal(transport.commands.length, 0);
  });

  it("does not run an expired approval", async () => {
    const { gateway, transport, sessionId, advance } = await setup();
    const pending = await gateway.exec({ sessionId, command: "rm -rf /tmp/old" });
    advance(5_000);
    const expired = await gateway.approve(pending.approvalId as string, "approve");
    assert.equal(expired.status, "expired");
    assert.equal(transport.commands.length, 0);
  });

  it("runs the stored command, including cwd, not a later rewrite", async () => {
    const { gateway, transport, sessionId } = await setup();
    const pending = await gateway.exec({ sessionId, command: "ls", cwd: "/var/log" });
    await gateway.approve(pending.approvalId as string, "approve");
    assert.deepEqual(transport.commands, ["cd -- '/var/log' && ls"]);
  });

  it("refuses an interactive command without calling the transport", async () => {
    const { gateway, transport, sessionId } = await setup();
    const result = await gateway.exec({ sessionId, command: "vim /etc/hosts" });
    assert.equal(result.status, "error");
    assert.equal(result.interactive, true);
    assert.equal(transport.commands.length, 0);
  });

  it("refuses a command that embeds a secret and does not log the secret", async () => {
    const { gateway, transport, auditPath, sessionId } = await setup();
    const secret = "s3cret-value";
    const result = await gateway.exec({ sessionId, command: `mysql -p${secret}` });
    assert.equal(result.status, "error");
    assert.equal(result.message?.includes(secret), false);
    assert.equal(transport.commands.length, 0);
    const log = await readFile(auditPath, "utf8");
    assert.equal(log.includes(secret), false);
  });
});
