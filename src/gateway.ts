import { randomBytes, randomUUID } from "node:crypto";
import { AuditLog, type ApprovalDecision, type AuditEntry } from "./audit.js";
import { classifyCommand, type RiskAssessment, type RiskLevel } from "./classify.js";
import { PRODUCT_NAME } from "./product.js";
import { commandEmbedsSecret, redact } from "./redact.js";
import type { ExecResult, SshConnectOptions, SshConnection, SshTransport } from "./transport.js";

const MAX_COMMAND_CHARS = 16_384;
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_TIMEOUT_MS = 120_000;
const DEFAULT_APPROVAL_TTL_MS = 5 * 60 * 1000;
const DEFAULT_MAX_SESSIONS = 8;

export interface ConnectInput {
  host: string;
  port?: number;
  username: string;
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
  authMethod: "private_key" | "agent";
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

  async readAudit(limit: number, sessionId?: string): Promise<AuditEntry[]> {
    return this.options.audit.tail(limit, sessionId);
  }

  async connect(input: ConnectInput): Promise<Outcome> {
    const host = input.host.trim();
    const username = input.username.trim();
    const port = input.port ?? 22;
    if (!validHost(host) || !Number.isInteger(port) || port < 1 || port > 65535 || !validUser(username)) {
      return { status: "error", message: "Host, port, or username is invalid." };
    }
    if (input.privateKeyPath?.includes("\0") || input.knownHostsPath?.includes("\0")) {
      return { status: "error", message: "A path contains a null byte." };
    }
    if (!input.privateKeyPath && input.useAgent === false) {
      return { status: "error", message: `${PRODUCT_NAME} needs a private key path or ssh-agent. It does not accept a password.` };
    }
    if (this.sessions.size >= this.maxSessions) {
      return { status: "error", message: `Too many SSH sessions (limit ${this.maxSessions}). Disconnect one first.` };
    }

    const authMethod = input.privateKeyPath ? "private_key" : "agent";
    const connectOptions: SshConnectOptions = {
      host,
      port,
      username,
      privateKeyPath: input.privateKeyPath,
      useAgent: input.useAgent,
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
      const message = redact(error instanceof Error ? error.message : "connection failed");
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
    if (commandEmbedsSecret(command)) {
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
  ): Promise<Outcome> {
    let result: ExecResult;
    try {
      result = await this.withSession(session, () => session.connection.exec(remote, timeoutMs));
    } catch (error) {
      const message = redact(error instanceof Error ? error.message : "exec failed");
      await this.record(session, {
        command,
        risk: risk.level,
        approval,
        result: `exec failed: ${message}`,
        approvalId,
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
    const stdout = redact(result.stdout);
    const stderr = redact(result.stderr);
    const summary = summarize(result.exitCode, result.timedOut, result.truncated, stdout, stderr);
    await this.record(session, { command, risk: risk.level, approval, result: summary, approvalId });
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

  private async record(
    session: Pick<Session, "id" | "host" | "username">,
    fields: { command: string; risk: RiskLevel; approval: ApprovalDecision; result: string; approvalId?: string },
  ): Promise<void> {
    await this.options.audit.append({
      timestamp: this.now().toISOString(),
      host: session.host,
      user: session.username,
      command: fields.command,
      risk: fields.risk,
      approval: fields.approval,
      result: fields.result,
      sessionId: session.id,
      approvalId: fields.approvalId,
    });
  }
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
