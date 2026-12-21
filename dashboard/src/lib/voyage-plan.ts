// The voyage plan's decisions, kept pure so they are unit tested
// (scripts/voyage-plan.test.mjs): what counts as done, how an item was
// done, the steps items run in (items in one step run together, a step
// starts when what it waits on is done), and the order CoderHelm suggests
// from the files items touch. A person's own rules always win: a
// suggestion only adds rules between items nobody has ordered.

export type PlanDep = { item: string; why?: string };
export type PlanItem = {
  tracker_in_progress?: string;
  id: string;
  key: string;
  title: string;
  n?: string;
  order?: number;
  milestone_id?: string;
  state?: string;
  pr_number?: number;
  pr_url?: string;
  status_line?: string;
  depends_on?: PlanDep[];
  touches?: string[];
  areas?: string[];
};

const DONE = new Set(["merged"]);
const GONE = new Set(["dropped"]);

/** Done is done: merged by CoderHelm, merged by a person, or closed in the tracker. */
export function isDone(i: { state?: string }): boolean {
  return DONE.has(i.state ?? "");
}

/** How an item was done, in small words for its detail ("Closed in Jira", "Merged #212"), or "" when it isn't done. */
export function doneHow(i: { state?: string; pr_number?: number; status_line?: string }): string {
  if (!isDone(i)) return "";
  if (i.pr_number) return `Merged #${i.pr_number}`;
  const line = (i.status_line ?? "").toLowerCase();
  if (line.includes("jira")) return "Closed in Jira";
  if (line.includes("github")) return "Closed in GitHub";
  return "Done";
}

/** Items still on the plan (dropped ones left out). */
export function live<T extends PlanItem>(items: T[]): T[] {
  return items.filter((i) => !GONE.has(i.state ?? ""));
}

/** The order items start in when nothing else decides: milestone first, then the person's order inside it. */
function byOrderIn(msRank?: Map<string, number>) {
  return (a: PlanItem, b: PlanItem) =>
    (msRank?.get(a.milestone_id ?? "") ?? 0) - (msRank?.get(b.milestone_id ?? "") ?? 0) ||
    (a.order ?? 0) - (b.order ?? 0) ||
    (a.n ?? a.key).localeCompare(b.n ?? b.key, undefined, { numeric: true });
}
const byOrder = byOrderIn();

/**
 * The steps of the plan. An open item's step is one more than the latest
 * open item it waits on; one that waits on nothing open is in step 1 (it
 * can run now). Done items wait on nothing. Items of a step run together,
 * up to the team's limit.
 */
export function steps<T extends PlanItem>(items: T[], msRank?: Map<string, number>): { n: number; items: T[] }[] {
  const all = live(items);
  const open = all.filter((i) => !isDone(i));
  const byId = new Map(open.map((i) => [i.id, i]));
  const depth = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (id: string): number => {
    const known = depth.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 1;
    visiting.add(id);
    const it = byId.get(id);
    const ps = (it?.depends_on ?? []).map((d) => d.item).filter((p) => byId.has(p));
    const d = ps.length ? Math.max(...ps.map(visit)) + 1 : 1;
    visiting.delete(id);
    depth.set(id, d);
    return d;
  };
  open.forEach((i) => visit(i.id));
  const out = new Map<number, T[]>();
  for (const i of open) {
    const d = depth.get(i.id) ?? 1;
    out.set(d, [...(out.get(d) ?? []), i]);
  }
  return [...out.entries()].sort((a, b) => a[0] - b[0]).map(([n, xs]) => ({ n, items: xs.sort(byOrderIn(msRank)) }));
}

/** The items an item still waits on (not done yet), by key. */
export function waitsOn(item: PlanItem, items: PlanItem[]): PlanItem[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return (item.depends_on ?? []).map((d) => byId.get(d.item)).filter((x): x is PlanItem => !!x && !isDone(x) && !GONE.has(x.state ?? ""));
}

/** "After Show refunds API" (or with `keysOnly`, "After 2.3"; or keys: "After 2.3, 2.4 and 3.2", "... and 2 more"). Empty when it waits on nothing open. `key` names an item in a list (its ticket key by default). */
export function afterText(item: PlanItem, items: PlanItem[], key: (i: PlanItem) => string = (i) => i.key, keysOnly = false): string {
  const w = waitsOn(item, items);
  if (!w.length) return "";
  if (w.length === 1) return `After ${keysOnly ? key(w[0]) : w[0].title}`;
  const keys = w.map(key);
  return keys.length <= 3 ? `After ${keys.slice(0, -1).join(", ")} and ${keys[keys.length - 1]}` : `After ${keys.slice(0, 2).join(", ")} and ${keys.length - 2} more`;
}

/** Whether `from` reaches `to` by rules (from waits on ... waits on to). */
function reaches(from: string, to: string, deps: Map<string, Set<string>>): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const x = stack.pop()!;
    if (x === to) return true;
    if (seen.has(x)) continue;
    seen.add(x);
    for (const p of deps.get(x) ?? []) stack.push(p);
  }
  return false;
}

export type SuggestedRule = { item: string; after: string; why: string };
export type Suggestion = { rules: SuggestedRule[]; together: string[]; sentence: string };

/**
 * The order CoderHelm suggests from the code: two open items that change
 * the same file run one after the other (the one higher in the order
 * first); items that share nothing run together. Pairs a person already
 * ordered either way, directly or through other items, are left alone, so
 * a person's own order always wins. Done items are left out.
 */
export function suggestOrder(items: PlanItem[]): Suggestion {
  const open = live(items).filter((i) => !isDone(i)).sort(byOrder);
  const deps = new Map<string, Set<string>>(open.map((i) => [i.id, new Set((i.depends_on ?? []).map((d) => d.item))]));
  const files = (i: PlanItem) => new Set(i.touches ?? []);
  const rules: SuggestedRule[] = [];
  for (let b = 0; b < open.length; b++) {
    // The nearest earlier item first, so a chain of three is two rules, not three.
    for (let a = b - 1; a >= 0; a--) {
      const A = open[a];
      const B = open[b];
      const shared = [...files(A)].filter((f) => files(B).has(f));
      if (!shared.length) continue;
      // Already ordered either way: a person's rule (or an earlier suggestion) stands.
      if (reaches(B.id, A.id, deps) || reaches(A.id, B.id, deps)) continue;
      deps.get(B.id)!.add(A.id);
      const file = shared[0].split("/").pop() ?? shared[0];
      rules.push({ item: B.id, after: A.id, why: `${B.key} and ${A.key} both change ${file}` });
    }
  }
  const touched = open.filter((i) => (i.touches ?? []).length > 0);
  const inRules = new Set(rules.flatMap((r) => [r.item, r.after]));
  const together = touched.filter((i) => !inRules.has(i.id) && !(i.depends_on ?? []).some((d) => open.some((o) => o.id === d.item))).map((i) => i.key);
  return { rules, together, sentence: suggestionSentence(rules, together, open) };
}

function keysList(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

function suggestionSentence(rules: SuggestedRule[], together: string[], open: PlanItem[]): string {
  if (!rules.length) return "";
  const key = (id: string) => open.find((i) => i.id === id)?.key ?? id;
  const first = rules[0];
  const firstLine = `Run ${key(first.after)} before ${key(first.item)}, because ${first.why}.`;
  const more = rules.length > 1 ? ` ${rules.length - 1} more like it.` : "";
  const par = together.length > 1 ? ` ${keysList(together.slice(0, 3))}${together.length > 3 ? ` and ${together.length - 3} more` : ""} share no files and run together.` : "";
  return `${firstLine}${more}${par}`;
}

/** What one step says it waits on: "Runs now", "After step 1". */
export function stepNote(n: number, count: number): string {
  if (n === 1) return count === 1 ? "Can run now" : "Can run now, together";
  return count === 1 ? `After step ${n - 1}` : `Together, after step ${n - 1}`;
}

/** Where an item runs, in plain words for its button. */
export function whereWords(p: { kind: string; label: string }): string {
  if (p.kind === "cloud") return "Cloud";
  if (p.kind === "person") return "By hand";
  return p.label;
}

/** The next item to start: the first ready one of step 1 nobody runs yet. */
export function nextUp<T extends PlanItem>(items: T[], msRank?: Map<string, number>): T | undefined {
  const first = steps(items, msRank)[0];
  return first?.items.find((i) => ["ready", "not_started", "waiting"].includes(i.state ?? "not_started") && !i.tracker_in_progress);
}

/** Done is done: counts with every way an item gets done in one number. */
export function doneCount(items: PlanItem[]): { done: number; total: number } {
  const l = live(items);
  return { done: l.filter(isDone).length, total: l.length };
}

/** The words on an open item's pill: plain, and never a repeat of its After line. */
export function pillWords(i: PlanItem, next: boolean): string | undefined {
  const s = i.state ?? "not_started";
  if (i.tracker_in_progress && ["waiting", "ready", "not_started"].includes(s)) return `${i.tracker_in_progress} in Jira`;
  if (next && ["waiting", "ready", "not_started"].includes(s)) return "Next up";
  if (s === "waiting" || s === "ready") return "Not started";
  return undefined;
}

/** Milestone ranks, for the order items start in. */
export function milestoneRank(ms: { id: string; n: number }[] | undefined): Map<string, number> {
  return new Map((ms ?? []).map((m) => [m.id, m.n]));
}
