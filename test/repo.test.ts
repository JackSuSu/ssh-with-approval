import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = new URL("..", import.meta.url);

async function files(dir: URL, found: string[] = []): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === ".git") continue;
    const path = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dir);
    if (entry.isDirectory()) await files(path, found);
    else found.push(path.pathname);
  }
  return found;
}

describe("repository secrets", () => {
  it("does not contain private keys or env files", async () => {
    const paths = await files(root);
    assert.equal(paths.some((path) => path.endsWith("/.env") || path.endsWith(".pem") || path.endsWith(".key")), false);
    const marker = "-----BEGIN " + "OPENSSH PRIVATE KEY-----";
    const rsa = "-----BEGIN " + "RSA PRIVATE KEY-----";
    for (const path of paths) {
      if (!/\.(ts|md|json|js|mjs)$/.test(path)) continue;
      const text = await readFile(path, "utf8");
      assert.equal(text.includes(marker), false, path);
      assert.equal(text.includes(rsa), false, path);
    }
  });

  it("does not offer a switch to disable host key checking", async () => {
    const source = await readFile(join(root.pathname, "src/ssh2Transport.ts"), "utf8");
    assert.equal(source.includes("StrictHostKeyChecking=no"), false);
    assert.equal(source.includes("StrictHostKeyChecking no"), false);
  });
});
