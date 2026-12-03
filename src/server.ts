import { McpServer, acceptedContent, inputRequired, inputResponse } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { classifyCommand } from "./classify.js";
import { Gateway, type Outcome } from "./gateway.js";
import { PRODUCT_NAME, TAGLINE, VERSION } from "./product.js";
import { commandEmbedsSecret } from "./redact.js";

const confirmSchema = z.object({
  confirm: z.boolean().describe("True only when the human approved this exact command"),
});

const INSTRUCTIONS = `${PRODUCT_NAME} — ${TAGLINE}. This server runs SSH on the machine where it is installed. Read-only commands run and are audited. Mutating and destructive commands do not run until a human approves them. Do not disable host key checks. Do not put passwords, tokens, or private keys in a command. Do not copy private keys off the host.`;

export function createSshMcpServer(gateway: Gateway): McpServer {
  const server = new McpServer(
    { name: "ssh-with-approval", version: VERSION },
    { instructions: INSTRUCTIONS },
  );

  server.registerTool(
    "ssh_connect",
    {
      title: "Connect SSH",
      description: "Open one SSH session from this machine. Uses a local private key path or ssh-agent. Verifies the host key against known_hosts. Does not accept a password and cannot disable host key checking.",
      inputSchema: z.object({
        host: z.string().describe("Remote host name or IP"),
        port: z.number().int().min(1).max(65535).optional().describe("SSH port, default 22"),
        username: z.string().describe("Remote user"),
        privateKeyPath: z.string().optional().describe("Path to a private key on this machine. Omit to use ssh-agent."),
        useAgent: z.boolean().optional().describe("Use SSH_AUTH_SOCK when privateKeyPath is omitted. Default true."),
        knownHostsPath: z.string().optional().describe("known_hosts file. Default is ~/.ssh/known_hosts plus the system file."),
      }),
      annotations: { openWorldHint: true, readOnlyHint: false, destructiveHint: false },
    },
    async (args) => {
      const outcome = await gateway.connect(args);
      return render(outcome);
    },
  );

  server.registerTool(
    "ssh_disconnect",
    {
      title: "Disconnect SSH",
      description: "Close an SSH session and drop its pending approvals.",
      inputSchema: z.object({ sessionId: z.string() }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ sessionId }) => render(await gateway.disconnect(sessionId)),
  );

  server.registerTool(
    "ssh_exec",
    {
      title: "Run SSH command",
      description: "Run one non-interactive command on a connected host. Read-only commands run immediately and are audited. Mutating or destructive commands are not executed. If the client can ask the user, this tool returns an approval card. Otherwise it returns approval_required and you must call ssh_approve only after the human confirms the exact command. Never approve a risky command yourself. Never send secrets in the command.",
      inputSchema: z.object({
        sessionId: z.string(),
        command: z.string().describe("Exact command to run. Shell syntax is allowed. The command is classified before it runs."),
        cwd: z.string().optional().describe("Remote directory to cd into for this command only."),
        timeoutMs: z.number().int().min(1000).max(120000).optional().describe("Timeout in milliseconds. Default 30000."),
      }),
      annotations: { openWorldHint: true, readOnlyHint: false, destructiveHint: false },
    },
    async (args, ctx) => {
      const risk = classifyCommand(args.command);
      const needsCard = risk.level !== "read-only" && !risk.interactive && !commandEmbedsSecret(args.command) && !args.command.includes("\0");
      if (!gateway.getSession(args.sessionId) || !needsCard) return render(await gateway.exec(args));
      if (needsCard) {
        const view = inputResponse(ctx.mcpReq.inputResponses, "confirm");
        if (view.kind === "elicit") {
          if (view.action === "accept") {
            const accepted = acceptedContent(ctx.mcpReq.inputResponses, "confirm", confirmSchema);
            if (accepted?.confirm === true) return render(await gateway.execConfirmed(args));
          }
          const staged = await gateway.exec(args);
          if (staged.approvalId) return render(await gateway.approve(staged.approvalId, "deny"));
          return render(staged);
        }
        const caps = server.server.getClientCapabilities() as { elicitation?: { form?: unknown } } | undefined;
        const canAsk = Boolean(caps?.elicitation && typeof caps.elicitation === "object" && "form" in caps.elicitation);
        if (canAsk && view.kind === "missing") {
          const session = gateway.getSession(args.sessionId);
          const who = session ? `${session.user}@${session.host}:${session.port}` : args.sessionId;
          try {
            return inputRequired({
              inputRequests: {
                confirm: inputRequired.elicit({
                  message: [
                    `${PRODUCT_NAME} needs a human decision before this command runs.`,
                    `Risk: ${risk.level}`,
                    `Host: ${who}`,
                    `Command: ${args.command}`,
                    risk.reasons.length ? `Why: ${risk.reasons.join("; ")}` : "",
                    "Set confirm to true only if you approve this exact command.",
                  ].filter(Boolean).join("\n"),
                  requestedSchema: confirmSchema,
                }),
              },
            });
          } catch {
            // Client rejected the card. Fall through to the approve tool.
          }
        }
      }
      return render(await gateway.exec(args));
    },
  );

  server.registerTool(
    "ssh_approve",
    {
      title: "Approve or deny a command",
      description: "Approve or deny a pending mutating or destructive command. Call this only after the human has explicitly confirmed the exact command in the conversation. decision approve runs the stored command once. The command cannot be changed here. A denied or expired approval does not run.",
      inputSchema: z.object({
        approvalId: z.string().describe("Id returned by ssh_exec with status approval_required"),
        decision: z.enum(["approve", "deny"]),
      }),
      annotations: { destructiveHint: true, readOnlyHint: false, openWorldHint: true },
    },
    async ({ approvalId, decision }) => render(await gateway.approve(approvalId, decision)),
  );

  server.registerTool(
    "ssh_audit_log",
    {
      title: "Read the SSH audit log",
      description: "Read recent SSH with Approval audit entries: timestamp, host, user, command, risk, approval decision, and a short result. Secrets are redacted. This does not change the remote host.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(200).optional().describe("How many entries to return. Default 50."),
        sessionId: z.string().optional(),
      }),
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async ({ limit, sessionId }) => {
      const entries = await gateway.readAudit(limit ?? 50, sessionId);
      return ok({ status: "ran", entries });
    },
  );

  server.registerTool(
    "ssh_sessions",
    {
      title: "List SSH sessions",
      description: "List SSH sessions open in this server process. Does not show key paths or key material.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true, destructiveHint: false },
    },
    async () => ok({ status: "ran", sessions: gateway.listSessions() }),
  );

  return server;
}

function render(outcome: Outcome) {
  if (outcome.status === "error") return fail(outcome);
  return ok(outcome);
}

function ok(data: Record<string, unknown> | Outcome) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function fail(data: Outcome) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }], isError: true as const };
}
