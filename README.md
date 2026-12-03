![SSH with Approval](assets/brand/wordmark.png)

# SSH with Approval

SSH with Approval lets an assistant answer a person who is talking normally. The person says what they want. The assistant turns that into Linux commands, runs them on an open SSH session, and replies in plain language. “Help me check the server specs” comes back as “4 cores, 16GB memory, 128GB disk,” not a dump of commands.

There is no built-in scenario. The person may ask for anything in the chat.

The tagline on the mark is **Approve before it runs**.

The chat you already use (Cursor or Grok Bot) is the interface. This is not a terminal GUI and not a cloud relay. The SSH session stays on your computer or on a gateway you host. Login is the server IP, the account username, and the account password. The password is held in memory for that login. It is not written to the audit log, to tool results, or to disk.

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

`node dist/index.js` speaks MCP on stdio. Logs go to stderr. A shell that is not an MCP client will look idle; that is expected.

Self-hosted HTTP, for a gateway you control:

```bash
node dist/index.js http --host 127.0.0.1 --port 47821
```

The endpoint is `http://127.0.0.1:47821/mcp`. Binding anything other than loopback requires `SSH_MCP_HTTP_TOKEN`. Put TLS on a reverse proxy you operate if a remote client must reach the gateway. Do not send this process's traffic through a vendor relay.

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

## Connect it in Cursor

Build first (`npm run build`). Add this to `~/.cursor/mcp.json` for every project, or to `.cursor/mcp.json` in one project. Use the absolute path to `dist/index.js`.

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

Restart Cursor, or reload MCP from Customize. Leave the approval prompt on for `ssh_approve` and `ssh_apply`. Auto-run would let the model press its own approval button. Do not put an account password in this file.

Install the skill by copying `skills/ssh-with-approval` to `~/.cursor/skills/ssh-with-approval`.

This repository is also a Cursor plugin. `.cursor-plugin/plugin.json` points at the skill, and `mcp.json` starts `node ${CURSOR_PLUGIN_ROOT}/dist/index.js`. The `dist/` directory is produced by `npm run build` and is not committed. Load the plugin only after that build.

The square logo is `assets/brand/icon.png`.

## Connect it in Grok Bot

Grok Bot can run a stdio MCP server, but that process runs on the Bot's cloud computer. Do not use that path for SSH with Approval. The password and the session would leave your machine.

Run the HTTP gateway on a machine you control. Keep `known_hosts` there. The account password is supplied at login and stays in that process's memory. If Grok Bot must reach the gateway, expose HTTPS from your own proxy and set `SSH_MCP_HTTP_TOKEN`. Then, in a Grok Bot chat, ask it to add a custom MCP server at that URL. Grok Bot speaks Streamable HTTP. Its outbound calls come from the published egress IPs, so a laptop on loopback is not reachable until you tunnel or proxy it yourself.

Save the skill as a private skill: paste `skills/ssh-with-approval/SKILL.md` and ask Grok Bot to save it. Invoke it with `/` in the desktop composer. If it is missing, check Your plugins, then Manage plugins and skills, then Private skills.

The Grok Marketplace bot template name is **SSH with Approval**. The template text is `templates/grok-bot/README.md`. It has no custom code and no credentials. The skill is the workflow. The MCP server is the capability.

## Safety layer

Most requests are one command on the open session. If the command mutates or destroys something, the server does not run it until a person says yes. `ssh_exec` returns `approval_required`. `ssh_approve` runs the stored command once.

`ssh_plan` and `ssh_apply` are the same gate for a sequence. The plan stores the hosts and the exact commands. Approving it runs only that plan. Passing a different command list or host list does not run. A denied, expired, or already used plan does not run. Reply with the answer in natural language. The plan details are evidence, not the lead.

## Marketplace

Submit at <https://grok.com/marketplace/submit-a-plugin>. The form takes an MCP server URL or a public GitHub repository, a square logo, and a short description. You can ask to be listed on Grok Bot, Cursor, or both. Grok itself is marked coming soon on the form.

Every submission is reviewed before it is listed. Listing is not instant. `templates/marketplace.md` has the asset map and a reviewer note. The official files are in `assets/brand/`: `icon.png` (1024, transparent corners), `wordmark.png`, and `cover.png`. The same icon is also stored at 1024, 512, 256, 128, 64, and 32 as `icon-1024.png` through `icon-32.png`. The corners outside the rounded rectangle are transparent.

## Development

```bash
npm test
npm run typecheck
npm run build
```

Tests cover password login, session reuse, password redaction in audit logs and tool results, command classification, the approval gate, plan binding, `known_hosts` matching, and a real SSH handshake. The production transport is `ssh2`. Unit tests use a fake transport so a destructive command can be shown not to run.

## What this server will not do

It will not disable host-key checking, write the account password to disk or to the audit log, store a secret you put on the command line, or forward the SSH session to a vendor. It does not ship a web dashboard, a cloud relay, or an automatic rollback. Wrappers for Claude plugin bundles and OpenAI or Codex plugins are left for later. The skill is plain Agent Skills markdown so those wrappers can point at the same file.
