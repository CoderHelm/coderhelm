// "Run on", on the button that starts a fix: CoderHelm's cloud, one of my
// machines, or a teammate's machine that allows that kind of team work
// (gateway `GET /api/local-runs/run-on`). The server checks the choice
// again when the work starts: these only say it.
//
// Pure, with no imports, so its unit tests run with plain `node --test`
// (scripts/run-on.test.mjs). The call is `runOnApi` in ./run-on-api.ts.

export type RunOnGroup = "cloud" | "mine" | "team";
export type RunOnStatus = "online" | "busy" | "paused" | "offline";
/** `cloud`, `machine:<device id>`, or `assignee` (CI fixes with no team row: where the run started). */
export type RunOnValue = "cloud" | "assignee" | `machine:${string}`;

export interface RunOnOption {
  value: RunOnValue;
  label: string;
  group: RunOnGroup;
  machine_name?: string;
  person_name?: string;
  status?: RunOnStatus;
  /** What the team's "Where work runs" row picks. */
  default: boolean;
  disabled: boolean;
  /** Why it can't be picked: "Sam hasn't allowed security fixes on this Mac Studio". */
  why?: string;
}

export interface RunOn {
  kind: string;
  /** False: the person sees the team's default only, with no menu. */
  can_choose: boolean;
  default: RunOnValue;
  default_label: string;
  options: RunOnOption[];
}

export const GROUP_LABEL: Record<RunOnGroup, string> = {
  cloud: "CoderHelm cloud",
  mine: "My machines",
  team: "Team machines",
};

export const STATUS_LABEL: Record<RunOnStatus, string> = {
  online: "Online",
  busy: "Busy",
  paused: "Paused",
  offline: "Offline",
};

/** The dot's colour class for a status. */
export function statusDot(s: RunOnStatus | undefined): string {
  if (s === "online") return "bg-good-solid";
  if (s === "busy") return "bg-warn-solid";
  if (s === "paused") return "bg-fg-subtle";
  if (s === "offline") return "bg-bad-solid";
  return "bg-accent-solid";
}

/** The options in menu order, grouped: the cloud, my machines, team machines. Empty groups are left out. */
export function groupsOf(r: RunOn): { group: RunOnGroup; label: string; options: RunOnOption[] }[] {
  const order: RunOnGroup[] = ["cloud", "mine", "team"];
  return order
    .map((g) => ({ group: g, label: GROUP_LABEL[g], options: r.options.filter((o) => o.group === g) }))
    .filter((g) => g.options.length > 0);
}

/** What the button starts on first: the team's default when it can be picked, else the cloud. */
export function initialChoice(r: RunOn | null): RunOnValue | null {
  if (!r) return null;
  const d = r.options.find((o) => o.value === r.default);
  if (d && !d.disabled) return d.value;
  return r.options.find((o) => !o.disabled)?.value ?? r.default;
}

/** The words for a choice: "CoderHelm cloud", "Sam's Mac Studio". */
export function labelOf(r: RunOn | null, v: RunOnValue | null): string {
  if (!r || !v) return "";
  return r.options.find((o) => o.value === v)?.label ?? (v === r.default ? r.default_label : v === "cloud" ? GROUP_LABEL.cloud : "");
}

/** The button's words: "Fix on CoderHelm cloud", "Fix 5 on Sam's Mac Studio". */
export function buttonWords(verb: string, r: RunOn | null, v: RunOnValue | null, count?: number): string {
  const what = count && count > 1 ? `${verb} ${count}` : verb;
  // "Where the run started" reads as a place only in the menu.
  const where = v === "assignee" ? "" : labelOf(r, v);
  return where ? `${what} on ${where}` : what;
}

/** What is sent as `where`: nothing when the person kept the team's default (the server decides then). */
export function whereToSend(r: RunOn | null, v: RunOnValue | null): RunOnValue | undefined {
  if (!r || !v || !r.can_choose) return undefined;
  return v === r.default ? undefined : v;
}

/** The line after the work started: "Fix started on Sam's Mac Studio". */
export function startedWords(what: string, r: RunOn | null, v: RunOnValue | null): string {
  const where = labelOf(r, v);
  return where ? `${what} started on ${where}.` : `${what} started.`;
}

/** The hint for someone who can't choose: "Runs on CoderHelm cloud (team default)". */
export function defaultHint(r: RunOn): string {
  return `Runs on ${r.default_label || labelOf(r, r.default) || GROUP_LABEL.cloud} (team default)`;
}

/** The second line of an option: its status, its disabled reason. */
export function optionNote(o: RunOnOption): string {
  const parts: string[] = [];
  if (o.status) parts.push(STATUS_LABEL[o.status]);
  if (o.disabled && o.why) parts.push(o.why);
  else if (o.status === "offline" || o.status === "paused") parts.push("Runs in CoderHelm cloud if it can't take it then");
  return parts.join(". ");
}

/** The kind of work a For you fix starts: a red main is an alert, failing checks a CI fix. `null` when the item's fix isn't one. */
export function forYouFixKind(itemKind: string): "alert" | "ci_and_review" | null {
  if (itemKind === "main_red") return "alert";
  if (itemKind === "checks_failing") return "ci_and_review";
  return null;
}
