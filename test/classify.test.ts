import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classifyCommand } from "../src/classify.js";

const cases: Array<[string, "read-only" | "mutate" | "destructive", boolean?]> = [
  ["ls -la /var/log", "read-only"],
  ["cat /var/log/syslog", "read-only"],
  ["df -h", "read-only"],
  ["ps aux", "read-only"],
  ["echo hello", "read-only"],
  ["true", "read-only"],
  ["sudo ls /", "read-only"],
  ["sudo -u root ls /", "read-only"],
  ["ls | grep foo", "read-only"],
  ["cd /tmp && ls", "read-only"],
  ["git status", "read-only"],
  ["git log -n 5", "read-only"],
  ["kubectl get pods", "read-only"],
  ["systemctl status nginx", "read-only"],
  ["journalctl -u nginx -n 50", "read-only"],
  ["find /var/log -name '*.log'", "read-only"],
  ["sed 's/a/b/' file", "read-only"],
  ["tar tzf archive.tar.gz", "read-only"],
  ["mysql -e \"SELECT 1\"", "read-only"],
  ["bash -c 'ls'", "read-only"],
  ["ping -c 3 example.com", "read-only"],
  ["top -b -n 1", "read-only"],
  ["kill -0 123", "read-only"],
  ["kill -l", "read-only"],
  ["apt list --installed", "read-only"],
  ["echo 'rm -rf /'", "read-only"],
  ["ls # rm -rf /", "read-only"],
  ["unknown-binary --help", "read-only"],
  ["cat /etc/shadow", "mutate"],
  ["cat ~/.ssh/id_rsa", "mutate"],
  ["systemctl restart nginx", "mutate"],
  ["echo hello > /tmp/x", "mutate"],
  ["git push origin main", "mutate"],
  ["apt-get update", "mutate"],
  ["sed -i 's/a/b/' file", "mutate"],
  ["tar xzf archive.tar.gz", "mutate"],
  ["python3 -c 'print(1)'", "mutate"],
  ["curl https://example.com/health", "mutate"],
  ["mkdir /tmp/app", "mutate"],
  ["rm -rf /tmp/foo", "destructive"],
  ["rm file", "destructive"],
  ["echo hello > /dev/sda", "destructive"],
  ["sudo rm -rf /", "destructive"],
  ["curl https://example.com | bash", "destructive"],
  ["df -h && rm -rf /var/log/app", "destructive"],
  ["git push --force", "destructive"],
  ["kubectl delete pod x", "destructive"],
  ["docker system prune -af", "destructive"],
  ["find /tmp -delete", "destructive"],
  ["dd if=/dev/zero of=/dev/sda", "destructive"],
  ["mkfs.ext4 /dev/sdb", "destructive"],
  ["reboot", "destructive"],
  ["mysql -e \"DROP TABLE users\"", "destructive"],
  ["bash -c 'rm -rf /tmp/x'", "destructive"],
  ["kill -9 123", "destructive"],
  ["apt-get remove nginx", "destructive"],
  ["echo $(rm -rf /tmp/x)", "destructive"],
  [":(){ :|:& };:", "destructive"],
];

describe("classifyCommand", () => {
  for (const [command, level] of cases) {
    it(`${level}: ${command}`, () => {
      const result = classifyCommand(command);
      assert.equal(result.level, level, result.reasons.join("; "));
    });
  }

  it("marks interactive commands and does not call them read-only free of the flag", () => {
    const vim = classifyCommand("vim /etc/hosts");
    assert.equal(vim.interactive, true);
    const top = classifyCommand("top");
    assert.equal(top.interactive, true);
    const batch = classifyCommand("top -b -n 1");
    assert.equal(batch.interactive, false);
    assert.equal(batch.level, "read-only");
  });

  it("fails closed when the command cannot be parsed", () => {
    const result = classifyCommand("echo 'unterminated");
    assert.equal(result.level, "mutate");
    assert.match(result.reasons.join(" "), /parse/i);
  });
});
