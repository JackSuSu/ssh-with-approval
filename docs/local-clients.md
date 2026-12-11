# Local clients

SSH with Approval runs as a Node MCP server on the operator's computer. The client starts that process and speaks MCP over stdio. Login stays on `ssh_connect`: server IP, username, and password. The password is held in memory for that login. It does not go in a client config, an example, the audit log, or a tool result.

README.md has the install, configure, and use steps for each client below. This page is the support matrix and the config reference. The two files use the same paths, fields, and labels.

Build before you point a client at the files in this checkout:

```bash
npm install
npm test
npm run build
```

`node dist/index.js` is the server. The package name is `ssh-with-approval`, and `package.json` exposes that name as a bin. This package is being prepared for npm publish. Until that publish succeeds, install from a GitHub clone with `git clone`, `npm install`, `npm test`, and `npm run build`, then use the `node` command and an absolute path to `dist/index.js` from this checkout. The `npx -y ssh-with-approval` blocks later in this page are the same server after that publish succeeds. They do not work against the public npm registry today.

Host-key checking stays on. Leave the client's approval prompt on for `ssh_approve` and `ssh_apply`. A client that auto-runs those two tools lets the model approve its own command.

The skill text is `skills/ssh-with-approval/SKILL.md`. Grok Build loads a copy at `~/.cursor/skills/ssh-with-approval`. Other clients on this page document their own skill folders separately from MCP; this page does not invent those folders.

## Support matrix

Checked against each client's public documentation on 2026-12-10. "Supported" means this repository now has a copy-paste local stdio setup that matches that documentation. "Conditional" means the official page documents the local config, and a known limit keeps that client off the supported label. "Unverified" means the public page does not establish the claim, so this repository does not tell you to use that surface.

| Client | Status | What the public docs establish |
| --- | --- | --- |
| Grok Build (Cursor editor) | Supported | `~/.cursor/mcp.json` or `.cursor/mcp.json`. stdio `command` / `args`. Approval prompts are on by default. |
| Claude Desktop | Supported | `claude_desktop_config.json` with `command` and `args`. `npx` and a local program are the documented shape. |
| ChatGPT desktop | Conditional | The desktop settings page documents STDIO and the shared Codex file. Community reports since August 2026 say ordinary Chat sessions cannot use local MCP tools, and that report is still open. |
| Codex CLI | Supported | `~/.codex/config.toml` `[mcp_servers]` and `codex mcp add`. |
| Codex IDE extension | Supported | Same file and the same STDIO fields as the desktop app. |
| 豆包工作 | Supported | Custom connector, transport STDIO, separate command and arguments fields. |
| 千问办公 desktop | Supported for the manual STDIO form. A stdio JSON import is unverified | Manual form, one command string. The published JSON sample is Streamable HTTP. |
| DeepSeek Harness | Supported for a local stdio row on the desktop profile. The marketing page does not print the config | Cordis `insert` row, `transport: stdio`, `command`, `args`. |
| Kimi Code desktop | Supported | `~/.kimi-code/mcp.json` or `.kimi-code/mcp.json`. `command` means stdio. |
| MiniMax Code desktop | Supported | `mcp.json`, including the documented example `~/.minimax/mcp.json`. `type: stdio`. |
| Google Antigravity App, IDE, and CLI | Supported | `~/.gemini/config/mcp_config.json` or `.agents/mcp_config.json`. `command` starts a local stdio process. `agy mcp add` writes the global file. |
| VS Code with GitHub Copilot | Supported | Copilot harness files: `~/.copilot/mcp-config.json` (or `$COPILOT_HOME/mcp-config.json`) and, when enabled, workspace `.mcp.json`. `mcpServers`, `type: stdio`, `command`, `args`. |
| Claude Code | Supported | Project `.mcp.json`, or `mcpServers` inside `~/.claude.json`. stdio `command` and `args`. `claude mcp add`. |
| Gemini CLI | Supported | `~/.gemini/settings.json` or `.gemini/settings.json`. `mcpServers` with `command` and `args`. |
| Gemini Code Assist IDE | Unverified for the config file | Agent mode says MCP servers can be configured. The Code Assist pages checked here do not publish the file path or the stdio fields. |
| TRAE | Supported when the runtime is Local | Settings, MCP, manual JSON. Project file `.trae/mcp.json`. `command` and `args`. |
| WorkBuddy | Supported | User file `~/.codebuddy/.mcp.json`. Project file `.mcp.json`. `type: stdio`, `command`, `args`. |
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

## Codex CLI, the Codex IDE extension, and the ChatGPT desktop app

Source: <https://learn.chatgpt.com/docs/extend/mcp>.

Codex CLI and the Codex IDE extension are supported. The ChatGPT desktop app is conditional, not supported. The official page documents STDIO in the desktop app, and the same page says the desktop app, Codex CLI, and the IDE extension share one Codex configuration. Community reports since August 2026 say ordinary Chat sessions cannot use local MCP tools, and that report is still open. The official page does not confirm that limit. Use the file below for Codex. Do not treat a ChatGPT desktop Chat session as a working local client.

The default file is `~/.codex/config.toml`. A trusted project can use `.codex/config.toml`.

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

ChatGPT on the web reads plugins, not this local file. The desktop form is Settings, MCP servers, Add server, STDIO, then Save and Restart. That form is what the official page documents. It does not change the conditional label above.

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

## VS Code with GitHub Copilot

Source: <https://code.visualstudio.com/docs/agents/reference/mcp-configuration>.

New Copilot configuration uses a top-level `mcpServers` object. The user file is `$COPILOT_HOME/mcp-config.json`, or `~/.copilot/mcp-config.json` when `COPILOT_HOME` is unset. A workspace file is `.mcp.json` at the workspace root. The page marks that workspace destination experimental: it is offered when `chat.mcp.workspaceRootConfig.enabled` is on, and an existing `.mcp.json` stays available when the setting is off.

The same page says `.vscode/mcp.json` and a profile `mcp.json` belong to the deprecated Local harness. They use a top-level `servers` object, and the Copilot harness does not read those files directly. The copy-paste below is the native Copilot file.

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

After a publish, `command` is `npx` and `args` is `["-y", "ssh-with-approval"]`.

`tools` set to `["*"]` makes the server's tools available. The page says that field does not bypass tool approvals. Leave the approval prompt on for `ssh_approve` and `ssh_apply`. In a remote or Dev Container session, this user file is the one on the machine where the Copilot harness runs.

Guided setup is Chat: Open Customizations, MCP Servers, Add Server, then Global > Copilot Global for the user file.

## Claude Code

Source: <https://code.claude.com/docs/en/mcp-quickstart>.

A local server is stdio. The default `claude mcp add` scope is `local`, stored in `~/.claude.json` under the entry for the current project. `--scope user` stores it in the top-level `mcpServers` key of the same file, for every project. `--scope project` writes `.mcp.json` at the project root. On Windows, `~/.claude.json` is `%USERPROFILE%\.claude.json`. If `CLAUDE_CONFIG_DIR` is set, Claude Code reads `.claude.json` from that directory. It does not read `~/.claude/.mcp.json`, `~/.claude/mcp.json`, or the Claude Desktop config.

`~/.claude.json` already holds other settings. Merge the `mcpServers` entry. Do not replace the file. `.mcp.json` can be the whole file when the project has no other servers:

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

After a publish, `command` is `npx` and `args` is `["-y", "ssh-with-approval"]`.

The user-scope command writes the global entry. Everything after `--` is the server command.

```bash
claude mcp add --scope user ssh-with-approval -- node /absolute/path/to/dist/index.js
```

Start a new session after editing `.mcp.json`. If Claude Code asks you to approve the server, approve the server entry. That prompt is for connecting the process. It is not a substitute for the later human yes on `ssh_approve` and `ssh_apply`. Do not add a permission rule that auto-allows those two tools.

Claude Code on the web, and a cloud session that uses claude.ai connectors instead of this file, is not this local process.

## Gemini CLI

Sources: <https://github.com/google-gemini/gemini-cli/blob/main/docs/tools/mcp-server.md> and <https://google-gemini.github.io/gemini-cli/docs/get-started/configuration.html>.

Gemini CLI reads `mcpServers` from `settings.json`. User scope is `~/.gemini/settings.json`. Project scope is `.gemini/settings.json` in the project root. `gemini mcp add` writes one of those files. Its default scope is `project`. Pass `-s user` for the home file. The default transport is stdio.

Merge this object into the existing settings file:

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

After a publish, `command` is `npx` and `args` is `["-y", "ssh-with-approval"]`.

```bash
gemini mcp add -s user ssh-with-approval node /absolute/path/to/dist/index.js
```

Do not pass `--trust`, and do not set `"trust": true`. The MCP server document says `trust: true` bypasses every tool-call confirmation for that server. Leave `ssh_approve` and `ssh_apply` on the normal confirmation. The same document strips ambient variables whose names look like passwords or keys before it starts the child. The account password is a `ssh_connect` argument, so it is not one of those variables. Do not write a passphrase into `settings.json`.

### Gemini Code Assist

The Code Assist agent-mode page, <https://developers.google.com/gemini-code-assist/docs/tools-agents/configure-tools-standard-enterprise>, says agent mode can use configured MCP servers and that mutating tool calls ask for permission unless a tool or server is set to always allow. The Code Assist tools page, <https://developers.google.com/gemini-code-assist/docs/tools-agents/configure-tools>, describes Agents & Tools for built-in tool authorization. Neither page publishes a config file path or the stdio fields for a custom local server. That detail is unverified. The `settings.json` block above is the Gemini CLI configuration. It is not documented here as the Code Assist IDE file.

## TRAE

Sources: <https://docs.trae.ai/ide/add-mcp-servers> and <https://docs.trae.ai/ide/model-context-protocol>.

stdio runs locally. In the Agent window, open Settings, then MCP, and set the runtime environment to Local. Local servers are for local and worktree tasks. Cloud is a different runtime and is not this server.

Add, then Create Manually, and paste:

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

After a publish, `command` is `npx` and `args` is `["-y", "ssh-with-approval"]`.

`command` is the executable name or its full path, and the page says that field must not contain spaces. Keep `node` or `npx` in `command` and put the script path in `args`. Leave `env` empty.

For one project, turn on Enable Project MCP under Settings, then MCP, and write the same JSON to `.trae/mcp.json` at the project root. The manual page also has a Raw Config button that opens "the mcp.json file in TRAE". It does not publish that global file's absolute path. The project path `.trae/mcp.json` is the filesystem path the page states.

## WorkBuddy

Source: <https://www.workbuddy.ai/docs/enterprise/222639541654876160>. The Chinese page <https://www.workbuddy.ai/docs/zh/enterprise/222639541577281536> uses the same fields.

STDIO talks to a local process. The recommended user file is `~/.codebuddy/.mcp.json`. The same page lists `~/.codebuddy/mcp.json` as deprecated and `~/.codebuddy.json` as legacy, and says a scope reads only the first file that exists. The recommended project file is `.mcp.json` at the project root. Create `~/.codebuddy/.mcp.json` when none of the user files exist yet.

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

After a publish, `command` is `npx` and `args` is `["-y", "ssh-with-approval"]`.

If `command` is present and `type` is omitted, the page says the type is inferred as stdio. The stdio field table still lists `type` as required, so the block above includes it.

Tool names are `mcp__ssh-with-approval__<tool>`. An allow rule runs a tool without a manual approval. Do not add `mcp__ssh-with-approval`, `mcp__ssh-with-approval__ssh_approve`, or `mcp__ssh-with-approval__ssh_apply` to `permissions.allow`. A project-scoped server still asks for approval the first time it connects. That connection prompt is separate from the later yes on `ssh_approve` and `ssh_apply`.

## Grok Bot

Grok Bot can start a stdio MCP server on the Bot's cloud computer. That process is not on the operator's computer, so it is not a local client for this product. Do not paste the password into a Grok Bot chat, and do not use a hosted HTTPS gateway as the way to connect.

`templates/grok-bot/README.md` is a text template. It does not start the server.

## HTTP on loopback

`node dist/index.js http` still starts a Streamable HTTP listener, bound to `127.0.0.1:47821` unless you change it. A non-loopback bind requires `SSH_MCP_HTTP_TOKEN`. That mode is not how the clients on this page connect, and it is not a hosted or Cloudflare gateway. The setup for every supported client above is stdio.
