#!/usr/bin/env node
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { AuditLog, defaultAuditPath } from "./audit.js";
import { Gateway } from "./gateway.js";
import { startHttp } from "./http.js";
import { PRODUCT_NAME, TAGLINE } from "./product.js";
import { createSshMcpServer } from "./server.js";
import { Ssh2Transport } from "./ssh2Transport.js";
function help() {
    process.stderr.write(`${PRODUCT_NAME}
${TAGLINE}

Usage:
  ssh-with-approval              MCP on stdio for a local client on this machine
  ssh-with-approval stdio        MCP on stdio for a local client on this machine
  ssh-with-approval http         Optional loopback HTTP. Not how clients connect.

HTTP options:
  --host 127.0.0.1               Bind address. Default 127.0.0.1
  --port 47821                   Bind port. Default 47821

Environment:
  SSH_MCP_AUDIT_LOG              JSONL audit path. Default ~/.local/state/ssh-with-approval/audit.jsonl
  SSH_MCP_KEY_PASSPHRASE         Passphrase for an optional encrypted private key. Never logged.
  SSH_MCP_HTTP_TOKEN             Bearer token. Required when --host is not loopback.
  SSH_AUTH_SOCK                  ssh-agent socket. Used only when a session sets useAgent and omits a password.

Login for the skill is server IP, username, and password on ssh_connect.
The password is kept in memory for that login. It is not written to the audit log or to disk.

${PRODUCT_NAME} runs SSH in this process. The product path is stdio on this computer. See docs/local-clients.md. It does not send private keys or session traffic to a vendor.
`);
}
function flag(argv, name) {
    const index = argv.indexOf(name);
    if (index === -1)
        return undefined;
    return argv[index + 1];
}
function createGateway() {
    return new Gateway({
        transport: new Ssh2Transport(),
        audit: new AuditLog(defaultAuditPath()),
    });
}
async function main() {
    const argv = process.argv.slice(2);
    if (argv.includes("--help") || argv.includes("-h") || argv[0] === "help") {
        help();
        return;
    }
    const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "stdio";
    if (command === "stdio") {
        const gateway = createGateway();
        serveStdio(() => createSshMcpServer(gateway));
        process.stderr.write(`${PRODUCT_NAME} listening on stdio\n`);
        return;
    }
    if (command === "http") {
        const host = flag(argv, "--host") ?? process.env.SSH_MCP_HTTP_HOST ?? "127.0.0.1";
        const port = Number(flag(argv, "--port") ?? process.env.SSH_MCP_HTTP_PORT ?? 47821);
        const token = process.env.SSH_MCP_HTTP_TOKEN;
        if (!Number.isInteger(port) || port < 1 || port > 65535) {
            throw new Error("--port must be an integer from 1 to 65535");
        }
        const gateway = createGateway();
        const running = await startHttp({
            host,
            port,
            token,
            createServer: () => createSshMcpServer(gateway),
        });
        process.stderr.write(`${PRODUCT_NAME} HTTP gateway on http://${host}:${running.port}/mcp\n`);
        return;
    }
    help();
    process.exitCode = 1;
}
main().catch((error) => {
    const message = error instanceof Error ? error.message : "failed to start";
    process.stderr.write(`${PRODUCT_NAME}: ${message}\n`);
    process.exitCode = 1;
});
//# sourceMappingURL=index.js.map