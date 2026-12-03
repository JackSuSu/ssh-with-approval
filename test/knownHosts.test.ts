import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import { hostListedInText, verifyPresentedKey } from "../src/knownHosts.js";

const key = Buffer.from("ssh-ed25519-test-key-material");
const other = Buffer.from("ssh-ed25519-other-key-material");
const line = (hosts: string, blob = key) => `${hosts} ssh-ed25519 ${blob.toString("base64")}`;

describe("known_hosts", () => {
  it("matches a hostname and a non-default port", () => {
    const text = [line("db.internal"), line("[db.internal]:2222", other)].join("\n");
    assert.equal(verifyPresentedKey([text], ["known_hosts"], "db.internal", 22, key).ok, true);
    assert.equal(verifyPresentedKey([text], ["known_hosts"], "db.internal", 2222, other).ok, true);
    assert.equal(verifyPresentedKey([text], ["known_hosts"], "db.internal", 2222, key).ok, false);
  });

  it("rejects a different key and a missing host", () => {
    const text = line("db.internal");
    const mismatch = verifyPresentedKey([text], ["known_hosts"], "db.internal", 22, other);
    assert.equal(mismatch.ok, false);
    assert.match(mismatch.reason, /does not match/);
    assert.match(mismatch.reason, /StrictHostKeyChecking/);
    const missing = hostListedInText([text], ["known_hosts"], "other.internal", 22);
    assert.equal(missing.ok, false);
    assert.match(missing.reason, /not in known_hosts/);
  });

  it("honors hashed hostnames and revoked keys", () => {
    const salt = randomBytes(16);
    const hash = createHmac("sha1", salt).update("db.internal").digest("base64");
    const hashed = `|1|${salt.toString("base64")}|${hash}`;
    assert.equal(hostListedInText([line(hashed)], ["known_hosts"], "db.internal", 22).ok, true);
    assert.equal(hostListedInText([line(hashed)], ["known_hosts"], "web.internal", 22).ok, false);

    const revoked = `@revoked ${line("db.internal")}`;
    const check = verifyPresentedKey([revoked], ["known_hosts"], "db.internal", 22, key);
    assert.equal(check.ok, false);
    assert.match(check.reason, /revoked/);
  });

  it("supports a negated wildcard", () => {
    const text = line("!bad.example,*.example");
    assert.equal(hostListedInText([text], ["known_hosts"], "good.example", 22).ok, true);
    assert.equal(hostListedInText([text], ["known_hosts"], "bad.example", 22).ok, false);
  });
});
