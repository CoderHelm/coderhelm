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
  /** How many more changes there are than `changes` has. */
  more?: number;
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

/** One difference: the words before the name of what changed, the name, and the words after it. */
export function changeWords(c: McpChange): { before: string; name: string; after: string } {
  const name = c.name ?? "";
  const part = { command: "Command", arguments: "Arguments", address: "Address" }[c.part as string];
  if (part) return { before: part, name: "", after: `${c.how}${c.unseen ? ", in a part that isn't shown" : ""}` };
  if (c.part === "env") return { before: c.how === "changed" ? "Value of the variable" : "Variable", name, after: c.how };
  if (c.part === "header") return { before: c.how === "changed" ? "Value of the header" : "Header", name, after: c.how };
  return { before: c.part === "file" ? "File" : "Setting", name, after: c.how };
}

/** What the person can't see here, each in a sentence. */
export function notShown(s: McpShown): string[] {
  const out: string[] = [];
  const n = s.now.hidden ?? 0;
  if (n) out.push(`${n === 1 ? "1 part looks" : `${n} parts look`} like a secret and ${n === 1 ? "is" : "are"} hidden. A hidden part can be part of what it runs: read it in the repository's .mcp.json.`);
  if (startsWith(s.now).some((l) => lettersOf(l).some((t) => !t.plain))) out.push("Marked letters aren't plain ones and can look like others. Their code is beside them.");
  if (s.now.cut) out.push("Some of it is too long to show here. Read all of it in the repository's .mcp.json.");
  if (s.now.env?.length || s.now.headers?.length) out.push("Variables and headers show their names, never their values.");
  if (s.changes?.some((c) => c.part === "file" && c.how === "changed")) out.push("A file changed: this says which one, not what changed in it.");
  if (s.now.files?.length) out.push("Files that its own files load aren't checked.");
  if (s.now.downloads) out.push("It downloads the program it runs, and what it downloads can change without a change here.");
  if (s.was_unknown) out.push("You approved an earlier version, but this machine didn't keep what it was, so there is nothing to compare with.");
  if (s.other_clone) out.push("Another clone on this machine has it another way. Your yes is only for the one shown here.");
  return out;
}

/** All of it, one part a line: the command with its arguments whenever it has one, and the address. */
export function startsWith(v: McpView): string[] {
  return [v.command ?? "", ...(v.args ?? []), v.address ?? ""].filter((x) => x !== "");
}

/** `text` in pieces, the ones that aren't plain ASCII apart: a letter there can look like another one. */
export function lettersOf(text: string): { text: string; plain: boolean }[] {
  return (text.match(/[\x20-\x7e]+|[^\x20-\x7e]/gu) ?? []).map((t) => ({ text: t, plain: /^[\x20-\x7e]/.test(t) }));
}

/** "U+0430" */
export function codeOf(letter: string): string {
  return `U+${(letter.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`;
}

/** Whether a variable or a header can have this name. */
export function nameOk(kind: "variable" | "header", name: string): boolean {
  return (kind === "variable" ? /^[A-Za-z_][A-Za-z0-9_]*$/ : /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/).test(name);
}

export interface McpLine {
  text: string;
  /** Only in the approved one ("was"), only in this one ("now"), or in both. */
  in: "both" | "was" | "now";
}

/** What it started and what it starts, as one list: each line once, an old one before the one in its place. */
export function comparedLines(was: McpView, now: McpView): McpLine[] {
  const a = startsWith(was);
  const b = startsWith(now);
  // The longest run of lines both have, counted from each place to the end.
  const same = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) same[i][j] = a[i] === b[j] ? same[i + 1][j + 1] + 1 : Math.max(same[i + 1][j], same[i][j + 1]);
  const out: McpLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ text: a[i], in: "both" });
      i++;
      j++;
    } else if (i < a.length && (j === b.length || same[i + 1][j] >= same[i][j + 1])) out.push({ text: a[i++], in: "was" });
    else out.push({ text: b[j++], in: "now" });
  }
  return out;
}
