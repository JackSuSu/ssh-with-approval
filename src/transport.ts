export interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: string | null;
  timedOut: boolean;
  truncated: boolean;
}

export interface SshConnectOptions {
  host: string;
  port: number;
  username: string;
  /** Held only in memory for the SSH login. Never log or persist this. */
  password?: string;
  privateKeyPath?: string;
  useAgent?: boolean;
  knownHostsPath?: string;
  readyTimeoutMs?: number;
}

export interface SshConnection {
  exec(command: string, timeoutMs: number): Promise<ExecResult>;
  end(): Promise<void>;
}

export interface SshTransport {
  connect(options: SshConnectOptions): Promise<SshConnection>;
}

export const MAX_OUTPUT_BYTES = 200_000;

export function buffersToText(chunks: Buffer[]): { text: string; binary: boolean } {
  const body = Buffer.concat(chunks);
  if (body.includes(0)) {
    return { text: `[binary output omitted, ${body.length} bytes]`, binary: true };
  }
  return { text: body.toString("utf8"), binary: false };
}
