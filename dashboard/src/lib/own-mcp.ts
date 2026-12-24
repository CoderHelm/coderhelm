// "Use my MCP servers": the person's own MCP servers in runs on their machine.
// The gateway's types (coderhelm-platform, services/runner-api/src/own_mcp.rs)
// and the words Your machine, the admin settings and the run page show.
//
// The runner finds the servers where Claude Code keeps them (user, project,
// local and plugin scope) and the connectors of the Claude account runs sign in
// with (account scope: claude.ai connectors, which aren't in any file on the
// machine). It reports names, scopes, transports and tool annotations only:
// never a command, URL, header or environment value. Each server has a
// default with a reason; the person can turn any one on or off; the team can
// turn the whole thing off or allow only named servers. Tools marked read only
// run; every other tool asks the person first.

export type McpScope = "user" | "project" | "local" | "plugin" | "account";
export type McpTransport = "stdio" | "http" | "sse";

export interface McpTool {
  name: string;
  read_only?: boolean;
  destructive?: boolean;
}

/** One of the person's servers, as the machine reports it (`Machine.own_mcp.servers`). */
export interface OwnServer {
  name: string;
  scope: McpScope;
  /** owner/name, for a project or local server. */
  repo?: string;
  transport: McpTransport;
  tools: McpTool[];
  /** The runner could ask it for its tools. */
  listed?: boolean;
  default_on: boolean;
  why: string;
  /** A connector's name on claude.ai ("Google Drive"); `name` is how its tools are called. */
  label?: string;
  /** What keeps it from working just now. */
  state?: "needs_sign_in" | "unreachable" | "not_connected" | null;
}

/** The name to show: a connector's own name, else the server's. */
export function shownName(s: OwnServer): string {
  return s.label || s.name;
}

export type McpGroup = "account" | "machine" | "repo";

/** Which group a list puts a server in (mirrors `McpScope::group`). */
export function groupOf(s: OwnServer): McpGroup {
  if (s.scope === "account") return "account";
  if (s.scope === "project") return "repo";
  return "machine";
}

/** "From your Claude account", "On this Mac", "From this repository". */
export function groupTitle(g: McpGroup, machineWord = "machine"): string {
  if (g === "account") return "From your Claude account";
  if (g === "repo") return "From this repository";
  return `On this ${machineWord}`;
}

export const MCP_GROUPS: McpGroup[] = ["account", "machine", "repo"];

export interface OwnMcpInventory {
  servers: OwnServer[];
}

/** The person's choice for one server on one machine (`PersonSettings.mcp[device]`). */
export interface McpChoice {
  server: string;
  on: boolean;
}

/** A tool the person said Always to, for one repo on one machine (`PersonSettings.allowed_tools[device]`). */
export interface AllowedTool {
  server: string;
  tool: string;
  repo: string;
  note: string;
  on: boolean;
}

/** The team's "People's own MCP servers" (`LocalRunsPolicy.own_mcp`). On unless an admin turns it off. */
export interface OwnMcpPolicy {
  on: boolean;
  /** Only these servers; empty: any. */
  only?: string[];
}

export const OWN_MCP_DEFAULT: OwnMcpPolicy = { on: true, only: [] };

/** Why the team keeps a server out, or null (mirrors `OwnMcpPolicy::refuses`). */
export function teamRefuses(p: OwnMcpPolicy, server: string): string | null {
  if (!p.on) return "your team turned off people's own MCP servers";
  const only = p.only ?? [];
  if (only.length && !only.includes(server)) return `your team allows only ${only.join(", ")}`;
  return null;
}

/** Whether a server is on in runs on this machine, and why (mirrors `own_mcp::decide`). */
export function decide(s: OwnServer, choices: McpChoice[], p: OwnMcpPolicy): { on: boolean; why: string; chosen: boolean } {
  const team = teamRefuses(p, s.name);
  if (team) return { on: false, why: team, chosen: false };
  const c = choices.find((x) => x.server === s.name);
  if (c) return { on: c.on, why: c.on ? "you turned it on" : "you turned it off", chosen: true };
  return { on: s.default_on, why: s.why, chosen: false };
}

/** A live system (mail, a database) that is on only by default: its read only tools ask too. The machine says so in `why`. */
export function asksForAll(s: OwnServer): boolean {
  return s.default_on && s.why.includes("each tool asks you first");
}

/** What a server that is on still needs, or null. */
export function stateWord(s: OwnServer): string | null {
  if (s.state === "needs_sign_in") return "Needs a sign-in before runs can use it.";
  if (s.state === "unreachable" && s.scope !== "account") return "It couldn't be reached when a run last tried.";
  return null;
}

/** The servers that were on before the defaults changed and are off now by their default (mirrors `own_mcp::went_off`). */
export function wentOff(inv: OwnMcpInventory | null | undefined, wereOn: string[] | undefined, choices: McpChoice[], p: OwnMcpPolicy): OwnServer[] {
  return serversByName(inv).filter((s) => !!wereOn?.includes(s.name) && !teamRefuses(p, s.name) && !choices.some((c) => c.server === s.name) && !s.default_on);
}

/** "Your Claude settings", "acme/web's .mcp.json", "Your Claude settings for acme/web". */
export function whereWord(s: OwnServer): string {
  if (s.scope === "account") return "Your Claude account";
  if (s.scope === "project") return `${s.repo}'s .mcp.json`;
  if (s.scope === "local") return `Your Claude settings for ${s.repo}`;
  if (s.scope === "plugin") return "A plugin in your Claude settings";
  return "Your Claude settings";
}

/** "runs on this Mac", "remote". */
export function transportWord(t: McpTransport, machineWord = "machine"): string {
  return t === "stdio" ? `runs on this ${machineWord}` : "remote";
}

/** "2 of 5 tools run without asking". */
export function toolsWord(s: OwnServer, chosen = false): string {
  if (s.scope === "account" || (asksForAll(s) && !chosen)) return "each tool asks you first";
  if (!s.listed) return s.transport === "stdio" ? "its tools are listed at its next check" : "each tool asks you first";
  const free = s.tools.filter((t) => t.read_only && !t.destructive).length;
  const n = s.tools.length;
  if (!n) return "no tools";
  if (free === n) return n === 1 ? "its tool runs without asking" : `all ${n} tools run without asking`;
  if (!free) return n === 1 ? "its tool asks you first" : `all ${n} tools ask you first`;
  return `${free} of ${n} tools run without asking; the others ask you first`;
}

/** One row per server name: the same name in two scopes is one choice. */
export function serversByName(inv: OwnMcpInventory | null | undefined): OwnServer[] {
  const out: OwnServer[] = [];
  for (const s of inv?.servers ?? []) if (!out.some((x) => x.name === s.name)) out.push(s);
  return out;
}

/** The run page's line: "Used your aws-readonly MCP: 3 calls". */
export function usedLine(server: string, calls: number): string {
  const words = serverWords(server);
  if (calls === 0) return `Your ${words} was on; not called`;
  return `Used your ${words}: ${calls === 1 ? "1 call" : `${calls} calls`}`;
}

/** How Claude Code names a claude.ai connector's server in tool names. */
export const CONNECTOR_PREFIX = "claude_ai_";

/** "aws-readonly MCP", or "Google Drive connector" for a claude.ai connector (mirrors `own_mcp::used_line`). */
export function serverWords(server: string): string {
  if (server.startsWith(CONNECTOR_PREFIX) && server.length > CONNECTOR_PREFIX.length) return `${server.slice(CONNECTOR_PREFIX.length).replace(/_/g, " ")} connector`;
  return `${server} MCP`;
}

export function serverNameOk(n: string): boolean {
  return /^[A-Za-z0-9_-]{1,64}$/.test(n);
}
