// What a repository's MCP server would start, for its person to see before they
// say yes. The gateway's types (coderhelm-platform,
// services/runner-api/src/mcp_shown.rs) and the words the page uses.
//
// Names of variables and headers only, never a value; what looks like a secret
// in a command, an argument or an address arrives as "[hidden]".

export interface McpView {
  command?: string;
  args?: string[];
  address?: string;
  env?: string[];
  headers?: string[];
  files?: string[];
  hidden?: number;
  cut?: boolean;
  downloads?: boolean;
}

export interface McpChange {
  part: "command" | "arguments" | "address" | "env" | "header" | "file" | "other";
  how: "added" | "removed" | "changed";
  name?: string;
  unseen?: boolean;
}

/** A server that waits for its person's yes (`OwnServer.shown`). */
export interface McpShown {
  /** The word a yes to this carries back; it works once. */
  look: string;
  now: McpView;
  was?: McpView;
  changes?: McpChange[];
  was_unknown?: boolean;
  other_clone?: boolean;
}

/** A yes the machine took (`OwnMcpInventory.approved`). */
export interface McpApproval {
  server: string;
  repo: string;
  at: number;
  from?: "page" | "terminal" | "claude_code";
}

export function fromWord(from: McpApproval["from"]): string {
  if (from === "terminal") return "in a terminal on this machine";
  if (from === "claude_code") return "in Claude Code";
  return "on this page";
}

const HOW = { added: "added", removed: "removed", changed: "changed" } as const;

/** One difference, in a sentence without its end. */
export function changeLine(c: McpChange): string {
  const unseen = c.unseen ? ", in a part that isn't shown" : "";
  if (c.part === "command") return `Command ${HOW[c.how]}${unseen}`;
  if (c.part === "arguments") return `Arguments ${HOW[c.how]}${unseen}`;
  if (c.part === "address") return `Address ${HOW[c.how]}${unseen}`;
  if (c.part === "env") return c.how === "changed" ? `Value of the variable ${c.name} changed` : `Variable ${c.name} ${HOW[c.how]}`;
  if (c.part === "header") return c.how === "changed" ? `Value of the header ${c.name} changed` : `Header ${c.name} ${HOW[c.how]}`;
  if (c.part === "file") return `${c.name} ${HOW[c.how]}`;
  return `Setting ${c.name} ${HOW[c.how]}`;
}

/** What the person can't see here, each in a sentence. */
export function notShown(s: McpShown): string[] {
  const out: string[] = [];
  const n = s.now.hidden ?? 0;
  if (n) out.push(`${n === 1 ? "1 part looks" : `${n} parts look`} like a secret and ${n === 1 ? "is" : "are"} hidden. Read ${n === 1 ? "it" : "them"} in the repository's .mcp.json.`);
  if (s.now.cut) out.push("Some of it is too long to show here. Read all of it in the repository's .mcp.json.");
  if (s.now.env?.length || s.now.headers?.length) out.push("Variables and headers show their names, never their values.");
  if (s.changes?.some((c) => c.part === "file" && c.how === "changed")) out.push("A file changed: this says which one, not what changed in it.");
  if (s.now.files?.length) out.push("Files that its own files load aren't checked.");
  if (s.now.downloads) out.push("It downloads the program it runs, and what it downloads can change without a change here.");
  if (s.was_unknown) out.push("You approved an earlier version, but this machine didn't keep what it was, so there is nothing to compare with.");
  if (s.other_clone) out.push("Another clone on this machine has it another way. Your yes is only for the one shown here.");
  return out;
}

/** The command and its arguments, one a line, or the address. */
export function startsWith(v: McpView): string[] {
  if (v.address) return [v.address];
  return [v.command ?? "", ...(v.args ?? [])].filter((x) => x !== "");
}
