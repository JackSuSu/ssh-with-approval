import { McpServer, acceptedContent, inputRequired, inputResponse } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { classifyCommand } from "./classify.js";
import { PRODUCT_NAME, TAGLINE, VERSION } from "./product.js";
import { commandEmbedsSecret } from "./redact.js";
const confirmSchema = z.object({
    confirm: z.boolean().describe("True only when the human approved this exact command"),
});
const passwordSchema = z.object({
    password: z.string().min(1).describe("Account password. Never repeat this value."),
});
const INSTRUCTIONS = `${PRODUCT_NAME} — ${TAGLINE}. The user speaks in natural language. Turn that into Linux commands, run them on the open session, and answer in natural language. Do not start until ssh_connect has opened a session with the server IP, username, and password. Do not ask the user to paste the password into the chat. Do not repeat the password. Host-key checks stay on. Mutating or destructive commands still need an explicit human yes before they run. A plan cannot be changed after it is stored.`;
export function createSshMcpServer(gateway) {
    const server = new McpServer({ name: "ssh-with-approval", version: VERSION }, { instructions: INSTRUCTIONS });
    server.registerTool("ssh_connect", {
        title: "Connect SSH",
        description: "Open one SSH session. Required: server IP (host), username, and password. The password is a secret argument used only to log in. It is held in memory, not written to disk, and it is never returned or logged. Do not ask the user to paste it into the chat. Host-key verification stays on. A private key path or useAgent is an optional alternative when no password is passed. Later commands must use the returned sessionId.",
        inputSchema: z.object({
            host: z.string().describe("Remote server IP or host name"),
            port: z.number().int().min(1).max(65535).optional().describe("SSH port, default 22"),
            username: z.string().describe("Account name"),
            password: z.string().optional().describe("Account password. Secret. Never echo, log, or store this value."),
            privateKeyPath: z.string().optional().describe("Optional local private key path. Used only when password is omitted."),
            useAgent: z.boolean().optional().describe("Optional. Set true to use ssh-agent when password and privateKeyPath are omitted."),
            knownHostsPath: z.string().optional().describe("known_hosts file. Default is ~/.ssh/known_hosts plus the system file."),
        }),
        annotations: { openWorldHint: true, readOnlyHint: false, destructiveHint: false },
    }, async (args, ctx) => {
        let password = args.password;
        const needsPassword = !password && !args.privateKeyPath && args.useAgent !== true;
        if (needsPassword) {
            const view = inputResponse(ctx.mcpReq.inputResponses, "password");
            if (view.kind === "elicit" && view.action === "accept") {
                password = acceptedContent(ctx.mcpReq.inputResponses, "password", passwordSchema)?.password;
            }
            else if (view.kind === "elicit") {
                return fail({ status: "error", message: "Login needs the account password. It was not collected, and it was not stored." });
            }
            else {
                const caps = server.server.getClientCapabilities();
                const canAsk = Boolean(caps?.elicitation && typeof caps.elicitation === "object" && "form" in caps.elicitation);
                if (canAsk) {
                    try {
                        return inputRequired({
                            inputRequests: {
                                password: inputRequired.elicit({
                                    message: `Password for ${args.username}@${args.host}. This stays in memory for the login. Do not repeat it.`,
                                    requestedSchema: passwordSchema,
                                }),
                            },
                        });
                    }
                    catch {
                        // The client cannot show a password form. The secret argument is the fallback.
                    }
                }
            }
        }
        return render(await gateway.connect({ ...args, password }));
    });
    server.registerTool("ssh_disconnect", {
        title: "Disconnect SSH",
        description: "Close an SSH session and drop its pending approvals.",
        inputSchema: z.object({ sessionId: z.string() }),
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    }, async ({ sessionId }) => render(await gateway.disconnect(sessionId)));
    server.registerTool("ssh_exec", {
        title: "Run SSH command",
        description: "Run one non-interactive command on a connected host. Read-only commands run immediately and are audited. Mutating or destructive commands are not executed. If the client can ask the user, this tool returns an approval card. Otherwise it returns approval_required and you must call ssh_approve only after the human confirms the exact command. Never approve a risky command yourself. Never send secrets in the command.",
        inputSchema: z.object({
            sessionId: z.string(),
            command: z.string().describe("Exact command to run. Shell syntax is allowed. The command is classified before it runs."),
            cwd: z.string().optional().describe("Remote directory to cd into for this command only."),
            timeoutMs: z.number().int().min(1000).max(120000).optional().describe("Timeout in milliseconds. Default 30000."),
        }),
        annotations: { openWorldHint: true, readOnlyHint: false, destructiveHint: false },
    }, async (args, ctx) => {
        const risk = classifyCommand(args.command);
        const needsCard = risk.level !== "read-only" && !risk.interactive && !commandEmbedsSecret(args.command) && !args.command.includes("\0");
        if (!gateway.getSession(args.sessionId) || !needsCard)
            return render(await gateway.exec(args));
        if (needsCard) {
            const view = inputResponse(ctx.mcpReq.inputResponses, "confirm");
            if (view.kind === "elicit") {
                if (view.action === "accept") {
                    const accepted = acceptedContent(ctx.mcpReq.inputResponses, "confirm", confirmSchema);
                    if (accepted?.confirm === true)
                        return render(await gateway.execConfirmed(args));
                }
                const staged = await gateway.exec(args);
                if (staged.approvalId)
                    return render(await gateway.approve(staged.approvalId, "deny"));
                return render(staged);
            }
            const caps = server.server.getClientCapabilities();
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
                }
                catch {
                    // Client rejected the card. Fall through to the approve tool.
                }
            }
        }
        return render(await gateway.exec(args));
    });
    server.registerTool("ssh_approve", {
        title: "Approve or deny a command",
        description: "Approve or deny a pending mutating or destructive command. Call this only after the human has explicitly confirmed the exact command in the conversation. decision approve runs the stored command once. The command cannot be changed here. A denied or expired approval does not run.",
        inputSchema: z.object({
            approvalId: z.string().describe("Id returned by ssh_exec with status approval_required"),
            decision: z.enum(["approve", "deny"]),
        }),
        annotations: { destructiveHint: true, readOnlyHint: false, openWorldHint: true },
    }, async ({ approvalId, decision }) => render(await gateway.approve(approvalId, decision)));
    const planHostSchema = z.object({
        sessionId: z.string().optional().describe("Session from ssh_connect. Omit to connect this host when the plan is approved."),
        host: z.string().optional().describe("Host name, required when sessionId is omitted."),
        port: z.number().int().min(1).max(65535).optional(),
        username: z.string().optional().describe("Remote user, required when sessionId is omitted."),
        privateKeyPath: z.string().optional().describe("Local private key path. Omit to use ssh-agent."),
        useAgent: z.boolean().optional(),
        knownHostsPath: z.string().optional(),
    });
    const planStepSchema = z.object({
        command: z.string().describe("Exact command. The plan runs this string, not a rewritten one."),
        cwd: z.string().optional(),
        timeoutMs: z.number().int().min(1000).max(120000).optional(),
    });
    server.registerTool("ssh_plan", {
        title: "Propose a change plan",
        description: "Propose a change for one or more hosts. Pass session ids, or host connection details that will be used only after approval. Pass the exact commands in order. workflow is a label for a later recipe such as rolling-restart; this server runs the steps you list and does not invent extra steps. Nothing is executed. A mutating or destructive plan returns approval_required. Call ssh_apply only after the human approves that exact plan. Changing a command or host requires a new plan.",
        inputSchema: z.object({
            hosts: z.array(planHostSchema).min(1).max(32),
            steps: z.array(planStepSchema).min(1).max(32),
            workflow: z.string().optional().describe("Short name such as change or rolling-restart. Default change."),
            onFailure: z.enum(["continue", "stop"]).optional().describe("continue runs later hosts after a failure. stop ends the plan. Default continue."),
        }),
        annotations: { openWorldHint: true, readOnlyHint: false, destructiveHint: true },
    }, async (args) => render(await gateway.proposePlan(args)));
    server.registerTool("ssh_apply", {
        title: "Approve or deny a change plan",
        description: "Run or discard a plan from ssh_plan. Call this only after the human has explicitly approved the exact host list and commands. decision approve runs the stored plan once. Do not pass commands or hosts unless you are repeating the stored plan unchanged. A different list does not run. Deny and expiry do not run.",
        inputSchema: z.object({
            planId: z.string(),
            decision: z.enum(["approve", "deny"]),
            commands: z.array(z.string()).optional().describe("Omit. If present, must equal the stored commands in order."),
            hosts: z.array(z.string()).optional().describe("Omit. If present, must equal the stored host keys in order."),
        }),
        annotations: { destructiveHint: true, readOnlyHint: false, openWorldHint: true },
    }, async (args) => render(await gateway.decidePlan(args)));
    server.registerTool("ssh_audit_log", {
        title: "Read the SSH audit log",
        description: "Read recent SSH with Approval audit entries: timestamp, host, user, command, risk, approval decision, and a short result. Secrets are redacted. This does not change the remote host.",
        inputSchema: z.object({
            limit: z.number().int().min(1).max(200).optional().describe("How many entries to return. Default 50."),
            sessionId: z.string().optional(),
            planId: z.string().optional().describe("Only entries for this change plan."),
        }),
        annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    }, async ({ limit, sessionId, planId }) => {
        const entries = await gateway.readAudit(limit ?? 50, sessionId, planId);
        return ok({ status: "ran", entries });
    });
    server.registerTool("ssh_sessions", {
        title: "List SSH sessions",
        description: "List SSH sessions open in this server process. Does not show key paths or key material.",
        inputSchema: z.object({}),
        annotations: { readOnlyHint: true, destructiveHint: false },
    }, async () => ok({ status: "ran", sessions: gateway.listSessions() }));
    return server;
}
function render(outcome) {
    if (outcome.status === "error" || outcome.status === "mismatch")
        return fail(outcome);
    return ok(outcome);
}
function ok(data) {
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
}
function fail(data) {
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }], isError: true };
}
//# sourceMappingURL=server.js.map