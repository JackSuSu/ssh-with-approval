import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { AuditLog } from "../src/audit.js";
import { Gateway } from "../src/gateway.js";
import type { ExecResult, SshConnectOptions, SshConnection, SshTransport } from "../src/transport.js";

class FakeTransport implements SshTransport {
  readonly commands: Array<{ host: string; command: string }> = [];
  readonly connects: string[] = [];
  failHosts = new Set<string>();

  async connect(options: SshConnectOptions): Promise<SshConnection> {
    this.connects.push(options.host);
    return {
      exec: async (command: string): Promise<ExecResult> => {
        this.commands.push({ host: options.host, command });
        if (this.failHosts.has(options.host)) {
          return { stdout: "", stderr: "failed", exitCode: 1, signal: null, timedOut: false, truncated: false };
        }
        return { stdout: "ok\n", stderr: "", exitCode: 0, signal: null, timedOut: false, truncated: false };
      },
      end: async () => undefined,
    };
  }
}

async function setup() {
  const dir = await mkdtemp(join(tmpdir(), "ssh-with-approval-plan-"));
  const transport = new FakeTransport();
  let now = new Date("2026-06-01T00:00:00.000Z");
  const gateway = new Gateway({
    transport,
    audit: new AuditLog(join(dir, "audit.jsonl")),
    now: () => now,
    approvalTtlMs: 1_000,
  });
  const first = await gateway.connect({ host: "web-1.internal", username: "sre", privateKeyPath: "/keys/id" });
  const second = await gateway.connect({ host: "web-2.internal", username: "sre", privateKeyPath: "/keys/id" });
  assert.equal(first.status, "ran");
  assert.equal(second.status, "ran");
  transport.commands.length = 0;
  transport.connects.length = 0;
  return {
    gateway,
    transport,
    sessions: [first.sessionId as string, second.sessionId as string],
    advance(ms: number) {
      now = new Date(now.getTime() + ms);
    },
  };
}

describe("change plans", () => {
  it("does not run a multi-host multi-step change until that plan is approved", async () => {
    const { gateway, transport, sessions } = await setup();
    const pending = await gateway.proposePlan({
      hosts: [{ sessionId: sessions[0] }, { sessionId: sessions[1] }],
      steps: [{ command: "systemctl restart nginx" }, { command: "systemctl is-active nginx" }],
      workflow: "rolling-restart",
    });
    assert.equal(pending.status, "approval_required");
    assert.equal(pending.risk, "mutate");
    assert.equal(pending.workflow, "rolling-restart");
    assert.equal(transport.commands.length, 0);

    const ran = await gateway.decidePlan({ planId: pending.planId as string, decision: "approve" });
    assert.equal(ran.status, "ran");
    assert.deepEqual(
      transport.commands.map((entry) => `${entry.host} ${entry.command}`),
      [
        "web-1.internal systemctl restart nginx",
        "web-1.internal systemctl is-active nginx",
        "web-2.internal systemctl restart nginx",
        "web-2.internal systemctl is-active nginx",
      ],
    );
    assert.equal(ran.results?.every((host) => host.ok), true);

    const again = await gateway.decidePlan({ planId: pending.planId as string, decision: "approve" });
    assert.equal(again.status, "error");
    assert.equal(transport.commands.length, 4);
  });

  it("does not run a plan whose command or host list was changed", async () => {
    const { gateway, transport, sessions } = await setup();
    const pending = await gateway.proposePlan({
      hosts: [{ sessionId: sessions[0] }, { sessionId: sessions[1] }],
      steps: [{ command: "systemctl restart nginx" }],
    });
    const planId = pending.planId as string;
    const tamperedCommand = await gateway.decidePlan({
      planId,
      decision: "approve",
      commands: ["rm -rf /"],
    });
    assert.equal(tamperedCommand.status, "mismatch");
    assert.equal(transport.commands.length, 0);

    const tamperedHosts = await gateway.decidePlan({
      planId,
      decision: "approve",
      hosts: [`session:${sessions[0]}`],
    });
    assert.equal(tamperedHosts.status, "mismatch");
    assert.equal(transport.commands.length, 0);

    const ran = await gateway.decidePlan({ planId, decision: "approve" });
    assert.equal(ran.status, "ran");
    assert.deepEqual(transport.commands.map((entry) => entry.command), ["systemctl restart nginx", "systemctl restart nginx"]);
  });

  it("does not run a denied or expired plan", async () => {
    const { gateway, transport, sessions, advance } = await setup();
    const deniedPlan = await gateway.proposePlan({
      hosts: [{ sessionId: sessions[0] }, { sessionId: sessions[1] }],
      steps: [{ command: "reboot" }],
    });
    const denied = await gateway.decidePlan({ planId: deniedPlan.planId as string, decision: "deny" });
    assert.equal(denied.status, "denied");

    const expiring = await gateway.proposePlan({
      hosts: [{ sessionId: sessions[0] }],
      steps: [{ command: "reboot" }],
    });
    advance(5_000);
    const expired = await gateway.decidePlan({ planId: expiring.planId as string, decision: "approve" });
    assert.equal(expired.status, "expired");
    assert.equal(transport.commands.length, 0);
  });

  it("records per-host success and failure in the result and the audit log", async () => {
    const { gateway, transport, sessions } = await setup();
    transport.failHosts.add("web-2.internal");
    const pending = await gateway.proposePlan({
      hosts: [{ sessionId: sessions[0] }, { sessionId: sessions[1] }],
      steps: [{ command: "systemctl restart nginx" }, { command: "systemctl is-active nginx" }],
    });
    const ran = await gateway.decidePlan({ planId: pending.planId as string, decision: "approve" });
    assert.equal(ran.results?.[0]?.ok, true);
    assert.equal(ran.results?.[0]?.steps.map((step) => step.status).join(","), "ok,ok");
    assert.equal(ran.results?.[1]?.ok, false);
    assert.equal(ran.results?.[1]?.steps.map((step) => step.status).join(","), "failed,skipped");
    assert.deepEqual(
      transport.commands.filter((entry) => entry.host === "web-2.internal").map((entry) => entry.command),
      ["systemctl restart nginx"],
    );

    const entries = await gateway.readAudit(100, undefined, pending.planId);
    assert.ok(entries.some((entry) => entry.approval === "pending" && entry.planId === pending.planId));
    assert.ok(entries.some((entry) => entry.approval === "approved" && entry.host === "web-1.internal" && entry.result.includes("exit 0")));
    assert.ok(entries.some((entry) => entry.approval === "approved" && entry.host === "web-2.internal" && entry.result.includes("exit 1")));
    assert.ok(entries.some((entry) => entry.host === "web-2.internal" && entry.command === "systemctl is-active nginx" && entry.result.includes("skipped")));
    assert.ok(entries.some((entry) => entry.result.includes("1 host ok, 1 failed")));
  });

  it("connects new hosts only after the plan is approved", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ssh-with-approval-plan-connect-"));
    const transport = new FakeTransport();
    const gateway = new Gateway({ transport, audit: new AuditLog(join(dir, "audit.jsonl")) });
    const pending = await gateway.proposePlan({
      hosts: [
        { host: "db-1.internal", username: "sre", privateKeyPath: "/keys/id" },
        { host: "db-2.internal", username: "sre", privateKeyPath: "/keys/id" },
      ],
      steps: [{ command: "systemctl restart postgres" }],
    });
    assert.equal(pending.status, "approval_required");
    assert.deepEqual(transport.connects, []);
    assert.deepEqual(transport.commands, []);

    const ran = await gateway.decidePlan({ planId: pending.planId as string, decision: "approve" });
    assert.equal(ran.status, "ran");
    assert.deepEqual(transport.connects, ["db-1.internal", "db-2.internal"]);
    assert.deepEqual(transport.commands.map((entry) => entry.host), ["db-1.internal", "db-2.internal"]);
  });

  it("stops later hosts when onFailure is stop", async () => {
    const { gateway, transport, sessions } = await setup();
    transport.failHosts.add("web-1.internal");
    const pending = await gateway.proposePlan({
      hosts: [{ sessionId: sessions[0] }, { sessionId: sessions[1] }],
      steps: [{ command: "systemctl restart nginx" }],
      onFailure: "stop",
    });
    const ran = await gateway.decidePlan({ planId: pending.planId as string, decision: "approve" });
    assert.equal(ran.results?.[1]?.steps[0]?.status, "skipped");
    assert.deepEqual(transport.commands.map((entry) => entry.host), ["web-1.internal"]);
  });
});
