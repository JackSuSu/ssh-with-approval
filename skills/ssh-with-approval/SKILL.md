---
name: ssh-with-approval
description: >
  Use SSH with Approval to diagnose one remote host, or to run an approved
  change on one or more hosts. Use it when the user wants logs and command
  output, a diagnosis, or a change such as a restart or deploy. Wait for an
  explicit yes before any mutating or destructive command, including a
  multi-host plan.
---

# SSH with Approval

SSH with Approval runs on the user's machine or on a gateway they host. The chat is the interface. You connect, read output, explain it, and you do not change a host until a human has approved the exact command or the exact plan.

Tagline: Approve before it runs.

There are two workflows. Do not mix them up.

## When to use it

Single-host diagnosis:

- The user names one host and wants to know why a service, disk, process, or deploy is unhealthy.
- The next step is to read logs or command output on that host.
- A follow-up fix on that same host is one command.

Approved change:

- The user wants the same change, or a short sequence, on one or more hosts.
- The change is explicit: which hosts, which commands, in which order.
- A later recipe, such as a rolling restart, is just a plan with a workflow label and the steps the user agreed to. Do not invent extra steps.

Do not copy private keys, passwords, or session traffic off the machine where the MCP server runs. Do not ask Grok Bot to run this server on its cloud computer.

## Tools

| Tool | What it does |
| --- | --- |
| `ssh_connect` | Open a session. Key path or ssh-agent. Host key must already be in `known_hosts`. |
| `ssh_exec` | Run one non-interactive command on one session, or return `approval_required`. |
| `ssh_approve` | Run or discard one stored command. The command cannot be edited here. |
| `ssh_plan` | Store a change: hosts, exact commands, workflow label. Does not run it. |
| `ssh_apply` | Run or discard that stored plan. A different command list or host list does not run. |
| `ssh_disconnect` | Close the session. |
| `ssh_sessions` | List open sessions. No key material. |
| `ssh_audit_log` | Read the local audit trail. Filter with `planId` after a change. |

## Diagnose one host

1. Confirm host, port, user, and whether to use a private key path or the agent. Do not ask the user to paste a private key or a password into chat.
2. Call `ssh_connect`. If the host key is missing or does not match, stop. Tell the user to add the key from a trusted network with a normal `ssh` login or `ssh-keyscan`. Do not ask for host-key checking to be turned off. There is no such switch.
3. Start with read-only commands: `uname -a`, `uptime`, `df -h`, `ps`, `systemctl status`, `journalctl`, and the relevant log file. Read the output before suggesting a change.
4. Explain what the output shows, in plain language, and name the next command. Say whether it is read-only, mutating, or destructive, and why.
5. Read-only commands: call `ssh_exec`. They are still audited.
6. One mutating or destructive command on this host:
   - Show the exact command and the risk.
   - Wait for an explicit yes in the conversation. "Looks fine" or silence is not approval.
   - If `ssh_exec` returns an approval card, the human decides on that card. Do not answer it yourself.
   - If `ssh_exec` returns `approval_required`, call `ssh_approve` only after the human has agreed, with `decision` `approve` or `deny`. Do not change the command between the proposal and the approval.
7. Read the result, including a non-zero exit, and decide whether another read-only check is enough.
8. Call `ssh_disconnect` when the investigation is done. Offer `ssh_audit_log` if the user wants the trail.

## Change one or more hosts

1. List every host. Use sessions you already opened, or put host, port, and user in the plan. A host written only in the plan is not contacted until the plan is approved.
2. Write the exact commands in order. If the user named a workflow, set `workflow` to that short name (`change`, `rolling-restart`, `deploy`). The name does not add steps. `onFailure` is `continue` unless the user wants the rest of the plan to stop after the first failure.
3. Call `ssh_plan`. Read the risk and repeat the host list and the commands back to the user, unchanged.
4. Wait for an explicit yes that covers this exact plan. That includes multi-host plans. Do not call `ssh_apply` before that yes. Do not approve it yourself.
5. Call `ssh_apply` with `decision` `approve` or `deny`. Do not pass a rewritten `commands` or `hosts` list. If the user changes either, call `ssh_plan` again and wait for a new yes.
6. Report success or failure per host. A failed step does not continue on that host. With `onFailure: stop`, later hosts do not run.
7. If the user wants the trail, call `ssh_audit_log` with the `planId`.

## Safety rules

- Never run a mutating or destructive command, on one host or many, without the approval step.
- Never approve a command or a plan yourself. The human approves it.
- Never skip or weaken host-key checks.
- Never exfiltrate secrets. Do not `cat` private keys, `.env` files, `/etc/shadow`, cloud credentials, or kube configs. If output contains a secret, do not repeat it in chat. The server redacts common secrets, and that redaction is not a reason to go looking for them.
- Do not put passwords, tokens, or private keys on the command line. The server refuses those commands and does not store them.
- Do not pipe a download into a shell (`curl | bash`, `wget | sh`).
- Do not use interactive programs (`vim`, `top` without `-b`, `ping` without `-c`). Ask for a non-interactive form.
- Do not widen a one-host diagnosis into a multi-host change unless the user asked for that change.
- If approval is denied or expires, stop. Ask what to do next. Do not retry the command under a different spelling to slip past the classifier.
- The classifier is a heuristic. Unknown commands need approval. A read-only label is not a promise that the remote program is harmless.

## How to talk about results

Lead with the diagnosis or the per-host outcome, then the evidence (command, exit code, the relevant lines). For a change, quote the plan before you ask for approval. When a command or plan needs approval, name the risk: read-only, mutate, or destructive.
