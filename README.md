![SSH with Approval](assets/brand/wordmark.png)

# SSH with Approval

Official website: [https://ssh.aqhub.cloud/](https://ssh.aqhub.cloud/)

SSH with Approval lets an assistant answer a person who is talking normally. The person says what they want. The assistant turns that into Linux commands, runs them on an open SSH session, and replies in plain language. “Help me check the server specs” comes back as “4 cores, 16GB memory, 128GB disk,” not a dump of commands.

![Example: asking in plain language for a server's hardware specs, and the plain-language answer](assets/examples/hardware-check-en.png)

There is no built-in scenario. The person may ask for anything in the chat.

The tagline on the mark is **Approve before it runs**.

The chat you already use is the interface. This is not a terminal GUI and not a cloud relay. The product path is a Node MCP server on your computer, speaking stdio to that client. The SSH session stays in that process. Login is the server IP, the account username, and the account password. The password is held in memory for that login. It is not written to the audit log, to tool results, or to disk.

[Use it from a local AI client](#use-it-from-a-local-ai-client)

<table>
  <tr>
    <td align="center"><a href="#grok-build"><img src="assets/clients/grok-build.svg" alt="Grok Build" width="32" height="32"><br>Grok Build</a></td>
    <td align="center"><a href="#claude-desktop"><img src="assets/clients/claude.png" alt="Claude Desktop" width="32" height="32"><br>Claude Desktop</a></td>
    <td align="center"><a href="#codex-cli"><img src="assets/clients/codex.svg" alt="Codex CLI" width="32" height="32"><br>Codex CLI</a></td>
    <td align="center"><a href="#codex-ide-extension"><img src="assets/clients/codex.svg" alt="Codex IDE extension" width="32" height="32"><br>Codex IDE extension</a></td>
    <td align="center"><a href="#豆包工作"><img src="assets/clients/doubao-work.png" alt="豆包工作" width="32" height="32"><br>豆包工作</a></td>
  </tr>
  <tr>
    <td align="center"><a href="#千问办公"><img src="assets/clients/qwen-work.png" alt="千问办公" width="32" height="32"><br>千问办公</a></td>
    <td align="center"><a href="#deepseek-harness"><img src="assets/clients/deepseek-harness.svg" alt="DeepSeek Harness" width="32" height="32"><br>DeepSeek Harness</a></td>
    <td align="center"><a href="#kimi-code"><img src="assets/clients/kimi.png" alt="Kimi Code" width="32" height="32"><br>Kimi Code</a></td>
    <td align="center"><a href="#minimax-code"><img src="assets/clients/minimax-code.png" alt="MiniMax Code" width="32" height="32"><br>MiniMax Code</a></td>
    <td align="center"><a href="#google-antigravity"><img src="assets/clients/antigravity.png" alt="Google Antigravity" width="32" height="32"><br>Google Antigravity</a></td>
  </tr>
  <tr>
    <td align="center"><a href="#vs-code-with-github-copilot"><img src="assets/clients/vscode-copilot.png" alt="VS Code with GitHub Copilot" width="32" height="32"><br>VS Code with GitHub Copilot</a></td>
    <td align="center"><a href="#claude-code"><img src="assets/clients/claude.png" alt="Claude Code" width="32" height="32"><br>Claude Code</a></td>
    <td align="center"><a href="#gemini-cli"><img src="assets/clients/gemini.png" alt="Gemini CLI" width="32" height="32"><br>Gemini CLI</a></td>
    <td align="center"><a href="#trae"><img src="assets/clients/trae.png" alt="TRAE" width="32" height="32"><br>TRAE</a></td>
    <td align="center"><a href="#workbuddy"><img src="assets/clients/workbuddy.svg" alt="WorkBuddy" width="32" height="32"><br>WorkBuddy</a></td>
  </tr>
</table>

Support matrix and config reference: [docs/local-clients.md](docs/local-clients.md)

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

## Use it from a local AI client

Obtain this checkout first. The install steps below work in this checkout.

```bash
git clone https://github.com/JackSuSu/ssh-with-approval.git
```

Each subsection below is one client: install, configure, then use. The support matrix, the sources, and the same configs are in [docs/local-clients.md](docs/local-clients.md). This package is being prepared for npm publish. Until that publish succeeds, install from a GitHub clone with `git clone`, `npm install`, `npm test`, and `npm run build`, then start `node` with the absolute path to `dist/index.js` from this checkout. `npx -y ssh-with-approval` is the shape after that publish succeeds, and it does not work against the public npm registry today.

Replace `/absolute/path/to/dist/index.js` with the real path. Do not put an account password in any config file. Leave the client's approval prompt on for `ssh_approve` and `ssh_apply`. A client that auto-runs those two tools lets the model approve its own command.

The same login and approval loop applies in every supported client:

1. Ask in plain language, for example “help me check the server specs.”
2. The assistant calls `ssh_connect` with the server IP, the username, and the password. Give the password only as that secret argument, or through the password form when the client shows one. Do not paste the password into the chat.
3. Read-only commands run. A mutating or destructive command stops. If the client supports form elicitation, `ssh_exec` shows an approval card. Otherwise it returns `approval_required` and an id. Say yes to that exact command, then `ssh_approve` runs it once. `ssh_plan` and `ssh_apply` are the same gate for a stored sequence.
4. The reply is the answer in plain language. The commands are evidence, not the lead.

### Grok Build

Source: <https://cursor.com/docs/context/mcp>. Hosted Cloud Agents do not read `~/.cursor/mcp.json`.

#### Install

1. Install Node.js 20 or newer on this computer.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so Grok Build must start `node` with the absolute path to `dist/index.js`.
3. Install Grok Build. A local stdio test in Grok Build already passed for this server.
4. Optional: copy `skills/ssh-with-approval` to `~/.cursor/skills/ssh-with-approval`.

#### Configure

1. Edit `~/.cursor/mcp.json` for every project, or `.cursor/mcp.json` in one project. `type` is required.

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

2. Reload MCP from Customize. The Terminal UI also reads `.cursor/mcp.json`.
3. Grok Build asks before an MCP tool runs. Leave that prompt on for `ssh_approve` and `ssh_apply`.
4. This repository is also a Grok Build plugin. `.cursor-plugin/plugin.json` points at the skill, and `mcp.json` starts `node ${CURSOR_PLUGIN_ROOT}/dist/index.js`. `dist/` is committed with the server. The square logo is `assets/brand/icon.png`.

#### Use

1. Open a local chat in the Agents Window on this computer. Hosted Cloud Agents do not use the user file above.
2. In Customize, confirm `ssh-with-approval` is listed. The docs call the chat list Available Tools.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. When a command needs approval, leave the tool prompt on and confirm `ssh_approve` or `ssh_apply` yourself.

### Claude Desktop

Sources: <https://modelcontextprotocol.io/docs/develop/connect-local-servers> and <https://modelcontextprotocol.io/docs/2025-11-25/develop/connect-local-servers>. The current page lists Linux. The dated page lists macOS and Windows.

#### Install

1. Install Node.js 20 or newer. The current guide also says to install Claude Desktop and to check for updates from the Claude menu.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so Claude Desktop must start `node` with the absolute path to `dist/index.js`.

#### Configure

1. Open the Claude menu, choose Settings, open Developer, and click Edit Config.
2. Save this entry in the file that button opens.

| System | File |
| --- | --- |
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |
| Linux | `~/.config/Claude/claude_desktop_config.json` |

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"]
    }
  }
}
```

3. Quit Claude Desktop completely and start it again. Closing the window is not enough.
4. The current guide says Claude asks for approval before a tool action. Keep that prompt for `ssh_approve` and `ssh_apply`.

#### Use

1. Open a chat on this computer.
2. Use the connector control the guide describes: the “Add files, connectors, and more” indicator, then Connectors, then Manage connectors, and select `ssh-with-approval` to see its tools.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. Approve the tool action when a command needs `ssh_approve` or `ssh_apply`.

### Codex CLI

Source: <https://learn.chatgpt.com/docs/extend/mcp>.

#### Install

1. Install Node.js 20 or newer, and install Codex CLI.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so Codex must start `node` with the absolute path to `dist/index.js`.

#### Configure

1. Edit `~/.codex/config.toml`, or `.codex/config.toml` in a trusted project. Leave `environment_id` unset so the process stays local.

```toml
[mcp_servers.ssh-with-approval]
command = "node"
args = ["/absolute/path/to/dist/index.js"]
default_tools_approval_mode = "prompt"

[mcp_servers.ssh-with-approval.tools.ssh_approve]
approval_mode = "approve"

[mcp_servers.ssh-with-approval.tools.ssh_apply]
approval_mode = "approve"
```

2. `prompt` asks before tools from this server. `approve` on `ssh_approve` and `ssh_apply` keeps a human prompt on the two tools that run a stored command.
3. Optional registration, which does not set those approval fields. Add the approval tables in `config.toml` after it runs.

```bash
codex mcp add ssh-with-approval -- node /absolute/path/to/dist/index.js
```

#### Use

1. Start `codex` on this computer. In the terminal UI, `/mcp` lists active servers. `codex mcp list` lists configured servers.
2. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
3. When a command needs approval, confirm the prompt for `ssh_approve` or `ssh_apply`. Do not set those tools to `auto`.

### Codex IDE extension

Source: <https://learn.chatgpt.com/docs/extend/mcp>. It shares `~/.codex/config.toml` with Codex CLI.

#### Install

1. Install Node.js 20 or newer, and install the Codex IDE extension.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish. Use the same `node` path as Codex CLI.

#### Configure

1. Use the same `config.toml` as Codex CLI, including `approval_mode = "approve"` for `ssh_approve` and `ssh_apply`.
2. Or use the documented form: open the gear menu, select MCP servers, select Add server, choose STDIO, enter the name and the command `node /absolute/path/to/dist/index.js`, Save, then Restart extension.
3. The page describes that form as a name plus a command or a URL. The approval fields live in `config.toml`, not in a separate form field the page names. After the form, confirm those approval tables are still in the file.

#### Use

1. Open a Codex chat in the IDE on this computer.
2. The MCP server list shows which servers are enabled. Select Restart extension after a config change.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. Confirm `ssh_approve` or `ssh_apply` when the approval prompt appears.

### 豆包工作

Source: <https://www.doubao.com/work/docs/zh-cn/articles/705018132598-plugins>. The page does not publish a config-file path.

#### Install

1. Install Node.js 20 or newer, and install the 豆包工作 client.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish. The form starts `node` with the absolute path to `dist/index.js`.

#### Configure

1. Open 插件·技能·伙伴, then 插件, then + 添加.
2. Choose 新建自定义连接器.
3. Set 服务器名称 to `ssh-with-approval`, 传输类型 to STDIO, 运行命令 to `node`, and 参数 to `/absolute/path/to/dist/index.js`. Leave 环境变量 empty.
4. Save. STDIO is the local program. HTTP is the cloud program. Use the local computer. 云电脑 is not this server.
5. The page does not name a control that auto-runs `ssh_approve` or `ssh_apply`. Do not add one. A person still has to say yes before those tools run.

#### Use

1. Open 新工作任务.
2. Select the connector with `/` or `@`, or from 插件 in the composer. A separate tool-inventory screen is not specified on the page.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. When the result is `approval_required`, confirm that exact command before `ssh_approve` or `ssh_apply`.

### 千问办公

Source: <https://qwenwork.cn/docs/features/connectors>. This is the 千问办公 desktop client, not the ordinary 千问 desktop.

#### Install

1. Install Node.js. The page names Node.js as a local runtime for STDIO. This server needs Node.js 20 or newer.
2. Install the 千问办公 desktop client.
3. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so start `node` with the absolute path to `dist/index.js` from this checkout.

#### Configure

1. Open 左侧导航的「扩展」, then 「连接器」, then + 添加, then 手动填写配置.
2. Set the server type to STDIO. Set 服务器名称 to `ssh-with-approval`. Set 命令 to the single string `node /absolute/path/to/dist/index.js`. Leave 环境变量 empty.
3. The published JSON sample is Streamable HTTP. A stdio JSON import is unverified. Use the manual form.
4. The page does not name an auto-run switch for `ssh_approve` or `ssh_apply`. Do not turn tool calls into an unattended run.

#### Use

1. Start a new conversation. The page says a connector change applies to a new task, not the old one.
2. On 连接器, open 已安装, and expand the custom server to see its tool list.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. When the result is `approval_required`, confirm that exact command before `ssh_approve` or `ssh_apply`.

### DeepSeek Harness

The product page <https://www.deepseek.com/harness/> does not print an MCP config. The row below is from the Harness repository docs linked in [docs/local-clients.md](docs/local-clients.md).

#### Install

1. Install Node.js 20 or newer, and install DeepSeek Harness.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish. The patch starts `node` with the absolute path to `dist/index.js`.

#### Configure

1. Merge one `insert` into the desktop profile patch. Do not replace a file that already has other rows. With the default home the file is `~/.dsh/profiles/desktop/cordis.patch.yml`. If `DSH_HOME` is set, use `$DSH_HOME/profiles/desktop/cordis.patch.yml`.
2. Paste this row. `serverName` must match `[A-Za-z0-9_-]{1,32}`.

```yaml
- insert:
    - id: mcp-ssh-with-approval
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: ssh-with-approval
        transport: stdio
        command: node
        args: ['/absolute/path/to/dist/index.js']
        env: {}
        cwd: !!js process.cwd()
```

3. Settings can also hold servers. The click path is not copied here. The patch is the documented row.
4. Human-input elicitation is unsupported, so there is no in-tool approval card to leave on. Do not add a rule that lets the model call `ssh_approve` or `ssh_apply` by itself.

#### Use

1. Start the desktop profile. After startup, tools are named `mcp__ssh-with-approval__<tool>`.
2. A documented Settings screen for this row is not established. Confirm the tools by those names.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat. Do not write a key passphrase into the patch. Ambient variables whose names look like credentials are stripped.
4. `ssh_exec` returns `approval_required` for a mutating or destructive command. A person confirms that exact command before `ssh_approve` or `ssh_apply` runs.

### Kimi Code

Sources: <https://www.kimi.com/code/docs/kimi-code-desktop/settings-and-extensions.html> and <https://www.kimi.com/code/docs/kimi-code-cli/customization/mcp.html>.

#### Install

1. Install Node.js 20 or newer, and install Kimi Code desktop. It uses the same MCP file as the CLI.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so start `node` with the absolute path to `dist/index.js` from this checkout.

#### Configure

1. Edit `~/.kimi-code/mcp.json` for every project, or `$KIMI_CODE_HOME/mcp.json` when that variable is set. For one repository, edit `.kimi-code/mcp.json` at the repository root. An entry with `command` is stdio. Leave `environment_id` unset.

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"]
    }
  }
}
```

2. Saving applies to sessions created after the save.
3. Stay out of YOLO mode. YOLO mode auto-approves MCP tools. Do not add an allow rule for `mcp__ssh-with-approval__ssh_approve` or `mcp__ssh-with-approval__ssh_apply`. Calls that miss a permission rule ask for approval.

#### Use

1. Create a new session. An already open session does not pick up the new file.
2. Run `/mcp` to check the connection. Tools are named `mcp__ssh-with-approval__<tool>`.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. Approve the prompt for `ssh_approve` or `ssh_apply`. Do not choose a session-wide allow for those two tools.

### MiniMax Code

Source: <https://code.minimax.io/docs/code/agents/mcp>.

#### Install

1. Install Node.js 20 or newer, and install MiniMax Code.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so start `node` with the absolute path to `dist/index.js` from this checkout.

#### Configure

1. Open plugin management, then MCP Servers. Use the form or JSON mode. The documented example file is `~/.minimax/mcp.json`.

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"],
      "enabled": true,
      "description": "SSH with Approval on this computer"
    }
  }
}
```

2. `http`, `streamable-http`, and `sse` are other transports. Do not use them for this server.
3. The page says tools that modify external state need a confirmation. Keep that confirmation on `ssh_approve` and `ssh_apply`.

#### Use

1. Open a task in MiniMax Code on this computer with the server enabled.
2. With MiniMax Code running, `mcode mcp list --human` lists servers and `mcode mcp tools ssh-with-approval` lists tools.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. Confirm before `ssh_approve` or `ssh_apply` changes the remote machine.

### Google Antigravity

Source: <https://antigravity.google/docs/mcp/>. This section is the App, the IDE, and the CLI. Remote Agents are not included.

#### Install

1. Install Node.js 20 or newer, and install the Antigravity App, IDE, or CLI you will use.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish. `command` is `node` and the script path is in `args`.

#### Configure

1. Put the same JSON in `~/.gemini/config/mcp_config.json` for every project, or in `.agents/mcp_config.json` for one workspace.

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"]
    }
  }
}
```

2. App: Customizations, Installed, MCP Servers. Copy Config File Path shows the file the App is using. The configuration-structure section says the App uses this same `mcp_config.json`.
3. IDE: … on the agent side panel, MCP Servers, Manage MCP Servers, View raw config.
4. CLI: `agy mcp add ssh-with-approval -- node /absolute/path/to/dist/index.js` writes the global file. `/mcp` reloads it. Edit a workspace file by hand.
5. Unconfigured MCP tools run in Ask mode. Do not add an allow rule for `mcp(ssh-with-approval/ssh_approve)`, `mcp(ssh-with-approval/ssh_apply)`, `mcp(ssh-with-approval/*)`, or `mcp(*)`.

#### Use

1. Open a local App, IDE, or CLI session on this computer.
2. In the App, the server is under Customizations, Installed, MCP Servers. In the CLI, `/mcp` or `agy mcp list` shows it. In the IDE, the tools are available after the server is in `mcp_config.json`.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. Ask mode waits for approval. Confirm `ssh_approve` or `ssh_apply` yourself.

### VS Code with GitHub Copilot

Source: <https://code.visualstudio.com/docs/agents/reference/mcp-configuration>.

#### Install

1. Install Node.js 20 or newer, VS Code, and GitHub Copilot.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so start `node` with the absolute path to `dist/index.js` from this checkout.

#### Configure

1. For every workspace, edit `$COPILOT_HOME/mcp-config.json`, or `~/.copilot/mcp-config.json` when `COPILOT_HOME` is unset. For one workspace, `.mcp.json` at the workspace root is the documented file. Offering that destination in MCP: Add Server is experimental and follows `chat.mcp.workspaceRootConfig.enabled`. An existing `.mcp.json` stays available when the setting is off.
2. Do not use `.vscode/mcp.json` or a profile `mcp.json` for a new setup. Those belong to the deprecated Local harness and use a top-level `servers` object. The Copilot harness does not read them directly.

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"],
      "tools": ["*"]
    }
  }
}
```

3. Guided setup: select the Copilot harness in a chat, run Chat: Open Customizations, select MCP Servers, Add Server, and choose Global > Copilot Global.
4. `"tools": ["*"]` makes the tools available and does not bypass tool approvals. Leave the approval prompt on for `ssh_approve` and `ssh_apply`. In a remote or Dev Container session, configure the file on the machine where the harness runs.

#### Use

1. Open a Copilot chat on this computer in the Copilot harness.
2. The page says to verify a tool call after adding the server. Adding the file alone does not prove the session can use it.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. Approve `ssh_approve` or `ssh_apply` when the tool approval appears.

### Claude Code

Source: <https://code.claude.com/docs/en/mcp-quickstart>.

#### Install

1. Install Node.js 20 or newer, and install Claude Code.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so start `node` with the absolute path to `dist/index.js` from this checkout.

#### Configure

1. For every project, merge a `mcpServers` entry into `~/.claude.json`. Do not replace that file. On Windows the path is `%USERPROFILE%\.claude.json`. If `CLAUDE_CONFIG_DIR` is set, the file is inside that directory. Claude Code does not read `~/.claude/.mcp.json` or `~/.claude/mcp.json`.
2. For one project, create or edit `.mcp.json` at the project root.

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

3. Or run `claude mcp add --scope user ssh-with-approval -- node /absolute/path/to/dist/index.js`. Everything after `--` is the server command.
4. Start a new session after editing `.mcp.json`. If Claude Code asks you to approve the server, that prompt only connects the process. Do not add a permission rule that auto-allows `ssh_approve` or `ssh_apply`.

#### Use

1. Start a new Claude Code session on this computer. A cloud session that uses claude.ai connectors instead of this file is not this local process.
2. Run `/mcp`, or `claude mcp list` from a shell, and confirm the server is connected.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. When a command needs approval, confirm `ssh_approve` or `ssh_apply` in the permission prompt.

### Gemini CLI

Sources: <https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md> and <https://google-gemini.github.io/gemini-cli/docs/get-started/configuration.html>.

#### Install

1. Install Node.js 20 or newer, and install Gemini CLI.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so start `node` with the absolute path to `dist/index.js` from this checkout.

#### Configure

1. Merge this object into `~/.gemini/settings.json` for every project, or `.gemini/settings.json` in one project. Do not replace other settings in the file. The default transport is stdio.

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"]
    }
  }
}
```

2. Or run `gemini mcp add -s user ssh-with-approval node /absolute/path/to/dist/index.js`. The default scope of `gemini mcp add` is `project`.
3. Do not pass `--trust` and do not set `"trust": true`. That bypasses every tool-call confirmation. Leave `ssh_approve` and `ssh_apply` on the normal confirmation. Do not write a passphrase into `settings.json`. Ambient variables whose names look like passwords or keys are stripped.

#### Use

1. Start Gemini CLI on this computer from the project whose settings you edited, or from any project if you used `-s user`.
2. Run `/mcp` to see the server.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. Confirm the tool prompt before `ssh_approve` or `ssh_apply` runs.

### TRAE

Sources: <https://docs.trae.ai/ide/add-mcp-servers> and <https://docs.trae.ai/ide/model-context-protocol>.

#### Install

1. Install Node.js 20 or newer. The page expects NPX or a local executable for a local server.
2. Install TRAE.
3. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so start `node` with the absolute path to `dist/index.js` from this checkout.

#### Configure

1. In the IDE or Agent window, open Settings, then MCP. In the Agent window, set the runtime environment to Local. Local servers are for local and worktree tasks. Cloud is not this server.
2. Choose Add, then Create Manually, and paste the JSON. `command` must not contain spaces, so `node` stays in `command` and the script path stays in `args`. Leave `env` empty.

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"]
    }
  }
}
```

3. Click Confirm. Raw Config opens the mcp.json file inside TRAE. That page does not publish the global file's absolute path.
4. For one project, turn on Enable Project MCP under Settings, then MCP, and write the same JSON to `.trae/mcp.json` at the project root.
5. The page does not name an auto-approve control for `ssh_approve` or `ssh_apply`. Do not add one.

#### Use

1. Use a local or worktree task. A cloud task does not use this Local server.
2. The server appears in the MCP server list after Confirm. A separate tool-inventory control is not specified.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. When the result is `approval_required`, confirm that exact command before `ssh_approve` or `ssh_apply`.

### WorkBuddy

Source: <https://www.workbuddy.ai/docs/enterprise/222639541654876160>.

#### Install

1. Install Node.js 20 or newer, and install WorkBuddy.
2. In this checkout run `npm install`, `npm test`, and `npm run build`. The package is being prepared for npm publish, so start `node` with the absolute path to `dist/index.js` from this checkout.

#### Configure

1. Create `~/.codebuddy/.mcp.json` when no user MCP file exists yet. If `~/.codebuddy/mcp.json` or `~/.codebuddy.json` already exists, that scope reads the first file that exists. The recommended project file is `.mcp.json` at the project root.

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

2. Do not add `mcp__ssh-with-approval`, `mcp__ssh-with-approval__ssh_approve`, or `mcp__ssh-with-approval__ssh_apply` to `permissions.allow`. An allow rule runs a tool without a manual approval.
3. A project-scoped server asks for approval the first time it connects. That prompt is only for the connection.

#### Use

1. Open a WorkBuddy session on this computer.
2. `/mcp` shows the server configuration and diagnostics. Tool names are `mcp__ssh-with-approval__<tool>`.
3. Ask in plain language and connect with `ssh_connect`. Do not paste the password into the chat.
4. Confirm `ssh_approve` or `ssh_apply` when the permission prompt appears. The first-connection approval is not that yes.

### Surfaces that are not a supported setup

ChatGPT desktop is conditional, not supported. <https://learn.chatgpt.com/docs/extend/mcp> documents STDIO in the desktop app and the shared Codex file. Community reports since August 2026 say ordinary Chat sessions cannot use local MCP tools, and that report is still open. Use Codex CLI or the Codex IDE extension for that file. Do not treat a ChatGPT desktop Chat session as a working local client. ChatGPT on the web reads plugins, not `~/.codex/config.toml`.

Gemini Code Assist IDE is unverified for the config file. The agent-mode page says MCP servers can be configured. The Code Assist pages checked for this repository do not publish the file path or the stdio fields. The Gemini CLI steps above are not the Code Assist IDE file.

Antigravity Remote Agents at `antigravity.google.com` are unverified. The MCP page does not say they launch Node on your computer. Do not point this server at that surface.

Grok Bot is out of path. Its stdio process runs on the Bot's cloud computer. Do not paste the password into a Grok Bot chat, and do not use a hosted HTTPS gateway as the connection. `templates/grok-bot/README.md` does not start the server.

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

It will not disable host-key checking, write the account password to disk or to the audit log, store a secret you put on the command line, or forward the SSH session to a vendor. It does not ship a web dashboard, a hosted gateway, or an automatic rollback. Client setup is the per-client steps in this file. `docs/local-clients.md` is the matching config reference. The skill is plain Agent Skills markdown.
