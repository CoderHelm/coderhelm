// The voyages API: generated from the platform's docs/api/openapi.json (the
// Voyages tag) by hand-run script; keep it in step with that document.
// `npm run typecheck` checks the fields against src/lib/openapi-fields.ts.

import type { RunPlace } from "./run-place";
import { request } from "@/lib/api";

/** What abandoning undid. */
export interface OwnerChange {
  /** The member's user id (`USER#...`). */
  to: string;
}
export interface RunOnChange {
  /** `default`, `cloud` or `machine:<device id>`. */
  where: string;
  /** Item ids, keys or positions; empty for the voyage's own choice. */
  items?: string[];
  move_now?: boolean;
}
export interface HandoverAsk {
  items: string[];
  to?: string | null;
  how?: RunWhere | null;
  where?: string | null;
}
export interface HandoverLine {
  item_id: string;
  label: string;
  mid_run: boolean;
  running_on?: string;
  text: string;
  can_move_now: boolean;
  move_text?: string;
}
export interface HandoverPreview {
  lines: HandoverLine[];
  mid_run: number;
  can_move_now: number;
}
export interface AbandonResult {
  /** Summary. */
  summary: string[];
  /** Voyage. */
  voyage: Voyage;
}

/** Pasted text, or a link, as a source. */
export interface AddSource {
  /** Name. */
  name?: string | null;
  /** Text. */
  text?: string | null;
  /** Url. */
  url?: string | null;
}

/** An answer to a question. */
export interface Answer {
  /** Leave it open: it becomes an open question on the items it affects. */
  leave_open?: boolean;
  /** An option id. */
  option?: string | null;
  /** Question id. */
  question_id: string;
  /** Words instead of an option. */
  text?: string | null;
}

/** Approve or ask for changes on a plan: one item's, or a milestone's. */
export interface Approve {
  /** `approve` (default) or `changes`. */
  decision?: string | null;
  /** Item. */
  item?: string | null;
  /** Milestone. */
  milestone?: string | null;
  /** With `changes`: what to change. */
  note?: string | null;
}

/** One runner's room this week, for the capacity strip. */
export interface CapacityTile {
  /** `cloud`, `machine`, `people`, `tokens`. */
  kind: string;
  /** Label. */
  label: string;
  /** "of 4", "of 1". */
  of?: string;
  /** "Team limit 4 at once", "Asleep since 18:40". */
  text: string;
  /** `good`, `warn`, `muted`. */
  tone?: string;
  /** The big number: "2", "3.4M". */
  value: string;
}

/** One "done when" check, anchored to its source. */
export interface Check {
  /** Met. */
  met?: boolean;
  /** "spec §3.2", "Figma: Shipping, saved". */
  source?: string;
  /** Text. */
  text: string;
}


export type Condition = "merged" | "on_staging" | "in_production";

/** When both a tracker and CoderHelm changed the same thing. */
export type ConflictRule = "split" | "ask_each_time";

/** Create the voyage's tickets and start it. */
export interface CreateRequest {
  /** Check everything as the caller and as the app; make nothing. */
  dry_run?: boolean;
  /** Values for Jira's required fields, by field id. */
  fields?: Record<string, string>;
  /** Jira issue type for items (`Story` by default). */
  issue_type?: string | null;
  /** Only these items (retrying the ones that failed). All when empty. */
  items?: string[];
  /** Keep the failed items in CoderHelm only. */
  keep_failed_in_coderhelm?: boolean;
  /** Link. */
  link?: LinkTicket[];
  /** Start it when made. */
  start?: boolean;
}

/** What Create did, or would do. */
export interface CreateResult {
  /** Checks. */
  checks: PreCheck[];
  /** Dry run. */
  dry_run: boolean;
  /** Fields. */
  fields: TrackerField[];
  /** Order links made in the tracker. */
  links_made: number;
  /** Made. */
  made: Made[];
  /** Not made. */
  not_made: NotMade[];
  /** "12 items become an epic and 12 stories in FWY, with 14 blocks links." */
  summary: string;
  /** Voyage. */
  voyage: Voyage;
  /** Fields that can't be set ("Story points can't be set: ..."). */
  warnings: string[];
}

/** One point of the burn-up chart. */
export interface CurvePoint {
  /** Date. */
  date: string;
  /** High. */
  high?: number | null;
  /** Likely merged (future days), and the 1 in 10 / 9 in 10 band. */
  likely?: number | null;
  /** Low. */
  low?: number | null;
  /** Merged so far (past days). */
  merged?: number | null;
}

/** One entry of the decisions log: who, when, what it affected. */
export interface Decision {
  /** Affects. */
  affects?: string[];
  /** When CoderHelm proposed it and a person approved: who. */
  approved_by?: string;
  /** At. */
  at: string;
  /** A user id, or `coderhelm`. */
  by: string;
  /** By name. */
  by_name: string;
  /** Id. */
  id: string;
  /** Kind. */
  kind: DecisionKind;
  /** Text. */
  text: string;
}

/** What a decision was. */
export type DecisionKind = "answer" | "split" | "merge" | "order_rule" | "scope" | "tracker" | "setting" | "approval" | "replan" | "forecast_overruled" | "drop" | "assignment";

/** The assignee's answer to an assignment someone else made. */
export type Accept = "none" | "pending" | "accepted" | "declined";

/** One person in the assign picker. */
export interface Person {
  /** User id. */
  id: string;
  /** Name: their name, else their email, else their GitHub login. */
  name: string;
  /** Their email, when their record has one. */
  email?: string;
  /** Their GitHub login, when they linked GitHub. */
  login?: string;
  /** GitHub is linked: CoderHelm can run on their machine. */
  github_linked: boolean;
  /** Their machine in words ("Dana's MacBook"), empty without one. */
  machine?: string;
  /** The machine is online now. */
  machine_online: boolean;
  /** Open voyage items they answer for, across running voyages; left out when the team's voyages couldn't be read. */
  open?: number;
  /** They accept voyage items others give them without being asked. */
  accepts_without_asking: boolean;
  /** Can be given work (members and up; viewers only read). */
  can_be_given: boolean;
  /** Why they can't, or why "on their machine" isn't offered. */
  note?: string;
  /** This is the caller. */
  you: boolean;
}

/** What `GET /api/voyages/people` answers. */
export interface People {
  people: Person[];
  /** The middle of the team's open items per person. */
  middle: number;
}

/** One answer. */
export interface AnswerOne {
  /** The item: its id, position (`2.1`) or key. */
  item: string;
  /** Yes: accept it. No: decline it, with a reason. */
  yes: boolean;
  /** Why, for a no ("Not my area"). */
  reason?: string;
}

/** The assignee's answers on items given to them. */
export interface Answers {
  answers: AnswerOne[];
  /** Also accept items teammates give me from now on. */
  always?: boolean;
}

/** What the answers did. */
export interface Answered {
  voyage: Voyage;
  /** Answers refused, with why. */
  refused?: string[];
}

/** The decisions log. */
export interface DecisionList {
  /** Decisions. */
  decisions: Decision[];
}

/** A ticket deleted in the tracker. */
export type DeletedTicket = "remove_and_tell" | "recreate";

/** One dependency: this item starts after `item` reaches `condition`. */
export interface Dep {
  /** `merged` (default), `on_staging` or `in_production`. */
  condition?: Condition;
  /** The item id it waits on (may be in another voyage: `<voyage>/<item>`). */
  item: string;
  /** Why, in a short sentence ("2.3 and 2.4 change ShippingStep.tsx too"). */
  why?: string;
}

/** One edit to the breakdown. Each is checked for order cycles and overlaps. */
export type EditOp =
  | {
  item: string;
  op: "split";
  titles?: string[];
}
  | {
  items: string[];
  op: "merge";
}
  | {
  items: string[];
  milestone: string;
  op: "move";
  position?: number | null;
}
  | {
  assignee?: string | null;
  items: string[];
  op: "run_on";
  run_where: RunWhere;
}
  | {
  how?: null | RunWhere;
  items: string[];
  /** A run going on a machine, for an item that now goes to the cloud, moves at once (`previewVoyageHandover` says which can). */
  move_now?: boolean;
  op: "assign";
  to?: string | null;
}
  | {
  item: string;
  op: "update";
  patch: ItemPatch;
}
  | {
  milestone: string;
  op: "add_item";
  repo?: string | null;
  title: string;
}
  | {
  item: string;
  op: "remove";
}
  | {
  op: "add_milestone";
  title: string;
}
  | {
  milestone: string;
  op: "rename_milestone";
  title: string;
}
  | {
  end_check: EndCheck;
  milestone: string;
  op: "set_end_check";
}
  | {
  after: string;
  condition?: null | Condition;
  item: string;
  op: "add_rule";
}
  | {
  after: string;
  item: string;
  op: "remove_rule";
}
  | {
  items?: string[];
  op: "ask";
  text: string;
};

/** The breakdown after the edits. */
export interface EditResult {
  /** What CoderHelm changed by itself ("merged 2 small items"). */
  notes: string[];
  /** Edits refused, with why ("That closes a loop: 2.1, 2.3, 2.1"). */
  refused: string[];
  /** Voyage. */
  voyage: Voyage;
}


export interface Edits {
  /** Ops. */
  ops: EditOp[];
}


export interface EndCheck {
  /** At. */
  at?: string;
  /** "the checkout e2e suite", "requests suite on staging". */
  detail?: string;
  /** Kind. */
  kind: EndCheckKind;
  /** `not_run`, `running`, `passed`, `failed`. */
  status?: string;
}

/** How a milestone ends. */
export type EndCheckKind = "e2e_preview" | "requests_staging" | "person" | "none";

/** One line of "since yesterday". */
export interface Event {
  /** At. */
  at: string;
  /** Detail. */
  detail?: string;
  /** Item id. */
  item_id?: string;
  /** `merged`, `started`, `stuck`, `spec_updated`, `forecast_moved`, `answered`, `approved`, `failed`, `created`, `paused`, `resumed`, `milestone_checked`, `milestone_failed`, `ticket_changed`. */
  kind: string;
  runner?: null | Runner;
  /** Title. */
  title: string;
}

/** The forecast: a likely date and an 8-in-10 date, never one date. */
export interface Forecast {
  /** `voyage` (its own pace, 5+ merged) or `team` (the team's last 40 merged items of similar size). */
  basis?: string;
  /** The sentence under the date. */
  basis_text?: string;
  /** Counts per state, for the bar and its legend. */
  counts?: StateCounts;
  /** Curve. */
  curve?: CurvePoint[];
  /** YYYY-MM-DD. */
  likely?: string;
  likely_to_slip?: null | Slip;
  /** Merged. */
  merged: number;
  /** What moved it last ("1 day later: PROJ-123 is on the longest chain"). */
  moved?: string;
  /** P80. */
  p80?: string;
  /** Quiet days counted ("24 to 31 December count as quiet days"). */
  quiet_text?: string;
  /** A target date, when set. */
  target?: string;
  /** Total: the items CoderHelm works, merged or not (dropped ones and ones closed in Jira without its pull request left out). */
  total: number;
  /** Items closed in Jira with no pull request from CoderHelm. */
  done_in_jira?: number;
  /** Working day. */
  working_day?: number;
}

/** Turning a plan into a voyage. */
export interface FromPlan {
  /** A new title; the plan's own title when missing. */
  title?: string | null;
}

/** Existing tickets to start from. They are linked, not copied. */
export interface FromTickets {
  /** Github issues. */
  github_issues?: number[];
  /** Github milestone. */
  github_milestone?: string | null;
  /** A GitHub repository with an issue list or milestone. */
  github_repo?: string | null;
  /** A Jira epic: its children become items. */
  jira_epic?: string | null;
  /** Jira keys (`ABC-123`). */
  jira_keys?: string[];
}

/** The computed headline, which the owner may overrule with a sentence. */
export type Health = "on_track" | "at_risk" | "off_track" | "none";

/** One item: about one pull request, or work for a person. */
export interface Item {
  /** Added at. */
  added_at?: string;
  /** Older keys this item had (a `HELM-<n>` after a ticket was made). */
  aliases?: string[];
  /** App map areas it touches. */
  areas?: string[];
  /** Who set the assignee, by name ("Alex Kim"); empty when it came from the tracker or the breakdown. The item runs on the assignee's machine only when they gave it to CoderHelm themselves (they set it, picked their machine, or own the voyage): someone else's assignment runs in CoderHelm's cloud until they take it. */
  assigned_by?: string;
  /** Who set the assignee, as a user id. */
  assigned_by_id?: string;
  /** When the assignee was set (RFC 3339). */
  assigned_at?: string;
  /** The assignee's answer to someone else's assignment. */
  accept?: Accept;
  /** What the assignee said yes to: the fingerprint of the item when they accepted. An edit after that asks again. */
  accept_print?: string;
  /** When they answered. */
  answered_at?: string;
  /** Why they declined, in their words. */
  decline_reason?: string;
  /** When the assignee was told about the request (one message a batch). */
  told_at?: string;
  /** Assignee. */
  assignee?: string;
  /** The assignee as a member's user id (`USER#...`). */
  assignee_id?: string;
  /** What to do, written by CoderHelm. */
  brief?: string;
  /** The requirements it covers (`R1`, ...). */
  covers?: string[];
  /** Depends on. */
  depends_on?: Dep[];
  /** Done when. */
  done_when?: Check[];
  /** Failed checks. */
  failed_checks?: number;
  /** Failed runs. */
  failed_runs?: number;
  /** The plan task id. */
  id: string;
  /** The key the order store and pages use: the ticket key, or `HELM-<n>` for an item with no ticket. A GitHub issue is `owner/repo#n`. */
  key: string;
  /** Milestone id. */
  milestone_id: string;
  /** "2.1": milestone and position, for the breakdown. */
  n: string;
  /** What neighbours do instead. */
  not_in_item?: string;
  /** Questions that block only this item. */
  open_questions?: string[];
  /** Position inside its milestone. */
  order?: number;
  /** How the item came to be: `breakdown`, `split`, `spec_update`, `by_hand`. */
  origin?: string;
  /** Pr number. */
  pr_number?: number;
  /** Pr url. */
  pr_url?: string;
  /** Readiness. */
  readiness?: Readiness;
  /** Repo. */
  repo: string;
  /** The latest run, its PR and where it is. */
  run_id?: string;
  /** "Run on" for this item, over the voyage's: empty for the voyage's own, `cloud`, or one machine's route. */
  run_on?: string;
  /** The words for `run_on`. */
  run_on_label?: string;
  run_where?: null | RunWhere;
  /** Who chose `run_where` (a user id). A pick of a machine counts only when the assignee at start time made it. */
  run_where_by?: string;
  runner?: null | Runner;
  /** Size. */
  size?: Size;
  /** "Large: 9 files in 2 areas. Split it?" */
  size_note?: string;
  /** State. */
  state?: ItemState;
  /** A short line: "Task 2 of 4 · 38 min", "26 h without progress". */
  status_line?: string;
  ticket?: null | TicketLink;
  /** The outcome, not the layer ("Preselect the default address"). */
  title: string;
  /** Tokens. */
  tokens?: number;
  /** Files it touches. */
  touches?: string[];
  /** Why it's ordered or what neighbours touch ("2.3 and 2.4 change it too"). */
  touches_note?: string;
  tracker?: null | Tracker;
  /** The ticket's status while someone works on it by hand in Jira ("In Progress", "QA"): CoderHelm doesn't start it on its own. */
  tracker_in_progress?: string;
  /** When CoderHelm last started the item (RFC 3339): a start that never became a run is noticed and said. */
  started_at?: string;
}

/** One item, for its side panel. */
export interface ItemDetail {
  /** Actions: `open_run`, `send_to_cloud`, `start`, `replan`, `give`. */
  actions: QuestionOption[];
  /** Branch. */
  branch?: string;
  /** History. */
  history: Event[];
  /** Item. */
  item: Item;
  /** Milestone title. */
  milestone_title: string;
  /** "Coding on Dana's MacBook: task 2 of 4, ..." */
  now_text: string;
  /** Order. */
  order: OrderLine[];
  /** "Approved with milestone 2, by Dana". */
  plan_text: string;
  /** Quotes. */
  quotes: SourceQuote[];
  /** "Small · forecast 1 day". */
  size_text: string;
  /** Stages. */
  stages: Stage[];
  /** The ticket's status in the tracker ("In progress"). */
  ticket_status?: string;
  /** Touches. */
  touches: Touch[];
  /** "Who": label and why ("because Dana is the assignee"). */
  who: string;
  /** Who why. */
  who_why: string;
}

/** Changes to an item. */
export interface ItemPatch {
  /** Assignee. */
  assignee?: string | null;
  /** Brief. */
  brief?: string | null;
  /** Done when. */
  done_when?: string[] | null;
  /** Not in item. */
  not_in_item?: string | null;
  /** Repo. */
  repo?: string | null;
  size?: null | Size;
  /** Title. */
  title?: string | null;
  tracker?: null | Tracker;
}

/** An item's state on the voyage page. */
export type ItemState = "draft" | "waiting" | "ready" | "awaiting_approval" | "needs_answer" | "running" | "in_review" | "merged" | "stuck" | "failed" | "dropped" | "reverted" | "not_started";

/** One lane: a runner's now and next. */
export interface Lane {
  /** "1 of 3 slots", "1 of 1 · online", "by hand". */
  capacity: string;
  /** A laptop asleep with a queued item: when it goes to the cloud. */
  cloud_at?: string;
  /** When free with nothing ready, why. */
  free_note?: string;
  /** Next. */
  next?: string[];
  /** Now. */
  now?: string[];
  /** Runner. */
  runner: Runner;
}

/** Link an item to a ticket that already exists. */
export interface LinkTicket {
  /** Item. */
  item: string;
  /** `ABC-123` or `fernway/checkout-web#12`. */
  key: string;
}


export interface ListCounts {
  /** Active. */
  active: number;
  /** Archived. */
  archived: number;
  /** Done. */
  done: number;
  /** Planning. */
  planning: number;
}


export interface Made {
  /** Item id. */
  item_id: string;
  /** Key. */
  key: string;
  /** Linked. */
  linked: boolean;
  /** `jira` or `github`. */
  tracker: string;
  /** Url. */
  url: string;
}

/** The plan a voyage was made from. */
export interface MadeFromPlan {
  /** The plan chat the plan was written in, when it had one: the voyage links to it. */
  chat_id?: string;
  /** The plan's id (the voyage's own id: the plan became the voyage). */
  plan_id: string;
  /** The plan's title when it became a voyage. */
  title: string;
}


export interface Milestone {
  /** Who approved its plan, when approval covers the milestone. */
  approved_by?: string;
  /** Done at. */
  done_at?: string;
  /** End check. */
  end_check?: EndCheck;
  /** Id. */
  id: string;
  /** 1-based position. */
  n: number;
  /** State. */
  state?: MilestoneState;
  /** Title. */
  title: string;
}

/** A milestone's state. */
export type MilestoneState = "not_started" | "awaiting_approval" | "plan_approved" | "running" | "checking" | "checked" | "check_failed";

/** A thing a person must do; also a For you card. */
export interface NeedsYou {
  /** One-click ways on: `{id, label}`; the first is the suggested one. */
  actions?: QuestionOption[];
  /** Item id. */
  item_id: string;
  /** Item key. */
  item_key: string;
  /** Item title. */
  item_title: string;
  /** `question`, `approve_plan`, `stuck`, `end_check`, `budget`, `conflict`, `scope_proposal`, `review`. */
  kind: string;
  /** The question id, for `question`. */
  question_id?: string;
  /** Text. */
  text: string;
  /** Title. */
  title: string;
  /** The person it waits on. */
  waits_on?: string;
  /** "asked 5 h ago", "stuck 26 h in the cloud". */
  when: string;
}

/** A file to upload. */
export interface NewSource {
  /** Bytes. */
  bytes: number;
  /** The MIME type. */
  content_type: string;
  /** Name. */
  name: string;
}

/** A new voyage. */
export interface NewVoyage {
  from?: null | FromTickets;
  /** Links: Figma, Google Docs, Confluence. Only fetched through the team's connected services. */
  links?: string[];
  /** Repositories it may touch, `owner/name`. CoderHelm guesses when empty. */
  repos?: string[];
  /** A template id. */
  template?: string | null;
  /** An idea, a long note or pasted text. */
  text?: string | null;
  /** Optional; CoderHelm names it from the idea when missing. */
  title?: string | null;
}


export interface NotMade {
  /** Item id. */
  item_id: string;
  /** The tracker's own reason, in its words. */
  reason: string;
  /** Title. */
  title: string;
  /** Tracker. */
  tracker: string;
}

/** A note with a pause, resume, archive, abandon or health change. */
export interface Note {
  /** Note. */
  note?: string | null;
}


export interface OrderLine {
  /** Met. */
  met: boolean;
  /** "Met Thu 10 Dec", "From the breakdown". */
  note: string;
  /** Text. */
  text: string;
}


export interface PassState {
  /** What it found so far, one line each. */
  lines?: string[];
  /** Pass. */
  pass: ReadPass;
  /** `waiting`, `running`, `done`, `stopped`. */
  status: string;
}

/** Which plans wait for a yes. */
export type PlanApproval = "every" | "milestone_first" | "none";


export interface PlanStep {
  /** Files. */
  files: string[];
  /** Title. */
  title: string;
}

/** A plan waiting for a yes, as the phone page shows it. */
export interface PlanToApprove {
  /** "Your yes covers the 4 later items in milestone 3 too, ..." */
  covers_text: string;
  /** Files. */
  files: number;
  /** Item id. */
  item_id: string;
  /** Item key. */
  item_key: string;
  /** "first item of milestone 3". */
  position: string;
  /** Runs on. */
  runs_on: string;
  /** Steps. */
  steps: PlanStep[];
  /** Title. */
  title: string;
  /** Tokens. */
  tokens: number;
}

/** Branches and pull requests. */
export type PrMode = "per_item" | "stacked_milestone" | "shared_branch";

/** One check before anything is made. */
export interface PreCheck {
  /** Ok. */
  ok: boolean;
  /** Text. */
  text: string;
  /** Why. */
  why?: string;
}

/** The new priority order. */
export interface PriorityOrder {
  /** Every active voyage id, first is highest. */
  order: string[];
}

/** A question that changes size, order or correctness. It blocks only the items it affects; it never blocks Create. */
export interface Question {
  /** Item ids it affects; empty means the whole voyage. */
  affects?: string[];
  /** The words for what it affects ("3.3 only. Everything else can start"). */
  affects_text?: string;
  /** The chosen option id, `open` (left open) or `text`. */
  answer?: string | null;
  /** Answer text. */
  answer_text?: string;
  /** Answered by. */
  answered_by?: string;
  /** Asked at. */
  asked_at?: string;
  /** Default at. */
  default_at?: string;
  /** The answer taken at `default_at` when nobody answers. */
  default_option?: string | null;
  /** Id. */
  id: string;
  /** Options. */
  options?: QuestionOption[];
  /** Text. */
  text: string;
  /** Why it matters, often with a number ("41% of shoppers last ordered more than a year ago") or both quotes of a contradiction. */
  why?: string;
}


export interface QuestionOption {
  /** Id. */
  id: string;
  /** Label. */
  label: string;
}

/** The passes "Reading your spec" shows live. */
export type ReadPass = "sources" | "app_map" | "code" | "drafting" | "order" | "questions";

/** Whether an item can start. */
export type Readiness = "ready" | "needs_answer" | "for_person";

/** Where reading stands. */
export interface Reading {
  /** Passes. */
  passes?: PassState[];
  stopped?: null | SourceProblem;
  /** Tokens. */
  tokens?: number;
}


export interface Replan {
  /** Choice. */
  choice: string;
  /** Note. */
  note?: string | null;
  /** With `person`: who. */
  to?: string | null;
}


export interface ReplanChoice {
  /** `fix`, `split`, `approach`, `person`, `drop`. */
  id: string;
  /** Label. */
  label: string;
  /** Suggested. */
  suggested: boolean;
  /** Text. */
  text: string;
}

/** A stuck or failed item's replan page: its impact first, then the ways on. */
export interface ReplanView {
  /** Choices. */
  choices: ReplanChoice[];
  /** Cost per day. */
  cost_per_day: string;
  /** What failed, in plain words, with the check and line. */
  failure: string;
  /** Forecast change. */
  forecast_change: string;
  /** Forecast if fixed today. */
  forecast_if_fixed_today: string;
  /** Item. */
  item: Item;
  /** On longest chain. */
  on_longest_chain: boolean;
  /** Run id. */
  run_id: string;
  /** Waiting. */
  waiting: string[];
  /** "CoderHelm stopped trying after the third failed check, ..." */
  why_stopped: string;
}

/** One requirement read from a source, quote-anchored. */
export interface Requirement {
  /** "§3.2", "page 4", "Figma: Shipping, saved". */
  anchor: string;
  /** The item ids that cover it; empty means uncovered. */
  covered_by?: string[];
  /** `R1`, `R2`, ... */
  id: string;
  /** Source id. */
  source_id: string;
  /** Text. */
  text: string;
}

/** What to do about a problem the reader stopped on. */
export interface ResolveProblem {
  /** `injection`: `remove_file` or `keep_as_information`. `huge`: `split` or `keep_as_one`. `repo_missing`: `connected` or `for_a_person`. `contradiction`: answer the question instead. */
  choice: string;
  /** Source id. */
  source_id: string;
}

/** A risk, with an action when there is one ("Add the rule"). */
export interface Risk {
  action?: null | QuestionOption;
  /** `shared_files`, `other_voyage`, `open_question`, `one_person`, `laptop_asleep`, `not_in_spec`, `public_repo`. */
  kind: string;
  /** Text. */
  text?: string;
  /** Title. */
  title: string;
  /** `warn` or `info`. */
  tone?: string;
}

/** Where an item runs. */
export type RunWhere = "assignee" | "cloud" | "machine" | "person" | "ask";

/** The person or machine working an item. */
export interface Runner {
  /** `cloud`, `machine` or `person`. */
  kind: string;
  /** "CoderHelm cloud", "Dana's MacBook", "Sam Lee". */
  label: string;
  /** For `machine`: `online`, `asleep` (with since) or `offline`. */
  presence?: string;
  /** The person, for `machine` and `person`. */
  user?: string;
}

/** A person's turn in the idea conversation. */
export interface Say {
  /** Text. */
  text: string;
}

/** Items at the start against now. */
export interface Scope {
  /** At start. */
  at_start: number;
  /** "+1 split on 10 Dec", "1 proposed from the spec update". */
  changes?: string[];
  /** Now. */
  now: number;
  /** A proposal waiting for a yes (spec update, growth past the cap). */
  proposal_waiting?: boolean;
}

/** Overrule the computed health with a sentence (logged). */
export interface SetHealth {
  /** Health. */
  health: Health;
  /** Note. */
  note: string;
}

/** A voyage's settings. Team limits still apply on top. */
export interface Settings {
  /** Start each item when its order rules are met. Needs the "Auto-run voyages" permission (`voyages_autorun`). */
  auto_run?: boolean;
  /** Count tokens on people's own Claude plans against the budget. */
  count_laptop_tokens?: boolean;
  /** The daily digest: the hour (team time zone, 0 to 23), or `None` for off. */
  digest_hour?: number | null;
  /** Who gets the daily digest (user ids); empty means the owner. */
  digest_to?: string[];
  /** Failed checks before an item is stuck. */
  fail_checks?: number;
  /** Failed runs before an item is stuck. */
  fail_runs?: number;
  /** Ask before the voyage grows past this many items (0: never ask). */
  growth_cap?: number;
  /** On conflict. */
  on_conflict?: ConflictRule;
  /** On deleted. */
  on_deleted?: DeletedTicket;
  /** At most this many items at once, cloud and laptops together. 1 to 10. */
  parallel?: number;
  /** Plan approval. */
  plan_approval?: PlanApproval;
  /** Pr mode. */
  pr_mode?: PrMode;
  /** Days uploads are kept after the voyage ends: 7 to 365. */
  retention_days?: number;
  /** "Run on" for the voyage's items: empty for the team's "Where work runs" row, `cloud`, or one machine's route. */
  run_on?: string;
  /** The words for `run_on`: "CoderHelm cloud", "Sam's Mac Studio". */
  run_on_label?: string;
  /** Run where. */
  run_where?: RunWhere;
  /** A Slack channel for stuck items, questions and milestone ends. */
  slack_channel?: string | null;
  /** Hold the next milestone until a person looks at the last one's end check. */
  stop_between_milestones?: boolean;
  /** The token budget; 0 means the team default. */
  token_budget?: number;
  /** Tracker. */
  tracker?: Tracker;
  /** The weekly summary to everyone on the voyage, Monday at the digest hour. */
  weekly?: boolean;
}

/** The voyage's shape, for the breakdown rail. */
export interface Shape {
  /** Days high. */
  days_high: number;
  /** Working days, low and high, from this team's history. */
  days_low: number;
  /** Items. */
  items: number;
  /** Parallel. */
  parallel: number;
  /** "From this team's last 40 merged items. About 2.4M tokens. ..." */
  text: string;
  /** Tokens. */
  tokens: number;
}

/** An item's size, from this team's merged-PR history. */
export type Size = "small" | "medium" | "large";


export interface Slip {
  /** Item id. */
  item_id: string;
  /** Item key. */
  item_key: string;
  /** Title. */
  title: string;
  /** Why. */
  why: string;
}

/** "The voyage so far": fills as the person answers. */
export interface SoFar {
  /** Enough to draft: "Enough to draft about 10 items." */
  can_draft?: boolean;
  /** Draft text. */
  draft_text?: string;
  /** Goal. */
  goal?: string;
  /** Milestones. */
  milestones?: string[];
  /** Set when the idea is one run's worth: offer "Just run it". */
  one_run?: boolean;
  /** Out of scope. */
  out_of_scope?: string[];
  /** Repos. */
  repos?: string[];
  /** Still open. */
  still_open?: string[];
}

/** One thing the voyage was made from. */
export interface Source {
  /** Added at. */
  added_at: string;
  /** Added by. */
  added_by: string;
  /** Bytes. */
  bytes?: number;
  /** Id. */
  id: string;
  /** Kind. */
  kind: SourceKind;
  /** The file name, link or a short label. */
  name: string;
  /** Pages. */
  pages?: number;
  /** Problems. */
  problems?: SourceProblem[];
  /** Requirements read from it. */
  requirements?: number;
  /** `uploading`, `uploaded`, `reading`, `read`, `failed`. */
  status: string;
  /** The link, for `figma`, `doc`, `jira` and `github`. */
  url?: string;
  /** The version, when a newer upload replaced it (spec updates diff). */
  version?: number;
}

/** What a source is. */
export type SourceKind = "idea" | "text" | "markdown" | "pdf" | "word" | "image" | "csv" | "figma" | "doc" | "jira" | "github";


export interface SourceList {
  /** Sources. */
  sources: Source[];
}


export interface SourceProblem {
  /** Where: "page 14", "§3.2", "frame 4". */
  at?: string;
  /** Kind. */
  kind: SourceProblemKind;
  /** The quoted text, shown escaped. Never passed to a model unfenced. */
  quote?: string;
  /** With `repo_missing`: the repository. */
  repo?: string;
  /** What was found, in plain words. */
  text: string;
}

/** A problem found in a source. */
export type SourceProblemKind = "injection" | "contradiction" | "huge" | "repo_missing" | "link_not_fetched" | "unreadable";


export interface SourceQuote {
  /** "saved-addresses-spec.md §3.2 · quoted as written". */
  anchor: string;
  /** Text. */
  text: string;
}


export interface Stage {
  /** `plan`, `code`, `check`, `review`, `merge`. */
  id: string;
  /** Label. */
  label: string;
  /** `done`, `now`, `todo`, `failed`. */
  status: string;
}


export interface StateCounts {
  /** Closed in Jira with no pull request from CoderHelm: finished, but not CoderHelm's work, so never counted as merged. */
  done_in_jira?: number;
  /** Dropped. */
  dropped: number;
  /** Merged. */
  merged: number;
  /** Needs answer. */
  needs_answer: number;
  /** Not started. */
  not_started: number;
  /** Running. */
  running: number;
  /** Stuck. */
  stuck: number;
  /** Waiting. */
  waiting: number;
}

/** Bringing the team's open Jira epics into Voyages, as the Voyages page and the API show it. */
export interface EpicDiscovery {
  /** Open epics found at the last read. */
  found?: number;
  /** The projects read. */
  projects?: string[];
  /** When the epics were last read whole (RFC 3339). */
  read_at?: string;
  /** `none` (Jira isn't connected through the CoderHelm app), `off` (an admin turned it off), `no_projects`, `reading` (the first read, or more epics still to bring in), `ready` or `failing`. */
  state: string;
  /** What the page says, in words ("Reading your Jira epics", or why the last read failed). */
  text?: string;
}

/** The Jira epic a voyage in the list is synced with. */
export interface EpicLine {
  /** Its child issues at the last read (sub-tasks not counted). */
  children: number;
  /** CoderHelm brought the voyage in from the epic (the team's "Bring Jira epics into Voyages"); nothing runs until someone starts it. */
  from_jira: boolean;
  /** The epic's key. */
  key: string;
  /** When it was last read whole (RFC 3339), empty before the first read. */
  last_synced_at?: string;
  /** Its status in Jira at the last read ("In Progress"). */
  status?: string;
  /** The sync's state: `in_sync`, `conflict`, `failing` or `off`. */
  sync: string;
  /** Its address in Jira. */
  url: string;
}

/** Switch the tracker. Nothing is deleted. */
export interface EpicSync {
  /** `link` (sync with `epic`: its child issues join as items), `unlink` (stop syncing; both sides keep what they have), `sync_now` (read the epic and every child now), or `keep` (settle `conflict` with `keep`). */
  action: string;
  /** With `keep`: the conflict's id, or `item:<item id>` for every open conflict of one item. */
  conflict?: string;
  /** With `link`: the epic's key. */
  epic?: string;
  /** With `keep`: `jira` or `coderhelm`. */
  keep?: string;
}

export interface SwitchTracker {
  /** Make closed tickets for merged items, for the record. */
  include_merged?: boolean;
  /** Tracker. */
  tracker: Tracker;
}

/** The tracker's sync, for the rail. */
export interface SyncConflict {
  /** Who changed it in Jira, when the event said. */
  by?: string;
  /** CoderHelm's whole text on a description clash (`coderhelm` is cut to show): what Keep CoderHelm's puts back. */
  coderhelm_text?: string;
  /** When it was seen (RFC 3339). */
  at: string;
  /** CoderHelm's value, in words. */
  coderhelm: string;
  /** `summary`, `description`, `assignee`, `status`, `epic`, `link`, `epic_status`. */
  field: string;
  /** Id, for the keep call. */
  id: string;
  /** The item, or empty for the epic itself. */
  item_id?: string;
  /** Jira's value, in words. */
  jira: string;
  /** The side whose value stands now: `jira`, `coderhelm`, or empty while it waits for a person (a running item, or "Ask each time"). */
  kept?: string;
  /** The ticket key. */
  key: string;
}

export interface SyncState {
  /** Child issues of the epic at the last read (sub-tasks not counted). */
  children?: number;
  /** Fields both sides changed since they last matched. A field's owner wins at once (`kept`), and a person may keep the other side's value. */
  conflicts?: SyncConflict[];
  /** The epic's status as last read ("In Progress"). */
  epic_status?: string;
  /** The epic is closed in Jira (its status is done): a voyage that hasn't started isn't started until it's reopened or unlinked. */
  epic_closed?: boolean;
  /** The epic's own summary as last read. */
  epic_title?: string;
  /** "Last change from Jira 12 min ago: Sam moved KEY-123 to Sprint 49." */
  last_change?: string;
  /** When the epic and its children were last read whole (RFC 3339). */
  last_synced_at?: string;
  /** `two_way` (Jira and CoderHelm both write), `one_way` (CoderHelm writes to Jira but can't read the epic: `reason` says why), or empty when the voyage isn't synced with an epic. */
  mode?: string;
  /** The epic or parent issue: key and link. */
  parent_key?: string;
  /** Parent url. */
  parent_url?: string;
  /** Why the sync is one-way or failing, or what it left out, in words. */
  reason?: string;
  /** `in_sync`, `conflict`, `failing`, `off`. */
  status: string;
}


export interface TemplateList {
  /** Templates. */
  templates: VoyageTemplate[];
}

/** The ticket an item is mirrored to. */
export interface TicketLink {
  /** `WEB-42` or `fernway/checkout-web#212`. */
  key: string;
  /** Linked to an existing ticket (never rewritten without asking) or made. */
  linked?: boolean;
  /** `jira` or `github`. */
  tracker: string;
  /** Url. */
  url: string;
}


export interface Touch {
  /** "new", "also PROJ-123, after this". */
  note?: string;
  /** Path. */
  path: string;
}

/** Where an item's ticket lives. Neither ticked: CoderHelm only. */
export interface Tracker {
  /** GitHub Issues: a parent issue with sub-issues, "blocked by" for the order. */
  github?: boolean;
  /** With `github`: a GitHub milestone to put the issues in. */
  github_milestone?: string | null;
  /** With `github`: an existing parent issue number to link. */
  github_parent?: number | null;
  /** With `github`: the repository the parent issue lives in, `owner/name`. */
  github_repo?: string | null;
  /** Jira: an epic and one story per item, "blocks" links for the order. */
  jira?: boolean;
  /** With `jira`: an existing epic to link instead of making one. */
  jira_epic?: string | null;
  /** With `jira`: the project key (`FWY`). */
  jira_project?: string | null;
}

/** A field Jira asks for on create. */
export interface TrackerField {
  /** Id. */
  id: string;
  /** Name. */
  name: string;
  /** The allowed values, when Jira lists them. */
  options?: string[];
  /** Required. */
  required: boolean;
  /** Value. */
  value?: string | null;
}

/** One turn of the idea conversation. CoderHelm says what it found first, then asks at most [`MAX_QUESTIONS_PER_TURN`] questions. */
export interface Turn {
  /** At. */
  at: string;
  /** `person` or `coderhelm`. */
  by: string;
  /** CoderHelm's turn: what it read in the code and App map first. */
  found?: string[];
  /** CoderHelm's turn: the questions asked (ids into the voyage's questions). */
  question_ids?: string[];
  /** Text. */
  text: string;
}

/** Where to put the file: `PUT` its bytes to `upload_url` with the same `Content-Type`, then call `.../sources/{source_id}/uploaded`. */
export interface UploadTicket {
  /** Seconds the address works. */
  expires_in: number;
  /** Kind. */
  kind: SourceKind;
  /** Source id. */
  source_id: string;
  /** Upload url. */
  upload_url: string;
}

/** A voyage, as the API sends it. */
export interface Voyage {
  /** What the caller may do: `edit`, `autorun`, `budget_above_default`, `abandon`. */
  can?: string[];
  /** Created at. */
  created_at: string;
  /** Decision count. */
  decision_count?: number;
  /** Done at. */
  done_at?: string;
  /** Forecast. */
  forecast?: Forecast;
  /** The Jira epic CoderHelm brought this voyage in from (the team's "Bring Jira epics into Voyages"), kept after an unlink so the epic never comes back as a second voyage. Empty for a voyage a person started. */
  from_jira_epic?: string;
  /** The goal, one or two sentences. */
  goal?: string;
  /** Health. */
  health?: Health;
  /** The owner's sentence when they overruled the computed health. */
  health_note?: string;
  /** The plan id. */
  id: string;
  /** Items. */
  items?: Item[];
  /** Lanes. */
  lanes?: Lane[];
  /** Laptop tokens. */
  laptop_tokens?: number;
  made_from_plan?: null | MadeFromPlan;
  /** Milestones. */
  milestones?: Milestone[];
  /** Needs you. */
  needs_you?: NeedsYou[];
  /** Out of scope, as short lines. */
  out_of_scope?: string[];
  /** Owner. */
  owner: string;
  /** Owner name. */
  owner_name: string;
  /** Priority among the team's voyages: 1 is first. */
  priority?: number;
  /** Questions. */
  questions?: Question[];
  /** Reading. */
  reading?: Reading;
  /** Recent decisions. */
  recent_decisions?: Decision[];
  /** Repos. */
  repos?: string[];
  /** Requirements. */
  requirements?: Requirement[];
  /** Risks. */
  risks?: Risk[];
  /** Scope. */
  scope?: Scope;
  /** Settings. */
  settings: Settings;
  /** Shape. */
  shape?: Shape;
  /** Since yesterday. */
  since_yesterday?: Event[];
  /** So far. */
  so_far?: SoFar;
  /** Sources. */
  sources?: Source[];
  /** Started at. */
  started_at?: string;
  /** State. */
  state: VoyageState;
  /** Sync. */
  sync?: SyncState;
  /** The template it started from, when it did: its milestones, checks and gates shape the breakdown. */
  template?: string;
  /** Title. */
  title: string;
  /** Tokens used so far (laptop tokens shown apart). */
  tokens?: number;
  /** The idea conversation, oldest first. */
  turns?: Turn[];
  /** Cross-voyage waits: "Waits on Saved addresses: ABC-123". */
  waits_on?: string[];
  /** Waves. */
  waves?: Wave[];
  /** The caller's user id, so a page knows which items are theirs to answer (`assignee_id`). */
  viewer?: string;
  /** Where the items' runs run, by run id; one that isn't decided or known is left out. */
  run_places?: Record<string, RunPlace>;
}

/** The voyages list: one page of a tab. */
export interface VoyageList {
  /** Whether the caller may reorder voyages and turn on auto-run. */
  can_reorder: boolean;
  /** Who has room this week, only with `capacity=true` (`GET /api/voyages/capacity` reads it on its own). */
  capacity?: CapacityTile[];
  /** How many voyages each tab has (all of them, not this page). */
  counts: ListCounts;
  /** Done in the last 30 days (Active, first page, no search only). */
  done_recently: VoyageSummary[];
  /** Bringing the team's open Jira epics into Voyages: whether it is on, reading, done or failing, and why. */
  jira_epics?: EpicDiscovery;
  /** Pass as `cursor` for the next page; missing on the last one. With a search a page can come back short (or empty) and still have more. */
  next_cursor?: string;
  /** One page of the tab, in its order: priority on Active and Planning, the newest first on Done and Archived. */
  voyages: VoyageSummary[];
}

/** Who has room this week. */
export interface CapacityList {
  /** The cloud, each laptop, people and tokens. */
  capacity: CapacityTile[];
}

/** One page of a voyage's items. */
export interface ItemPage {
  /** In the order they are stored (by id); the voyage page sorts them. */
  items: Item[];
  /** Pass as `cursor` for the next page; missing on the last one. */
  next_cursor?: string;
}

/** A voyage's state. */
export type VoyageState = "describing" | "reading" | "breakdown" | "creating" | "running" | "paused" | "over_budget" | "done" | "archived" | "abandoned";

/** CoderHelm's suggestion that a plan is too big for one run and would do better as a voyage, with the signals that said so. */
export interface VoyageSuggestion {
  /** The reason in plain words, naming what said so. */
  reason: string;
  /** The signals that fired: `tasks`, `repos`, `estimate`. */
  signals: string[];
}

/** One voyage in the list. */
export interface VoyageSummary {
  /** Counts per state, for the progress bar. */
  counts: StateCounts;
  /** Done at. */
  done_at?: string;
  /** Done: "6 items, 1 re-split, 0 reverted" and "2 days later than first forecast". */
  done_note?: string;
  /** Of `merged`: items done with no CoderHelm run or pull request (done in Jira, before or beside CoderHelm). */
  done_outside?: number;
  /** The Jira epic the voyage is synced with, when it is. */
  epic?: EpicLine;
  /** "8 in 10 by Wed 30 Dec", "Target was Thu 31 Dec". */
  forecast_sub: string;
  /** "Likely Tue 22 Dec" or "Not started". */
  forecast_text: string;
  /** Health. */
  health: Health;
  /** Id. */
  id: string;
  /** Merged. */
  merged: number;
  /** What needs the caller or anyone ("PROJ-123 needs your answer"). */
  needs: string[];
  /** Owner. */
  owner: string;
  /** Owner name. */
  owner_name: string;
  /** Paused: by whom and why. */
  paused_note?: string;
  /** 1 is first: a higher voyage gets free slots first. */
  priority: number;
  /** Repos. */
  repos: string[];
  /** CoderHelm started the voyage (it left Planning at least once). */
  started?: boolean;
  /** State. */
  state: VoyageState;
  /** Title. */
  title: string;
  /** Total. */
  total: number;
  /** "Jira ENG-142", "GitHub issues", "Jira and GitHub", "CoderHelm only". */
  tracker_text: string;
  /** Cross-voyage waits ("Waits on Saved addresses: ABC-123"). */
  waits_on: string[];
}

/** One milestone of a template. */
export interface TemplateMilestone {
  /** How the milestone is checked when its items are merged. */
  end_check: EndCheckKind;
  /** What the end check runs or who looks. */
  end_check_detail?: string;
  /** Title. */
  title: string;
}

/** A voyage template: milestones, item shapes, checks and gates. */
export interface VoyageTemplate {
  /** Built in. Every voyage template is built in; plan templates are not voyage templates and never list here. */
  builtin: boolean;
  /** Checks every item carries. */
  checks?: string[];
  /** Gates the voyage starts with, as a person reads them. */
  gates?: string[];
  /** Id. */
  id: string;
  /** The milestones, in order, each with its end check. */
  milestones?: TemplateMilestone[];
  /** "API, client, screen, e2e, docs: 5 to 8 items". */
  text: string;
  /** Title. */
  title: string;
}

/** One wave of the parallel plan ("Days 2 to 3: 1.2, 1.3 and 3.3 at once"). */
export interface Wave {
  /** Items. */
  items: string[];
  /** Label. */
  label: string;
}

function queryString(q: Record<string, string | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** The voyages endpoints. */
export const voyagesApi = {
  /** Turn a plan into a voyage */
  turnPlanIntoVoyage: (planId: string, body: FromPlan) =>
    request<Voyage>(`/api/plans/${encodeURIComponent(planId)}/voyage`, { method: "POST", body: JSON.stringify(body) }),
  /** List voyages */
  listVoyages: (query: { tab?: string; cursor?: string; limit?: string; q?: string } = {}, init?: RequestInit) =>
    request<VoyageList>(`/api/voyages${queryString(query)}`, init),
  /** Voyage capacity */
  voyageCapacity: () =>
    request<CapacityList>(`/api/voyages/capacity`),
  /** List a voyage's items */
  listVoyageItems: (voyageId: string, query: { cursor?: string; limit?: string } = {}) =>
    request<ItemPage>(`/api/voyages/${encodeURIComponent(voyageId)}/items${queryString(query)}`),
  /** Start a voyage */
  createVoyage: (body: NewVoyage) =>
    request<Voyage>(`/api/voyages`, { method: "POST", body: JSON.stringify(body) }),
  /** Reorder voyages */
  setVoyagePriority: (body: PriorityOrder) =>
    request<VoyageList>(`/api/voyages/priority`, { method: "PUT", body: JSON.stringify(body) }),
  /** List voyage templates */
  listVoyageTemplates: () =>
    request<TemplateList>(`/api/voyages/templates`),
  /** Get a voyage */
  getVoyage: (voyageId: string) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}`),
  /** Abandon a voyage */
  abandonVoyage: (voyageId: string, body: Note) =>
    request<AbandonResult>(`/api/voyages/${encodeURIComponent(voyageId)}/abandon`, { method: "POST", body: JSON.stringify(body) }),
  /** Answer a question */
  answerVoyageQuestion: (voyageId: string, body: Answer) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/answer`, { method: "POST", body: JSON.stringify(body) }),
  /** The plan waiting for a yes */
  getVoyageApproval: (voyageId: string) =>
    request<PlanToApprove>(`/api/voyages/${encodeURIComponent(voyageId)}/approval`),
  /** Approve a plan, or ask for changes */
  approveVoyagePlan: (voyageId: string, body: Approve) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/approve`, { method: "POST", body: JSON.stringify(body) }),
  /** Archive: hide it from the list and keep everything */
  archiveVoyage: (voyageId: string, body: Note) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/archive`, { method: "POST", body: JSON.stringify(body) }),
  /** Edit the breakdown */
  editVoyageBreakdown: (voyageId: string, body: Edits) =>
    request<EditResult>(`/api/voyages/${encodeURIComponent(voyageId)}/breakdown`, { method: "POST", body: JSON.stringify(body) }),
  /** Create the voyage's tickets, and start it */
  createVoyageTickets: (voyageId: string, body: CreateRequest) =>
    request<CreateResult>(`/api/voyages/${encodeURIComponent(voyageId)}/create`, { method: "POST", body: JSON.stringify(body) }),
  /** The decisions log */
  listVoyageDecisions: (voyageId: string, query: { q?: string } = {}) =>
    request<DecisionList>(`/api/voyages/${encodeURIComponent(voyageId)}/decisions${queryString(query)}`),
  /** Overrule the computed health with a sentence */
  setVoyageHealth: (voyageId: string, body: SetHealth) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/health`, { method: "POST", body: JSON.stringify(body) }),
  /** One item */
  getVoyageItem: (voyageId: string, itemId: string) =>
    request<ItemDetail>(`/api/voyages/${encodeURIComponent(voyageId)}/items/${encodeURIComponent(itemId)}`),
  /** Take a one-click action on an item */
  actOnVoyageItem: (voyageId: string, itemId: string, body: Replan) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/items/${encodeURIComponent(itemId)}/act`, { method: "POST", body: JSON.stringify(body) }),
  /** A stuck item's impact and the ways on */
  getVoyageReplan: (voyageId: string, itemId: string) =>
    request<ReplanView>(`/api/voyages/${encodeURIComponent(voyageId)}/items/${encodeURIComponent(itemId)}/replan`),
  /** Choose a way on for a stuck item */
  replanVoyageItem: (voyageId: string, itemId: string, body: Replan) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/items/${encodeURIComponent(itemId)}/replan`, { method: "POST", body: JSON.stringify(body) }),
  /** Pause: running items finish their round, nothing new starts */
  pauseVoyage: (voyageId: string, body: Note) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/pause`, { method: "POST", body: JSON.stringify(body) }),
  /** Resolve a problem the reader stopped on */
  resolveVoyageProblem: (voyageId: string, body: ResolveProblem) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/problems`, { method: "POST", body: JSON.stringify(body) }),
  /** Read the sources and draft the breakdown */
  readVoyage: (voyageId: string) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/read`, { method: "POST" }),
  /** Resume a paused voyage */
  resumeVoyage: (voyageId: string, body: Note) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/resume`, { method: "POST", body: JSON.stringify(body) }),
  /** Add to the idea conversation */
  sayToVoyage: (voyageId: string, body: Say) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/say`, { method: "POST", body: JSON.stringify(body) }),
  /** Change who owns a voyage */
  changeVoyageOwner: (voyageId: string, body: OwnerChange) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/owner`, { method: "PUT", body: JSON.stringify(body) }),
  /** Choose where a voyage's items run */
  setVoyageRunOn: (voyageId: string, body: RunOnChange) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/run-on`, { method: "PUT", body: JSON.stringify(body) }),
  /** What a change of hands does to runs going now */
  previewVoyageHandover: (voyageId: string, body: HandoverAsk) =>
    request<HandoverPreview>(`/api/voyages/${encodeURIComponent(voyageId)}/handover`, { method: "POST", body: JSON.stringify(body) }),
  /** Change a voyage's settings */
  updateVoyageSettings: (voyageId: string, body: Settings) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/settings`, { method: "PUT", body: JSON.stringify(body) }),
  /** List a voyage's sources */
  listVoyageSources: (voyageId: string) =>
    request<SourceList>(`/api/voyages/${encodeURIComponent(voyageId)}/sources`),
  /** Add pasted text or a link */
  addVoyageSource: (voyageId: string, body: AddSource) =>
    request<Source>(`/api/voyages/${encodeURIComponent(voyageId)}/sources`, { method: "POST", body: JSON.stringify(body) }),
  /** Upload a file */
  uploadVoyageSource: (voyageId: string, body: NewSource) =>
    request<UploadTicket>(`/api/voyages/${encodeURIComponent(voyageId)}/sources/upload`, { method: "POST", body: JSON.stringify(body) }),
  /** Remove a source and its extracted text now */
  removeVoyageSource: (voyageId: string, sourceId: string) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/sources/${encodeURIComponent(sourceId)}`, { method: "DELETE" }),
  /** Say a file finished uploading */
  voyageSourceUploaded: (voyageId: string, sourceId: string) =>
    request<Source>(`/api/voyages/${encodeURIComponent(voyageId)}/sources/${encodeURIComponent(sourceId)}/uploaded`, { method: "POST" }),
  /** Start a voyage */
  startVoyage: (voyageId: string, body: Note) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/start`, { method: "POST", body: JSON.stringify(body) }),
  /** Start the next ready item (auto-run off) */
  startNextVoyageItem: (voyageId: string, body: Note) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/start-next`, { method: "POST", body: JSON.stringify(body) }),
  /** Who items can be given to */
  listVoyagePeople: () =>
    request<People>(`/api/voyages/people`),
  /** Accept or decline items given to you */
  answerVoyageAssignment: (voyageId: string, body: Answers) =>
    request<Answered>(`/api/voyages/${encodeURIComponent(voyageId)}/assignment`, { method: "POST", body: JSON.stringify(body) }),
  /** Sync with a Jira epic, sync now, or settle a conflict */
  syncVoyageEpic: (voyageId: string, body: EpicSync) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/epic-sync`, { method: "POST", body: JSON.stringify(body) }),
  /** Switch where tickets live */
  switchVoyageTracker: (voyageId: string, body: SwitchTracker) =>
    request<Voyage>(`/api/voyages/${encodeURIComponent(voyageId)}/tracker`, { method: "POST", body: JSON.stringify(body) }),
};
