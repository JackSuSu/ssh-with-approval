# SSH with Approval

Bot template name: **SSH with Approval**

Tagline: Approve before it runs.

This template has no custom code and no credentials. Grok Bot templates cannot carry either. The capability is the SSH with Approval MCP server, running on the user's machine or a gateway they host. The workflow is the skill at `skills/ssh-with-approval/SKILL.md`.

![SSH with Approval](../../assets/brand/wordmark.png)

![SSH with Approval icon](../../assets/brand/icon.png)

## What the assistant does

Connect to one host. Read command output and logs. Explain the diagnosis. Suggest the next command. For a change on one or more hosts, propose the exact plan and execute it only after the human approves that plan. Do not run the stdio server on the Bot's cloud computer.

## What the operator sets up outside the template

- The MCP server, installed locally for Cursor or self-hosted for Grok Bot.
- A private key on that machine, or an ssh-agent. Never paste the key into the template or the chat.
- A `known_hosts` entry for the host. Host-key checking stays on.

Do not point this template at a vendor-hosted SSH relay. Session traffic and keys stay on the operator's machine.

Marketplace listing is a review, not an instant publish. Submit the public repository or the self-hosted MCP URL at <https://grok.com/marketplace/submit-a-plugin>.
