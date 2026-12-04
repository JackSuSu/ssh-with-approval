import { createHash } from "node:crypto";
const RANK = {
    "read-only": 0,
    mutate: 1,
    destructive: 2,
};
export const MAX_PLAN_HOSTS = 32;
export const MAX_PLAN_STEPS = 32;
export function maxRisk(levels) {
    return levels.reduce((best, level) => (RANK[best] >= RANK[level] ? best : level), "read-only");
}
/**
 * Stable identity for one host in a plan.
 * Existing sessions use their session id. New connections use user@host:port.
 */
export function hostKey(host) {
    if (host.sessionId)
        return `session:${host.sessionId}`;
    return `${host.username}@${host.host}:${host.port}`;
}
/**
 * Hash of the exact plan. A later approval runs this snapshot only.
 * Future workflows (a rolling restart, a deploy) reuse this shape and pass
 * their own workflow name. The executor does not special-case the name.
 */
export function planFingerprint(input) {
    const canonical = {
        workflow: input.workflow,
        onFailure: input.onFailure,
        hosts: input.hosts.map((host) => ({
            key: hostKey(host),
            host: host.host,
            port: host.port,
            user: host.username,
        })),
        steps: input.steps.map((step) => ({ command: step.command, cwd: step.cwd ?? "" })),
    };
    return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}
export function sameList(left, right) {
    return left.length === right.length && left.every((value, index) => value === right[index]);
}
export function validWorkflow(workflow) {
    return /^[a-z0-9][a-z0-9-]{0,39}$/.test(workflow);
}
//# sourceMappingURL=plan.js.map