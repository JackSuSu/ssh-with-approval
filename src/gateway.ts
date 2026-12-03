import { randomBytes, randomUUID } from "node:crypto";
import { AuditLog, type ApprovalDecision, type AuditEntry } from "./audit.js";
import { classifyCommand, type RiskAssessment, type RiskLevel } from "./classify.js";
import { hostKey, MAX_PLAN_HOSTS, MAX_PLAN_STEPS, maxRisk, planFingerprint, sameList, validWorkflow, type PlanFailureMode } from "./plan.js";
import { PRODUCT_NAME } from "./product.js";
import { commandEmbedsSecret, redactSecrets } from "./redact.js";
import type { ExecResult, SshConnectOptions, SshConnection, SshTransport } from "./transport.js";

const MAX_COMMAND_CHARS = 16_384;
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_TIMEOUT_MS = 120_000;
const DEFAULT_APPROVAL_TTL_MS = 5 * 60 * 1000;
const DEFAULT_MAX_SESSIONS = 32;

export interface ConnectInput {
  host: string;
  port?: number;
  username: string;
  /** Account password. Kept in memory for the login only. Never logged. */
  password?: string;
  privateKeyPath?: string;
  useAgent?: boolean;
  knownHostsPath?: string;
  readyTimeoutMs?: number;
}

export interface ExecInput {
  sessionId: string;
  command: string;
  cwd?: string;
  timeoutMs?: number;
}

export interface Outcome {
  status: "ran" | "approval_required" | "denied" | "expired" | "error";
  sessionId?: string;
  host?: string;
  port?: number;
  user?: string;
  command?: string;
  cwd?: string;
  risk?: RiskLevel;
  reasons?: string[];
  interactive?: boolean;
  approval?: ApprovalDecision;
  approvalId?: string;
  expiresAt?: string;
  exitCode?: number | null;
  stdout?: string;
  stderr?: string;
  timedOut?: boolean;
  truncated?: boolean;
  message?: string;
}

interface Session {
  id: string;
  host: string;
  port: number;
  username: string;
  authMethod: "password" | "private_key" | "agent";
  /** In-memory only, so later output can be scrubbed. Never serialized. */
  password?: string;
  connectedAt: string;
  connection: SshConnection;
  tail: Promise<void>;
}

interface Pending {
  id: string;
  sessionId: string;
  command: string;
  remoteCommand: string;
  cwd?: string;
  risk: RiskAssessment;
  timeoutMs: number;
  expiresAt: number;
}

export interface PlanHostInput {
  sessionId?: string;
  host?: string;
  port?: number;
  username?: string;
  /** Used only to open the session. Not returned, logged, or written to disk. */
  password?: string;
  privateKeyPath?: string;
  useAgent?: boolean;
  knownHostsPath?: string;
}

export interface PlanStepInput {
  command: string;
  cwd?: string;
  timeoutMs?: number;
}

export interface PlanInput {
  hosts: PlanHostInput[];
  steps: PlanStepInput[];
  /** Label for a later workflow, such as rolling-restart. The executor runs the steps as given. */
  workflow?: string;
  /** continue runs the remaining hosts after a failure. stop ends the plan at the first failed step. */
  onFailure?: PlanFailureMode;
}

export interface PlanApplyInput {
  planId: string;
  decision: "approve" | "deny";
  /** When present, must match the stored commands in order. A difference does not run. */
  commands?: string[];
  /** When present, must match the stored host keys in order. A difference does not run. */
  hosts?: string[];
}

export interface PlanStepResult {
  command: string;
  status: "ok" | "failed" | "skipped";
  exitCode: number | null;
  stdout?: string;
  stderr?: string;
  message?: string;
}

export interface PlanHostResult {
  host: string;
  port: number;
  user: string;
  sessionId?: string;
  ok: boolean;
  steps: PlanStepResult[];
}

export interface PlanView {
  status: "approval_required" | "ready" | "ran" | "denied" | "expired" | "error" | "mismatch";
  planId?: string;
  workflow?: string;
  onFailure?: PlanFailureMode;
  risk?: RiskLevel;
  reasons?: string[];
  hosts?: Array<{ key: string; host: string; port: number; user: string; sessionId?: string }>;
  steps?: Array<{ command: string; cwd?: string; risk: RiskLevel }>;
  fingerprint?: string;
  expiresAt?: string;
  approval?: ApprovalDecision;
  results?: PlanHostResult[];
  message?: string;
}

interface StoredPlanHost {
  sessionId?: string;
  host: string;
  port: number;
  username: string;
  connect?: ConnectInput;
}

interface StoredPlanStep {
  command: string;
  cwd?: string;
  remoteCommand: string;
  timeoutMs: number;
  risk: RiskAssessment;
}

interface StoredPlan {
  id: string;
  workflow: string;
  onFailure: PlanFailureMode;
  hosts: StoredPlanHost[];
  steps: StoredPlanStep[];
  risk: RiskAssessment;
  fingerprint: string;
  expiresAt: number;
}

export interface GatewayOptions {
  transport: SshTransport;
  audit: AuditLog;
  now?: () => Date;
  approvalTtlMs?: number;
  maxSessions?: number;
}

export function quotePosix(value: string): string {
  if (value.includes("\0")) throw new Error("path contains a null byte");
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function remoteCommand(command: string, cwd?: string): string {
  if (!cwd) return command;
  return `cd -- ${quotePosix(cwd)} && ${command}`;
}

function validHost(host: string): boolean {
  return host.length > 0 && host.length <= 253 && !/[\s\0'"\\]/.test(host);
}

function validUser(username: string): boolean {
  return /^[A-Za-z0-9._@+-]{1,64}$/.test(username);
}

export class Gateway {
  private readonly sessions = new Map<string, Session>();
  private readonly pending = new Map<string, Pending>();
  private readonly plans = new Map<string, StoredPlan>();
  private readonly now: () => Date;
  private readonly approvalTtlMs: number;
  private readonly maxSessions: number;

  constructor(private readonly options: GatewayOptions) {
    this.now = options.now ?? (() => new Date());
    this.approvalTtlMs = options.approvalTtlMs ?? DEFAULT_APPROVAL_TTL_MS;
    this.maxSessions = options.maxSessions ?? DEFAULT_MAX_SESSIONS;
  }

  listSessions(): Array<{ sessionId: string; host: string; port: number; user: string; authMethod: string; connectedAt: string }> {
    return [...this.sessions.values()].map((session) => ({
      sessionId: session.id,
      host: session.host,
      port: session.port,
      user: session.username,
      authMethod: session.authMethod,
      connectedAt: session.connectedAt,
    }));
  }

  getSession(sessionId: string): { host: string; port: number; user: string } | undefined {
    const session = this.sessions.get(sessionId);
    if (!session) return undefined;
    return { host: session.host, port: session.port, user: session.username };
  }

  async readAudit(limit: number, sessionId?: string, planId?: string): Promise<AuditEntry[]> {
    return this.options.audit.tail(limit, sessionId, planId);
  }

  async connect(input: ConnectInput): Promise<Outcome> {
    const host = input.host.trim();
    const username = input.username.trim();
    const port = input.port ?? 22;
    if (!validHost(host) || !Number.isInteger(port) || port < 1 || port > 65535 || !validUser(username)) {
      return { status: "error", message: "Host, port, or username is invalid." };
    }
    if (input.privateKeyPath?.includes("\0") || input.knownHostsPath?.includes("\0") || input.password?.includes("\0")) {
      return { status: "error", message: "A path or secret contains a null byte." };
    }
    const password = input.password && input.password.length > 0 ? input.password : undefined;
    if (!password && !input.privateKeyPath && input.useAgent !== true) {
      return { status: "error", message: "Login needs the account password. Pass it only to ssh_connect. It is not stored and it is not repeated." };
    }
    if (this.sessions.size >= this.maxSessions) {
      return { status: "error", message: `Too many SSH sessions (limit ${this.maxSessions}). Disconnect one first.` };
    }

    const authMethod = password ? "password" : input.privateKeyPath ? "private_key" : "agent";
    const connectOptions: SshConnectOptions = {
      host,
      port,
      username,
      password,
      privateKeyPath: password ? undefined : input.privateKeyPath,
      useAgent: password ? false : input.useAgent,
      knownHostsPath: input.knownHostsPath,
      readyTimeoutMs: input.readyTimeoutMs,
    };

    try {
      const connection = await this.options.transport.connect(connectOptions);
      const session: Session = {
        id: randomUUID(),
        host,
        port,
        username,
        authMethod,
        password,
        connectedAt: this.now().toISOString(),
        connection,
        tail: Promise.resolve(),
      };
      this.sessions.set(session.id, session);
      await this.record(session, {
        command: "(connect)",
        risk: "read-only",
        approval: "not_required",
        result: `connected using ${authMethod}`,
      });
      return {
        status: "ran",
        sessionId: session.id,
        host,
        port,
        user: username,
        command: "(connect)",
        risk: "read-only",
        approval: "not_required",
        message: `Connected to ${username}@${host}:${port}.`,
      };
    } catch (error) {
      const message = redactSecrets(error instanceof Error ? error.message : "connection failed", [input.password]);
      await this.options.audit.append({
        timestamp: this.now().toISOString(),
        host,
        user: username,
        command: "(connect)",
        risk: "read-only",
        approval: "denied",
        result: `connect failed: ${message}`,
      });
      return { status: "error", host, port, user: username, message };
    }
  }

  async disconnect(sessionId: string): Promise<Outcome> {
    const session = this.sessions.get(sessionId);
    if (!session) return { status: "error", message: "Unknown session." };
    this.sessions.delete(sessionId);
    for (const [id, pending] of this.pending) {
      if (pending.sessionId === sessionId) this.pending.delete(id);
    }
    await session.connection.end().catch(() => undefined);
    await this.record(session, {
      command: "(disconnect)",
      risk: "read-only",
      approval: "not_required",
      result: "disconnected",
    });
    return {
      status: "ran",
      sessionId,
      host: session.host,
      port: session.port,
      user: session.username,
      command: "(disconnect)",
      risk: "read-only",
      approval: "not_required",
      message: "Disconnected.",
    };
  }

  /**
   * Run a command, or refuse it. Mutating and destructive commands are not
   * sent to the host. Call approve() with the returned id after a human agrees.
   */
  async exec(input: ExecInput): Promise<Outcome> {
    const prepared = await this.prepare(input);
    if (prepared.outcome) return prepared.outcome;
    const { session, command, cwd, remote, risk, timeoutMs } = prepared.ready;
    if (risk.interactive) return this.refuseInteractive(session, command, risk);
    if (risk.level === "read-only") {
      return this.run(session, command, remote, cwd, risk, timeoutMs, "not_required");
    }
    return this.stage(session, command, remote, cwd, risk, timeoutMs);
  }

  /**
   * Run a command the connected MCP client says a human confirmed through
   * elicitation. The tool handler is the only caller. ssh_exec does not
   * accept a confirmation boolean from the model.
   */
  async execConfirmed(input: ExecInput): Promise<Outcome> {
    const prepared = await this.prepare(input);
    if (prepared.outcome) return prepared.outcome;
    const { session, command, cwd, remote, risk, timeoutMs } = prepared.ready;
    if (risk.interactive) return this.refuseInteractive(session, command, risk);
    if (risk.level === "read-only") {
      return this.run(session, command, remote, cwd, risk, timeoutMs, "not_required");
    }
    return this.run(session, command, remote, cwd, risk, timeoutMs, "approved");
  }

  async approve(approvalId: string, decision: "approve" | "deny"): Promise<Outcome> {
    const pending = this.pending.get(approvalId);
    if (!pending) {
      return { status: "error", message: "Unknown or already used approval. Ask for the command again." };
    }
    this.pending.delete(approvalId);
    const session = this.sessions.get(pending.sessionId);
    if (!session) {
      return { status: "error", approvalId, message: "The SSH session is gone. Connect again." };
    }
    if (this.now().getTime() > pending.expiresAt) {
      await this.record(session, {
        command: pending.command,
        risk: pending.risk.level,
        approval: "expired",
        result: "not executed; approval expired",
        approvalId,
      });
      return {
        status: "expired",
        sessionId: session.id,
        host: session.host,
        port: session.port,
        user: session.username,
        command: pending.command,
        cwd: pending.cwd,
        risk: pending.risk.level,
        reasons: pending.risk.reasons,
        approval: "expired",
        approvalId,
        message: "Approval expired. The command was not run.",
      };
    }
    if (decision === "deny") {
      await this.record(session, {
        command: pending.command,
        risk: pending.risk.level,
        approval: "denied",
        result: "not executed; human denied the command",
        approvalId,
      });
      return {
        status: "denied",
        sessionId: session.id,
        host: session.host,
        port: session.port,
        user: session.username,
        command: pending.command,
        cwd: pending.cwd,
        risk: pending.risk.level,
        reasons: pending.risk.reasons,
        approval: "denied",
        approvalId,
        message: "Denied. The command was not run.",
      };
    }
    return this.run(session, pending.command, pending.remoteCommand, pending.cwd, pending.risk, pending.timeoutMs, "approved", approvalId);
  }

  private async prepare(input: ExecInput): Promise<{ outcome: Outcome } | { outcome?: undefined; ready: { session: Session; command: string; cwd?: string; remote: string; risk: RiskAssessment; timeoutMs: number } }> {
    const session = this.sessions.get(input.sessionId);
    if (!session) return { outcome: { status: "error", message: "Unknown session. Call ssh_connect first." } };
    const command = input.command;
    if (typeof command !== "string" || command.trim().length === 0) {
      return { outcome: { status: "error", sessionId: session.id, message: "Command is empty." } };
    }
    if (command.length > MAX_COMMAND_CHARS || command.includes("\0")) {
      return { outcome: { status: "error", sessionId: session.id, message: "Command is too long or contains a null byte." } };
    }
    if (input.cwd?.includes("\0")) {
      return { outcome: { status: "error", sessionId: session.id, message: "cwd contains a null byte." } };
    }
      if (commandEmbedsSecret(command) || (session.password !== undefined && command.includes(session.password))) {
        await this.record(session, {
        command: "(refused secret on command line)",
        risk: "destructive",
        approval: "denied",
        result: "not executed; command contained a secret and was not stored",
      });
      return {
        outcome: {
          status: "error",
          sessionId: session.id,
          host: session.host,
          user: session.username,
          message: "The command looks like it contains a password, token, or private key. It was not run and the secret was not stored. Keep secrets off the command line.",
        },
      };
    }
    let remote: string;
    try {
      remote = remoteCommand(command, input.cwd);
    } catch (error) {
      return { outcome: { status: "error", message: error instanceof Error ? error.message : "bad cwd" } };
    }
    const timeoutMs = clampTimeout(input.timeoutMs);
    const risk = classifyCommand(command);
    return { ready: { session, command, cwd: input.cwd, remote, risk, timeoutMs } };
  }

  private async refuseInteractive(session: Session, command: string, risk: RiskAssessment): Promise<Outcome> {
    await this.record(session, {
      command,
      risk: risk.level,
      approval: "denied",
      result: "not executed; interactive commands are not supported",
    });
    return {
      status: "error",
      sessionId: session.id,
      host: session.host,
      port: session.port,
      user: session.username,
      command,
      risk: risk.level,
      reasons: risk.reasons,
      interactive: true,
      approval: "denied",
      message: "This command waits for a terminal. SSH with Approval only runs non-interactive commands. Use a batch flag, such as top -b -n 1 or ping -c 3.",
    };
  }

  private async stage(session: Session, command: string, remote: string, cwd: string | undefined, risk: RiskAssessment, timeoutMs: number): Promise<Outcome> {
    const approvalId = randomBytes(16).toString("hex");
    const expiresAt = this.now().getTime() + this.approvalTtlMs;
    this.pending.set(approvalId, { id: approvalId, sessionId: session.id, command, remoteCommand: remote, cwd, risk, timeoutMs, expiresAt });
    await this.record(session, {
      command,
      risk: risk.level,
      approval: "pending",
      result: "not executed; waiting for human approval",
      approvalId,
    });
    return {
      status: "approval_required",
      sessionId: session.id,
      host: session.host,
      port: session.port,
      user: session.username,
      command,
      cwd,
      risk: risk.level,
      reasons: risk.reasons,
      approval: "pending",
      approvalId,
      expiresAt: new Date(expiresAt).toISOString(),
      message: "Not executed. Ask the human to confirm this exact command, then call ssh_approve. Do not change the command and do not approve it yourself.",
    };
  }

  private async run(
    session: Session,
    command: string,
    remote: string,
    cwd: string | undefined,
    risk: RiskAssessment,
    timeoutMs: number,
    approval: ApprovalDecision,
    approvalId?: string,
    planId?: string,
  ): Promise<Outcome> {
    let result: ExecResult;
    try {
      result = await this.withSession(session, () => session.connection.exec(remote, timeoutMs));
    } catch (error) {
      const message = redactSecrets(error instanceof Error ? error.message : "exec failed", [session.password]);
      await this.record(session, {
        command,
        risk: risk.level,
        approval,
        result: `exec failed: ${message}`,
        approvalId,
        planId,
      });
      return {
        status: "error",
        sessionId: session.id,
        host: session.host,
        user: session.username,
        command,
        cwd,
        risk: risk.level,
        approval,
        approvalId,
        message,
      };
    }
    const stdout = redactSecrets(result.stdout, [session.password]);
    const stderr = redactSecrets(result.stderr, [session.password]);
    const summary = summarize(result.exitCode, result.timedOut, result.truncated, stdout, stderr);
    await this.record(session, { command, risk: risk.level, approval, result: summary, approvalId, planId });
    return {
      status: "ran",
      sessionId: session.id,
      host: session.host,
      port: session.port,
      user: session.username,
      command,
      cwd,
      risk: risk.level,
      reasons: risk.reasons,
      approval,
      approvalId,
      exitCode: result.exitCode,
      stdout,
      stderr,
      timedOut: result.timedOut,
      truncated: result.truncated,
      message: approval === "approved" ? "Approved command finished." : "Read-only command finished.",
    };
  }

  private async withSession<T>(session: Session, fn: () => Promise<T>): Promise<T> {
    const previous = session.tail;
    let release: () => void = () => undefined;
    session.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  /**
   * Store a change plan. Nothing is connected and nothing is executed.
   * Mutating and destructive plans stay pending until decidePlan approves them.
   */
  async proposePlan(input: PlanInput): Promise<PlanView> {
    const workflow = input.workflow ?? "change";
    const onFailure = input.onFailure ?? "continue";
    if (!validWorkflow(workflow)) {
      return { status: "error", message: "workflow must be a short lowercase name, such as change or rolling-restart." };
    }
    if (onFailure !== "continue" && onFailure !== "stop") {
      return { status: "error", message: "onFailure must be continue or stop." };
    }
    if (!input.hosts?.length || input.hosts.length > MAX_PLAN_HOSTS) {
      return { status: "error", message: `A plan needs 1 to ${MAX_PLAN_HOSTS} hosts.` };
    }
    if (!input.steps?.length || input.steps.length > MAX_PLAN_STEPS) {
      return { status: "error", message: `A plan needs 1 to ${MAX_PLAN_STEPS} steps.` };
    }

    const hosts: StoredPlanHost[] = [];
    const seen = new Set<string>();
    for (const target of input.hosts) {
      const resolved = this.resolvePlanHost(target);
      if ("error" in resolved) return { status: "error", message: resolved.error };
      const key = hostKey(resolved.host);
      if (seen.has(key)) return { status: "error", message: `Host ${key} is listed twice.` };
      seen.add(key);
      hosts.push(resolved.host);
    }

    const steps: StoredPlanStep[] = [];
    for (const step of input.steps) {
      const command = step.command;
      if (typeof command !== "string" || command.trim().length === 0) {
        return { status: "error", message: "A plan step is missing its command." };
      }
      if (command.length > MAX_COMMAND_CHARS || command.includes("\0") || step.cwd?.includes("\0")) {
        return { status: "error", message: "A plan step is too long or contains a null byte." };
      }
      if (commandEmbedsSecret(command) || hosts.some((item) => item.connect?.password && command.includes(item.connect.password))) {
        await this.auditPlan({
          host: hosts.map((host) => host.host).join(","),
          user: planUser(hosts),
          command: "(refused secret on command line)",
          risk: "destructive",
          approval: "denied",
          result: "plan not stored; a step contained a secret",
        });
        return {
          status: "error",
          message: "A plan step looks like it contains a password, token, or private key. The plan was not stored and the secret was not written down.",
        };
      }
      const risk = classifyCommand(command);
      if (risk.interactive) {
        return {
          status: "error",
          risk: risk.level,
          reasons: risk.reasons,
          message: "A plan step waits for a terminal. SSH with Approval only runs non-interactive commands. The plan was not stored.",
        };
      }
      let remote: string;
      try {
        remote = remoteCommand(command, step.cwd);
      } catch (error) {
        return { status: "error", message: error instanceof Error ? error.message : "bad cwd" };
      }
      steps.push({ command, cwd: step.cwd, remoteCommand: remote, timeoutMs: clampTimeout(step.timeoutMs), risk });
    }

    const level = maxRisk(steps.map((step) => step.risk.level));
    const reasons = unique(steps.flatMap((step) => step.risk.reasons));
    const plan: StoredPlan = {
      id: randomBytes(16).toString("hex"),
      workflow,
      onFailure,
      hosts,
      steps,
      risk: { level, reasons, interactive: false },
      fingerprint: planFingerprint({ workflow, onFailure, hosts, steps }),
      expiresAt: this.now().getTime() + this.approvalTtlMs,
    };
    this.plans.set(plan.id, plan);
    const approval: ApprovalDecision = level === "read-only" ? "not_required" : "pending";
    await this.auditPlan({
      host: hosts.map((host) => host.host).join(","),
      user: planUser(hosts),
      command: planCommand(plan),
      risk: level,
      approval,
      result: level === "read-only" ? "not executed; read-only plan is waiting for ssh_apply" : "not executed; waiting for approval of this exact plan",
      planId: plan.id,
    });
    return this.planView(plan, level === "read-only" ? "ready" : "approval_required", {
      approval,
      message: level === "read-only"
        ? "Nothing has run. This plan is read-only. Call ssh_apply to run these exact steps."
        : "Nothing has run. Ask the human to approve this exact plan, then call ssh_apply. A different command or host list needs a new plan.",
    });
  }

  /**
   * Approve, deny, or reject a plan. A mismatched command list or host list
   * does not run and does not consume the plan. Deny, expiry, and a completed
   * run cannot be reused.
   */
  async decidePlan(input: PlanApplyInput): Promise<PlanView> {
    const plan = this.plans.get(input.planId);
    if (!plan) {
      return { status: "error", planId: input.planId, message: "Unknown or already used plan. Propose it again." };
    }
    if (input.commands && !sameList(input.commands, plan.steps.map((step) => step.command))) {
      return this.rejectPlanMismatch(plan, "Those commands are not the stored plan. Nothing ran. Propose a new plan to change the commands.");
    }
    if (input.hosts && !sameList(input.hosts, plan.hosts.map((host) => hostKey(host)))) {
      return this.rejectPlanMismatch(plan, "That host list is not the stored plan. Nothing ran. Propose a new plan to change the hosts.");
    }
    if (this.now().getTime() > plan.expiresAt) {
      this.plans.delete(plan.id);
      await this.auditPlan({
        host: plan.hosts.map((host) => host.host).join(","),
        user: planUser(plan.hosts),
        command: planCommand(plan),
        risk: plan.risk.level,
        approval: "expired",
        result: "not executed; plan approval expired",
        planId: plan.id,
      });
      return this.planView(plan, "expired", { approval: "expired", message: "The plan expired. Nothing ran." });
    }
    if (input.decision === "deny") {
      this.plans.delete(plan.id);
      await this.auditPlan({
        host: plan.hosts.map((host) => host.host).join(","),
        user: planUser(plan.hosts),
        command: planCommand(plan),
        risk: plan.risk.level,
        approval: "denied",
        result: "not executed; human denied the plan",
        planId: plan.id,
      });
      return this.planView(plan, "denied", { approval: "denied", message: "Denied. Nothing ran on any host." });
    }
    this.plans.delete(plan.id);
    return this.executePlan(plan);
  }

  private resolvePlanHost(target: PlanHostInput): { host: StoredPlanHost } | { error: string } {
    if (target.sessionId) {
      const session = this.sessions.get(target.sessionId);
      if (!session) return { error: `Unknown session ${target.sessionId}. Connect it first, or name the host in the plan.` };
      if (target.host && target.host !== session.host) {
        return { error: `Session ${target.sessionId} is ${session.host}, not ${target.host}.` };
      }
      return {
        host: { sessionId: session.id, host: session.host, port: session.port, username: session.username },
      };
    }
    const host = target.host?.trim() ?? "";
    const username = target.username?.trim() ?? "";
    const port = target.port ?? 22;
    if (!validHost(host) || !validUser(username) || !Number.isInteger(port) || port < 1 || port > 65535) {
      return { error: "Each new host needs a valid host name, port, and username." };
    }
    if (target.privateKeyPath?.includes("\0") || target.knownHostsPath?.includes("\0") || target.password?.includes("\0")) {
      return { error: "A path or secret contains a null byte." };
    }
    const password = target.password && target.password.length > 0 ? target.password : undefined;
    if (!password && !target.privateKeyPath && target.useAgent !== true) {
      return { error: "This host needs a password or a private key." };
    }
    return {
      host: {
        host,
        port,
        username,
        connect: {
          host,
          port,
          username,
          password,
          privateKeyPath: password ? undefined : target.privateKeyPath,
          useAgent: password ? false : target.useAgent,
          knownHostsPath: target.knownHostsPath,
        },
      },
    };
  }

  private async rejectPlanMismatch(plan: StoredPlan, message: string): Promise<PlanView> {
    await this.auditPlan({
      host: plan.hosts.map((host) => host.host).join(","),
      user: planUser(plan.hosts),
      command: planCommand(plan),
      risk: plan.risk.level,
      approval: "denied",
      result: "not executed; presented command or host list did not match the stored plan",
      planId: plan.id,
    });
    return { status: "mismatch", planId: plan.id, fingerprint: plan.fingerprint, risk: plan.risk.level, message };
  }

  private planView(plan: StoredPlan, status: PlanView["status"], extra: Partial<PlanView>): PlanView {
    return {
      status,
      planId: plan.id,
      workflow: plan.workflow,
      onFailure: plan.onFailure,
      risk: plan.risk.level,
      reasons: plan.risk.reasons,
      fingerprint: plan.fingerprint,
      expiresAt: new Date(plan.expiresAt).toISOString(),
      hosts: plan.hosts.map((host) => ({
        key: hostKey(host),
        host: host.host,
        port: host.port,
        user: host.username,
        sessionId: host.sessionId,
      })),
      steps: plan.steps.map((step) => ({ command: step.command, cwd: step.cwd, risk: step.risk.level })),
      ...extra,
    };
  }

  private async executePlan(plan: StoredPlan): Promise<PlanView> {
    const approval: ApprovalDecision = plan.risk.level === "read-only" ? "not_required" : "approved";
    const results: PlanHostResult[] = [];
    let stop = false;
    for (const target of plan.hosts) {
      const hostResult: PlanHostResult = {
        host: target.host,
        port: target.port,
        user: target.username,
        sessionId: target.sessionId,
        ok: true,
        steps: [],
      };
      results.push(hostResult);
      if (stop) {
        hostResult.ok = false;
        for (const step of plan.steps) {
          hostResult.steps.push({ command: step.command, status: "skipped", exitCode: null, message: "skipped because an earlier host failed and onFailure is stop" });
          await this.auditPlan({
            host: target.host,
            user: target.username,
            command: step.command,
            risk: step.risk.level,
            approval,
            result: "skipped because an earlier host failed and onFailure is stop",
            planId: plan.id,
            sessionId: target.sessionId,
          });
        }
        continue;
      }
      let session = target.sessionId ? this.sessions.get(target.sessionId) : undefined;
      if (target.sessionId && !session) {
        hostResult.ok = false;
        for (const [index, step] of plan.steps.entries()) {
          hostResult.steps.push({
            command: step.command,
            status: index === 0 ? "failed" : "skipped",
            exitCode: null,
            message: index === 0 ? "The SSH session is gone. Nothing ran on this host." : "skipped because the session is gone",
          });
        }
        await this.auditPlan({
          host: target.host,
          user: target.username,
          command: planCommand(plan),
          risk: plan.risk.level,
          approval,
          result: "not executed; session is gone",
          planId: plan.id,
          sessionId: target.sessionId,
        });
        if (plan.onFailure === "stop") stop = true;
        continue;
      }
      if (!session && target.connect) {
        const connected = await this.connect(target.connect);
        if (connected.status !== "ran" || !connected.sessionId) {
          hostResult.ok = false;
          hostResult.steps.push({ command: plan.steps[0]?.command ?? "", status: "failed", exitCode: null, message: connected.message ?? "connection failed" });
          await this.auditPlan({
            host: target.host,
            user: target.username,
            command: planCommand(plan),
            risk: plan.risk.level,
            approval,
            result: `not executed; connect failed: ${connected.message ?? "connection failed"}`,
            planId: plan.id,
          });
          if (plan.onFailure === "stop") stop = true;
          continue;
        }
        session = this.sessions.get(connected.sessionId);
        hostResult.sessionId = connected.sessionId;
      }
      if (!session) {
        hostResult.ok = false;
        continue;
      }
      let skipRest = false;
      for (const step of plan.steps) {
        if (skipRest) {
          hostResult.steps.push({ command: step.command, status: "skipped", exitCode: null, message: "skipped because an earlier step on this host failed" });
          await this.auditPlan({
            host: session.host,
            user: session.username,
            command: step.command,
            risk: step.risk.level,
            approval,
            result: "skipped because an earlier step on this host failed",
            planId: plan.id,
            sessionId: session.id,
          });
          continue;
        }
        const outcome = await this.run(session, step.command, step.remoteCommand, step.cwd, step.risk, step.timeoutMs, approval, undefined, plan.id);
        const failed = outcome.status !== "ran" || (outcome.exitCode !== null && outcome.exitCode !== 0) || outcome.timedOut === true;
        hostResult.steps.push({
          command: step.command,
          status: failed ? "failed" : "ok",
          exitCode: outcome.exitCode ?? null,
          stdout: outcome.stdout,
          stderr: outcome.stderr,
          message: outcome.message,
        });
        if (failed) {
          hostResult.ok = false;
          skipRest = true;
          if (plan.onFailure === "stop") stop = true;
        }
      }
    }
    const failedHosts = results.filter((result) => !result.ok).length;
    const okHosts = results.length - failedHosts;
    await this.auditPlan({
      host: plan.hosts.map((host) => host.host).join(","),
      user: planUser(plan.hosts),
      command: planCommand(plan),
      risk: plan.risk.level,
      approval,
      result: `plan finished: ${okHosts} ${okHosts === 1 ? "host" : "hosts"} ok, ${failedHosts} failed`,
      planId: plan.id,
    });
    return this.planView(plan, "ran", {
      approval,
      results,
      message: failedHosts === 0 ? "Approved plan finished on every host." : `Plan finished with failures on ${failedHosts} host${failedHosts === 1 ? "" : "s"}.`,
    });
  }

  private async record(
    session: Pick<Session, "id" | "host" | "username" | "password">,
    fields: { command: string; risk: RiskLevel; approval: ApprovalDecision; result: string; approvalId?: string; planId?: string },
  ): Promise<void> {
    const secret = session.password;
    await this.options.audit.append({
      timestamp: this.now().toISOString(),
      host: session.host,
      user: session.username,
      command: redactSecrets(fields.command, [secret]),
      risk: fields.risk,
      approval: fields.approval,
      result: redactSecrets(fields.result, [secret]),
      sessionId: session.id,
      approvalId: fields.approvalId,
      planId: fields.planId,
    });
  }

  private async auditPlan(fields: Omit<AuditEntry, "timestamp">): Promise<void> {
    await this.options.audit.append({
      timestamp: this.now().toISOString(),
      ...fields,
    });
  }
}

function planUser(hosts: StoredPlanHost[]): string {
  const names = new Set(hosts.map((host) => host.username));
  return names.size === 1 ? hosts[0]?.username ?? "unknown" : "multiple";
}

function planCommand(plan: StoredPlan): string {
  const commands = plan.steps.map((step) => step.command).join(" ; ");
  return `(plan ${plan.workflow}) ${commands}`;
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function clampTimeout(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_TIMEOUT_MS;
  return Math.min(MAX_TIMEOUT_MS, Math.max(1000, Math.floor(value)));
}

function summarize(exitCode: number | null, timedOut: boolean, truncated: boolean, stdout: string, stderr: string): string {
  const preview = `${stdout}${stderr ? `\n${stderr}` : ""}`.slice(0, 500);
  const flags = [timedOut ? "timeout" : "", truncated ? "truncated" : ""].filter(Boolean).join(" ");
  return `exit ${exitCode ?? "null"}${flags ? ` ${flags}` : ""}: ${preview}`;
}
