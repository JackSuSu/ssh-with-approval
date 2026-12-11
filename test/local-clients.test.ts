import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = new URL("..", import.meta.url);

async function text(name: string): Promise<string> {
  return readFile(join(root.pathname, name), "utf8");
}

describe("local client documentation", () => {
  it("records a verified stdio setup for each checked desktop client", async () => {
    const doc = await text("docs/local-clients.md");
    const clients = [
      "Grok Build",
      "Claude Desktop",
      "ChatGPT desktop",
      "Codex CLI",
      "Codex IDE extension",
      "豆包工作",
      "千问办公",
      "DeepSeek Harness",
      "Kimi Code",
      "MiniMax Code",
      "Google Antigravity",
      "VS Code with GitHub Copilot",
      "Claude Code",
      "Gemini CLI",
      "TRAE",
      "WorkBuddy",
    ];
    for (const name of clients) {
      assert.equal(doc.includes(name), true, name);
    }
    const paths = [
      "~/.cursor/mcp.json",
      "claude_desktop_config.json",
      "~/.codex/config.toml",
      "~/.kimi-code/mcp.json",
      "~/.minimax/mcp.json",
      "~/.gemini/config/mcp_config.json",
      ".agents/mcp_config.json",
      "cordis.patch.yml",
      "/absolute/path/to/dist/index.js",
      "~/.copilot/mcp-config.json",
      "~/.claude.json",
      "~/.gemini/settings.json",
      ".trae/mcp.json",
      "~/.codebuddy/.mcp.json",
    ];
    for (const path of paths) {
      assert.equal(doc.includes(path), true, path);
    }
    assert.equal(doc.includes("agy mcp add"), true);
    assert.equal(doc.includes("npx -y ssh-with-approval"), true);
    assert.equal(doc.includes("being prepared for npm publish"), true);
    assert.equal(doc.includes("not published to npm"), false);
    assert.equal(doc.includes("do not work against the public npm registry today"), true);
    assert.equal(doc.includes('approval_mode = "approve"'), true);
    assert.equal(doc.includes("Ask mode"), true);
    assert.equal(doc.includes("human-input elicitation is unsupported"), true);
    assert.match(doc, /Antigravity Remote Agents[\s\S]{0,120}Unverified/);
    assert.equal(doc.includes("Kimi Work"), false);
    assert.equal(doc.includes("stdio JSON import is unverified"), true);
    const chatgpt = doc.split("\n").find((line) => line.startsWith("| ChatGPT desktop"));
    assert.ok(chatgpt);
    assert.match(chatgpt, /Conditional/);
    assert.equal(chatgpt.includes("Supported"), false);
    assert.equal(doc.includes("Gemini Code Assist IDE"), true);
    assert.match(doc, /Gemini Code Assist IDE \| Unverified/);
  });

  it("keeps passwords and tokens out of the client examples", async () => {
    const files = ["docs/local-clients.md", "README.md", "templates/grok-bot/README.md", "templates/marketplace.md"];
    for (const file of files) {
      const body = await text(file);
      assert.equal(body.includes("ghp_"), false, file);
      assert.equal(/password"\s*:\s*"[^"]+"/i.test(body), false, file);
      assert.equal(body.includes("BEGIN OPENSSH PRIVATE KEY"), false, file);
    }
    const clients = await text("docs/local-clients.md");
    assert.equal(clients.includes("Bearer "), false);
  });

  it("gives README install, configure, and use steps for each supported client", async () => {
    const readme = await text("README.md");
    const clients = [
      "Grok Build",
      "Claude Desktop",
      "Codex CLI",
      "Codex IDE extension",
      "豆包工作",
      "千问办公",
      "DeepSeek Harness",
      "Kimi Code",
      "MiniMax Code",
      "Google Antigravity",
      "VS Code with GitHub Copilot",
      "Claude Code",
      "Gemini CLI",
      "TRAE",
      "WorkBuddy",
    ];
    for (const name of clients) {
      const start = readme.indexOf(`### ${name}\n`);
      assert.equal(start >= 0, true, name);
      const next = readme.indexOf("\n### ", start + 4);
      const section = readme.slice(start, next === -1 ? undefined : next);
      assert.equal(section.includes("#### Install"), true, name);
      assert.equal(section.includes("#### Configure"), true, name);
      assert.equal(section.includes("#### Use"), true, name);
      assert.equal(section.includes("npm install"), true, name);
      assert.equal(section.includes("npm test"), true, name);
      assert.equal(section.includes("npm run build"), true, name);
      assert.equal(section.includes("being prepared for npm publish"), true, name);
      assert.equal(section.includes("not on npm"), false, name);
      assert.equal(section.includes("ssh_connect"), true, name);
      assert.equal(section.includes("ssh_approve"), true, name);
      assert.equal(section.includes("ssh_apply"), true, name);
    }
    assert.equal(readme.includes("Kimi Work"), false);
    assert.match(readme, /ChatGPT desktop is conditional, not supported/);
    assert.match(readme, /Gemini Code Assist IDE is unverified/);
    assert.match(readme, /Antigravity Remote Agents at `antigravity\.google\.com` are unverified/);
    assert.match(readme, /Grok Bot is out of path/);
    const icons = [
      ["assets/clients/grok-build.svg", "#grok-build"],
      ["assets/clients/claude.png", "#claude-desktop"],
      ["assets/clients/codex.svg", "#codex-cli"],
      ["assets/clients/codex.svg", "#codex-ide-extension"],
      ["assets/clients/doubao-work.png", "#豆包工作"],
      ["assets/clients/qwen-work.png", "#千问办公"],
      ["assets/clients/deepseek-harness.svg", "#deepseek-harness"],
      ["assets/clients/kimi.png", "#kimi-code"],
      ["assets/clients/minimax-code.png", "#minimax-code"],
      ["assets/clients/antigravity.png", "#google-antigravity"],
      ["assets/clients/vscode-copilot.png", "#vs-code-with-github-copilot"],
      ["assets/clients/claude.png", "#claude-code"],
      ["assets/clients/gemini.png", "#gemini-cli"],
      ["assets/clients/trae.png", "#trae"],
      ["assets/clients/workbuddy.svg", "#workbuddy"],
    ];
    for (const [file, href] of icons) {
      assert.equal(readme.includes(file), true, file);
      assert.equal(readme.includes(href), true, href);
    }
  });

  it("keeps stdio as the product path", async () => {
    const readme = await text("README.md");
    const help = await text("src/index.ts");
    const marketplace = await text("templates/marketplace.md");
    assert.equal(readme.includes("docs/local-clients.md"), true);
    assert.equal(readme.includes("being prepared for npm publish"), true);
    assert.equal(readme.includes("not on npm"), false);
    assert.equal(readme.includes("does not work against the public npm registry today"), true);
    assert.equal(readme.includes("git clone https://github.com/JackSuSu/ssh-with-approval.git"), true);
    assert.equal(readme.includes("expose HTTPS"), false);
    assert.equal(readme.includes("submit-a-plugin"), false);
    assert.equal(marketplace.includes("submit-a-plugin"), false);
    assert.equal(help.includes("Not how clients connect"), true);
    assert.equal(help.includes("The product path is stdio on this computer"), true);
  });
});
