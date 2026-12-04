import { chmod, mkdir, open, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { redact } from "./redact.js";
export function defaultAuditPath() {
    const override = process.env.SSH_MCP_AUDIT_LOG;
    if (override && override.trim())
        return override.trim();
    return join(homedir(), ".local", "state", "ssh-with-approval", "audit.jsonl");
}
function sanitize(entry) {
    return {
        ...entry,
        command: redact(entry.command),
        result: redact(entry.result),
        host: redact(entry.host),
        user: redact(entry.user),
    };
}
export class AuditLog {
    filePath;
    constructor(filePath) {
        this.filePath = filePath;
    }
    get path() {
        return this.filePath;
    }
    async append(entry) {
        const dir = dirname(this.filePath);
        await mkdir(dir, { recursive: true, mode: 0o700 });
        const line = `${JSON.stringify(sanitize(entry))}\n`;
        const handle = await open(this.filePath, "a", 0o600);
        try {
            await handle.appendFile(line);
        }
        finally {
            await handle.close();
        }
        await chmod(this.filePath, 0o600).catch(() => undefined);
    }
    async tail(limit, sessionId, planId) {
        const capped = Math.min(200, Math.max(1, limit));
        let info;
        try {
            info = await stat(this.filePath);
        }
        catch {
            return [];
        }
        const readSize = Math.min(info.size, 1_000_000);
        const handle = await open(this.filePath, "r");
        try {
            const buffer = Buffer.alloc(readSize);
            await handle.read(buffer, 0, readSize, info.size - readSize);
            const text = buffer.toString("utf8");
            const lines = text.split("\n").filter((line) => line.trim().startsWith("{"));
            const entries = [];
            for (const line of lines) {
                try {
                    const parsed = JSON.parse(line);
                    if (sessionId && parsed.sessionId !== sessionId)
                        continue;
                    if (planId && parsed.planId !== planId)
                        continue;
                    entries.push(parsed);
                }
                catch {
                    // Skip a torn line at the start of a partial tail read.
                }
            }
            return entries.slice(-capped);
        }
        finally {
            await handle.close();
        }
    }
}
//# sourceMappingURL=audit.js.map