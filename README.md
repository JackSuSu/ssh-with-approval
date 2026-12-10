![SSH with Approval](assets/brand/wordmark.png)

# SSH with Approval

SSH with Approval lets an assistant answer a person who is talking normally. The person says what they want. The assistant turns that into Linux commands, runs them on an open SSH session, and replies in plain language. “Help me check the server specs” comes back as “4 cores, 16GB memory, 128GB disk,” not a dump of commands.

There is no built-in scenario. The person may ask for anything in the chat.

The tagline on the mark is **Approve before it runs**.

The chat you already use is the interface. This is not a terminal GUI and not a cloud relay. The product path is a Node MCP server on your computer, speaking stdio to that client. The SSH session stays in that process. Login is the server IP, the account username, and the account password. The password is held in memory for that login. It is not written to the audit log, to tool results, or to disk.

![SSH with Approval cover](assets/brand/cover.png)

## Safety model

| Risk | Examples | What the server does |
| --- | --- | --- |
| Read-only | `ls`, `journalctl`, `git status`, `kubectl get` | Runs it and audits it. |
| Mutate | `systemctl restart`, `git push`, writes via `>` | Does not run it. Returns `approval_required` or an approval card. |
| Destructive | `rm`, `mkfs`, `reboot`, `kubectl delete`, `curl \| bash` | Same gate as mutate. The audit records the higher risk. |

Commands that are not on the read-only allowlist need approval. The classifier is a heuristic, not a sandbox. Parsing that it cannot trust fails closed and asks for approval.

Before any request runs, `ssh_connect` must succeed. Later commands use that session.

Mutating or destructive commands are a safety check in the middle of the loop, not a separate mode. They do not run until a person says yes to that exact command. A stored plan is the same kind of check for a sequence: the host list and the commands are fixed, and a different list does not run.

Approval is a separate step from the proposal:

- Clients that support form elicitation get an approval card inside `ssh_exec`. The model does not fill that card in.
- Other clients get `approval_required` and an id. `ssh_approve` is the only tool that can run the stored command, and only once. The command cannot be edited at approval time.
- A change across one or more hosts is a plan. `ssh_plan` stores the host list and the exact commands. `ssh_apply` runs that stored plan once. A different command list or host list does not run.
- Deny and expiry do not run the command. Interactive programs (`vim`, `top` without `-b`) are refused. Commands that embed a password, token, or private key are refused and the secret is not stored.

Host keys are checked against OpenSSH `known_hosts`. There is no option to turn that check off. A missing or mismatched key refuses the connection.

Connect with the server IP, the username, and the password. Pass the password only as the `ssh_connect` secret argument, or through the password form when the client shows one. Do not put it in the chat, in a README example, or in a command. The server never echoes it. A private key path or ssh-agent is an optional extra when you omit the password. An encrypted key can use `SSH_MCP_KEY_PASSPHRASE` in the server environment. That passphrase is not logged.

The audit log records timestamp, host, user, command, risk, approval decision, and a short result. The account password is removed if it appears. Other common secrets in command output are redacted before the log entry and before the text goes back to the model. The log is a JSONL file, mode `0600`, under `~/.local/state/ssh-with-approval/audit.jsonl` unless `SSH_MCP_AUDIT_LOG` is set.

## Requirements

- Node.js 20 or newer
- OpenSSH `known_hosts` entry for the server
- The server IP, the account username, and the account password

## Run locally

```bash
npm install
npm test
npm run build
node dist/index.js
```

`node dist/index.js` speaks MCP on stdio. Logs go to stderr. A shell that is not an MCP client will look idle; that is expected. Every client in [docs/local-clients.md](docs/local-clients.md) starts the server this way.

`node dist/index.js http` still listens on `127.0.0.1:47821` at `/mcp`. Binding anything other than loopback requires `SSH_MCP_HTTP_TOKEN`. That listener is not the client setup, and it is not a hosted gateway.

| Environment variable | Purpose |
| --- | --- |
| `SSH_MCP_AUDIT_LOG` | Audit file path |
| `SSH_MCP_KEY_PASSPHRASE` | Passphrase for an encrypted private key |
| `SSH_MCP_HTTP_TOKEN` | Bearer token for a non-loopback HTTP bind |
| `SSH_AUTH_SOCK` | ssh-agent socket |

## Tools

| Tool | Role |
| --- | --- |
| `ssh_connect` | Log in with IP, username, and password. Returns a session. |
| `ssh_exec` | Run a non-interactive command, or stop for approval. |
| `ssh_approve` | `approve` or `deny` a pending command. Single use. |
| `ssh_plan` | Propose a change: hosts, exact commands, and a workflow label. Does not run it. |
| `ssh_apply` | `approve` or `deny` a stored plan. Runs only that plan, once. |
| `ssh_disconnect` | Close the session and drop its pending approvals. |
| `ssh_sessions` | List sessions. No key paths. |
| `ssh_audit_log` | Read recent audit entries. |

## Connect a local client

Build first (`npm run build`). The package is not on npm. Point the client at `node` and the absolute path of `dist/index.js`. [docs/local-clients.md](docs/local-clients.md) has the copy-paste file or form for each client whose public docs were checked: Grok Build, Claude Desktop, Codex CLI, the Codex IDE extension, 豆包工作, 千问办公, DeepSeek Harness, Kimi Code, MiniMax Code, Google Antigravity (App, IDE, and CLI), VS Code with GitHub Copilot, Claude Code, Gemini CLI, TRAE with the Local runtime, and WorkBuddy. The ChatGPT desktop app is conditional on that page, not supported. Gemini Code Assist's IDE config file is unverified there.

Grok Build uses `~/.cursor/mcp.json` or `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"]
    }
  }
}
```

Reload MCP from Customize. Leave the approval prompt on for `ssh_approve` and `ssh_apply`. Auto-run would let the model press its own approval button. Do not put an account password in this file.

Install the skill by copying `skills/ssh-with-approval` to `~/.cursor/skills/ssh-with-approval`.

This repository is also a Grok Build plugin. `.cursor-plugin/plugin.json` points at the skill, and `mcp.json` starts `node ${CURSOR_PLUGIN_ROOT}/dist/index.js`. `dist/` is the output of `npm run build` and is committed with the server.

The square logo is `assets/brand/icon.png`.

Grok Bot's stdio process runs on the Bot's cloud computer. That is not a local client. Antigravity Remote Agents at `antigravity.google.com` are unverified for launching Node on your computer. The support matrix in the client page records both.

## Safety layer

Most requests are one command on the open session. If the command mutates or destroys something, the server does not run it until a person says yes. `ssh_exec` returns `approval_required`. `ssh_approve` runs the stored command once.

`ssh_plan` and `ssh_apply` are the same gate for a sequence. The plan stores the hosts and the exact commands. Approving it runs only that plan. Passing a different command list or host list does not run. A denied, expired, or already used plan does not run. Reply with the answer in natural language. The plan details are evidence, not the lead.

## Brand

The official files are in `assets/brand/`: `icon.png` (1024, transparent corners), `wordmark.png`, and `cover.png`. The same icon is also stored at 1024, 512, 256, 128, 64, and 32 as `icon-1024.png` through `icon-32.png`. The corners outside the rounded rectangle are transparent. `templates/marketplace.md` maps those files. A marketplace listing is not how an operator connects this server.

## Development

```bash
npm test
npm run typecheck
npm run build
```

Tests cover password login, session reuse, password redaction in audit logs and tool results, command classification, the approval gate, plan binding, `known_hosts` matching, and a real SSH handshake. The production transport is `ssh2`. Unit tests use a fake transport so a destructive command can be shown not to run.

## What this server will not do

It will not disable host-key checking, write the account password to disk or to the audit log, store a secret you put on the command line, or forward the SSH session to a vendor. It does not ship a web dashboard, a hosted gateway, or an automatic rollback. Client setup is the local stdio configuration in `docs/local-clients.md`. The skill is plain Agent Skills markdown.
