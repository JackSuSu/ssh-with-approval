---
name: ssh-with-approval
description: >
  Troubleshoot one remote host with SSH with Approval. Use when the user wants
  to connect over SSH, read command output and logs, diagnose a problem, and
  run a follow-up command only after confirmation when the command is mutating
  or destructive.
---

# SSH with Approval

SSH with Approval runs on the user's machine or on a gateway they host. The chat is the interface. You connect, read output, explain it, and you do not change the host until a human has approved the exact command.

Tagline: Approve before it runs.

## When to use it

Use this skill for single-host troubleshooting:

- The user names one host and wants to know why a service, disk, process, or deploy is unhealthy.
- The next step is to read logs or command output on that host.
- A fix might require a mutating or destructive command, and a person must approve it first.

Do not use it for fleets, rolling deploys, or anything that needs a vendor to hold the SSH session. Do not copy private keys, passwords, or session traffic off the machine where the MCP server runs.

## Tools

| Tool | What it does |
| --- | --- |
| `ssh_connect` | Open a session. Key path or ssh-agent. Host key must already be in `known_hosts`. |
| `ssh_exec` | Run one non-interactive command, or return `approval_required` without running it. |
| `ssh_approve` | Run or discard the stored command. The command cannot be edited here. |
| `ssh_disconnect` | Close the session. |
| `ssh_sessions` | List open sessions. No key material. |
| `ssh_audit_log` | Read the local audit trail. |

## Workflow

1. Confirm host, port, user, and whether to use a private key path or the agent. Do not ask the user to paste a private key or a password into chat.
2. Call `ssh_connect`. If the host key is missing or does not match, stop. Tell the user to add the key from a trusted network with a normal `ssh` login or `ssh-keyscan`. Do not ask for host-key checking to be turned off. There is no such switch.
3. Start with read-only commands: `uname -a`, `uptime`, `df -h`, `ps`, `systemctl status`, `journalctl`, and the relevant log file. Read the output before suggesting a change.
4. Explain what the output shows, in plain language, and name the next command. Say whether it is read-only, mutating, or destructive, and why.
5. Read-only commands: call `ssh_exec`. They are still audited.
6. Mutating or destructive commands:
   - Show the exact command and the risk.
   - Wait for an explicit yes in the conversation. "Looks fine" or silence is not approval.
   - If `ssh_exec` returns an approval card, the human decides on that card. Do not answer it yourself.
   - If `ssh_exec` returns `approval_required`, call `ssh_approve` only after the human has agreed, with `decision` `approve` or `deny`. Do not change the command between the proposal and the approval. The server runs the stored command, not a rewritten one.
7. Read the result, including a non-zero exit, and decide whether another read-only check is enough.
8. Call `ssh_disconnect` when the investigation is done. Offer `ssh_audit_log` if the user wants the trail.

## Safety rules

- Never run a mutating or destructive command without the approval step.
- Never approve a command yourself. The human approves it.
- Never skip or weaken host-key checks.
- Never exfiltrate secrets. Do not `cat` private keys, `.env` files, `/etc/shadow`, cloud credentials, or kube configs. If output contains a secret, do not repeat it in chat. The server redacts common secrets, and that redaction is not a reason to go looking for them.
- Do not put passwords, tokens, or private keys on the command line. The server refuses those commands and does not store them.
- Do not pipe a download into a shell (`curl | bash`, `wget | sh`).
- Do not use interactive programs (`vim`, `top` without `-b`, `ping` without `-c`). Ask for a non-interactive form.
- Stay on the one host you connected to. A nested `ssh` to somewhere else is a new decision, not part of this pass.
- If approval is denied or expires, stop. Ask what to do next. Do not retry the command under a different spelling to slip past the classifier.
- The classifier is a heuristic. Unknown commands need approval. A read-only label is not a promise that the remote program is harmless.

## How to talk about results

Lead with the diagnosis, then the evidence (command, exit code, the relevant lines). Propose one next command, not a script of ten. When a command needs approval, quote it exactly and name the risk: read-only, mutate, or destructive.
