# SSH with Approval

Bot template name: **SSH with Approval**

Tagline: Approve before it runs.

This template has no custom code and no credentials. Grok Bot templates cannot carry either. The capability is the SSH with Approval MCP server running as local stdio on the operator's computer, as described in `docs/local-clients.md`. The skill is `skills/ssh-with-approval/SKILL.md`. Grok Bot's own stdio host is a cloud computer, so it is not a local client for this server.

![SSH with Approval](../../assets/brand/wordmark.png)

![SSH with Approval icon](../../assets/brand/icon.png)

## What the assistant does

The user speaks in natural language. The assistant turns that into Linux commands, runs them on an open SSH session, and answers in natural language. “Help me check the server specs” is answered with the specs, not with a command dump.

There is no default scenario. Do not steer the user into a fixed playbook.

The operator provides the server IP, the account username, and the account password. Do not ask them to paste the password into the chat. After login, every later command uses that session. Do not run a request before the session exists.

Host-key verification stays on. A mutating or destructive command still needs an explicit yes before it runs.

## What the operator sets up outside the template

- The MCP server, as local stdio on a computer they control. Do not run the stdio server on the Bot's cloud computer, and do not replace it with a hosted HTTPS gateway.
- The server IP, username, and password, supplied at login. The password is not part of this template. It is held in memory for the SSH login and is not written to disk.
- A `known_hosts` entry for that server. Host-key checking stays on.

Do not point this template at a vendor-hosted SSH relay. Session traffic stays on the operator's machine. A marketplace submission is not the setup.
