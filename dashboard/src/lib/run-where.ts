// The words for where a run codes, at the top of the run page. The decision
// and its reason are the server's (`Placement`, from its router); this only
// says them, for the person viewing.

import type { Placement, WhereWhy } from "./local-runs";
import type { RunOn, RunOnOption } from "./run-on";

export interface WhereWords {
  /** `none`: the run reads its ticket and nothing is decided, so no place is said. */
  place: "local" | "cloud" | "none";
  /** "Codes on your Mac after the plan", "Runs in CoderHelm's cloud". */
  line: string;
  /** One line of why, when it isn't plain. */
  reason: string | null;
  /** A link that fixes the reason, when the viewer can (`button`: drawn as a button). */
  fix: { label: string; href: string; button?: boolean } | null;
  /** The move the viewer may make now. */
  action: { to: "local" | "cloud"; label: string } | null;
  /** "Move to a machine": the machines the viewer may pick, for this kind of work (a run in the cloud before its coding starts). */
  pick: { kind: string } | null;
}

/** "Mac" for a Mac (or, with no machine yet, the viewer's own Mac), else "machine". */
function deviceWord(p: Placement, viewerOnMac: boolean): string {
  if (p.machine_os === "macos") return "Mac";
  if (p.machine_os) return "machine";
  return p.mine && viewerOnMac ? "Mac" : "machine";
}

export function whereWords(p: Placement, opts: { done?: boolean; viewerOnMac?: boolean; /** The viewer has more than one machine: its name tells them apart. */ several?: boolean; /** The viewer's own machine's reason, when it isn't ready (lib/machine-status.ts). */ ownReason?: string } = {}): WhereWords {
  const dev = deviceWord(p, !!opts.viewerOnMac);
  const first = (p.person_name || "").split(" ")[0] || "the assignee";
  const theirs = p.mine ? `your ${dev}` : `${first}'s ${dev}`;
  const their = p.mine ? "your" : `${first}'s`;
  const place: "local" | "cloud" = p.executor === "local" ? "local" : "cloud";
  const named = p.machine_name ? (p.mine ? (opts.several ? `your ${dev} (${p.machine_name})` : theirs) : p.machine_name) : theirs;

  // A run across several repositories names them ("storefront and orders-api").
  const several = (p.repos ?? []).length > 1 ? repoNames(p.repos ?? []) : null;

  // The first step runs on CoderHelm's servers whatever comes next: it
  // says that, and the machine next only when the server names a ready one.
  if (p.stage === "reading" && !opts.done) {
    const who = p.mine ? named : theirs;
    // No repo yet: no machine can be ready for it, so none is named.
    const choosing = several ? "Choosing repositories" : "Choosing a repository";
    const next = p.choosing_repo
      ? choosing
      : p.next
        ? several
          ? `${cap(who)} ${p.next.plans ? `takes the plan and code for ${several} next` : `codes ${several} after the plan`}`
          : `${cap(who)} ${p.next.plans ? "takes the plan and code next" : "codes it after the plan"}`
        : null;
    const action: WhereWords["action"] = p.choosing_repo ? null : p.can_cloud && p.next ? { to: "cloud", label: "Run it in the cloud instead" } : p.can_local ? { to: "local", label: `Move to my ${dev}` } : null;
    return { place: p.next && !p.choosing_repo ? "local" : "none", line: "Reading the ticket", reason: next, fix: null, action, pick: null };
  }

  // A move to a machine on its way: said until the machine has it, or the
  // cloud goes on (the run's Activity says why then).
  if (p.moving && !opts.done) {
    const by = p.moving.by_name ? `Asked by ${p.moving.by_name}; the cloud stops before writing any code` : "The cloud stops before writing any code";
    return { place: "local", line: `Moving to ${p.moving.label} before coding starts`, reason: by, fix: null, action: null, pick: null };
  }

  let line: string;
  if (p.stage !== "decided" && opts.done) line = place === "cloud" ? "Stopped before coding; it would have run in CoderHelm's cloud" : `Stopped before coding; it would have run on ${named}`;
  else if (place === "cloud") line = opts.done ? "Ran in CoderHelm's cloud" : "Runs in CoderHelm's cloud";
  else if (p.stage !== "decided") line = `Codes on ${named} after the plan`;
  else if (opts.done) line = `Ran on ${named}`;
  else if (p.waits) line = `Waiting for ${named}`;
  else line = `Running on ${named}`;

  const waitTail = p.wait_minutes ? `; it waits up to ${p.wait_minutes} minutes, then CoderHelm's cloud` : "; it waits for it. Run in the cloud now, or pick another machine";
  const not = (s: string) => (place === "local" && p.waits && !opts.done ? `${s}${waitTail}` : s);
  const REASON: Record<WhereWhy, string | null> = {
    machine_ready: p.mine ? null : `The ticket is assigned to ${first}`,
    machine_offline: not(`${cap(theirs)} is offline`),
    machine_busy: not(`${cap(theirs)} is busy with another ticket`),
    machine_paused: not(`${cap(theirs)} is paused`),
    machine_not_ready: not(p.mine && opts.ownReason ? `${cap(theirs)} isn't ready: ${opts.ownReason.replace(/\.$/, "")}` : `${cap(theirs)} isn't ready`),
    not_set_up: `${cap(theirs)} isn't set up`,
    machine_gone: `${cap(theirs)} hasn't been heard from in a week, so nothing waits for it`,
    switched_off: p.mine ? `"Run my tickets on my machine" is off` : `${first} runs their tickets in the cloud`,
    repo_not_picked: `This repo isn't picked on ${theirs}`,
    not_assigned: "The ticket isn't assigned to you",
    jira_not_linked: p.viewer_jira_unlinked ? "Your Jira account isn't linked yet" : "The assignee's Jira account isn't linked yet",
    jira_link_unconfirmed: p.viewer_jira_unlinked ? "Your Jira link isn't confirmed" : "The assignee's Jira link isn't confirmed",
    jira_link_contested: "Two people claim this Jira account",
    jira_name_mismatch: "Jira name doesn't match the person who confirmed this account",
    github_not_linked: `${cap(their)} GitHub account isn't linked`,
    no_repo_access: `${cap(their)} GitHub access can't read this repo`,
    team_cloud_repo: "Your team runs this repo in the cloud",
    team_cloud_person: p.mine ? "Your team runs your tickets in the cloud" : `Your team runs ${first}'s tickets in the cloud`,
    local_runs_off: "Your team runs tickets in the cloud",
    local_runs_paused: "An admin paused runs on people's machines",
    chose_cloud: p.chosen_by_viewer ? "You chose cloud" : "Cloud was chosen for this run",
    chose_local: p.mine ? `You chose your ${dev}` : `${first} chose their ${dev}`,
    coderhelm_assignee: "The ticket is assigned to CoderHelm",
    assigned_by_other: p.mine ? "Someone else gave it to CoderHelm for you" : `Someone else gave it to CoderHelm for ${first}`,
    too_many_waiting: `Too many tickets are waiting for ${theirs}`,
    cloud_only_work: "This work always runs in the cloud",
    not_checked: "CoderHelm couldn't check where it runs just now; it checks again when you come back",
    other: null,
  };
  // Across several repositories, the one the machine isn't ready for is named.
  const blocked = p.blocked_repo ? shortRepo(p.blocked_repo) : null;
  const BLOCKED: Partial<Record<WhereWhy, string>> = blocked
    ? {
        repo_not_picked: `${blocked} isn't picked on ${theirs}`,
        machine_not_ready: `${cap(theirs)} isn't ready for ${blocked}`,
        no_repo_access: `${cap(their)} GitHub access can't read ${blocked}`,
        team_cloud_repo: `Your team runs ${blocked} in the cloud`,
      }
    : {};
  const reason = BLOCKED[p.why] ?? REASON[p.why] ?? (several && place === "local" ? `One copy each of ${several}` : null);

  let fix: WhereWords["fix"] = null;
  if (p.why === "jira_not_linked" && p.viewer_jira_unlinked) fix = { label: "Connect", href: "/foryou" };
  // The Jira code flow lives on For you: confirming there routes this run if it still plans.
  else if (p.why === "jira_link_unconfirmed" && p.viewer_jira_unlinked) fix = { label: "Confirm", href: "/foryou", button: true };
  // Somebody's link names the account but doesn't settle it: the code from a Jira issue does.
  else if (p.why === "jira_link_contested" || p.why === "jira_name_mismatch") fix = { label: "Confirm it's me", href: "/foryou?jira=code", button: true };
  else if (p.mine && p.why === "machine_not_ready" && !opts.done) fix = { label: "See the fix", href: "/machine" };
  else if (p.mine && p.why === "not_set_up") fix = { label: "Set it up", href: "/machine" };
  else if (p.mine && (p.why === "switched_off" || p.why === "repo_not_picked")) fix = { label: "Open settings", href: "/machine/settings" };

  // After the plan, or decided in the cloud before its coding starts.
  const action: WhereWords["action"] = opts.done
    ? null
    : p.can_local
      ? { to: "local", label: `Move to my ${dev}` }
      : p.can_cloud
        ? { to: "cloud", label: "Run it in the cloud instead" }
        : null;
  const pick = !opts.done && p.can_move && p.kind ? { kind: p.kind } : null;

  return { place, line, reason, fix, action, pick };
}

/** A repository's own name, without its owner. */
export function shortRepo(repo: string): string {
  return repo.split("/").pop() || repo;
}

/** The repositories a run works in, by name: "storefront and orders-api", "a, b and c". */
export function repoNames(repos: string[]): string {
  const n = repos.map(shortRepo);
  if (n.length <= 1) return n[0] ?? "";
  return `${n.slice(0, -1).join(", ")} and ${n[n.length - 1]}`;
}

/** A repo named in full: a Jira ticket's run is "/" until its first step picks one. */
export function repoChosen(repo: string | null | undefined): repo is string {
  const [owner, name] = (repo ?? "").split("/");
  return !!owner?.trim() && !!name?.trim();
}

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

/** The machines "Move to a machine" lists: "Run on"'s own machines and the team's, in its order; never the cloud (the run is there). */
export function machineChoices(r: RunOn | null): RunOnOption[] {
  if (!r || !r.can_choose) return [];
  const rank = (o: RunOnOption) => (o.group === "mine" ? 0 : 1);
  return r.options.filter((o) => o.value.startsWith("machine:")).sort((a, b) => rank(a) - rank(b));
}
