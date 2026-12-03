import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assertBindAllowed } from "../src/http.js";

describe("HTTP gateway bind", () => {
  it("refuses a non-loopback bind without a token", () => {
    assert.throws(() => assertBindAllowed("0.0.0.0", undefined), /SSH_MCP_HTTP_TOKEN/);
  });

  it("allows loopback without a token and a private bind with a token", () => {
    assert.doesNotThrow(() => assertBindAllowed("127.0.0.1", undefined));
    assert.doesNotThrow(() => assertBindAllowed("10.0.0.5", "local-token"));
  });
});
