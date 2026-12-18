// "Where work runs": the team's choice, for each kind of work CoderHelm
// starts, of where it runs (runner_api::team_work), and each owner's
// "Run team work here" on their machines. The server checks everything
// again: these only say it.
//
// Pure, with no imports, so its unit tests run with plain `node --test`
// (scripts/team-work.test.mjs). The calls are in ./team-work-api.ts.

export type WorkKind =
  | "assigned"
  | "unassigned"
  | "security"
  | "aws_vulnerability"
  | "alert"
  | "flaky_test"
  | "ci_and_review"
  | "maintenance"
  | "voyage";

export type Place = "cloud" | "assignee" | "machine";

/** Every kind, in the table's order. */
export const WORK_KINDS: readonly WorkKind[] = [
  "assigned",
  "unassigned",
  "security",
  "aws_vulnerability",
  "alert",
  "flaky_test",
  "ci_and_review",
  "maintenance",
  "voyage",
];

export const KIND_LABEL: Record<WorkKind, string> = {
  assigned: "Tickets assigned to someone",
  unassigned: "Tickets nobody is assigned to",
  security: "Security fixes",
  aws_vulnerability: "AWS vulnerabilities",
  alert: "Alerts",
  flaky_test: "Flaky tests",
  ci_and_review: "CI fixes and review rounds",
  maintenance: "Maintenance",
  voyage: "Voyages items",
};

/** What each kind covers, under its label. */
export const KIND_HELP: Record<WorkKind, string> = {
  assigned: "GitHub issues and Jira tickets given to CoderHelm with an assignee",
  unassigned: "Given to CoderHelm with nobody assigned",
  security: "Dependabot, advisories and code scanning",
  aws_vulnerability: "Findings in your AWS infrastructure",
  alert: "Monitoring alerts, log findings and a red main branch",
  flaky_test: "Flaky and quarantined tests",
  ci_and_review: "On pull requests whose run started in the cloud",
  maintenance: "New tests and upkeep CoderHelm suggests",
  voyage: "Items a voyage releases",
};

/** Kinds that have an assignee: "The assignee's machine" is a choice. */
export const HAS_ASSIGNEE: ReadonlySet<WorkKind> = new Set<WorkKind>(["assigned", "voyage", "ci_and_review"]);

export interface RowView {
  kind: WorkKind;
  label: string;
  place: Place;
  has_assignee: boolean;
  default: boolean;
  device_id?: string;
  machine_name?: string;
  person_name?: string;
  set_by?: string;
  set_at?: string;
  problem?: string;
}

export interface MachineChoice {
  device_id: string;
  machine_name: string;
  person_name: string;
  state: string;
  team_work: WorkKind[];
}

export interface WorkRoutes {
  rows: RowView[];
  machines: MachineChoice[];
}

export interface KindRoute {
  kind: WorkKind;
  place: Place;
  device_id?: string;
}

/** A run that is team work (`RunLocal.team`). */
export interface TeamRun {
  kind: WorkKind;
  line: string;
  routed_by?: string;
}

/** One row's choice as the picker holds it: `cloud`, `assignee`, or `machine:<id>`. */
export type Choice = "cloud" | "assignee" | `machine:${string}`;

export function choiceOf(r: Pick<RowView, "place" | "device_id">): Choice {
  return r.place === "machine" ? `machine:${r.device_id ?? ""}` : r.place;
}

/** The rows to save: only kinds whose choice isn't their default. */
export function rowsToSave(choices: Record<WorkKind, Choice>): KindRoute[] {
  return WORK_KINDS.filter((k) => choices[k] !== defaultChoice(k)).map((k) => {
    const c = choices[k];
    return c.startsWith("machine:") ? { kind: k, place: "machine", device_id: c.slice(8) } : { kind: k, place: c as Place };
  });
}

export function defaultChoice(k: WorkKind): Choice {
  return k === "assigned" || k === "voyage" ? "assignee" : "cloud";
}

/** "Robin's Mac Studio". */
export function machineWords(m: Pick<MachineChoice, "person_name" | "machine_name">): string {
  const first = (m.person_name || "").split(" ")[0];
  // A name that already says whose it is ("Dana's MacBook") stays as it is.
  if (!first || m.machine_name.toLowerCase().includes(first.toLowerCase())) return m.machine_name;
  return `${first}'s ${m.machine_name}`;
}

/** The picker's options for one kind: the cloud, the assignee where it has one, and every machine, pickable only where its owner allows the kind. */
export function optionsFor(k: WorkKind, machines: MachineChoice[]) {
  const base: { value: Choice; label: string; description?: string; disabled?: boolean }[] = [{ value: "cloud", label: "CoderHelm's cloud" }];
  if (HAS_ASSIGNEE.has(k)) base.push({ value: "assignee", label: "The assignee's machine", description: "By each assignee's own settings" });
  for (const m of machines) {
    const ok = m.team_work.includes(k);
    base.push({
      value: `machine:${m.device_id}`,
      label: machineWords(m),
      description: ok ? (m.state === "ready" ? "Ready" : m.state === "offline" ? "Offline now: runs go to the cloud until it's back" : m.state === "paused" ? "Paused now" : "Not ready now") : `${(m.person_name || "Its owner").split(" ")[0]} hasn't allowed this kind`,
      disabled: !ok,
    });
  }
  return base;
}

/** What turning "Run team work here" on means (runner_api::team_work::NOTICE). */
export const CONSENT_NOTICE =
  "Team work an admin routes here runs on this machine with your own Claude plan and counts toward its limits. It runs like your own tickets: the same sandbox, rules and checks, and its questions come to you. Only the kinds you turn on come here, and you can turn them off at any time.";

