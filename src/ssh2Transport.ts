import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Client, ClientChannel, ConnectConfig } from "ssh2";
import { hostListedInText, readKnownHostFiles, verifyPresentedKey } from "./knownHosts.js";
import { PRODUCT_NAME } from "./product.js";
import { redact, redactSecrets } from "./redact.js";
import {
  buffersToText,
  MAX_OUTPUT_BYTES,
  type ExecResult,
  type SshConnection,
  type SshConnectOptions,
  type SshTransport,
} from "./transport.js";

const require = createRequire(import.meta.url);
const ssh2 = require("ssh2") as { Client: new () => Client };

function knownHostPaths(explicit?: string): string[] {
  if (explicit) return [explicit];
  return [join(homedir(), ".ssh", "known_hosts"), "/etc/ssh/ssh_known_hosts"];
}

/**
 * Production SSH transport. Host keys are checked against known_hosts.
 * There is no option to skip that check. Password login is the primary
 * method. A private key or ssh-agent is optional and is used only when
 * no password is passed. The password is not written to disk here.
 */
export class Ssh2Transport implements SshTransport {
  async connect(options: SshConnectOptions): Promise<SshConnection> {
    const files = knownHostPaths(options.knownHostsPath);
    const loaded = await readKnownHostFiles(files);
    if (loaded.texts.length === 0) {
      throw new Error(
        `known_hosts file not found (${loaded.missing.join(", ")}). Add the host with ssh-keyscan or a normal ssh login on a trusted network. ${PRODUCT_NAME} will not add it automatically and will not disable StrictHostKeyChecking.`,
      );
    }
    const listed = hostListedInText(loaded.texts, files, options.host, options.port);
    if (!listed.ok) throw new Error(listed.reason);

    const config: ConnectConfig = {
      host: options.host,
      port: options.port,
      username: options.username,
      readyTimeout: options.readyTimeoutMs ?? 15_000,
    };

    if (options.password) {
      config.password = options.password;
      config.authHandler = ["password"];
    } else if (options.privateKeyPath) {
      try {
        config.privateKey = await readFile(options.privateKeyPath);
      } catch {
        throw new Error(`Could not read the private key at ${options.privateKeyPath}.`);
      }
      const passphrase = process.env.SSH_MCP_KEY_PASSPHRASE;
      if (passphrase) config.passphrase = passphrase;
      config.authHandler = ["publickey"];
    } else if (options.useAgent !== false) {
      const sock = process.env.SSH_AUTH_SOCK || (process.platform === "win32" ? "pageant" : undefined);
      if (!sock) {
        throw new Error(`No password, private key, or SSH_AUTH_SOCK. ${PRODUCT_NAME} cannot log in.`);
      }
      config.agent = sock;
      config.authHandler = ["agent"];
    } else {
      throw new Error(`No password or private key. ${PRODUCT_NAME} cannot log in.`);
    }

    let verdict = `${PRODUCT_NAME} rejected the host key. StrictHostKeyChecking stays on.`;
    config.hostVerifier = (key: Buffer) => {
      const decision = verifyPresentedKey(loaded.texts, files, options.host, options.port, key);
      if (!decision.ok) {
        verdict = decision.reason;
        return false;
      }
      return true;
    };

    const client = new ssh2.Client();
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (error: Error) => {
        if (settled) return;
        settled = true;
        client.end();
        reject(error);
      };
      client.on("ready", () => {
        if (settled) return;
        settled = true;
        resolve();
      });
      client.on("error", (error: Error) => {
        const message = /verification failed|host key/i.test(error.message) ? verdict : error.message;
        fail(new Error(redactSecrets(message, [options.password])));
      });
      client.connect(config);
    });

    return new Ssh2Connection(client);
  }
}

class Ssh2Connection implements SshConnection {
  constructor(private readonly client: Client) {}

  exec(command: string, timeoutMs: number): Promise<ExecResult> {
    return new Promise((resolve, reject) => {
      this.client.exec(command, (error, stream) => {
        if (error) {
          reject(new Error(redact(error.message)));
          return;
        }
        collectExec(stream, timeoutMs).then(resolve, reject);
      });
    });
  }

  async end(): Promise<void> {
    this.client.end();
  }
}

function collectExec(stream: ClientChannel, timeoutMs: number): Promise<ExecResult> {
  return new Promise((resolve, reject) => {
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let total = 0;
    let truncated = false;
    let exitCode: number | null = null;
    let signal: string | null = null;
    let timedOut = false;
    let settled = false;

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        reject(error);
        return;
      }
      const stdoutText = buffersToText(stdout).text;
      const stderrText = buffersToText(stderr).text;
      resolve({
        stdout: truncated ? `${stdoutText}\n[output truncated]` : stdoutText,
        stderr: stderrText,
        exitCode,
        signal,
        timedOut,
        truncated,
      });
    };

    const take = (chunk: Buffer, sink: Buffer[]) => {
      if (truncated) return;
      if (total + chunk.length > MAX_OUTPUT_BYTES) {
        const room = MAX_OUTPUT_BYTES - total;
        if (room > 0) sink.push(chunk.subarray(0, room));
        total = MAX_OUTPUT_BYTES;
        truncated = true;
        stream.close();
        return;
      }
      sink.push(chunk);
      total += chunk.length;
    };

    const timer = setTimeout(() => {
      timedOut = true;
      signal = signal ?? "TERM";
      stream.close();
      finish();
    }, timeoutMs);

    stream.on("data", (chunk: Buffer) => take(chunk, stdout));
    stream.stderr.on("data", (chunk: Buffer) => take(chunk, stderr));
    stream.on("exit", (code: number | null, sig?: string) => {
      if (code === null) signal = sig ?? signal;
      else exitCode = code;
    });
    stream.on("close", () => finish());
    stream.on("error", (error: Error) => finish(new Error(redact(error.message))));
  });
}
