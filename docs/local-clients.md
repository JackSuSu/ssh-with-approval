# Local clients

SSH with Approval runs as a Node MCP server on the operator's computer. The client starts that process and speaks MCP over stdio. Login stays on `ssh_connect`: server IP, username, and password. The password is held in memory for that login. It does not go in a client config, an example, the audit log, or a tool result.

Build before you point a client at the files in this checkout:

```bash
npm install
npm test
npm run build
```

`node dist/index.js` is the server. The package name is `ssh-with-approval`, and `package.json` exposes that name as a bin. This package is not published to npm. Use the `node` command and an absolute path to `dist/index.js` from this checkout. The `npx -y ssh-with-approval` blocks later in this page are the same server after a future publish. They do not work against the public npm registry today.

Host-key checking stays on. Leave the client's approval prompt on for `ssh_approve` and `ssh_apply`. A client that auto-runs those two tools lets the model approve its own command.

The skill text is `skills/ssh-with-approval/SKILL.md`. Grok Build loads a copy at `~/.cursor/skills/ssh-with-approval`. Other clients on this page document their own skill folders separately from MCP; this page does not invent those folders.

## Support matrix

Checked against each client's public documentation on 2026-12-10. "Supported" means this repository now has a copy-paste local stdio setup that matches that documentation. "Unverified" means the public page does not establish the claim, so this repository does not tell you to use that surface.

| Client | Status | What the public docs establish |
| --- | --- | --- |
| Grok Build (Cursor editor) | Supported | `~/.cursor/mcp.json` or `.cursor/mcp.json`. stdio `command` / `args`. Approval prompts are on by default. |
| Claude Desktop | Supported | `claude_desktop_config.json` with `command` and `args`. `npx` and a local program are the documented shape. |
| ChatGPT desktop | Supported for the STDIO settings and the shared Codex file. Ordinary chat is unverified | Settings, MCP servers, STDIO. Same `~/.codex/config.toml` as Codex. |
| Codex CLI | Supported | `~/.codex/config.toml` `[mcp_servers]` and `codex mcp add`. |
| Codex IDE extension | Supported | Same file and the same STDIO fields as the desktop app. |
| 豆包工作 | Supported | Custom connector, transport STDIO, separate command and arguments fields. |
| 千问办公 desktop | Supported for the manual STDIO form. A stdio JSON import is unverified | Manual form, one command string. The published JSON sample is Streamable HTTP. |
| DeepSeek Harness | Supported for a local stdio row on the desktop profile. The marketing page does not print the config | Cordis `insert` row, `transport: stdio`, `command`, `args`. |
| Kimi Code desktop | Supported | `~/.kimi-code/mcp.json` or `.kimi-code/mcp.json`. `command` means stdio. |
| MiniMax Code desktop | Supported | `mcp.json`, including the documented example `~/.minimax/mcp.json`. `type: stdio`. |
| Google Antigravity App, IDE, and CLI | Supported | `~/.gemini/config/mcp_config.json` or `.agents/mcp_config.json`. `command` starts a local stdio process. `agy mcp add` writes the global file. |
| Antigravity Remote Agents (`antigravity.google.com`) | Unverified | The MCP page discusses them for remote OAuth. It does not say they launch Node on the operator's computer. |
| Grok Bot | Out of path | A stdio server there runs on the Bot's cloud computer. That is not this product. |

## Grok Build

Source: <https://cursor.com/docs/context/mcp> (Grok Build, Agents Window). The same page says the Terminal UI also reads `.cursor/mcp.json`. Hosted Cloud Agents do not read `~/.cursor/mcp.json`.

`type` is required for a stdio server. `command` is `node` or `npx`. Put the absolute path in `args`.

User-level file `~/.cursor/mcp.json`, or `.cursor/mcp.json` in one project:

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

After a publish, the same file can use the package bin:

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "ssh-with-approval"]
    }
  }
}
```

Grok Build asks before an MCP tool runs. Leave that prompt on for `ssh_approve` and `ssh_apply`. Reload MCP from Customize.

This repository is also a Grok Build plugin. `.cursor-plugin/plugin.json` points at the skill, and the repository `mcp.json` starts `node ${CURSOR_PLUGIN_ROOT}/dist/index.js`. `dist/` is the output of `npm run build` and is committed with the server.

A local test of this stdio server in Grok Build already passed before this page was written.

## Claude Desktop

Sources: <https://modelcontextprotocol.io/docs/develop/connect-local-servers> and the dated page <https://modelcontextprotocol.io/docs/2025-11-25/develop/connect-local-servers>. Both use `mcpServers`, `command`, and `args`. The current page lists Linux. The dated page lists macOS and Windows.

Open the Claude menu, choose Settings, open Developer, and click Edit Config. Quit Claude Desktop completely and start it again after saving.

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

After a publish:

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "command": "npx",
      "args": ["-y", "ssh-with-approval"]
    }
  }
}
```

The current guide says Claude asks for approval before a tool action. Keep that prompt. Do not put a password in this file. On Windows, if the log shows `ENOENT` for `npx`, the same guide says npm has to be on the PATH Claude Desktop actually uses.

## ChatGPT desktop, Codex CLI, and the Codex IDE extension

Source: <https://learn.chatgpt.com/docs/extend/mcp>.

The ChatGPT desktop app, Codex CLI, and the Codex IDE extension share one Codex configuration. The default file is `~/.codex/config.toml`. A trusted project can use `.codex/config.toml`.

Desktop: Settings, MCP servers, Add server, STDIO, then the command, Save, Restart. The IDE extension uses the gear menu, MCP servers, Add server, STDIO, Save, Restart extension. The page describes that form as a name plus a command or a URL. The copy-paste below is the `config.toml` shape from the same page, which is where `args` and per-tool approval are defined.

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

After a publish, `command` is `npx` and `args` is `["-y", "ssh-with-approval"]`. The approval tables stay.

The CLI can register the process with the documented `codex mcp add` form. The `--` is part of that form. This command does not set the approval fields; add those in `config.toml` after it runs.

```bash
codex mcp add ssh-with-approval -- node /absolute/path/to/dist/index.js
```

`default_tools_approval_mode` accepts `auto`, `prompt`, `writes`, and `approve`. `prompt` asks before tools from this server. `approve` on `ssh_approve` and `ssh_apply` keeps a human prompt on the two tools that actually run a stored command.

ChatGPT on the web reads plugins, not this local file. Some people report that local tools appear only in Work or Codex chats and not in ordinary chat. That report is unverified. The desktop page documents STDIO for the desktop app and does not confirm that limit.

`environment_id` defaults to `local`. Leave it unset so the Node process stays on this computer.

## 豆包工作

Source: <https://www.doubao.com/work/docs/zh-cn/articles/705018132598-plugins>.

The page does not publish a config-file path. The documented setup is the custom-connector form.

1. Open 插件·技能·伙伴, then 插件, then + 添加.
2. Choose 新建自定义连接器.
3. Set 传输类型 to STDIO. The page says STDIO connects a program running on the local computer, and HTTP connects a cloud program.
4. Save.

The same article describes 本地电脑 as work that stays on that computer, and 云电脑 as the cloud computer. Use STDIO on the local computer. 云电脑 is not this server.

Local build. 服务器名称 `ssh-with-approval`, 运行命令 `node`, 参数 `/absolute/path/to/dist/index.js`.

After a publish, 运行命令 is `npx` and 参数 is `-y ssh-with-approval`, matching the page's Notion example (`npx` plus `-y @notionhq/notion-mcp-server` in the arguments field).

Leave 环境变量 empty. The account password is collected later by `ssh_connect`, not stored on the connector.

## 千问办公

Source: <https://qwenwork.cn/docs/features/connectors>. This is the 千问办公 desktop client. It is a different product from the ordinary 千问 desktop.

Open 左侧导航的「扩展」, then 「连接器」, then + 添加, then 手动填写配置. Set the server type to STDIO. The page says a STDIO server is a local process and needs the local runtime, with Node.js given as an example.

| Form field | Local build | After a publish |
| --- | --- | --- |
| 服务器名称 | `ssh-with-approval` | `ssh-with-approval` |
| 命令 | `node /absolute/path/to/dist/index.js` | `npx -y ssh-with-approval` |

The page's example command is a single string, `npx -y @modelcontextprotocol/server-filesystem`. Paste the 命令 cell as that one string. Leave 环境变量 empty.

The published JSON sample on that page is a `streamable-http` server with a URL. A stdio JSON import is unverified. Use the manual STDIO form.

The page says a new conversation is required after a connector change.

## DeepSeek Harness

The product page <https://www.deepseek.com/harness/> describes a desktop app and a preview. It does not print an MCP config. The configuration below is from the Harness repository docs:

- <https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/guide/mcp-memory.md> (the "bring another MCP server" row, and the `$DSH_HOME` patch paths)
- <https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/mcp/mcp-client/README.md> (`transport: stdio`, `command`, `args`)
- <https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/util/home-paths/README.md> (default home `~/.dsh`, override `DSH_HOME`)
- <https://github.com/deepseek-ai/deepseek-harness/blob/master/apps/desktop/src/paths.ts> (desktop profile directory `profiles/desktop`)
- <https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/mcp.md> (human-input elicitation is unsupported)

Merge one `insert` into the desktop profile patch. With the default home, that file is `~/.dsh/profiles/desktop/cordis.patch.yml`. If `DSH_HOME` is set, use `$DSH_HOME/profiles/desktop/cordis.patch.yml`. The user guide says to merge into the existing patch and not to copy over a file that already has other rows. `serverName` must match `[A-Za-z0-9_-]{1,32}`.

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

After a publish, `command` is `npx` and `args` is `['-y', 'ssh-with-approval']`.

Tools show up as `mcp__ssh-with-approval__<tool>`. The stdio bridge drops ambient variables whose names look like credentials before it starts the child. The account password is a `ssh_connect` argument, so it is not one of those variables. An encrypted-key passphrase would have to be set on this row's `env`, because a name such as `SSH_MCP_KEY_PASSPHRASE` is stripped from the ambient environment. Do not write the passphrase into the patch file.

`docs/subsystems/mcp.md` says human-input elicitation is unsupported. The approval card inside `ssh_exec` will not appear. The server returns `approval_required`. A person confirms that exact command before `ssh_approve` or `ssh_apply` runs.

The Web and Desktop profiles can also store servers through Settings. This page does not invent the Settings clicks. The patch above is the documented copy-paste row.

## Kimi Code

Sources: <https://www.kimi.com/code/docs/kimi-code-desktop/settings-and-extensions.html> and <https://www.kimi.com/code/docs/kimi-code-cli/customization/mcp.html>. The desktop app uses the CLI's `mcp.json`.

| Scope | File |
| --- | --- |
| Every project | `~/.kimi-code/mcp.json` (`$KIMI_CODE_HOME/mcp.json` when that variable is set) |
| One repository | `.kimi-code/mcp.json` at the repository root |

An entry with `command` is stdio. `environment_id` defaults to `local`. Leave it unset so the process stays on this computer.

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

After a publish:

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "command": "npx",
      "args": ["-y", "ssh-with-approval"]
    }
  }
}
```

Saving `mcp.json` applies to sessions created after the save. Tools are named `mcp__ssh-with-approval__<tool>`. The MCP page says calls that miss a permission rule ask for approval, and that YOLO mode auto-approves MCP tools. Stay out of YOLO mode. Do not add an allow rule for `mcp__ssh-with-approval__ssh_approve` or `mcp__ssh-with-approval__ssh_apply`.

## MiniMax Code

Source: <https://code.minimax.io/docs/code/agents/mcp>.

Open plugin management, then MCP Servers. The page offers a form (command, arguments, environment) and a JSON mode that accepts one server or a full `mcpServers` object. For a file edit, the documented example location is `~/.minimax/mcp.json` under the MiniMax Code local data directory.

`stdio` is the local transport. `http`, `streamable-http`, and `sse` are also listed; those are not the setup for this product.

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

After a publish, `command` is `npx` and `args` is `["-y", "ssh-with-approval"]`.

The page says tools that modify external state need a confirmation before they proceed. Keep that confirmation on `ssh_approve` and `ssh_apply`. This repository is not a MiniMax plugin package and is not submitted to a marketplace.

## Google Antigravity

Source: <https://antigravity.google/docs/mcp/>.

The App, the IDE, and the CLI configure local stdio MCP. A server entry uses `command` to launch a local process and `args` for its arguments. The page's JSON example is `command: "node"` with a script path in `args`. The CLI example launches `npx -y` for a local stdio server.

| Surface | Where to edit |
| --- | --- |
| App | Customizations, Installed, MCP Servers. Copy Config File Path shows the file the App is using. The configuration-structure section says the App uses the same `mcp_config.json` as the IDE and the CLI. |
| IDE | … on the agent side panel, MCP Servers, Manage MCP Servers, View raw config. |
| CLI | `agy mcp add` writes `~/.gemini/config/mcp_config.json`. `/mcp` reloads that file. A workspace file is edited by hand. |

| Scope | File |
| --- | --- |
| Global | `~/.gemini/config/mcp_config.json` |
| Workspace | `.agents/mcp_config.json` |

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

After a publish:

```json
{
  "mcpServers": {
    "ssh-with-approval": {
      "command": "npx",
      "args": ["-y", "ssh-with-approval"]
    }
  }
}
```

The CLI equivalent writes the global file. `--` is required because `-y` starts with a dash. Use the `node` line now.

```bash
agy mcp add ssh-with-approval -- node /absolute/path/to/dist/index.js
```

After a publish:

```bash
agy mcp add ssh-with-approval -- npx -y ssh-with-approval
```

The MCP page says unconfigured MCP tools run in Ask mode and wait for approval. The policy patterns on that page are `mcp(server/tool)`, `mcp(server/*)`, and `mcp(*)`. Do not add an allow rule for `mcp(ssh-with-approval/ssh_approve)`, `mcp(ssh-with-approval/ssh_apply)`, `mcp(ssh-with-approval/*)`, or `mcp(*)`.

Remote Agents at `antigravity.google.com` are unverified for this product. The page mentions them when it describes OAuth for remote HTTP servers. It does not say those agents start a Node stdio process on the operator's computer. Do not point this server at that surface.

The Antigravity SDK can construct a local stdio server in code and does not load `mcp_config.json` by itself. The JSON and `agy mcp add` snippets above are for the App, the IDE, and the CLI.

## Grok Bot

Grok Bot can start a stdio MCP server on the Bot's cloud computer. That process is not on the operator's computer, so it is not a local client for this product. Do not paste the password into a Grok Bot chat, and do not use a hosted HTTPS gateway as the way to connect.

`templates/grok-bot/README.md` is a text template. It does not start the server.

## HTTP on loopback

`node dist/index.js http` still starts a Streamable HTTP listener, bound to `127.0.0.1:47821` unless you change it. A non-loopback bind requires `SSH_MCP_HTTP_TOKEN`. That mode is not how the clients on this page connect, and it is not a hosted or Cloudflare gateway. The setup for every supported client above is stdio.
