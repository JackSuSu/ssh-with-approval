import { createHash } from "node:crypto";
import type { RiskLevel } from "./classify.js";

const RANK: Record<RiskLevel, number> = {
  "read-only": 0,
  mutate: 1,
  destructive: 2,
};

export const MAX_PLAN_HOSTS = 32;
export const MAX_PLAN_STEPS = 32;

export type PlanFailureMode = "continue" | "stop";

/** A host already in the plan, frozen when the plan is proposed. */
export interface PlanHostIdentity {
  sessionId?: string;
  host: string;
  port: number;
  username: string;
}

export function maxRisk(levels: RiskLevel[]): RiskLevel {
  return levels.reduce<RiskLevel>((best, level) => (RANK[best] >= RANK[level] ? best : level), "read-only");
}

/**
 * Stable identity for one host in a plan.
 * Existing sessions use their session id. New connections use user@host:port.
 */
export function hostKey(host: PlanHostIdentity): string {
  if (host.sessionId) return `session:${host.sessionId}`;
  return `${host.username}@${host.host}:${host.port}`;
}

/**
 * Hash of the exact plan. A later approval runs this snapshot only.
 * Future workflows (a rolling restart, a deploy) reuse this shape and pass
 * their own workflow name. The executor does not special-case the name.
 */
export function planFingerprint(input: {
  workflow: string;
  onFailure: PlanFailureMode;
  hosts: PlanHostIdentity[];
  steps: Array<{ command: string; cwd?: string }>;
}): string {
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

export function sameList(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function validWorkflow(workflow: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,39}$/.test(workflow);
}
