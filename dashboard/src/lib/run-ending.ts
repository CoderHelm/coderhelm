// How a run ended, in words a person needs: what happened in one sentence,
// what happens next, and which tickets or pull requests it waits on. Read
// from the run's own record, old records included: those keep CoderHelm's
// internal text, sentences cut in the middle of a word, and promises ("the
// run goes on by itself") that were not true once the run had failed.
//
// Pure, with no imports but types, so its unit tests run with plain
// `node --test` (scripts/run-ending.test.mjs).

import type { TimelineNote } from "./run-timeline";

// ---- Whole words ----------------------------------------------------------

/** Text at most `max` characters long, ending on a whole word. */
export function wholeWords(text: string, max: number): string {
  const t = text.trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max - 1);
  // The character after the cut says whether the last word is whole.
  const cut = /\s/.test(t[max - 1] ?? "") ? head : head.replace(/\s*\S*$/, "");
  return `${(cut || head).replace(/[\s,;:(–—-]+$/, "")}…`;
}

/** The first sentence or line of a message, ending in a full stop, never cut in the middle of a word. */
export function firstSentence(msg: string, max = 240): string {
  // Links stay in the details: a long one would push the card wide.
  const line = msg.trim().split(/\n/)[0].replace(/https?:\/\/\S+/g, "").replace(/[\s:;,(]+$/, "").trim();
  const cut = line.match(/^(.{20,}?[.!?])(\s|$)/)?.[1] ?? line;
  const short = wholeWords(cut, max);
  return /[.!?…]$/.test(short) ? short : `${short}.`;
}

/**
 * A short line the server cut at its own length limit: `full` (the same text,
 * longer) proves the cut, and the line then ends on its last whole phrase.
 */
export function wholeLine(line: string, full?: string | null): string {
  const t = line.trim();
  const rest = full && full.trim().startsWith(t) ? full.trim().slice(t.length) : "";
  const inWord = /^[\p{L}\p{N}]/u.test(rest) && /[\p{L}\p{N}]$/u.test(t);
  // With nothing longer to compare, a line at the limit that ends on a one letter word was cut.
  const looksCut = !rest && t.length >= 80 && /[\s,;][b-hj-z]$/i.test(t);
  if (!inWord && !looksCut) return t;
  const phrase = t.replace(/[,;:][^,;:]*$/, "");
  return phrase.length >= t.length * 0.6 && phrase !== t ? phrase : t.replace(/\s*\S*$/, "").replace(/[\s,;:(]+$/, "");
}

// ---- What the record says -------------------------------------------------

/** "Trying the same pass again…", "continuing in step 3 with its own time budget": how CoderHelm carried on, not why. */
const CARRIED_ON =
  /(?:[.;:]\s*|\s+)(?:Trying the same pass again from its checkpoint in \d+ \w+\.?|(?:planning again: )?continuing in step \d+ with its own time budget\.?)\s*$/i;

/** Said by old records of a run that had already failed: its own fault, and a promise that was not kept. */
const OWN_FAULT = /\s*This is a problem of CoderHelm's own: its maintainers were alerted(?:, and the run goes on by itself(?: from its checkpoint)?)?\.?/gi;

/** The length the server keeps of a run's error: text exactly this long was cut there. */
const ERROR_MAX = 500;

/** An error cut at the server's length limit, back to its last whole sentence (or word). */
function whole(t: string): string {
  if (t.length !== ERROR_MAX || /[.!?)]$/.test(t)) return t;
  const at = Math.max(t.lastIndexOf(". "), t.lastIndexOf(".\n"));
  return at > ERROR_MAX * 0.6 ? t.slice(0, at + 1) : `${t.replace(/\s*\S*$/, "")}…`;
}

/**
 * A run's error or note without CoderHelm's bookkeeping: no "the run goes on
 * by itself" on a run that ended, no retry timer, and no clause the record
 * cut in the middle of a word.
 */
export function mendText(raw: string): string {
  let t = whole(raw.trim()).replace(OWN_FAULT, "").replace(CARRIED_ON, "").trim();
  if (/couldn't write a usable plan/i.test(t)) {
    // The planner's cause, whole, is the part in brackets; what follows was cut at a length limit.
    t = t.replace(/(\)|\bnothing)?,?\s*after asking the planner again[^]*$/i, "$1.");
    // An opening bracket that never closes: the cause itself was cut.
    const open = t.lastIndexOf("waits for nothing (");
    if (open >= 0 && !t.slice(open).includes(").") && !t.endsWith(")")) t = `${t.slice(0, open + "waits for nothing".length)}.`;
  }
  return t.replace(/\s{2,}/g, " ").trim();
}

/** The planner's own cause inside an old planning error: "(This ticket covers …)". */
function planCause(error: string): string {
  const at = error.search(/waits for nothing \(/i);
  if (at < 0) return "";
  const from = error.indexOf("(", at) + 1;
  // The bracket that closes it, past any inside.
  let depth = 1;
  for (let i = from; i < error.length; i++) {
    if (error[i] === "(") depth++;
    else if (error[i] === ")" && --depth === 0) return error.slice(from, i).trim();
  }
  return "";
}

export interface ChangeRef {
  /** "SHOP-204", when the record names a ticket. */
  ticket?: string;
  /** "fernway/storefront". */
  repo?: string;
  pr?: number;
  url?: string;
}

const NOT_KEYS = /^(UTF|ISO|SHA|RFC|HTTP|GPT|CVE|ES|TLS|AES)-/;

/** The tickets and pull requests a text names, each once. `repo` is where a bare "#12" lives; `self` is the run's own ticket. */
export function changesNamed(text: string, repo?: string | null, self?: string | null): ChangeRef[] {
  const out: ChangeRef[] = [];
  const has = (r: ChangeRef) => out.some((o) => (r.pr ? o.pr === r.pr && o.repo === r.repo : !!r.ticket && o.ticket === r.ticket));
  const push = (r: ChangeRef) => {
    if (r.pr && r.repo) r.url = `https://github.com/${r.repo}/pull/${r.pr}`;
    if (!has(r)) out.push(r);
  };
  let left = text;
  // "SHOP-204 (fernway/storefront#307)": one change, named twice.
  left = left.replace(/\b([A-Z][A-Z0-9]+-\d+) \((?:([\w.-]+\/[\w.-]+))?#(\d+)\)/g, (_m, ticket: string, r: string | undefined, pr: string) => {
    push({ ticket, repo: r ?? repo ?? undefined, pr: Number(pr) });
    return " ";
  });
  left = left.replace(/(?:\b([\w.-]+\/[\w.-]+))?#(\d+)\b/g, (_m, r: string | undefined, pr: string) => {
    push({ repo: r ?? repo ?? undefined, pr: Number(pr) });
    return " ";
  });
  for (const m of left.matchAll(/\b[A-Z][A-Z0-9]+-\d+\b/g)) if (m[0] !== self && !NOT_KEYS.test(m[0])) push({ ticket: m[0] });
  return out;
}

/** The change in words: "pull request #307", "SHOP-204". */
export function changeWords(c: ChangeRef, repo?: string | null): string {
  if (c.ticket) return c.ticket;
  return `pull request ${c.repo && repo && c.repo !== repo ? c.repo : ""}#${c.pr}`;
}

// ---- Runs waiting for another change --------------------------------------

/** What a run set to wait for another change waits for, when the gateway sends it (`waiting_change`). */
export interface WaitingChange {
  ticket?: string;
  repo?: string;
  pr?: number;
  line?: string;
}

/** The changes a waiting run waits for: the typed field when the gateway sends it, else what its line names. */
export function waitsFor(run: { status: string; error?: string | null; ticket_id?: string | null; repo?: string | null; waiting_change?: WaitingChange | null }): ChangeRef[] {
  if (run.status !== "awaiting_change") return [];
  const w = run.waiting_change;
  if (w && (w.ticket || w.pr)) {
    const repo = w.repo || run.repo || undefined;
    return [{ ...(w.ticket ? { ticket: w.ticket } : {}), ...(w.pr ? { pr: w.pr, repo, url: repo ? `https://github.com/${repo}/pull/${w.pr}` : undefined } : {}) }];
  }
  return changesNamed(run.error ?? "", run.repo, run.ticket_id);
}

// ---- How a failed run ended -----------------------------------------------

export type EndingKind = "waits" | "planning" | "ci" | "review" | "limit" | "other";

export interface FailedEnding {
  kind: EndingKind;
  /** What happened, in one plain sentence without a full stop. */
  title: string;
  /** Why, in one or two sentences. Empty when the title says it all. */
  why: string;
  /** The one thing to do. */
  next: string;
  /** What must merge first (`waits`). */
  waits: ChangeRef[];
}

export interface EndingInput {
  error?: string | null;
  current_pass?: string | null;
  repo?: string | null;
  ticket_id?: string | null;
  pr_number?: number | null;
  hasPr: boolean;
  checks?: { items?: { name: string; state: string }[] | null } | null;
  /** The viewer may retry it. */
  canRetry: boolean;
  /** The step it stopped in, in words ("Plan"). */
  step?: string | null;
}

const NOT_BUILT = /(haven't|hasn't|have not|has not|not) (?:yet )?(?:been )?(?:built|merged)|do(?:es)?n?(?:'t| not) exist|only in (?:the )?(?:open )?(?:PR|pull request)|cannot be built/i;

/** A tool's own warnings, printed before the failure: never what failed. */
const NOISE = /^\(node:\d+\)|DeprecationWarning|^npm (?:warn|notice)\b|^Received \S+$/i;

/** Names in one line, split at the commas outside brackets. */
function namesOf(list: string): string[] {
  return list.split(/,\s+(?![^(]*\))/).map((s) => s.trim()).filter(Boolean);
}

/** What a CI failure's text says: which checks fail, and what the first one printed. */
function ciParts(error: string): { checks: string[]; said: string } {
  const named = /CI is failing on `[0-9a-f]+`: (.+?)\.(?:\s|$)/i.exec(error)?.[1] ?? "";
  const log = /CI is failing: ([^:\n]+): ([^]+)$/i.exec(error);
  const said = (log?.[2] ?? "")
    .replace(/\s*(?:CoderHelm(?:'s \d+| ran \d+)|main is (?:green|red) on|The pull request)\b[^]*$/, "")
    .replace(/\s*\((?:screenshot|artifact|log): ?[^)]*\)?/gi, "")
    .split(/\s\/\s/)
    .map((part) => part.trim())
    .filter((part) => part && !NOISE.test(part.replace(/\.$/, "")));
  return { checks: namesOf(named || log?.[1] || ""), said: said[0] ?? "" };
}

/** How CoderHelm's own tries at a failing check went. */
function ciTries(error: string): string {
  const pushed = /ran (\d+) CI fix rounds?/i.exec(error)?.[1];
  if (pushed) return `CoderHelm tried to fix it ${pushed === "1" ? "once" : `${pushed} times`} and it still fails.`;
  if (/CI fix rounds? changed no code/i.test(error)) return "CoderHelm read the failure and found nothing to change on this branch.";
  return "";
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How a failed run ended, from its record: one plain sentence, why, and the one thing to do. */
export function failedEnding(i: EndingInput): FailedEnding {
  const raw = i.error ?? "";
  const error = mendText(raw);
  const pr = i.pr_number ? `pull request #${i.pr_number}` : "the pull request";
  const pass = (i.current_pass ?? "").split(":")[0];
  const retry = (then: string) => (i.canRetry ? then : "Ask someone with member access to retry it.");
  const base = { waits: [] as ChangeRef[] };

  if (pass === "plan" || /couldn't write a usable plan/i.test(raw)) {
    const cause = planCause(raw) || error;
    const waits = NOT_BUILT.test(cause) ? changesNamed(cause, i.repo, i.ticket_id) : [];
    if (waits.length) {
      const names = waits.map((w) => changeWords(w, i.repo));
      const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
      return {
        kind: "waits",
        title: `This ticket needs ${list} first`,
        why: "The part it builds on isn't in the code yet, so there was nothing to plan against. Nothing was built.",
        next: `Merge ${names.length > 1 ? "them" : list}, then ${i.canRetry ? "retry this run" : "ask someone with member access to retry this run"}.`,
        waits,
      };
    }
    if (/couldn't write a usable plan/i.test(raw)) {
      return { ...base, kind: "planning", title: "CoderHelm couldn't plan this ticket", why: cause && cause !== error ? firstSentence(cause) : "It asked the planner more than once and got no plan it could build from. Nothing was built.", next: retry("Retry to plan it again. If it stops here again, add what is missing to the ticket.") };
    }
    return { ...base, kind: "planning", title: "CoderHelm couldn't plan this ticket", why: error ? firstSentence(error) : "It stopped while planning, without saying why. Nothing was built.", next: retry("Retry to plan it again.") };
  }
  if (/^(?:the run |this run |it )?(?:has )?(?:reached|hit|used up|ran out of|ran past)\b[^.]*\b(?:limit|budget|time)\b/i.test(error) || /\breached its (?:\w+ )?limit\b/i.test(error)) {
    const kind = /token/i.test(error) ? "token" : /time/i.test(error) ? "time" : "";
    const rest = error.replace(/^[^.]*\.\s*/, "").trim();
    const left = /with (\d+ of \d+ planned tasks) left/i.exec(error)?.[1];
    return {
      ...base,
      kind: "limit",
      title: `This run stopped at its ${kind ? `${kind} ` : ""}limit`,
      why: [left ? `${cap(left)} were left.` : "", rest ? firstSentence(rest) : ""].filter(Boolean).join(" ") || "It ended before the work was finished.",
      next: retry("Retry to run it again."),
    };
  }
  const failed = (i.checks?.items ?? []).filter((c) => c.state === "failed").map((c) => c.name);
  if (/\bCI (?:is failing|still fails)|check still fails/i.test(raw)) {
    const { checks, said } = ciParts(raw);
    const names = failed.length ? failed : checks.map(cap);
    const what = names.length === 1 ? `${names[0]} fails` : names.length > 1 ? `${names.length} checks fail` : "A check fails";
    return {
      ...base,
      kind: "ci",
      title: `${what} on ${pr}`,
      why: [names.length > 1 ? `${names.join(", ")}.` : "", said ? firstSentence(said) : "", ciTries(raw)].filter(Boolean).join(" "),
      next: retry("Retry and CoderHelm works on the check again, or fix it on the pull request yourself."),
    };
  }
  if (/review still asks for changes/i.test(raw)) {
    const what = /asks for changes[^:]*:\s*([^]+)$/i.exec(error)?.[1];
    const rounds = /after (\d+) fix rounds?/i.exec(error)?.[1];
    return {
      ...base,
      kind: "review",
      title: `CoderHelm's review still asks for changes on ${pr}`,
      why: [what ? cap(firstSentence(what)) : "", rounds ? `CoderHelm tried to fix it ${rounds === "1" ? "once" : `${rounds} times`}.` : ""].filter(Boolean).join(" "),
      next: retry("Retry and CoderHelm takes the review's findings again, or fix them on the pull request yourself."),
    };
  }
  return {
    ...base,
    kind: "other",
    title: i.hasPr ? `CoderHelm couldn't finish ${pr}` : "CoderHelm couldn't finish this run",
    why: `It stopped${i.step ? ` during the ${i.step.toLowerCase()} step` : ""}${error ? `: ${firstSentence(error)}` : " without saying why."}`,
    next: retry("Retry to run it again, or get help if it keeps happening."),
  };
}

// ---- No change needed ------------------------------------------------------

/** The finding of a run whose plan found nothing to change, also when a person cancelled it as it finished. */
export function noChangeFinding(run: { status: string; no_change?: { reason: string } | null; progress_notes?: TimelineNote[] | null }): string | null {
  if (run.status !== "no_change" && run.status !== "cancelled") return null;
  if (run.no_change?.reason) return run.no_change.reason;
  const note = [...(run.progress_notes ?? [])].reverse().find((n) => /^No change needed\.\s+\S/.test(n?.message ?? ""));
  return note ? note.message.replace(/^No change needed\.\s+/, "") : null;
}

// ---- Notes ----------------------------------------------------------------

export interface TidyNote {
  message: string;
  /** When it was last written. */
  timestamp: string;
  /** How many times it was written; 1 for most. */
  count: number;
}

/** What CoderHelm writes for itself while it works: checks on its own plan, time budgets, carrying on. */
const INTERNAL: RegExp[] = [
  /^Plan check\b/i,
  /^Plan reviewed by\b/i,
  /^Proof check\b/i,
  /^New-feature rules\b/i,
  /^Planned-work\b/i,
  /^Triaged as\b/i,
  /^Scope decided at plan time\b/i,
  /^Decided without asking\b/i,
  /^Test environment from\b/i,
  /^Settling the open items\b/i,
  /^Continued\b.*\bwith this run's own\b/i,
  /^Fixing CI, step \d/i,
  /\bcontinuing in step \d+\b/i,
  /\bTrying the same pass again\b/i,
  /\bwith its own time budget\b/i,
  /couldn't write a usable plan/i,
];

export function isInternalNote(message: string): boolean {
  return INTERNAL.some((r) => r.test(message));
}

/** What makes two notes the same: their words, without how long the next try waits. */
export function noteKey(message: string): string {
  if (/couldn't write a usable plan/i.test(message)) return "no usable plan";
  return message.toLowerCase().replace(/\bin \d+ (?:seconds?|minutes?)\b/g, "").replace(/\bin step \d+\b/g, "").replace(/\s+/g, " ").trim();
}

/** Notes with the same words become one, with how often and when it was last written; in order of that last time. */
export function collapseNotes(notes: TimelineNote[]): TidyNote[] {
  const by = new Map<string, TidyNote>();
  for (const n of notes) {
    const key = noteKey(n.message);
    const was = by.get(key);
    by.delete(key);
    by.set(key, { message: n.message, timestamp: n.timestamp || was?.timestamp || "", count: (was?.count ?? 0) + 1 });
  }
  return [...by.values()];
}

/**
 * A step's notes for a person: what happened, and CoderHelm's own notes kept
 * apart for its details. `error` is the run's error, which the top of the
 * page already says, so its copies are details too.
 */
export function tidyNotes(notes: TimelineNote[], error?: string | null): { notes: TidyNote[]; details: TidyNote[] } {
  const said = error ? noteKey(mendText(error)) : null;
  const mine: TimelineNote[] = [];
  const details: TimelineNote[] = [];
  for (const n of notes) {
    const whole = { ...n, message: mendText(n.message) || n.message };
    (isInternalNote(n.message) || (said && noteKey(whole.message) === said) ? details : mine).push(whole);
  }
  return { notes: collapseNotes(mine), details: collapseNotes(details) };
}
