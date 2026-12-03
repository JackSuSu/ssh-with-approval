import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { AuditLog } from "../src/audit.js";
import { Gateway } from "../src/gateway.js";
import { createSshMcpServer } from "../src/server.js";
import type { ExecResult, SshConnection, SshTransport } from "../src/transport.js";

class FakeTransport implements SshTransport {
  readonly commands: string[] = [];
  async connect(): Promise<SshConnection> {
    return {
      exec: async (command: string): Promise<ExecResult> => {
        this.commands.push(command);
        return { stdout: "ok\n", stderr: "", exitCode: 0, signal: null, timedOut: false, truncated: false };
      },
      end: async () => undefined,
    };
  }
}

function jsonOf(result: { content: Array<{ type: string; text?: string }>; isError?: boolean }): Record<string, unknown> {
  const text = result.content.find((block) => block.type === "text")?.text ?? "";
  return JSON.parse(text) as Record<string, unknown>;
}

describe("MCP tools", () => {
  it("does not execute a risky command until ssh_approve", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ssh-with-approval-mcp-"));
    const transport = new FakeTransport();
    const gateway = new Gateway({ transport, audit: new AuditLog(join(dir, "audit.jsonl")) });
    const mcp = createSshMcpServer(gateway);
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "ssh-with-approval-test", version: "0.0.0" }, { capabilities: {} });
    await Promise.all([client.connect(clientTransport), mcp.connect(serverTransport)]);

    try {
      const listed = await client.listTools();
      const names = listed.tools.map((tool) => tool.name).sort();
      assert.deepEqual(names, ["ssh_apply", "ssh_approve", "ssh_audit_log", "ssh_connect", "ssh_disconnect", "ssh_exec", "ssh_plan", "ssh_sessions"]);

      const connected = jsonOf(await client.callTool({
        name: "ssh_connect",
        arguments: { host: "app.internal", username: "sre", privateKeyPath: "/keys/id_ed25519" },
      }));
      assert.equal(connected.status, "ran");
      const sessionId = connected.sessionId;

      const blocked = jsonOf(await client.callTool({
        name: "ssh_exec",
        arguments: { sessionId, command: "rm -rf /tmp/ssh-with-approval-test" },
      }));
      assert.equal(blocked.status, "approval_required");
      assert.equal(blocked.risk, "destructive");
      assert.equal(transport.commands.length, 0);

      const ran = jsonOf(await client.callTool({
        name: "ssh_approve",
        arguments: { approvalId: blocked.approvalId, decision: "approve" },
      }));
      assert.equal(ran.status, "ran");
      assert.deepEqual(transport.commands, ["rm -rf /tmp/ssh-with-approval-test"]);

      const audit = jsonOf(await client.callTool({
        name: "ssh_audit_log",
        arguments: { limit: 20 },
      }));
      const entries = audit.entries as Array<{ approval: string; command: string }>;
      assert.ok(entries.some((entry) => entry.approval === "pending"));
      assert.ok(entries.some((entry) => entry.approval === "approved" && entry.command.includes("rm -rf")));
    } finally {
      await client.close();
      await mcp.close();
    }
  });
});
