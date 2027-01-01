// "Use my MCP servers": the person's own MCP servers in runs on their machine.
// The gateway's types (coderhelm-platform, services/runner-api/src/own_mcp.rs)
// and the words Your machine, the admin settings and the run page show.
//
// The runner finds the servers where Claude Code keeps them (user, project,
// local and plugin scope) and the connectors of the Claude account runs sign in
// with (account scope: claude.ai connectors, which aren't in any file on the
// machine). It reports names, scopes, transports and tool annotations only:
// never a command, URL, header or environment value. The one exception is a
// repository's server that waits for a yes (mcp-shown.ts). Each server has a
// default with a reason; the person can turn any one on or off; the team can
// turn the whole thing off or allow only named servers. Tools marked read only
// run; every other tool asks the person first.

import type { McpApproval, McpShown } from "./mcp-shown";
import { atLeast } from "./update-state";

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
  /** A repository's server the person said yes to that runs leave out, and why. */
  left_out?: string;
  /** A repository's server as this listing has it: a yes given here carries it back. */
  look?: string;
  /** A repository's server that waits for a yes: what it would start. */
  shown?: McpShown | null;
}

/** The server's repository when it came with one; two with one name are two servers when these differ. */
export function repoOf(s: OwnServer): string {
  return s.scope === "project" ? (s.repo ?? "") : "";
}

/** One server, for a list key. */
export function serverKey(s: OwnServer): string {
  return `${repoOf(s).toLowerCase()} ${s.name}`;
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

/** "From your Claude account", "On this Mac", "From your repositories". */
export function groupTitle(g: McpGroup, machineWord = "machine"): string {
  if (g === "account") return "From your Claude account";
  if (g === "repo") return "From your repositories";
  return `On this ${machineWord}`;
}

export const MCP_GROUPS: McpGroup[] = ["account", "machine", "repo"];

export interface OwnMcpInventory {
  servers: OwnServer[];
  /** The last servers approved on this machine, newest first. */
  approved?: McpApproval[];
}

/** The person's choice for one server on one machine (`PersonSettings.mcp[device]`). */
export interface McpChoice {
  server: string;
  on: boolean;
  /** owner/name: only for the server in that repository's .mcp.json. Without it: the person's own server of that name, and off for every one. */
  repo?: string;
  /** What the person was looking at when they turned it on (`OwnServer.look`). */
  look?: string;
}

/** The runner version that knows a choice for one repository's server (mirrors `own_mcp::REPO_CHOICES_RUNNER`). */
export const REPO_CHOICES_RUNNER = "0.1.26";

/** Whether this machine keeps a choice for each repository; an older one takes a name for every server with it. */
export function byRepo(m: { runner_version?: string | null }): boolean {
  return atLeast(m.runner_version, REPO_CHOICES_RUNNER);
}

const sameRepo = (a: string | undefined, b: string | undefined) => (a ?? "").toLowerCase() === (b ?? "").toLowerCase();

/** The person's choice that covers one server (mirrors `own_mcp::choice_for`). */
export function choiceFor(s: OwnServer, choices: McpChoice[], repos: boolean): McpChoice | undefined {
  const named = choices.filter((c) => c.server === s.name);
  if (!repos) return named.find((c) => !c.repo) ?? named.find((c) => !c.on);
  if (s.scope !== "project") return named.find((c) => !c.repo);
  return named.find((c) => !!c.repo && sameRepo(c.repo, s.repo)) ?? named.find((c) => !c.repo && !c.on);
}

/** The word a yes to a server carries back. */
export function lookOf(s: OwnServer): string {
  return s.shown?.look || s.look || "";
}

/** The person's yes to what is shown is saved, and the machine hasn't taken it yet. */
export function yesOnItsWay(s: OwnServer, choices: McpChoice[], repos: boolean): boolean {
  const c = choiceFor(s, choices, repos);
  return !!s.shown && !!c?.on && c.look === s.shown.look;
}

/** The choices with one server turned on, off, or back to its default. */
export function withChoice(s: OwnServer, on: boolean | null, choices: McpChoice[], repos: boolean): McpChoice[] {
  const repo = repos ? repoOf(s) : "";
  const left = choices.filter((c) => c.server !== s.name || (repos && !sameRepo(c.repo, repo)));
  if (on === null) {
    // One turned off by its name alone goes back too.
    return repo ? left.filter((c) => c.server !== s.name || !!c.repo || c.on) : left;
  }
  return [...left, { server: s.name, on, ...(repo ? { repo, ...(on && lookOf(s) ? { look: lookOf(s) } : {}) } : {}) }];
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
export function decide(s: OwnServer, choices: McpChoice[], p: OwnMcpPolicy, repos: boolean): { on: boolean; why: string; chosen: boolean } {
  const team = teamRefuses(p, s.name);
  if (team) return { on: false, why: team, chosen: false };
  const c = choiceFor(s, choices, repos);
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
export function wentOff(inv: OwnMcpInventory | null | undefined, wereOn: string[] | undefined, choices: McpChoice[], p: OwnMcpPolicy, repos: boolean): OwnServer[] {
  const byName = (s: OwnServer) => repos && s.scope === "project" && choices.some((c) => c.on && !c.repo && c.server === s.name);
  return serversByName(inv, repos).filter((s) => (!!wereOn?.includes(s.name) || byName(s)) && !teamRefuses(p, s.name) && !choiceFor(s, choices, repos) && !s.default_on);
}

/** "Your Claude settings", "acme/web's .mcp.json", "Your Claude settings for acme/web". */
export function whereWord(s: OwnServer): string {
  if (s.scope === "account") return "Your Claude account";
  if (s.scope === "project") return `${s.repo}'s .mcp.json`;
  if (s.scope === "local") return `Your Claude settings for ${s.repo}`;
  if (s.scope === "plugin") return "A plugin in your Claude settings";
  return "Your Claude settings";
}

/** "2 of 5 tools run without asking". */
export function toolsWord(s: OwnServer, chosen = false): string {
  if (s.scope === "account" || (asksForAll(s) && !chosen)) return "each tool asks you first";
  if (!s.listed) return s.transport === "stdio" ? "a tool not marked read only asks you first" : "each tool asks you first";
  const free = s.tools.filter((t) => t.read_only && !t.destructive).length;
  const n = s.tools.length;
  if (!n) return "no tools";
  if (free === n) return n === 1 ? "its tool runs without asking" : `all ${n} tools run without asking`;
  if (!free) return n === 1 ? "its tool asks you first" : `all ${n} tools ask you first`;
  return `${free} of ${n} tools run without asking; the others ask you first`;
}

/** The line under a server's name: which repository or plugin it is from, and which of its tools ask. The group it is in says the rest. */
export function rowLine(s: OwnServer, on: boolean, chosen: boolean): string {
  const from = s.scope === "project" ? s.repo : s.scope === "local" ? `for ${s.repo}` : s.scope === "plugin" ? "from a plugin" : "";
  const remote = s.scope !== "account" && s.transport !== "stdio" ? "remote" : "";
  // Off, only tools the machine has read are worth naming.
  const tools = on ? (asksForAll(s) && !chosen ? s.why : toolsWord(s, chosen)) : s.listed ? toolsWord(s, true) : "";
  const line = [from, remote, tools].filter(Boolean).join(" · ");
  return from === s.repo ? line : line.charAt(0).toUpperCase() + line.slice(1);
}

/** Why a server is on, when that says more than which of its tools ask, or "". */
export function onWhy(s: OwnServer, chosen: boolean): string {
  return chosen || s.why === "connected on claude.ai" || /asks? you first|marked read only/.test(s.why) ? "" : s.why;
}

/** Why runs leave out a server that is on, without how to approve it: the page shows that beside it. */
export function leftOutWhy(why: string): string {
  if (why.startsWith("approve it again")) return "your yes was for an older version";
  return why.includes("coderhelm settings mcp on") ? why.split("; ")[0] : why;
}

/** The command that approves a repository's server on the machine. */
export function approveCommand(s: OwnServer): string {
  return `coderhelm settings mcp on ${s.name}${repoOf(s) ? ` --repo ${repoOf(s)}` : ""}`;
}

/** One row per choice: a name in two scopes is one, but each repository's own server is its own. */
export function serversByName(inv: OwnMcpInventory | null | undefined, repos: boolean): OwnServer[] {
  const out: OwnServer[] = [];
  for (const s of inv?.servers ?? []) if (!out.some((x) => (repos ? serverKey(x) === serverKey(s) : x.name === s.name))) out.push(s);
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
