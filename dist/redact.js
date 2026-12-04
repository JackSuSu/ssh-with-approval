/**
 * Redact credential material before it is audited or returned to a model.
 * The patterns are heuristics. They do not make a command safe to run.
 */
const PRIVATE_KEY = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const ASSIGNMENT = /((?:password|passwd|secret|api[_-]?key|access[_-]?key|access[_-]?token|auth[_-]?token|token)\s*[=:]\s*)([^\s'"&|;]+)/gi;
const LONG_FLAG = /(--(?:password|passwd|secret|token|api-key|api_key)(?:=|\s+))(\S+)/gi;
const BEARER = /\b(?:Authorization:\s*)?Bearer\s+[A-Za-z0-9._\-+/=]{8,}/gi;
const TOKENS = [
    /\bAKIA[0-9A-Z]{16}\b/g,
    /\bghp_[A-Za-z0-9]{20,}\b/g,
    /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
    /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g,
    /\bsk-[A-Za-z0-9]{20,}\b/g,
];
const PASSWORD_FLAGS = new Set([
    "-print",
    "-printf",
    "-path",
    "-port",
    "-protocol",
    "-pid",
    "-pwd",
    "-pipe",
    "-profile",
    "-pretty",
    "-plain",
    "-progress",
    "-parallel",
    "-package",
    "-packages",
    "-page",
    "-parent",
    "-patch",
]);
function redactPasswordFlags(value) {
    return value
        .split(/(\s+)/)
        .map((part) => {
        if (!part.startsWith("-p") || part.length <= 2)
            return part;
        if (PASSWORD_FLAGS.has(part))
            return part;
        if (/^-p(rint|rintf|ath|ort|rotocol|id|wd|ipe|rofile|retty|lain|rogress|arallel|ackage|age|arent|atch)(\d|=|$)/.test(part)) {
            return part;
        }
        return "-p[redacted]";
    })
        .join("");
}
export function redact(value) {
    let out = value.replace(PRIVATE_KEY, "[redacted private key]");
    out = out.replace(ASSIGNMENT, "$1[redacted]");
    out = out.replace(LONG_FLAG, "$1[redacted]");
    out = out.replace(BEARER, "Bearer [redacted]");
    for (const pattern of TOKENS)
        out = out.replace(pattern, "[redacted]");
    out = redactPasswordFlags(out);
    return out;
}
/** Remove a known password from text. The password itself is never written out. */
export function redactSecrets(value, secrets) {
    let out = redact(value);
    for (const secret of secrets) {
        if (!secret)
            continue;
        out = out.split(secret).join("[redacted]");
    }
    return out;
}
/**
 * True when the command line itself is carrying a secret.
 * SSH with Approval refuses these instead of logging or executing them.
 */
export function commandEmbedsSecret(command) {
    if (/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/.test(command))
        return true;
    if (/\bAKIA[0-9A-Z]{16}\b/.test(command))
        return true;
    if (/\b(?:ghp_|github_pat_|xox[baprs]-|sk-)[A-Za-z0-9_-]{16,}/.test(command))
        return true;
    if (/(?:password|passwd|secret|api[_-]?key|access[_-]?key|access[_-]?token|auth[_-]?token|token)\s*[=:]\s*\S+/i.test(command)) {
        return true;
    }
    if (/--(?:password|passwd|secret|token|api-key|api_key)(?:=|\s+)\S+/i.test(command))
        return true;
    const redacted = redactPasswordFlags(command);
    return redacted.includes("-p[redacted]");
}
//# sourceMappingURL=redact.js.map