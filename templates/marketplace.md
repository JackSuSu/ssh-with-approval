# Marketplace listing

Product name: SSH with Approval

Tagline: Approve before it runs.

Use the official artwork in `assets/brand/`. Do not redraw the mark.

| Asset | File | Use |
| --- | --- | --- |
| App / plugin logo | `assets/brand/icon.png` | 1024 master. Corners are transparent. Same file as `icon-1024.png`. |
| Wordmark | `assets/brand/wordmark.png` | Horizontal logo with the product name and the tagline. |
| Cover | `assets/brand/cover.png` | Marketplace cover. Full-bleed, unchanged. |
| Icon sizes | `assets/brand/icon-1024.png`, `icon-512.png`, `icon-256.png`, `icon-128.png`, `icon-64.png`, `icon-32.png` | Same mark, transparent corners. |

The mark is a dark navy plate, a teal terminal window with a `>_` prompt, and a teal circle with a white check. The check means a human approved the command.

## Listing copy

SSH with Approval lets an assistant connect to one host over SSH, read the output, and stop before a mutating or destructive command runs. The human approves that command. Keys and session traffic stay on your machine.

## Submit

<https://grok.com/marketplace/submit-a-plugin> accepts an MCP server URL or a public GitHub repository. Choose Grok Bot, Cursor, or both. Every submission is reviewed before it is listed. Listing is not instant.

For Grok Bot, submit the HTTPS URL of a gateway you host, or the public repository plus the instruction that operators run the server themselves. Do not submit a setup that places private keys on the Bot's cloud computer.

Suggested test note for reviewers: build with `npm install && npm test && npm run build`. Connect the stdio server in Cursor. Run `ssh_exec` with `rm -rf /tmp/ssh-with-approval-test` and confirm the command does not run until `ssh_approve`. No test credentials are required for that check. A live host needs a key the reviewer already trusts and a `known_hosts` entry.
