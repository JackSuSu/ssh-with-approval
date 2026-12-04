const RANK = {
    "read-only": 0,
    mutate: 1,
    destructive: 2,
};
class ParseError extends Error {
}
function blank() {
    return { level: "read-only", reasons: [], interactive: false };
}
function withLevel(level, reason, interactive = false) {
    return { level, reasons: reason ? [reason] : [], interactive };
}
function merge(left, right) {
    const level = RANK[left.level] >= RANK[right.level] ? left.level : right.level;
    const reasons = [...left.reasons];
    for (const reason of right.reasons) {
        if (reason && !reasons.includes(reason))
            reasons.push(reason);
    }
    return { level, reasons, interactive: left.interactive || right.interactive };
}
function base(command) {
    const name = command.split("/").pop() ?? command;
    return name;
}
function isSecretPath(raw) {
    const path = raw.trim();
    if (!path || path === "-")
        return false;
    const name = path.split("/").filter(Boolean).pop() ?? path;
    if (name === ".env" || name.startsWith(".env."))
        return true;
    if (/\.(pem|key|p12|pfx|kdbx)$/i.test(name))
        return true;
    if (/^id_(rsa|dsa|ecdsa|ed25519)$/.test(name))
        return true;
    if (name === "shadow" || name === "gshadow" || name === "sudoers")
        return true;
    if (name === ".netrc" || name === ".pgpass" || name === ".my.cnf" || name === ".npmrc" || name === ".pypirc") {
        return true;
    }
    if (name === "authorized_keys" || name === "authorized_keys2")
        return true;
    if (name === "credentials" || name === "credentials.json" || name === "service-account.json")
        return true;
    if (path.includes(".aws/") || path.includes("/.aws"))
        return true;
    if (path.includes(".kube/") || path.includes("/.kube"))
        return true;
    if (/\/proc\/(?:\d+|self)\/environ$/.test(path))
        return true;
    return false;
}
function isDevicePath(path) {
    return /^\/dev\/(sd[a-z]|nvme|mmcblk|xvd|hd[a-z]|vd[a-z]|disk|mapper\/|dm-|loop|md)/.test(path);
}
function isDestructiveWriteTarget(path) {
    if (path === "/" || path === "/*")
        return true;
    if (isDevicePath(path) || path === "/dev/null")
        return true;
    if (isSecretPath(path))
        return true;
    if (path === "/etc/passwd" || path === "/etc/group" || path === "/etc/fstab")
        return true;
    if (path === "/boot" || path.startsWith("/boot/"))
        return true;
    return false;
}
function fileArgs(argv) {
    const out = [];
    for (let i = 1; i < argv.length; i += 1) {
        const arg = argv[i] ?? "";
        if (arg === "--") {
            out.push(...argv.slice(i + 1));
            break;
        }
        if (!arg.startsWith("-"))
            out.push(arg);
    }
    return out;
}
function readSubstitution(input, openParen) {
    let depth = 1;
    let i = openParen + 1;
    let quote = null;
    while (i < input.length) {
        const ch = input[i] ?? "";
        if (quote === "'") {
            if (ch === "'")
                quote = null;
            i += 1;
            continue;
        }
        if (quote === '"') {
            if (ch === "\\" && i + 1 < input.length) {
                i += 2;
                continue;
            }
            if (ch === '"')
                quote = null;
            i += 1;
            continue;
        }
        if (ch === "'") {
            quote = "'";
            i += 1;
            continue;
        }
        if (ch === '"') {
            quote = '"';
            i += 1;
            continue;
        }
        if (ch === "\\") {
            i += 2;
            continue;
        }
        if (ch === "$" && input[i + 1] === "(") {
            depth += 1;
            i += 2;
            continue;
        }
        if (ch === "(") {
            depth += 1;
            i += 1;
            continue;
        }
        if (ch === ")") {
            depth -= 1;
            if (depth === 0)
                return { inner: input.slice(openParen + 1, i), end: i + 1 };
        }
        i += 1;
    }
    throw new ParseError("unbalanced command substitution");
}
function readBacktick(input, start) {
    let i = start + 1;
    let inner = "";
    while (i < input.length) {
        const ch = input[i] ?? "";
        if (ch === "\\") {
            const next = input[i + 1];
            if (next === undefined)
                throw new ParseError("trailing escape");
            inner += next;
            i += 2;
            continue;
        }
        if (ch === "`")
            return { inner, end: i + 1 };
        inner += ch;
        i += 1;
    }
    throw new ParseError("unbalanced backtick");
}
function matchOperator(input, index) {
    const three = input.slice(index, index + 3);
    const two = input.slice(index, index + 2);
    if (three === "&>>")
        return { kind: "redir", redirect: "append", len: 3 };
    if (two === ">>" || two === "&>>")
        return { kind: "redir", redirect: "append", len: 2 };
    if (two === ">&" || two === ">|" || two === "&>" || two === "<>")
        return { kind: "redir", redirect: "write", len: 2 };
    if (two === "<&")
        return { kind: "redir", redirect: "read", len: 2 };
    if (two === "&&")
        return { kind: "sep", sep: "and", len: 2 };
    if (two === "||")
        return { kind: "sep", sep: "or", len: 2 };
    if (two === "|&")
        return { kind: "sep", sep: "pipe", len: 2 };
    const ch = input[index];
    if (ch === ">")
        return { kind: "redir", redirect: "write", len: 1 };
    if (ch === "<")
        return { kind: "redir", redirect: "read", len: 1 };
    if (ch === "|")
        return { kind: "sep", sep: "pipe", len: 1 };
    if (ch === ";")
        return { kind: "sep", sep: "seq", len: 1 };
    if (ch === "&")
        return { kind: "sep", sep: "bg", len: 1 };
    return null;
}
function parsePieces(input) {
    const pieces = [];
    let words = [];
    let redirects = [];
    let buf = "";
    let subs = [];
    let pending = null;
    let sep = "start";
    let quote = null;
    let i = 0;
    const flushWord = () => {
        if (buf.length === 0 && subs.length === 0 && pending === null)
            return;
        const word = { text: buf, substitutions: subs };
        buf = "";
        subs = [];
        if (pending) {
            redirects.push({ kind: pending, target: word });
            pending = null;
            return;
        }
        if (word.text.length > 0 || word.substitutions.length > 0)
            words.push(word);
    };
    const flushPiece = (next) => {
        flushWord();
        if (words.length > 0 || redirects.length > 0) {
            pieces.push({ separatorBefore: sep, words, redirects });
        }
        words = [];
        redirects = [];
        sep = next;
    };
    while (i < input.length) {
        const ch = input[i] ?? "";
        if (quote === "'") {
            if (ch === "'")
                quote = null;
            else
                buf += ch;
            i += 1;
            continue;
        }
        if (quote === '"') {
            if (ch === "\\") {
                const next = input[i + 1];
                if (next === undefined)
                    throw new ParseError("trailing escape");
                if (next === "$" || next === "`" || next === '"' || next === "\\" || next === "\n") {
                    if (next !== "\n")
                        buf += next;
                    i += 2;
                    continue;
                }
            }
            if (ch === '"') {
                quote = null;
                i += 1;
                continue;
            }
            if (ch === "$" && input[i + 1] === "(") {
                const sub = readSubstitution(input, i + 1);
                subs.push(sub.inner);
                i = sub.end;
                continue;
            }
            if (ch === "`") {
                const sub = readBacktick(input, i);
                subs.push(sub.inner);
                i = sub.end;
                continue;
            }
            buf += ch;
            i += 1;
            continue;
        }
        if (ch === "\\") {
            const next = input[i + 1];
            if (next === undefined)
                throw new ParseError("trailing escape");
            if (next !== "\n")
                buf += next;
            i += 2;
            continue;
        }
        if (ch === "'") {
            quote = "'";
            i += 1;
            continue;
        }
        if (ch === '"') {
            quote = '"';
            i += 1;
            continue;
        }
        if (ch === "$" && input[i + 1] === "(") {
            const sub = readSubstitution(input, i + 1);
            subs.push(sub.inner);
            i = sub.end;
            continue;
        }
        if (ch === "`") {
            const sub = readBacktick(input, i);
            subs.push(sub.inner);
            i = sub.end;
            continue;
        }
        if (ch === "#" && buf.length === 0 && subs.length === 0) {
            while (i < input.length && input[i] !== "\n")
                i += 1;
            continue;
        }
        if (ch === " " || ch === "\t" || ch === "\r") {
            if (pending && buf.length === 0 && subs.length === 0) {
                i += 1;
                continue;
            }
            flushWord();
            i += 1;
            continue;
        }
        if (ch === "\n") {
            flushPiece("seq");
            i += 1;
            continue;
        }
        if (input.startsWith("<<", i))
            throw new ParseError("heredoc");
        const op = matchOperator(input, i);
        if (op) {
            if (op.kind === "redir") {
                flushWord();
                pending = op.redirect;
                i += op.len;
                continue;
            }
            flushPiece(op.sep);
            i += op.len;
            continue;
        }
        buf += ch;
        i += 1;
    }
    if (quote)
        throw new ParseError("unbalanced quotes");
    if (pending && buf.length === 0 && subs.length === 0)
        throw new ParseError("redirect is missing a target");
    flushPiece("seq");
    return pieces;
}
const READ_ONLY = new Set([
    "ls", "dir", "cat", "head", "tail", "tac", "nl", "grep", "egrep", "fgrep", "rg",
    "pwd", "whoami", "id", "groups", "uname", "hostname", "date", "uptime", "w", "who",
    "last", "lastlog", "df", "du", "free", "vmstat", "iostat", "mpstat", "sar", "pidstat",
    "ps", "pgrep", "pstree", "ss", "netstat", "dig", "nslookup", "host", "dmesg",
    "lsblk", "lscpu", "lsmod", "lsusb", "lspci", "lsof", "findmnt", "blkid", "stat",
    "file", "wc", "which", "whereis", "basename", "dirname", "realpath", "readlink",
    "cut", "sort", "uniq", "tr", "column", "fold", "fmt", "paste", "join", "comm",
    "diff", "cmp", "jq", "sha256sum", "sha1sum", "md5sum", "cksum", "sha512sum",
    "true", "false", "test", "[", "echo", "printf", "nproc", "arch", "getconf",
    "users", "tty", "cd", "type", ":", "uname", "hostnamectl", "timedatectl",
    "getfacl", "lsattr", "basename",
]);
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "ksh", "fish", "csh", "tcsh"]);
const INTERPRETERS = new Set(["python", "python2", "python3", "node", "nodejs", "perl", "ruby", "php", "lua"]);
const WRAPPERS = new Set([
    "sudo", "doas", "command", "time", "nice", "nohup", "stdbuf", "timeout",
    "ionice", "fakeroot", "setsid", "exec", "busybox", "env",
]);
function stripAssignments(argv) {
    let i = 0;
    while (i < argv.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[i] ?? ""))
        i += 1;
    return argv.slice(i);
}
function takeOptionArg(argv, index, optionsWithValues) {
    const arg = argv[index] ?? "";
    if (optionsWithValues.has(arg))
        return index + 2;
    return index + 1;
}
function unwrap(argv) {
    let current = [...argv];
    let guard = 0;
    while (current.length > 0 && guard < 16) {
        guard += 1;
        const cmd = base(current[0] ?? "");
        if (!WRAPPERS.has(cmd))
            break;
        if (cmd === "env") {
            let i = 1;
            while (i < current.length) {
                const arg = current[i] ?? "";
                if (arg === "--") {
                    i += 1;
                    break;
                }
                if (arg === "-u" || arg === "--unset") {
                    i += 2;
                    continue;
                }
                if (arg === "-i" || arg === "--ignore-environment" || arg.startsWith("-")) {
                    i += 1;
                    continue;
                }
                if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(arg)) {
                    i += 1;
                    continue;
                }
                break;
            }
            if (i >= current.length)
                return { argv: ["env"], interactiveShell: false };
            current = current.slice(i);
            continue;
        }
        if ((cmd === "sudo" || cmd === "doas") && current.length === 1) {
            return { argv: current, interactiveShell: true };
        }
        if (cmd === "command" && (current[1] === "-v" || current[1] === "-V")) {
            return { argv: current, interactiveShell: false };
        }
        const withValues = new Set();
        if (cmd === "sudo" || cmd === "doas")
            ["-u", "-g", "-p", "-C", "-T", "-h", "-D", "-r", "-t", "-R"].forEach((f) => withValues.add(f));
        if (cmd === "timeout")
            ["-k", "-s", "--signal", "--kill-after"].forEach((f) => withValues.add(f));
        if (cmd === "nice")
            ["-n", "--adjustment"].forEach((f) => withValues.add(f));
        if (cmd === "ionice")
            ["-c", "-n", "-p"].forEach((f) => withValues.add(f));
        if (cmd === "stdbuf")
            ["-i", "-o", "-e"].forEach((f) => withValues.add(f));
        let i = 1;
        while (i < current.length && (current[i] ?? "").startsWith("-")) {
            const flag = current[i] ?? "";
            if (flag === "--") {
                i += 1;
                break;
            }
            i = takeOptionArg(current, i, withValues);
        }
        if (cmd === "timeout" && i < current.length && /^[0-9]/.test(current[i] ?? ""))
            i += 1;
        if ((cmd === "sudo" || cmd === "doas") && i >= current.length)
            return { argv: current, interactiveShell: true };
        current = current.slice(i);
    }
    return { argv: current, interactiveShell: false };
}
function helpOnly(argv) {
    const args = argv.slice(1);
    return args.length > 0 && args.every((arg) => arg === "--help" || arg === "--version" || arg === "--usage" || arg === "-h");
}
function classifySql(sql) {
    const source = sql.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--.*$/gm, " ");
    if (/\b(drop|truncate|delete)\b/i.test(source))
        return "destructive";
    if (/\b(insert|update|alter|create|replace|grant|revoke|merge|call|copy|into)\b/i.test(source))
        return "mutate";
    if (/\b(select|show|explain|describe|desc|with|values)\b/i.test(source))
        return "read-only";
    return "mutate";
}
function scriptMentionsDestructive(source) {
    return /\b(rm|mkfs|dd|shutdown|reboot|poweroff|halt|shred|wipefs|userdel)\b/.test(source)
        || /\bdrop\s+(table|database)\b/i.test(source);
}
function shellScript(argv) {
    if (!SHELLS.has(base(argv[0] ?? "")))
        return null;
    for (let i = 1; i < argv.length; i += 1) {
        const arg = argv[i] ?? "";
        if (arg === "--")
            continue;
        if (arg === "-c")
            return { kind: "script", script: argv[i + 1] ?? "" };
        if (arg.startsWith("-") && !arg.startsWith("--") && arg.includes("c")) {
            return { kind: "script", script: argv[i + 1] ?? "" };
        }
        if (!arg.startsWith("-"))
            return { kind: "file" };
    }
    return { kind: "interactive" };
}
function classifyGit(argv) {
    const args = argv.slice(1);
    let i = 0;
    while (i < args.length && (args[i] ?? "").startsWith("-")) {
        const arg = args[i] ?? "";
        if (arg === "-C" || arg === "-c" || arg === "--git-dir" || arg === "--work-tree" || arg === "--namespace") {
            i += 2;
            continue;
        }
        i += 1;
    }
    const sub = args[i];
    const rest = args.slice(i + 1);
    if (!sub)
        return withLevel("read-only", "git with no subcommand");
    if (["status", "log", "diff", "show", "blame", "rev-parse", "describe", "ls-files", "shortlog", "version", "help", "rev-list"].includes(sub)) {
        return withLevel("read-only", `git ${sub}`);
    }
    if (sub === "remote") {
        const action = rest.find((arg) => !arg.startsWith("-"));
        if (!action || action === "show")
            return withLevel("read-only", "git remote");
        if (["add", "remove", "rm", "rename", "set-url", "set-branches", "set-head"].includes(action)) {
            return withLevel("mutate", `git remote ${action}`);
        }
        return withLevel("read-only", "git remote");
    }
    if (sub === "branch") {
        if (rest.some((arg) => arg === "-D" || arg === "-d" || arg === "--delete")) {
            return withLevel("destructive", "git branch -d deletes a branch");
        }
        if (rest.some((arg) => !arg.startsWith("-")))
            return withLevel("mutate", "git branch creates or renames a branch");
        return withLevel("read-only", "git branch");
    }
    if (sub === "tag") {
        if (rest.some((arg) => arg === "-d" || arg === "--delete"))
            return withLevel("destructive", "git tag -d deletes a tag");
        if (rest.some((arg) => !arg.startsWith("-")))
            return withLevel("mutate", "git tag creates a tag");
        return withLevel("read-only", "git tag");
    }
    if (sub === "push") {
        if (rest.some((arg) => arg === "--force" || arg === "-f" || arg === "--force-with-lease" || arg === "--force-if-includes" || arg.startsWith("+"))) {
            return withLevel("destructive", "git push --force rewrites remote history");
        }
        return withLevel("mutate", "git push publishes commits");
    }
    if (sub === "reset") {
        if (rest.some((arg) => arg === "--hard" || arg === "--merge"))
            return withLevel("destructive", "git reset --hard discards local changes");
        return withLevel("mutate", "git reset");
    }
    if (sub === "clean")
        return withLevel("destructive", "git clean deletes untracked files");
    if (sub === "restore")
        return withLevel("destructive", "git restore discards working tree changes");
    if (sub === "checkout" || sub === "switch") {
        if (rest.includes("--") || rest.includes("-f") || rest.includes("--force")) {
            return withLevel("destructive", `git ${sub} -- discards local changes`);
        }
        return withLevel("mutate", `git ${sub} changes HEAD or the working tree`);
    }
    if (sub === "rm")
        return withLevel("destructive", "git rm deletes files");
    if (sub === "filter-branch" || sub === "filter-repo")
        return withLevel("destructive", `git ${sub} rewrites history`);
    if (sub === "config") {
        const values = rest.filter((arg) => !arg.startsWith("-"));
        const writes = rest.some((arg) => arg === "--unset" || arg === "--add" || arg === "--replace-all") || values.length >= 2;
        if (!writes)
            return withLevel("read-only", "git config read");
        return withLevel("mutate", "git config writes repository configuration");
    }
    if (["add", "commit", "merge", "rebase", "pull", "fetch", "stash", "clone", "init", "mv", "cherry-pick", "revert", "am", "apply"].includes(sub)) {
        return withLevel("mutate", `git ${sub}`);
    }
    return withLevel("mutate", `git ${sub} is not a read-only subcommand`);
}
function classifyDocker(argv) {
    let i = 1;
    while (i < argv.length && (argv[i] ?? "").startsWith("-")) {
        const flag = argv[i] ?? "";
        if (["-H", "--host", "-c", "--context", "-l", "--log-level"].includes(flag))
            i += 2;
        else
            i += 1;
    }
    const sub = argv[i];
    if (!sub)
        return withLevel("mutate", "docker");
    if (["ps", "images", "logs", "inspect", "top", "stats", "port", "info", "version", "diff", "history"].includes(sub)) {
        return withLevel("read-only", `docker ${sub}`);
    }
    if (sub === "image") {
        const action = argv[i + 1];
        if (action === "ls" || action === "list" || action === "inspect" || action === "history")
            return withLevel("read-only", "docker image " + action);
        if (action === "rm" || action === "prune")
            return withLevel("destructive", `docker image ${action}`);
        return withLevel("mutate", "docker image");
    }
    if (["system", "volume", "container", "network", "builder"].includes(sub)) {
        const action = argv[i + 1];
        if (action === "ls" || action === "list" || action === "inspect")
            return withLevel("read-only", `docker ${sub} ${action}`);
        if (action === "prune" || action === "rm")
            return withLevel("destructive", `docker ${sub} ${action}`);
        return withLevel("mutate", `docker ${sub} ${action ?? ""}`.trim());
    }
    if (["rm", "rmi", "kill", "prune"].includes(sub))
        return withLevel("destructive", `docker ${sub}`);
    if (sub === "exec") {
        let j = i + 1;
        while (j < argv.length && (argv[j] ?? "").startsWith("-")) {
            const flag = argv[j] ?? "";
            if (["-e", "-u", "-w", "--env", "--user", "--workdir"].includes(flag))
                j += 2;
            else
                j += 1;
        }
        j += 1;
        if (j >= argv.length)
            return withLevel("mutate", "docker exec");
        return merge(withLevel("mutate", "docker exec runs a command in a container"), classifyCommand(argv.slice(j).join(" "), 1));
    }
    if (sub === "compose") {
        const action = argv[i + 1] ?? "";
        if (["ps", "logs", "images", "top"].includes(action))
            return withLevel("read-only", `docker compose ${action}`);
        if (action === "down" || action === "rm")
            return withLevel("destructive", `docker compose ${action}`);
        return withLevel("mutate", `docker compose ${action}`.trim());
    }
    return withLevel("mutate", `docker ${sub}`);
}
function classifyKubectl(argv) {
    let i = 1;
    while (i < argv.length && (argv[i] ?? "").startsWith("-")) {
        const flag = argv[i] ?? "";
        if (["-n", "--namespace", "--context", "--kubeconfig", "--cluster", "--user", "-o", "--output"].includes(flag))
            i += 2;
        else
            i += 1;
    }
    const sub = argv[i];
    const rest = argv.slice(i + 1);
    if (!sub)
        return withLevel("mutate", "kubectl");
    if (sub === "delete")
        return withLevel("destructive", "kubectl delete");
    if (sub === "config")
        return withLevel("mutate", "kubectl config may print credentials");
    if (sub === "exec") {
        const split = rest.indexOf("--");
        const cmd = split >= 0 ? rest.slice(split + 1) : rest.slice(1);
        if (cmd.length === 0)
            return withLevel("mutate", "kubectl exec");
        return merge(withLevel("mutate", "kubectl exec"), classifyCommand(cmd.join(" "), 1));
    }
    if (sub === "get" && rest.some((arg) => arg === "secret" || arg === "secrets") && (argv.includes("-o") || argv.includes("--output"))) {
        return withLevel("mutate", "kubectl get secret with structured output may print credentials");
    }
    if (["get", "describe", "logs", "top", "explain", "api-resources", "api-versions", "version", "cluster-info", "diff"].includes(sub)) {
        return withLevel("read-only", `kubectl ${sub}`);
    }
    if (sub === "auth" && rest[0] === "can-i")
        return withLevel("read-only", "kubectl auth can-i");
    if (["apply", "create", "replace", "patch", "edit", "scale", "rollout", "annotate", "label", "taint", "cordon", "uncordon", "drain", "run", "expose", "set", "autoscale", "debug"].includes(sub)) {
        return withLevel("mutate", `kubectl ${sub}`);
    }
    return withLevel("mutate", `kubectl ${sub}`);
}
function classifyFind(argv) {
    let result = withLevel("read-only", "find");
    for (let i = 1; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === "-delete")
            result = merge(result, withLevel("destructive", "find -delete removes files"));
        if (arg === "-exec" || arg === "-execdir" || arg === "-ok" || arg === "-okdir") {
            const cmd = [];
            i += 1;
            while (i < argv.length && argv[i] !== ";" && argv[i] !== "+") {
                if (argv[i] !== "{}")
                    cmd.push(argv[i] ?? "");
                i += 1;
            }
            result = merge(result, cmd.length ? classifyCommand(cmd.join(" "), 1) : withLevel("mutate", "find -exec"));
        }
        if (arg === "-fprint" || arg === "-fprintf" || arg === "-fls")
            result = merge(result, withLevel("mutate", "find writes a file"));
    }
    return result;
}
function classifyXargs(argv) {
    let i = 1;
    while (i < argv.length && (argv[i] ?? "").startsWith("-")) {
        const flag = argv[i] ?? "";
        i += 1;
        if (["-I", "-a", "-E", "-e", "-L", "-n", "-P", "-s", "--replace", "--max-args", "--max-procs"].includes(flag))
            i += 1;
    }
    if (i >= argv.length)
        return withLevel("read-only", "xargs echoes its input");
    return classifyCommand(argv.slice(i).join(" "), 1);
}
function classifyTar(argv) {
    let mode = "";
    for (const arg of argv.slice(1)) {
        if (arg === "--delete")
            return withLevel("destructive", "tar --delete removes members from an archive");
        if (arg === "--list" || arg === "-t")
            mode = "t";
        if (arg === "--extract" || arg === "--get" || arg === "-x")
            mode = "x";
        if (arg === "--create" || arg === "-c")
            mode = "c";
        if (arg === "--diff" || arg === "--compare" || arg === "-d")
            mode = "d";
        if (arg === "--append" || arg === "-r" || arg === "-u" || arg === "--update")
            mode = "a";
        if (!arg.startsWith("-") && /^[acdtruxzjfvp]+$/.test(arg)) {
            if (arg.includes("x"))
                mode = "x";
            else if (arg.includes("c"))
                mode = "c";
            else if (arg.includes("r") || arg.includes("u"))
                mode = "a";
            else if (arg.includes("d") && !arg.includes("t"))
                mode = "d";
            else if (arg.includes("t"))
                mode = "t";
        }
    }
    if (mode === "t" || mode === "d")
        return withLevel("read-only", "tar lists or compares an archive");
    if (mode === "x" || mode === "c" || mode === "a")
        return withLevel("mutate", "tar writes files or an archive");
    return withLevel("mutate", "tar");
}
function classifyCurl(argv) {
    let method = "GET";
    let writes = false;
    let data = false;
    let head = false;
    for (let i = 1; i < argv.length; i += 1) {
        const flag = argv[i] ?? "";
        if (flag === "-I" || flag === "--head")
            head = true;
        if (flag === "--spider")
            head = true;
        if (["-d", "--data", "--data-raw", "--data-binary", "--data-urlencode", "-F", "--form", "-T", "--upload-file"].includes(flag))
            data = true;
        if (flag === "-o" || flag === "-O" || flag === "--output" || flag === "--remote-name")
            writes = true;
        if ((flag === "-X" || flag === "--request") && argv[i + 1])
            method = (argv[i + 1] ?? "").toUpperCase();
        if (flag.startsWith("-X") && flag.length > 2)
            method = flag.slice(2).toUpperCase();
    }
    if (data || writes || ["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
        return withLevel("mutate", "curl can change local or remote state");
    }
    if (head)
        return withLevel("read-only", "curl inspects headers");
    return withLevel("mutate", "curl is not treated as read-only");
}
function classifyPkg(argv) {
    const cmd = base(argv[0] ?? "");
    const sub = argv.slice(1).find((arg) => !arg.startsWith("-")) ?? "";
    if (["search", "show", "list", "info", "policy", "depends", "showpkg", "help", "moo"].includes(sub)) {
        return withLevel("read-only", `${cmd} ${sub}`);
    }
    if (["remove", "purge", "autoremove", "erase", "uninstall", "del"].includes(sub)) {
        return withLevel("destructive", `${cmd} ${sub} removes packages`);
    }
    if (!sub)
        return withLevel("mutate", cmd);
    return withLevel("mutate", `${cmd} ${sub}`);
}
function classifyChmod(argv) {
    const paths = fileArgs(argv).slice(1);
    const recursive = argv.some((arg) => arg === "-R" || arg === "--recursive");
    const system = (path) => path === "/" || path === "/*" || path === "/etc" || path === "/usr" || path === "/bin" || path === "/boot" || path === "/var";
    if (paths.some(system) || (recursive && paths.some((path) => system(path) || path.startsWith("/etc/") || path.startsWith("/usr/") || path.startsWith("/boot/")))) {
        return withLevel("destructive", "recursive or root-level mode or ownership change");
    }
    return withLevel("mutate", "changes mode or ownership");
}
function classifyBase(argv, depth) {
    if (helpOnly(argv))
        return withLevel("read-only", `${base(argv[0] ?? "")} help`);
    const cmd = base(argv[0] ?? "");
    const shell = shellScript(argv);
    if (shell) {
        if (shell.kind === "script") {
            if (!shell.script)
                return withLevel("mutate", "shell -c is missing a script");
            return classifyCommand(shell.script, depth + 1);
        }
        if (shell.kind === "file")
            return withLevel("mutate", "runs a shell script whose body is not visible");
        return withLevel("mutate", "opens an interactive shell", true);
    }
    if (INTERPRETERS.has(cmd)) {
        let script;
        for (let i = 1; i < argv.length; i += 1) {
            if ((argv[i] === "-c" || argv[i] === "-e") && argv[i + 1])
                script = argv[i + 1];
        }
        let result = withLevel("mutate", "interpreter execution needs approval");
        if (script) {
            result = merge(result, classifyCommand(script, depth + 1));
            if (scriptMentionsDestructive(script))
                result = merge(result, withLevel("destructive", "interpreter source mentions a destructive command"));
        }
        return result;
    }
    if (cmd === "sudo" || cmd === "doas")
        return withLevel("mutate", "sudo without a command opens a shell", true);
    if (cmd === "command")
        return withLevel("read-only", "command -v");
    if (cmd === "env" || cmd === "printenv" || cmd === "set")
        return withLevel("mutate", "prints the environment and may expose secrets");
    if (cmd === "history")
        return withLevel("mutate", "shell history may contain secrets");
    if (cmd === "export" || cmd === "unset" || cmd === "alias") {
        if (argv.includes("-p") || argv.length === 1)
            return withLevel("mutate", "prints shell state and may expose secrets");
        return withLevel("read-only", cmd);
    }
    if (cmd === "rm" || cmd === "unlink") {
        const root = fileArgs(argv).some((arg) => arg === "/" || arg === "/*" || arg === "~" || arg.startsWith("/"));
        return withLevel("destructive", root && argv.some((arg) => arg.includes("r") || arg === "--recursive") && fileArgs(argv).some((arg) => arg === "/" || arg === "/*")
            ? "rm deletes files, including a filesystem root"
            : "rm deletes files");
    }
    if (cmd === "rmdir")
        return withLevel("destructive", "rmdir removes directories");
    if (cmd.startsWith("mkfs") || cmd === "mke2fs" || cmd === "mkswap")
        return withLevel("destructive", `${cmd} formats a filesystem`);
    if (["dd", "shred", "wipe", "wipefs", "blkdiscard", "fdisk", "gdisk", "parted", "cfdisk", "sfdisk", "lvremove", "vgremove", "pvremove", "cryptsetup"].includes(cmd)) {
        return withLevel("destructive", `${cmd} can destroy data`);
    }
    if (["shutdown", "reboot", "poweroff", "halt", "telinit"].includes(cmd))
        return withLevel("destructive", `${cmd} stops the machine`);
    if (["userdel", "groupdel", "deluser", "delgroup"].includes(cmd))
        return withLevel("destructive", `${cmd} removes an account`);
    if (cmd === "passwd" || cmd === "chpasswd")
        return withLevel("destructive", "changes account credentials");
    if (cmd === "truncate")
        return withLevel("destructive", "truncate discards file contents");
    if (cmd === "git")
        return classifyGit(argv);
    if (cmd === "docker")
        return classifyDocker(argv);
    if (cmd === "kubectl")
        return classifyKubectl(argv);
    if (cmd === "find")
        return classifyFind(argv);
    if (cmd === "xargs")
        return classifyXargs(argv);
    if (cmd === "tar")
        return classifyTar(argv);
    if (cmd === "curl" || cmd === "wget")
        return cmd === "wget" && argv.includes("--spider") ? withLevel("read-only", "wget --spider") : cmd === "wget" ? withLevel("mutate", "wget is not treated as read-only") : classifyCurl(argv);
    if (["apt", "apt-get", "aptitude", "yum", "dnf", "apk", "zypper", "brew"].includes(cmd))
        return classifyPkg(argv);
    if (cmd === "pacman") {
        const flags = argv.slice(1).filter((arg) => arg.startsWith("-")).join(" ");
        if (flags.includes("R"))
            return withLevel("destructive", "pacman remove");
        if (/[SUD]/.test(flags.replace(/-/g, "")))
            return withLevel("mutate", "pacman changes packages");
        if (flags.includes("Q") || flags.includes("F") || argv.length === 1)
            return withLevel("read-only", "pacman query");
        return withLevel("mutate", "pacman");
    }
    if (cmd === "systemctl") {
        const verb = argv.slice(1).find((arg) => !arg.startsWith("-"));
        if (!verb)
            return withLevel("read-only", "systemctl");
        if (verb === "show-environment")
            return withLevel("mutate", "systemctl show-environment may print secrets");
        if (["status", "is-active", "is-failed", "is-enabled", "cat", "show", "list-units", "list-unit-files", "list-timers", "list-sockets", "list-jobs", "get-default", "list-dependencies", "help", "list-machines"].includes(verb)) {
            return withLevel("read-only", `systemctl ${verb}`);
        }
        if (["poweroff", "halt", "reboot", "kexec", "emergency", "rescue", "isolate", "soft-reboot"].includes(verb)) {
            return withLevel("destructive", `systemctl ${verb}`);
        }
        return withLevel("mutate", `systemctl ${verb}`);
    }
    if (cmd === "service") {
        const action = argv[2];
        if (action === "status")
            return withLevel("read-only", "service status");
        return withLevel("mutate", `service ${action ?? ""}`.trim());
    }
    if (cmd === "journalctl") {
        if (argv.some((arg) => arg.startsWith("--vacuum")))
            return withLevel("destructive", "journalctl --vacuum deletes logs");
        if (argv.some((arg) => arg === "--rotate" || arg === "--flush" || arg === "--sync"))
            return withLevel("mutate", "journalctl writes journal state");
        return withLevel("read-only", "journalctl");
    }
    if (cmd === "ip") {
        const args = argv.slice(1).filter((arg) => !arg.startsWith("-"));
        const object = args[0];
        const action = args[1];
        if (!object || object === "help")
            return withLevel("read-only", "ip");
        if (action === "flush")
            return withLevel("destructive", "ip flush removes addresses or routes");
        if (["show", "list", "ls", "get", "help", undefined].includes(action) && ["addr", "address", "a", "route", "r", "link", "l", "neigh", "rule"].includes(object)) {
            return withLevel("read-only", `ip ${object} ${action ?? "show"}`);
        }
        return withLevel("mutate", `ip ${object} ${action ?? ""}`.trim());
    }
    if (cmd === "iptables" || cmd === "ip6tables") {
        if (argv.some((arg) => ["-F", "--flush", "-X", "--delete-chain", "-P", "--policy"].includes(arg))) {
            return withLevel("destructive", `${cmd} flush or policy change`);
        }
        if (argv.some((arg) => ["-L", "--list", "-S", "--list-rules"].includes(arg)) || argv.length === 1) {
            return withLevel("read-only", `${cmd} list`);
        }
        return withLevel("mutate", `${cmd} changes packet filter rules`);
    }
    if (cmd === "nft") {
        if (argv.includes("list"))
            return withLevel("read-only", "nft list");
        if (argv.includes("flush") || (argv.includes("delete") && argv.includes("table")))
            return withLevel("destructive", "nft flush or delete");
        return withLevel("mutate", "nft");
    }
    if (cmd === "ufw") {
        if (argv.includes("status"))
            return withLevel("read-only", "ufw status");
        if (argv.includes("disable") || argv.includes("reset"))
            return withLevel("destructive", "ufw disable or reset");
        return withLevel("mutate", "ufw changes the firewall");
    }
    if (cmd === "sed") {
        if (argv.some((arg) => arg === "-i" || arg.startsWith("--in-place") || (arg.startsWith("-i") && arg !== "-i"))) {
            return withLevel("mutate", "sed -i edits files");
        }
        if (argv.some((arg) => arg === "-i"))
            return withLevel("mutate", "sed -i edits files");
        return withLevel("read-only", "sed");
    }
    if (cmd === "perl" && argv.some((arg) => arg === "-i" || arg.startsWith("-i")))
        return withLevel("mutate", "perl -i edits files");
    if (cmd === "awk" || cmd === "gawk" || cmd === "mawk") {
        const source = argv.join(" ");
        if (/system\s*\(/.test(source) || /print\s*>>?/.test(source))
            return withLevel("mutate", "awk may write or run commands");
        return withLevel("read-only", cmd);
    }
    if (cmd === "chmod" || cmd === "chown" || cmd === "chgrp")
        return classifyChmod(argv);
    if (cmd === "cp" || cmd === "mv" || cmd === "ln" || cmd === "install") {
        const args = fileArgs(argv);
        const dest = args[args.length - 1];
        if (dest && (isDevicePath(dest) || (cmd === "mv" && dest === "/dev/null") || isSecretPath(dest) || dest === "/etc/passwd")) {
            return withLevel("destructive", `${cmd} writes a device, credential, or system file`);
        }
        return withLevel("mutate", `${cmd} writes files`);
    }
    if (cmd === "mkdir" || cmd === "touch")
        return withLevel("mutate", `${cmd} creates files`);
    if (cmd === "tee") {
        const files = fileArgs(argv);
        if (files.length === 0)
            return withLevel("read-only", "tee copies stdin to stdout");
        if (files.some((file) => isDevicePath(file) || isDestructiveWriteTarget(file)))
            return withLevel("destructive", "tee writes a sensitive or device path");
        return withLevel("mutate", "tee writes files");
    }
    if (cmd === "mount") {
        if (fileArgs(argv).length === 0)
            return withLevel("read-only", "mount lists filesystems");
        return withLevel("mutate", "mount changes the filesystem table");
    }
    if (cmd === "umount" || cmd === "unmount")
        return withLevel("mutate", "umount");
    if (cmd === "sysctl") {
        if (argv.some((arg) => arg === "-w" || arg.startsWith("--write") || arg.includes("=")))
            return withLevel("mutate", "sysctl writes kernel parameters");
        return withLevel("read-only", "sysctl read");
    }
    if (cmd === "crontab") {
        if (argv.includes("-r"))
            return withLevel("destructive", "crontab -r removes the crontab");
        if (argv.includes("-l"))
            return withLevel("read-only", "crontab -l");
        return withLevel("mutate", "crontab edits a schedule", argv.includes("-e"));
    }
    if (cmd === "kill" || cmd === "pkill" || cmd === "killall") {
        if (argv.some((arg) => arg === "-l" || arg === "--list"))
            return withLevel("read-only", "kill -l lists signals");
        if (argv.includes("-0") || argv.includes("-s") && argv.includes("0"))
            return withLevel("read-only", "kill -0 checks that a process exists");
        return withLevel("destructive", `${cmd} sends a signal`);
    }
    if (cmd === "top") {
        if (argv.includes("-b") || argv.includes("--batch"))
            return withLevel("read-only", "top batch");
        return withLevel("read-only", "top without -b waits for input", true);
    }
    if (cmd === "ping" || cmd === "ping6") {
        if (!argv.includes("-c") && !argv.includes("--count"))
            return withLevel("read-only", "ping without a count does not exit", true);
        return withLevel("read-only", "ping");
    }
    if (["vim", "vi", "nvim", "nano", "emacs", "pico", "htop", "less", "more", "watch", "ftp", "sftp"].includes(cmd)) {
        return withLevel("mutate", `${cmd} is interactive`, true);
    }
    if (cmd === "ssh") {
        let i = 1;
        while (i < argv.length) {
            const arg = argv[i] ?? "";
            if (arg === "--") {
                i += 1;
                break;
            }
            if (!arg.startsWith("-"))
                break;
            if (["-p", "-i", "-l", "-o", "-F", "-J", "-b", "-c", "-m", "-w", "-S", "-E"].includes(arg))
                i += 2;
            else
                i += 1;
        }
        if (i >= argv.length)
            return withLevel("mutate", "ssh without a destination", true);
        i += 1;
        if (i >= argv.length)
            return withLevel("mutate", "ssh opens an interactive shell", true);
        return merge(withLevel("mutate", "ssh runs a command on another host"), classifyCommand(argv.slice(i).join(" "), depth + 1));
    }
    if (cmd === "scp")
        return withLevel("mutate", "scp copies files");
    if (cmd === "eval") {
        const script = argv.slice(1).join(" ");
        if (!script)
            return withLevel("mutate", "eval");
        return merge(withLevel("mutate", "eval"), classifyCommand(script, depth + 1));
    }
    if (cmd === "source" || cmd === ".")
        return withLevel("mutate", "sources a script");
    if (cmd === "mysql" || cmd === "mariadb" || cmd === "psql" || cmd === "sqlite3") {
        const flag = cmd === "psql" ? "-c" : cmd === "sqlite3" ? null : "-e";
        if (cmd === "sqlite3") {
            const sql = fileArgs(argv).slice(1).join(" ");
            if (!sql)
                return withLevel("mutate", "sqlite3 without a statement is interactive", true);
            return withLevel(classifySql(sql), "sqlite3 statement");
        }
        const index = argv.indexOf(flag ?? "-e");
        const long = argv.find((arg) => arg.startsWith("--execute=") || arg.startsWith("--command="));
        const sql = index >= 0 ? argv[index + 1] : long?.slice(long.indexOf("=") + 1);
        if (!sql)
            return withLevel("mutate", `${cmd} without a statement is interactive`, true);
        return withLevel(classifySql(sql), `${cmd} statement`);
    }
    if (cmd === "helm") {
        const sub = argv[1] ?? "";
        if (["uninstall", "delete", "del"].includes(sub))
            return withLevel("destructive", `helm ${sub}`);
        if (["list", "ls", "status", "get", "history", "show", "version", "search"].includes(sub))
            return withLevel("read-only", `helm ${sub}`);
        if (sub === "repo" && ["list", "ls"].includes(argv[2] ?? ""))
            return withLevel("read-only", "helm repo list");
        return withLevel("mutate", `helm ${sub}`.trim());
    }
    if (cmd === "terraform" || cmd === "tofu") {
        const sub = argv.slice(1).find((arg) => !arg.startsWith("-")) ?? "";
        if (sub === "destroy")
            return withLevel("destructive", `${cmd} destroy`);
        if (["plan", "show", "version", "validate", "output"].includes(sub))
            return withLevel("read-only", `${cmd} ${sub}`);
        if (sub === "state" && argv.includes("list"))
            return withLevel("read-only", `${cmd} state list`);
        if (sub === "fmt" && argv.includes("-check"))
            return withLevel("read-only", `${cmd} fmt -check`);
        return withLevel("mutate", `${cmd} ${sub}`.trim());
    }
    if (cmd === "useradd" || cmd === "usermod" || cmd === "groupadd" || cmd === "groupmod" || cmd === "adduser" || cmd === "addgroup") {
        return withLevel("mutate", `${cmd} changes accounts`);
    }
    if (READ_ONLY.has(cmd))
        return withLevel("read-only", `${cmd} is an allowlisted read`);
    return withLevel("mutate", `${cmd || "command"} is not in the read-only allowlist`);
}
function wordsToArgv(words) {
    return words.map((word) => word.text).filter((text) => text.length > 0);
}
function assessPiece(piece, depth) {
    let result = blank();
    const substitutions = [
        ...piece.words.flatMap((word) => word.substitutions),
        ...piece.redirects.flatMap((redir) => redir.target.substitutions),
    ];
    for (const source of substitutions)
        result = merge(result, classifyCommand(source, depth + 1));
    for (const redir of piece.redirects) {
        if (redir.kind === "read")
            continue;
        const target = redir.target.text;
        if (target === "-" || /^\d+$/.test(target))
            continue;
        result = merge(result, withLevel("mutate", `redirect writes ${target}`));
        if (isDestructiveWriteTarget(target))
            result = merge(result, withLevel("destructive", `redirect writes ${target}`));
    }
    const argv = wordsToArgv(piece.words);
    if (argv.length === 0) {
        if (result.reasons.length > 0)
            return result;
        return withLevel("mutate", "could not parse the command safely");
    }
    const stripped = stripAssignments(argv);
    const unwrapped = unwrap(stripped);
    if (unwrapped.interactiveShell) {
        result = merge(result, withLevel("mutate", "opens an interactive shell", true));
        return result;
    }
    if (unwrapped.argv.length === 0)
        return merge(result, withLevel("mutate", "could not parse the command safely"));
    result = merge(result, classifyBase(unwrapped.argv, depth));
    const secrets = fileArgs(unwrapped.argv).filter(isSecretPath);
    if (secrets.length > 0) {
        result = merge(result, withLevel("mutate", `touches credential material (${secrets[0]})`));
    }
    return result;
}
/**
 * Classify a shell command. Unknown commands and parse failures require
 * approval. This is a heuristic, not a sandbox.
 */
export function classifyCommand(input, depth = 0) {
    if (depth > 8)
        return withLevel("mutate", "command substitution is too deep to classify safely");
    if (input.includes("\0"))
        return withLevel("destructive", "command contains a null byte");
    const source = input.replaceAll("\r\n", "\n");
    if (source.trim().length === 0)
        return withLevel("mutate", "empty command");
    if (/:\(\)\s*\{/.test(source))
        return withLevel("destructive", "fork bomb");
    try {
        const pieces = parsePieces(source);
        if (pieces.length === 0)
            return withLevel("mutate", "could not parse the command safely");
        let result = blank();
        let pipedToShell = false;
        for (const piece of pieces) {
            const assessed = assessPiece(piece, depth);
            result = merge(result, assessed);
            if (piece.separatorBefore === "pipe") {
                const argv = unwrap(stripAssignments(wordsToArgv(piece.words))).argv;
                const cmd = base(argv[0] ?? "");
                if (SHELLS.has(cmd))
                    pipedToShell = true;
            }
        }
        if (pipedToShell) {
            result = {
                level: RANK[result.level] >= RANK.destructive ? result.level : "destructive",
                reasons: result.reasons.includes("pipes a stream into a shell") ? result.reasons : [...result.reasons, "pipes a stream into a shell"],
                interactive: false,
            };
        }
        if (result.reasons.length === 0)
            result.reasons.push(result.level);
        return result;
    }
    catch (error) {
        if (error instanceof ParseError)
            return withLevel("mutate", "could not parse the command safely");
        throw error;
    }
}
//# sourceMappingURL=classify.js.map