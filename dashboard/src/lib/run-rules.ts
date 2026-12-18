// Words for Your machine's "What runs can do in each repo": why a rule is
// there, what the team's list narrows, the first words runs never get
// (the same list as runner-api's HARD_DENY_FIRST_WORDS; the server refuses
// them too and says why), and which suggested commands the page shows.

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

// ── Suggested commands ───────────────────────────────────────────────
//
// Your machine: which suggested commands to show, and how. The runner
// suggests rules for each repo it copies: the repo's own scripts (package.json,
// a Makefile; allowed by default), commands from the repo's Claude settings,
// and commands from the person's own Claude settings. That last kind is the
// same list for every repo, so the page shows it once, grouped by tool, and
// leaves out what a run would never use.
//
// The rule for leaving one out, in order:
//   1. Runs never get it: its first word (after a wrapper such as `rtk` or
//      `npx`) is on the list runs are never allowed (`aws`, `gh`, `curl`,
//      `kubectl`...), or it pushes (`git push`). Saving it would be refused.
//   2. No rule is needed for it: plain shell words (`date`, `echo`, `sleep`)
//      and reading files (`wc`, `ls`, `grep`, `head`): Claude reads, lists
//      and searches files with its own tools.
//   3. A one-off: it pins two or more flags or values (`date -u -v-3d +%s`),
//      a quoted argument or an absolute path. Someone ran it once by hand
//      and said "don't ask again"; a run doing other work won't need it.
// Everything else is kept: building, testing, linting, formatting,
// installing dependencies, the repo's own tasks and git (other than push).

/** The suggestion fields this needs (`Suggestion` in local-runs.ts). */
export interface SuggestionLike {
  repo: string;
  shape: string;
  from: string;
  default?: boolean;
}

/** Words that only run the next word: `rtk git status` is `git status`. */
const WRAPPERS = new Set(["rtk", "npx", "bunx", "time"]);

/** Shell words a run needs no rule for: plain output, and reading files Claude reads with its own tools. */
const SHELL_WORDS = new Set(["date", "echo", "printf", "sleep", "pwd", "which", "true", "false", "whoami", "uname", "hostname", "clear"]);
const FILE_WORDS = new Set(["wc", "ls", "head", "tail", "grep", "rg", "ag", "sed", "awk", "sort", "uniq", "cut", "tr", "less", "more", "file", "stat", "tree", "du", "df"]);

export type LeftOutWhy = "never" | "no_rule" | "one_off";

/** Why each kind is left out, in a few words. */
export const LEFT_OUT_WORDS: Record<LeftOutWhy, string> = {
  never: "runs never get these",
  no_rule: "Claude has its own tools for these",
  one_off: "one-offs with their values pinned",
};

/** The command a shape runs, without a wrapper and the trailing `*`: `rtk git diff *` is `git diff`. */
export function command(shape: string): string[] {
  const words = shape.trim().split(/\s+/).filter((w) => w !== "*");
  while (words.length > 1 && WRAPPERS.has(words[0].toLowerCase())) words.shift();
  return words;
}

/** The tool a shape runs, for grouping: `rtk git diff *` is `git`. */
export function toolOf(shape: string): string {
  return (command(shape)[0] ?? shape.trim()).toLowerCase();
}

/** Why a suggestion is left out, or null when a run would plausibly need it. */
export function leftOut(shape: string): LeftOutWhy | null {
  const words = command(shape);
  const tool = (words[0] ?? "").toLowerCase();
  if (!tool) return "no_rule";
  if (NEVER_FIRST_WORDS.includes(tool)) return "never";
  if (tool === "git" && words[1]?.toLowerCase() === "push") return "never";
  if (SHELL_WORDS.has(tool) || FILE_WORDS.has(tool)) return "no_rule";
  const args = words.slice(1);
  const pinned = args.filter((a) => /^[-+]/.test(a) && a !== "--").length;
  if (pinned >= 2 || args.some((a) => /^["']/.test(a) || a.startsWith("/") || a.startsWith("~/"))) return "one_off";
  return null;
}

/** From the person's own Claude settings (the same for every repo), not the repo's. */
export function isPersonal(s: { from: string }): boolean {
  return /^your claude settings$/i.test(s.from.trim());
}

export interface PersonalCommand {
  shape: string;
  /** The repos it was suggested for: allowing it allows it in each. */
  repos: string[];
}

export interface ToolGroup<T> {
  tool: string;
  items: T[];
}

/** Groups by tool, the biggest group first, then by name; inside a group, by shape. */
export function groupByTool<T extends { shape: string }>(items: T[]): ToolGroup<T>[] {
  const by = new Map<string, T[]>();
  for (const it of items) {
    const t = toolOf(it.shape);
    by.set(t, [...(by.get(t) ?? []), it]);
  }
  return [...by.entries()]
    .map(([tool, xs]) => ({ tool, items: xs.sort((a, b) => a.shape.localeCompare(b.shape)) }))
    .sort((a, b) => b.items.length - a.items.length || a.tool.localeCompare(b.tool));
}

export interface SuggestionPlan<S extends SuggestionLike> {
  /** From the person's Claude settings, once each, that a run would use and isn't allowed yet. */
  personal: PersonalCommand[];
  /** From the person's Claude settings, once each, left out and why. */
  left: { shape: string; why: LeftOutWhy }[];
  /** Each repo's own suggestions to confirm (from its Claude settings), minus what is left out. */
  byRepo: Map<string, S[]>;
  /** Each repo's own scripts, allowed by default. */
  defaults: Map<string, S[]>;
}

/**
 * Sorts the runner's suggestions for the page. `have` is "repo shape" for
 * every rule already saved (on or off), so a suggestion already answered
 * is not offered again.
 */
export function planSuggestions<S extends SuggestionLike>(suggestions: S[], have: Set<string>): SuggestionPlan<S> {
  const personal = new Map<string, string[]>();
  const left = new Map<string, LeftOutWhy>();
  const byRepo = new Map<string, S[]>();
  const defaults = new Map<string, S[]>();
  for (const s of suggestions) {
    if (s.default) {
      defaults.set(s.repo, [...(defaults.get(s.repo) ?? []), s]);
      continue;
    }
    const why = leftOut(s.shape);
    if (isPersonal(s)) {
      if (why) left.set(s.shape, why);
      else if (!have.has(`${s.repo} ${s.shape}`)) personal.set(s.shape, [...(personal.get(s.shape) ?? []), s.repo]);
      continue;
    }
    if (why || have.has(`${s.repo} ${s.shape}`)) continue;
    byRepo.set(s.repo, [...(byRepo.get(s.repo) ?? []), s]);
  }
  return {
    personal: [...personal.entries()].map(([shape, repos]) => ({ shape, repos })),
    left: [...left.entries()].map(([shape, why]) => ({ shape, why })),
    byRepo,
    defaults,
  };
}

/** Saved rules that are on in every one of `repos` with the same shape: shown once, not per repo. */
export function inEveryRepo<R extends { repo: string; shape: string; on: boolean }>(rules: R[], repos: string[]): Set<string> {
  if (repos.length < 2) return new Set();
  const count = new Map<string, Set<string>>();
  for (const r of rules) if (r.on) count.set(r.shape, (count.get(r.shape) ?? new Set()).add(r.repo));
  return new Set([...count.entries()].filter(([, rs]) => repos.every((x) => rs.has(x))).map(([shape]) => shape));
}

