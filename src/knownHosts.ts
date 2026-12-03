import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";

export interface HostKeyCheck {
  ok: boolean;
  reason: string;
}

interface KnownKey {
  marker?: string;
  hosts: string;
  key: Buffer;
}

function candidatesFor(host: string, port: number): string[] {
  const bracketed = `[${host}]:${port}`;
  if (port === 22) return [host, bracketed];
  return [bracketed];
}

function wildMatch(pattern: string, value: string): boolean {
  let expression = "^";
  for (const ch of pattern) {
    if (ch === "*") expression += ".*";
    else if (ch === "?") expression += ".";
    else expression += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  expression += "$";
  return new RegExp(expression).test(value);
}

function hashedHostMatches(token: string, candidates: string[]): boolean {
  const parts = token.split("|");
  if (parts.length !== 4 || parts[0] !== "" || parts[1] !== "1") return false;
  const salt = Buffer.from(parts[2] ?? "", "base64");
  const expected = Buffer.from(parts[3] ?? "", "base64");
  if (salt.length === 0 || expected.length === 0) return false;
  for (const candidate of candidates) {
    const actual = createHmac("sha1", salt).update(candidate).digest();
    if (actual.length === expected.length && timingSafeEqual(actual, expected)) return true;
  }
  return false;
}

function hostFieldMatches(hosts: string, candidates: string[]): boolean {
  if (hosts.startsWith("|")) return hashedHostMatches(hosts, candidates);
  let matched = false;
  for (const raw of hosts.split(",")) {
    const negated = raw.startsWith("!");
    const pattern = negated ? raw.slice(1) : raw;
    const hit = candidates.some((candidate) => wildMatch(pattern, candidate));
    if (hit && negated) return false;
    if (hit) matched = true;
  }
  return matched;
}

function parseKnownHosts(text: string): KnownKey[] {
  const keys: KnownKey[] = [];
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const parts = trimmed.split(/\s+/);
    let index = 0;
    let marker: string | undefined;
    if ((parts[0] ?? "").startsWith("@")) {
      marker = parts[0];
      index = 1;
    }
    if (parts.length - index < 3) continue;
    const hosts = parts[index] ?? "";
    const key = Buffer.from(parts[index + 2] ?? "", "base64");
    if (!hosts || key.length === 0) continue;
    keys.push({ marker, hosts, key });
  }
  return keys;
}

function sameKey(left: Buffer, right: Buffer): boolean {
  return left.length === right.length && timingSafeEqual(left, right);
}

function explainMissing(host: string, port: number, files: string[]): string {
  return `Host key for ${host}:${port} is not in known_hosts (${files.join(", ")}). Add it with ssh-keyscan or a normal ssh login on a trusted network. SSH with Approval will not add it automatically and will not disable StrictHostKeyChecking.`;
}

export function hostListedInText(texts: string[], files: string[], host: string, port: number): HostKeyCheck {
  const keys = texts.flatMap((text) => parseKnownHosts(text));
  const matches = keys.filter((entry) => hostFieldMatches(entry.hosts, candidatesFor(host, port)));
  const usable = matches.filter((entry) => entry.marker !== "@revoked" && entry.marker !== "@cert-authority");
  if (usable.length === 0) return { ok: false, reason: explainMissing(host, port, files) };
  return { ok: true, reason: "host is listed in known_hosts" };
}

/**
 * Compare a key presented during the SSH handshake with known_hosts.
 * There is no toggle to skip this check.
 */
export function verifyPresentedKey(texts: string[], files: string[], host: string, port: number, presented: Buffer): HostKeyCheck {
  const keys = texts.flatMap((text) => parseKnownHosts(text));
  const matches = keys.filter((entry) => hostFieldMatches(entry.hosts, candidatesFor(host, port)));
  if (matches.some((entry) => entry.marker === "@revoked" && sameKey(entry.key, presented))) {
    return { ok: false, reason: `Host key for ${host}:${port} is revoked in known_hosts.` };
  }
  const usable = matches.filter((entry) => entry.marker !== "@revoked" && entry.marker !== "@cert-authority");
  if (usable.length === 0) return { ok: false, reason: explainMissing(host, port, files) };
  const accepted = usable.some((entry) => sameKey(entry.key, presented));
  if (!accepted) {
    return {
      ok: false,
      reason: `Host key for ${host}:${port} does not match known_hosts. Refusing the connection. This can be a server reinstall or a man-in-the-middle. SSH with Approval does not disable StrictHostKeyChecking.`,
    };
  }
  return { ok: true, reason: "host key matches known_hosts" };
}

export async function readKnownHostFiles(files: string[]): Promise<{ texts: string[]; missing: string[] }> {
  const texts: string[] = [];
  const missing: string[] = [];
  for (const file of files) {
    try {
      texts.push(await readFile(file, "utf8"));
    } catch {
      missing.push(file);
    }
  }
  return { texts, missing };
}
