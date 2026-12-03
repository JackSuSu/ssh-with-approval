![SSH with Approval](assets/brand/wordmark.png)

# SSH with Approval

SSH with Approval is a local MCP server for SSH. An assistant can diagnose one host, or propose a change on one or more hosts. Each command is classified as read-only, mutating, or destructive. Mutating and destructive work does not reach any host until a person approves that exact command or that exact plan. Every attempt is written to an audit log on the same machine.

The tagline on the mark is **Approve before it runs**.

The chat you already use (Cursor or Grok Bot) is the interface. This is not a terminal GUI and not a cloud relay. The SSH session, the private key, and the audit log stay on your computer or on a gateway you host.

![SSH with Approval cover](assets/brand/cover.png)

## Safety model

| Risk | Examples | What the server does |
| --- | --- | --- |
| Read-only | `ls`, `journalctl`, `git status`, `kubectl get` | Runs it and audits it. |
| Mutate | `systemctl restart`, `git push`, writes via `>` | Does not run it. Returns `approval_required` or an approval card. |
| Destructive | `rm`, `mkfs`, `reboot`, `kubectl delete`, `curl \| bash` | Same gate as mutate. The audit records the higher risk. |

Commands that are not on the read-only allowlist need approval. The classifier is a heuristic, not a sandbox. Parsing that it cannot trust fails closed and asks for approval.

Approval is a separate step from the proposal:

- Clients that support form elicitation get an approval card inside `ssh_exec`. The model does not fill that card in.
- Other clients get `approval_required` and an id. `ssh_approve` is the only tool that can run the stored command, and only once. The command cannot be edited at approval time.
- A change across one or more hosts is a plan. `ssh_plan` stores the host list and the exact commands. `ssh_apply` runs that stored plan once. A different command list or host list does not run.
- Deny and expiry do not run the command. Interactive programs (`vim`, `top` without `-b`) are refused. Commands that embed a password, token, or private key are refused and the secret is not stored.

Host keys are checked against OpenSSH `known_hosts`. There is no option to turn that check off. A missing or mismatched key refuses the connection.

Authentication is a private key path on this machine, or `ssh-agent` via `SSH_AUTH_SOCK`. Passwords are not accepted. An encrypted key can use `SSH_MCP_KEY_PASSPHRASE` in the server environment. Do not pass the passphrase as a tool argument.

The audit log records timestamp, host, user, command, risk, approval decision, and a short result. Common secrets in command output are redacted before the log entry and before the text goes back to the model. The log is a JSONL file, mode `0600`, under `~/.local/state/ssh-with-approval/audit.jsonl` unless `SSH_MCP_AUDIT_LOG` is set.

## Requirements

- Node.js 20 or newer
- OpenSSH `known_hosts` entry for the host
- A local private key or a running ssh-agent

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
| `ssh_connect` | Open a session. Host, port, user, key path or agent. |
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

Restart Cursor, or reload MCP from Customize. Leave the approval prompt on for `ssh_approve` and `ssh_apply`. Auto-run would let the model press its own approval button.

Install the skill by copying `skills/ssh-with-approval` to `~/.cursor/skills/ssh-with-approval`.

This repository is also a Cursor plugin. `.cursor-plugin/plugin.json` points at the skill, and `mcp.json` starts `node ${CURSOR_PLUGIN_ROOT}/dist/index.js`. The `dist/` directory is produced by `npm run build` and is not committed. Load the plugin only after that build.

The square logo is `assets/brand/icon.png`.

## Connect it in Grok Bot

Grok Bot can run a stdio MCP server, but that process runs on the Bot's cloud computer. Do not use that path for SSH with Approval. A private key on that computer is a key you have given to a vendor.

Run the HTTP gateway on a machine you control. Keep the key and `known_hosts` there. If Grok Bot must reach it, expose HTTPS from your own proxy and set `SSH_MCP_HTTP_TOKEN`. Then, in a Grok Bot chat, ask it to add a custom MCP server at that URL. Grok Bot speaks Streamable HTTP. Its outbound calls come from the published egress IPs, so a laptop on loopback is not reachable until you tunnel or proxy it yourself.

Save the skill as a private skill: paste `skills/ssh-with-approval/SKILL.md` and ask Grok Bot to save it. Invoke it with `/` in the desktop composer. If it is missing, check Your plugins, then Manage plugins and skills, then Private skills.

The Grok Marketplace bot template name is **SSH with Approval**. The template text is `templates/grok-bot/README.md`. It has no custom code and no credentials. The skill is the workflow. The MCP server is the capability.

## Approved changes

Use this when the work is a change, including the same commands on more than one host. Diagnosis stays on `ssh_exec`. A plan is the unit of approval.

1. Connect with `ssh_connect`, or name the hosts inside the plan. A host named in the plan is not contacted until the plan is approved. Host-key checks still apply at that moment.
2. Call `ssh_plan` with the host list and the commands in order. `workflow` is a label, such as `change` or `rolling-restart`. The server runs the steps you wrote. It does not add hidden steps, and a later recipe can reuse this same plan shape.
3. `onFailure` is `continue` (later hosts still run) or `stop` (the plan ends at the first failed step). A failed step skips the rest of the sequence on that host.
4. The reply includes the risk, the host keys, and the commands. Show that plan to the person. Wait for an explicit yes. Silence is not approval.
5. Call `ssh_apply` with the plan id and `approve` or `deny`. The server runs the stored plan only. If `commands` or `hosts` is passed and does not match the stored plan, nothing runs. Changing the command or the host list means a new `ssh_plan`.
6. The result lists success or failure per host and per step. The audit log has the plan, the approval decision, and a line for each host result. `ssh_audit_log` can filter on `planId`.

A denied, expired, or already used plan does not run. Read-only plans still do not run when they are proposed. `ssh_apply` runs them, and the audit records that approval was not required.

## Marketplace

Submit at <https://grok.com/marketplace/submit-a-plugin>. The form takes an MCP server URL or a public GitHub repository, a square logo, and a short description. You can ask to be listed on Grok Bot, Cursor, or both. Grok itself is marked coming soon on the form.

Every submission is reviewed before it is listed. Listing is not instant. `templates/marketplace.md` has the asset map and a reviewer note. The official files are in `assets/brand/`: `icon.png` (1024, transparent corners), `wordmark.png`, and `cover.png`. The same icon is also stored at 1024, 512, 256, 128, 64, and 32 as `icon-1024.png` through `icon-32.png`. The corners outside the rounded rectangle are transparent.

## Development

```bash
npm test
npm run typecheck
npm run build
```

Tests cover command classification, the single-command approval gate, change plans (a multi-host plan does not run until `ssh_apply`, and a tampered command or host list does not run), per-host audit entries, secret redaction, `known_hosts` matching, and a real SSH handshake against an in-process server. The production transport is `ssh2`. Unit tests use a fake transport so a destructive command can be shown not to run.

## What this server will not do

It will not disable host-key checking, accept a password as the login method, store a secret you put on the command line, or forward the SSH session to a vendor. It does not ship a web dashboard, a cloud relay, or an automatic rollback. A multi-host change runs only the commands in the approved plan. Wrappers for Claude plugin bundles and OpenAI or Codex plugins are left for later. The skill is plain Agent Skills markdown so those wrappers can point at the same file.
