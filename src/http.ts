import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createMcpHandler, type McpServer } from "@modelcontextprotocol/server";
import { localhostHostValidation, localhostOriginValidation, toNodeHandler } from "@modelcontextprotocol/node";
import { PRODUCT_NAME } from "./product.js";

export interface HttpOptions {
  host: string;
  port: number;
  token?: string;
  createServer: () => McpServer;
}

export function assertBindAllowed(host: string, token: string | undefined): void {
  const loopback = host === "127.0.0.1" || host === "localhost" || host === "::1";
  if (!loopback && !token) {
    throw new Error(
      `${PRODUCT_NAME} refuses to listen on ${host} without SSH_MCP_HTTP_TOKEN. An open bind would be an unauthenticated SSH proxy.`,
    );
  }
}

function authorized(header: string | undefined, token: string): boolean {
  const expected = Buffer.from(`Bearer ${token}`);
  const actual = Buffer.from(header ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/**
 * Customer-self-hosted Streamable HTTP gateway.
 * Loopback binds check Host and Origin. Any other bind requires a bearer token.
 * SSH keys stay in this process. This is not a vendor relay.
 */
export function startHttp(options: HttpOptions): Promise<{ port: number; close: () => Promise<void> }> {
  assertBindAllowed(options.host, options.token);
  const handler = createMcpHandler(options.createServer);
  const nodeHandler = toNodeHandler(handler);
  const loopback = options.host === "127.0.0.1" || options.host === "localhost" || options.host === "::1";
  const validateHost = loopback ? localhostHostValidation() : null;
  const validateOrigin = loopback ? localhostOriginValidation() : null;

  const server = createServer((req, res) => {
    if (validateHost && !validateHost(req, res)) return;
    if (validateOrigin && !validateOrigin(req, res)) return;
    if (options.token && !authorized(req.headers.authorization, options.token)) {
      res.writeHead(401, { "content-type": "text/plain" });
      res.end("Unauthorized");
      return;
    }
    const path = (req.url ?? "").split("?")[0];
    if (path !== "/mcp") {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end(`${PRODUCT_NAME} MCP endpoint is /mcp`);
      return;
    }
    void nodeHandler(req as IncomingMessage, res as ServerResponse);
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : options.port;
      resolve({
        port,
        close: () => new Promise((done, fail) => server.close((error) => (error ? fail(error) : done()))),
      });
    });
  });
}
