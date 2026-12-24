// The local self-review before upload, and "Use my setup": the gateway's
// types (coderhelm-platform, services/runner-api/src: review.rs, setup.rs)
// and the words the run page and the settings pages show for them.
//
// Both reach the run page as typed evidence items the runner sent
// (`GET /api/runs/{run_id}/local`, `evidence[].items[].item`, kinds
// `local_review` and `setup_used`). A local review is advisory: it never
// approves or blocks. What a run used of a person's own setup is names
// and counts only, never contents.

export type Severity = "high" | "medium" | "low";

export interface LocalFinding {
  id: string;
  file: string;
  line?: number;
  severity: Severity;
  text: string;
  suggestion?: string;
  /** Fixed by the run before the upload. */
  fixed?: boolean;
  /** Why Claude left it ("outside the ticket"). */
  why_left?: string;
}

/** The `local_review` item's body. */
export interface LocalReview {
  findings: LocalFinding[];
  fixed: string[];
  /** Tokens the review used, on the person's own Claude plan. */
  tokens: number;
}

export interface UsedItem {
  name: string;
  sha256: string;
  /** Changed since the person picked it; it passed the check again. */
  changed?: boolean;
}

/** The `setup_used` item's body. */
export interface SetupUsed {
  skills: UsedItem[];
  agents: UsedItem[];
  mcp: { server: string; tools: { name: string; calls: number }[] }[];
  private_hosts: string[];
  claude_md: boolean;
  auto_memory: boolean;
  toolchain_install: boolean;
  dropped: { item: string; why: string }[];
  /** How the round used the person's own project: which copy, local files (names), setup, shell, port. */
  project?: import("./projects").ProjectUsed | null;
}

export type SetupKind = "skills" | "agents" | "mcp" | "claude_md" | "toolchains" | "memory";

/** The team's "People's own setup" (`LocalRunsPolicy.own_setup`). */
export interface SetupPolicy {
  on: boolean;
  kinds: SetupKind[];
  mcp_servers: string[];
  private_hosts: string[];
}

/** What a person lets runs of one repo use on one machine (`PersonSettings.setup[device][repo]`). */
export interface RepoSetup {
  skills?: string[];
  skill_scripts?: string[];
  agents?: string[];
  mcp?: { server: string; tools: string[] }[];
  claude_md?: boolean;
  toolchain_install?: boolean;
  private_hosts?: boolean;
  auto_memory?: boolean;
  /** Saved before own setup was on by default: runs use these and the defaults. A save drops it. */
  adds?: boolean;
}

/** What a person keeps out of every run on one machine (`PersonSettings.setup_off[device]`). */
export interface SetupOff {
  skills?: boolean;
  agents?: boolean;
  claude_md?: boolean;
  /** No tool versions installed with mise. */
  toolchains?: boolean;
  skill_ids?: string[];
  agent_ids?: string[];
}

/** An item runs use without being picked: the person's own and, on a machine that says so, their plugins'. */
export const byItself = (inv: SetupInventory, id: string) => id.startsWith("user:") || (!!inv.plugins_by_default && id.startsWith("plugin:"));

/** What runs of a repo with nothing saved use: the person's own skills, helper agents, CLAUDE.md and tool versions, but what is off everywhere. The runner works out the same (`SetupOff::pick`). */
export function defaultPick(inv: SetupInventory, off: SetupOff): RepoSetup {
  const own = (list: InvItem[], ids: string[] | undefined) => list.filter((i) => byItself(inv, i.id) && !i.refused && !ids?.includes(i.id)).map((i) => i.id);
  return {
    skills: off.skills ? [] : own(inv.skills, off.skill_ids),
    agents: off.agents ? [] : own(inv.agents, off.agent_ids),
    claude_md: !off.claude_md && inv.claude_md_lines != null,
    toolchain_install: !off.toolchains && !!inv.mise,
  };
}

/** What runs of a repo use: what is saved, with the defaults when it was saved before them. */
export function pickOf(saved: RepoSetup | undefined, def: RepoSetup): RepoSetup {
  if (!saved) return def;
  if (!saved.adds) return saved;
  const { adds: _was, ...p } = saved;
  const both = (a: string[] | undefined, b: string[] | undefined) => [...new Set([...(a ?? []), ...(b ?? [])])];
  return { ...p, skills: both(p.skills, def.skills), agents: both(p.agents, def.agents), claude_md: !!p.claude_md || !!def.claude_md, toolchain_install: !!p.toolchain_install || !!def.toolchain_install };
}

export interface InvItem {
  id: string;
  name: string;
  source: string;
  description?: string;
  has_scripts?: boolean;
  /** Why it can't be used (the runner's check); empty when it can. */
  refused?: string;
}

export interface InvMcp {
  name: string;
  place: "local" | "remote";
  tools: { name: string; read_only: boolean }[];
  needs_login?: boolean;
}

/** What a machine has (`Machine.setup`): names and descriptions only. */
export interface SetupInventory {
  skills: InvItem[];
  agents: InvItem[];
  mcp: InvMcp[];
  claude_md_lines?: number;
  memory?: boolean;
  toolchains?: string[];
  mise?: boolean;
  /** This runner uses the person's own items on a repo with nothing saved; an older one uses only what is saved. */
  by_default?: boolean;
  /** And those of the plugins the person turned on in Claude Code. */
  plugins_by_default?: boolean;
}

export const SETUP_POLICY_DEFAULT: SetupPolicy = { on: true, kinds: ["skills", "agents", "mcp", "claude_md", "toolchains"], mcp_servers: [], private_hosts: [] };

/** "4k tokens", "800 tokens". */
export function tokensWord(n: number): string {
  if (n < 1000) return `${n} tokens`;
  return `${Math.round(n / 1000)}K tokens`;
}

export function notesWord(n: number): string {
  return n === 1 ? "1 note" : `${n} notes`;
}

/** The pull request's line: "Reviewed on Dana's machine before upload: 3 notes, 1 fixed." */
export function prLine(r: LocalReview, first: string): string {
  const who = first ? `${first}${first.endsWith("s") ? "'" : "'s"}` : "the author's";
  if (!r.findings.length) return `Reviewed on ${who} machine before upload: no notes.`;
  return `Reviewed on ${who} machine before upload: ${notesWord(r.findings.length)}, ${r.findings.filter((f) => f.fixed).length} fixed.`;
}

export function usedIsEmpty(u: SetupUsed): boolean {
  return !u.skills.length && !u.agents.length && !u.mcp.length && !u.private_hosts.length && !u.claude_md && !u.auto_memory && !u.toolchain_install;
}

/** "query 6 times, describe_table once". */
export function callsWord(tools: { name: string; calls: number }[]): string {
  const called = tools.filter((t) => t.calls > 0).map((t) => `${t.name} ${t.calls === 1 ? "once" : `${t.calls} times`}`);
  return called.length ? called.join(", ") : "Not called";
}

/** The reasons a server isn't offered to a person, or null when it is. */
export function mcpNotOffered(p: SetupPolicy, m: InvMcp): string | null {
  if (!p.on || !p.kinds.includes("mcp") || !p.mcp_servers.includes(m.name)) return "not on your team's list";
  if (m.needs_login) return "needs a sign in first";
  if (m.tools.length && !m.tools.some((t) => t.read_only)) return "it has no read-only tools";
  return null;
}

/** The command that signs a remote server in for CoderHelm runs (the run's own config folder). */
export function loginCommand(server: string): string {
  return `CLAUDE_CONFIG_DIR=~/.coderhelm/claude claude mcp login ${server}`;
}

/** A host pattern an admin may list: a host name, or `*.` and a domain of at least two labels. */
export function hostPatternOk(p: string): boolean {
  const t = p.trim();
  const name = t.startsWith("*.") ? t.slice(2) : t;
  const labels = name.split(".");
  if (!name || name.includes("*") || name.length > 200) return false;
  if (!labels.every((l) => /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(l))) return false;
  if (labels.every((l) => /^\d+$/.test(l))) return false;
  if (t.startsWith("*.") && labels.length < 2) return false;
  return true;
}

export function serverNameOk(n: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(n);
}
