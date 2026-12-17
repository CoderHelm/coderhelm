// Words for Your machine's "What runs can do in each repo": why a rule is
// there, what the team's list narrows, and the first words runs never get
// (the same list as runner-api's HARD_DENY_FIRST_WORDS; the server refuses
// them too and says why).

/** First words a command a person allows may never start with. */
export const NEVER_FIRST_WORDS = [
  "curl", "wget", "gh", "sudo", "su", "doas", "ssh", "scp", "sftp", "rsync", "nc", "ncat", "netcat", "telnet", "ftp",
  "security", "osascript", "launchctl", "systemctl", "crontab", "open", "xdg-open", "eval", "exec", "source", ".", "env",
  "nohup", "xargs", "kill", "pkill", "killall", "chmod", "chown", "rm", "mv", "cp", "dd", "mkfs", "mount", "docker",
  "podman", "kubectl", "aws", "gcloud", "az", "claude", "coderhelm", "printenv", "set", "export", "unset", "alias",
  "find", "tee", "cat",
];

/** Why a command can't be added, or null. */
export function firstWordRefusal(shape: string): string | null {
  const first = shape.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  if (!first) return null;
  return NEVER_FIRST_WORDS.includes(first) ? `\`${shape.trim()}\` starts with \`${first}\`, which runs never get.` : null;
}

/** The team's narrowing in words, or "" when the team lists nothing. */
export function teamAllowsOnly(team: string[]): string {
  const named = team.slice(0, 4).map((a) => `\`${a.trim()}\``);
  const more = team.length - named.length;
  if (named.length === 0) return "";
  const list = more > 0 ? `${named.join(", ")} and ${more} more` : named.length === 1 ? named[0] : `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
  return `your team allows only ${list}`;
}

/** Why a rule is on the list: its note, or plain words when it has none. */
export function whyAllowed(note: string | undefined, team: string[], shape: string): string {
  if (shape && team.length > 0 && !team.some((a) => a.trim() === shape.trim())) return "Your team's list leaves this out, so runs ask each time";
  const n = (note ?? "").trim();
  if (!n) return "You allowed it";
  if (/^Allowed from /.test(n)) return n.replace(/^Allowed from /, "You said Always, from ");
  return n;
}
