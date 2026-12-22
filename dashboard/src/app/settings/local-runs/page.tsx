"use client";

// Settings, Local runs: whether people may run tickets with their own Claude
// Code on their own machines, for which repos and people, what happens when a
// machine is off, which Claude accounts and versions may run, the commands
// people may allow, and every machine on the team with Remove. "Pause all
// local runs" is the team-wide stop. CoderHelm still plans, checks and opens
// every pull request.

import { runHref } from "@/lib/links";
import Link from "next/link";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Callout } from "@/components/callout";
import { useConfirm } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { LaptopIcon, PauseIcon, XIcon } from "@/components/icons";
import { Time } from "@/components/list/time";
import { Ico, Initials, MachinePill } from "@/components/local/parts";
import { Radios } from "@/components/local/radios";
import { Page, PageHeader } from "@/components/page";
import { Problem } from "@/components/problem";
import { RoleGuard } from "@/components/role-guard";
import { Select } from "@/components/select";
import { Code, SaveBar, SettingsRow, SettingsSection, Switch, useDirtyForm } from "@/components/settings";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing, inputClass, linkButton } from "@/components/ui";
import { useCan } from "@/hooks/use-can";
import { ApiError } from "@/lib/api";
import { JobContainerRow, LocalServicesSection } from "./services-section";
import { SERVICES_DEFAULTS } from "@/lib/local-runs";
import { authWord, DATA_DEFAULTS, localApi, osWord, readinessLine, type AuthKind, type LocalRunsPolicy, type Machine } from "@/lib/local-runs";
import { LocalDataSection } from "./data-section";
import { SETUP_POLICY_DEFAULT } from "@/lib/own-setup";
import { OWN_MCP_DEFAULT, serverNameOk } from "@/lib/own-mcp";
import { OwnSetupAdmin, Words } from "./own-setup-section";
import { WhereWorkRunsSection } from "./where-section";

export default function LocalRunsSettingsGuarded() {
  return (
    <RoleGuard need="view">
      <LocalRunsSettings />
    </RoleGuard>
  );
}

const DEFAULT: LocalRunsPolicy = {
  mode: "allow",
  repos: [],
  people: [],
  roles: [],
  fallback: "wait",
  fallback_minutes: 10,
  max_hold_hours: 16,
  fix_rounds: "local_ok",
  max_fix_rounds_per_pr_day: 3,
  max_fix_rounds_per_person_day: 10,
  allowed_auth: [],
  keep_sessions: false,
  ci_reproduce: true,
  evidence_max_mb: 20,
  keep_clones: true,
  require_disk_encryption: true,
  queue: "queue",
  queue_cap: 5,
  knowledge_bases: [],
  unlocked_paths: [],
  max_turns: 200,
  wall_minutes: 60,
  stall_minutes: 15,
  isolation: "sandbox",
  allowable_commands: [],
  services: SERVICES_DEFAULTS,
  data: DATA_DEFAULTS,
  follow_through: "origin_machine",
  busy_wait_minutes: 30,
  local_review: true,
  cloud_recheck: false,
  own_setup: SETUP_POLICY_DEFAULT,
  own_mcp: OWN_MCP_DEFAULT,
};

/** Choices for a number, with the saved one kept when it isn't among them. */
function counts(values: number[], current: number, word: (n: number) => string) {
  const all = values.includes(current) ? values : [...values, current].sort((a, b) => a - b);
  return all.map((n) => ({ value: String(n), label: word(n) }));
}

const AUTH: AuthKind[] = ["org_plan", "api_key", "cloud_provider", "personal_plan"];
const ROLES = [
  { value: "owner", label: "Owners" },
  { value: "admin", label: "Admins" },
  { value: "member", label: "Members" },
];

function LocalRunsSettings() {
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const { can, ready: canReady } = useCan();
  const edit = canReady && can("agent_settings");
  const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
  const [machines, setMachines] = useState<Machine[] | null>(null);
  const [paused, setPaused] = useState<{ by?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<ReactNode>(null);
  const form = useDirtyForm<LocalRunsPolicy>(DEFAULT, { disabled: status !== "ready" || !edit });
  const p = form.values;

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const [policy, ms, me] = await Promise.all([localApi.policy(), localApi.machines().catch(() => [] as Machine[]), localApi.me().catch(() => null)]);
      form.reset({ ...DEFAULT, ...policy });
      setMachines(ms);
      setPaused(me?.team.paused ? { by: me.team.paused_by } : null);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
    // form.reset is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const saved = await localApi.savePolicy(p);
      form.reset({ ...DEFAULT, ...saved });
      toast("Local runs saved", "success");
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : "Couldn't save. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const kill = async (on: boolean) => {
    if (on) {
      const ok = await confirm({
        title: "Pause runs on everyone's machines?",
        message: "Runs on machines stop at once and carry on in CoderHelm's cloud from their last commit. New tickets run in the cloud until you resume.",
        confirmLabel: "Pause all local runs",
        destructive: true,
      });
      if (!ok) return;
    }
    try {
      await localApi.kill(on);
      toast(on ? "Paused runs on everyone's machines" : "Runs on machines resumed", "success");
      void load();
    } catch {
      toast("Couldn't change that. Try again in a moment.", "error");
    }
  };

  const remove = async (m: Machine) => {
    const ok = await confirm({
      title: `Remove ${m.machine_name}?`,
      message: "It stops at once. Any ticket running there moves to CoderHelm's cloud. Next time it connects, it deletes its repo copies.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    try {
      await localApi.remove(m.device_id);
      toast(`${m.machine_name} was removed`, "success");
      setMachines((list) => list?.map((x) => (x.device_id === m.device_id ? { ...x, state: "removed" } : x)) ?? null);
    } catch {
      toast("Couldn't remove it. Try again in a moment.", "error");
    }
  };

  const pauseOne = async (m: Machine) => {
    const to = m.state !== "paused";
    try {
      const next = await localApi.pause(m.device_id, to);
      setMachines((list) => list?.map((x) => (x.device_id === m.device_id ? { ...x, ...next } : x)) ?? null);
      toast(to ? `Paused ${m.machine_name}` : `${m.machine_name} takes tickets again`, "success");
    } catch {
      toast("Couldn't change that. Try again in a moment.", "error");
    }
  };

  const header = (
    <PageHeader
      title="Runs on people's machines"
      lead="Let people run tickets with their own Claude Code on their own machines. CoderHelm still plans, checks and opens every pull request."
      actions={
        status === "ready" && edit ? (
          paused ? (
            <button type="button" onClick={() => void kill(false)} className={buttonClass("primary", "md")} data-testid="resume-all">
              Resume runs on machines
            </button>
          ) : (
            <button type="button" onClick={() => void kill(true)} className={`${buttonClass("danger", "md")} gap-2`} data-testid="pause-all">
              <Ico><PauseIcon /></Ico>
              Pause all local runs
            </button>
          )
        ) : undefined
      }
    />
  );

  if (status !== "ready") {
    return (
      <Page>
        {header}
        <div className="mt-6">
          {status === "error" ? (
            <Problem title="Local runs couldn't be read" onRetry={() => void load()}>Nothing changed. It usually works on the next try.</Problem>
          ) : (
            <Skeleton className="h-96 w-full rounded-lg" />
          )}
        </div>
      </Page>
    );
  }

  const live = (machines ?? []).filter((m) => m.state !== "removed");
  const off = p.mode === "off";

  return (
    <Page testId="local-runs-settings">
      {header}
      <div className="mt-6 max-w-5xl space-y-10">
        {paused && (
          <Callout variant="warning" title="Paused" testId="local-paused">
            <p className="text-fg-secondary">{paused.by ? `${paused.by} paused` : "Runs are paused on"} everyone&rsquo;s machines. New tickets run in CoderHelm&rsquo;s cloud, and running ones moved there from their last commit.</p>
          </Callout>
        )}
        {!edit && (
          <Callout variant="neutral" title="You can see everything here" live={false}>
            <p>Only an admin or the owner can change these rules or remove a machine.</p>
          </Callout>
        )}

        {off && live.length === 0 ? (
          <EmptyState
            icon={<LaptopIcon />}
            title="No machines yet"
            testId="local-empty"
            action={
              edit ? (
                <button type="button" onClick={() => form.set("mode", "allow")} className={buttonClass("primary", "md")}>
                  Turn on for the team
                </button>
              ) : undefined
            }
          >
            People add theirs from Your machine. Runs on people&rsquo;s machines are off for your team, so turn them on first and choose the repos and people. Nothing changes for anyone until they install CoderHelm on their machine.
          </EmptyState>
        ) : null}

        <Radios
          id="mode"
          title="Runs on people's machines"
          value={p.mode}
          onChange={(v) => edit && form.set("mode", v)}
          options={[
            { value: "off", label: "Off", help: "Always CoderHelm's cloud." },
            { value: "allow", label: "Allowed", help: "On for everyone who sets up their machine; each person can turn it off." },
            { value: "prefer", label: "Preferred", help: "On after setup, and CoderHelm suggests setting a machine up. People can turn it off." },
          ]}
        />

        <WhereWorkRunsSection edit={edit} />

        <SettingsSection id="follow-through" title="Follow-through">
          <Toggle
            label="Follow-ups go to the machine the run started on"
            help={(p.follow_through ?? "origin_machine") === "origin_machine" ? "CI fixes, review fixes, @coderhelm asks and new plans. Conflicts, reruns and reverts stay on CoderHelm." : "Off: they go to the assignee's preferred machine that is on. Conflicts, reruns and reverts stay on CoderHelm."}
            on={(p.follow_through ?? "origin_machine") === "origin_machine"}
            edit={edit}
            dirty={form.isDirty("follow_through")}
            onChange={(v) => form.set("follow_through", v ? "origin_machine" : "assignee_rule")}
          />
          <SettingsRow
            label="Local rounds a day"
            help="Past these, rounds go to the cloud, so nobody can drain a teammate's plan with comments. Rounds count the same in the cloud and on a machine."
            unsaved={form.isDirty("max_fix_rounds_per_pr_day") || form.isDirty("max_fix_rounds_per_person_day")}
            testId="caps-rounds"
            control={(ids) => (
              <div className="flex flex-wrap gap-2">
                <Select id={ids.inputId} aria-labelledby={ids.labelId} aria-label="Local rounds per pull request a day" disabled={!edit} value={String(p.max_fix_rounds_per_pr_day)} onChange={(v) => form.set("max_fix_rounds_per_pr_day", Number(v))} options={counts([1, 2, 3, 4, 5, 6, 8, 10], p.max_fix_rounds_per_pr_day, (n) => `${n} per pull request`)} />
                <Select aria-label="Local rounds per person a day" disabled={!edit} value={String(p.max_fix_rounds_per_person_day)} onChange={(v) => form.set("max_fix_rounds_per_person_day", Number(v))} options={counts([5, 10, 15, 20, 30], p.max_fix_rounds_per_person_day, (n) => `${n} per person`)} />
              </div>
            )}
          />
          <SettingsRow
            label="A round waiting behind another ticket"
            help="Goes to the cloud after this. A round never stops the ticket a machine is working on."
            unsaved={form.isDirty("busy_wait_minutes")}
            testId="caps-busy-wait"
            control={(ids) => (
              <Select id={ids.inputId} aria-labelledby={ids.labelId} disabled={!edit} value={String(p.busy_wait_minutes ?? 30)} onChange={(v) => form.set("busy_wait_minutes", Number(v))} options={counts([15, 30, 45, 60, 90, 120], p.busy_wait_minutes ?? 30, (n) => (n % 60 === 0 && n >= 60 ? `${n / 60} hour${n === 60 ? "" : "s"}` : `${n} minutes`))} />
            )}
          />
        </SettingsSection>

        <SettingsSection id="who" title="Who and where" description="A ticket runs on a machine only when its repo allows it and its assignee has a machine set up and has not turned it off.">
          <SettingsRow label="Repos" help="Empty: every repo. Repos not listed always run in CoderHelm's cloud." layout="stacked" control={() => <ListEditor values={p.repos} placeholder="owner/repo" disabled={!edit} onChange={(v) => form.set("repos", v)} empty="Every repo" mono />} unsaved={form.isDirty("repos")} />
          <SettingsRow
            label="People and roles"
            help={p.people.length ? `${p.people.length} chosen people only.` : "Empty: members and up."}
            layout="stacked"
            unsaved={form.isDirty("roles")}
            control={() => (
              <div className="flex flex-wrap gap-4">
                {ROLES.map((r) => (
                  <label key={r.value} className="flex items-center gap-2 text-sm text-fg">
                    <input
                      type="checkbox"
                      disabled={!edit || p.people.length > 0}
                      checked={p.roles.length === 0 || p.roles.includes(r.value)}
                      onChange={(e) => {
                        const base = p.roles.length ? p.roles : ROLES.map((x) => x.value);
                        form.set("roles", e.target.checked ? [...new Set([...base, r.value])] : base.filter((x) => x !== r.value));
                      }}
                      className={`h-4 w-4 accent-accent-solid ${focusRing}`}
                    />
                    {r.label}
                  </label>
                ))}
              </div>
            )}
          />
          <div className="px-4 py-4">
            <Callout variant="neutral" title="What someone outside these rules sees" live={false}>
              <p className="text-fg-secondary">On Your machine: &ldquo;Your team runs tickets in CoderHelm&rsquo;s cloud. An admin can turn on runs on your own machine.&rdquo; Their tickets run in the cloud, and nothing waits.</p>
            </Callout>
          </div>
        </SettingsSection>

        <Radios
          id="fallback"
          title="When the machine is asleep, off, busy or not ready"
          value={p.fallback}
          onChange={(v) => edit && form.set("fallback", v)}
          options={[
            { value: "wait", label: "Wait for the machine", help: `The default. Work waits for the person's machine, at most ${p.max_hold_hours} hours, then the cloud. The run page says why it waits, with Run in the cloud now and Pick another machine. Each person can choose otherwise for their own machine.` },
            { value: "wait_then_cloud", label: `Wait ${p.fallback_minutes} minutes, then the cloud` },
            { value: "cloud_now", label: "Cloud at once" },
          ]}
        />
        <SettingsSection id="waits" title="How long">
          <SettingsRow
            label="Minutes to wait before the cloud"
            help="1 to 240."
            unsaved={form.isDirty("fallback_minutes")}
            control={(ids) => <NumberBox id={ids.inputId} value={p.fallback_minutes} min={1} max={240} disabled={!edit} onChange={(v) => form.set("fallback_minutes", v)} />}
          />
          <SettingsRow
            label="Longest a ticket waits for a machine"
            help="Hours, 1 to 72. Also bounds each person's own choice to wait."
            unsaved={form.isDirty("max_hold_hours")}
            control={(ids) => <NumberBox id={ids.inputId} value={p.max_hold_hours} min={1} max={72} disabled={!edit} onChange={(v) => form.set("max_hold_hours", v)} />}
          />
        </SettingsSection>

        <SettingsSection id="accounts" title="Claude accounts">
          <SettingsRow
            label="Claude accounts allowed"
            help="Which Claude sign ins can run CoderHelm tickets. None ticked: any."
            layout="stacked"
            unsaved={form.isDirty("allowed_auth")}
            control={() => (
              <div className="grid gap-2 sm:grid-cols-2">
                {AUTH.map((a) => (
                  <label key={a} className="flex items-center gap-2 text-sm text-fg">
                    <input
                      type="checkbox"
                      disabled={!edit}
                      checked={p.allowed_auth.length === 0 || p.allowed_auth.includes(a)}
                      onChange={(e) => {
                        const base = p.allowed_auth.length ? p.allowed_auth : AUTH;
                        const next = e.target.checked ? [...new Set([...base, a])] : base.filter((x) => x !== a);
                        form.set("allowed_auth", next.length === AUTH.length ? [] : next);
                      }}
                      className={`h-4 w-4 accent-accent-solid ${focusRing}`}
                    />
                    {a === "personal_plan" ? "Personal plans" : authWord(a)}
                  </label>
                ))}
              </div>
            )}
          />
          <SettingsRow label="People on personal plans" help="They see one line asking them to turn off Help improve Claude, with a link and an I've done this tick." control={() => null} />
        </SettingsSection>

        <SettingsSection id="sessions" title="Sessions, fixes and versions">
          <SettingsRow label="Claude sessions" help="Never kept. The session is gone when the run ends, and nothing of it is sent to CoderHelm." control={() => <span className="text-sm text-fg-muted">Not kept</span>} />
          <Toggle label="Keep repo copies between runs" help="Faster starts. Copies are deleted when a machine is removed." on={p.keep_clones} edit={edit} dirty={form.isDirty("keep_clones")} onChange={(v) => form.set("keep_clones", v)} />
          <Toggle label="Require disk encryption" help="Machines without it get no tickets, and their owners see why." on={p.require_disk_encryption} edit={edit} dirty={form.isDirty("require_disk_encryption")} onChange={(v) => form.set("require_disk_encryption", v)} />
          <SettingsRow
            label="Fix rounds on people's machines"
            help="Review and CI fixes for local runs."
            unsaved={form.isDirty("fix_rounds")}
            control={(ids) => (
              <Select id={ids.inputId} aria-labelledby={ids.labelId} disabled={!edit} value={p.fix_rounds} onChange={(v) => form.set("fix_rounds", v)} options={[{ value: "local_ok", label: "Allowed" }, { value: "cloud_only", label: "Cloud only" }]} />
            )}
          />
          <Toggle label="Review each change on the machine before it uploads" help="The person's own Claude reviews the change with the team's review rules, then fixes what it agrees with. Advisory: it never approves or blocks, and each person can turn it off." on={p.local_review !== false} edit={edit} dirty={form.isDirty("local_review")} onChange={(v) => form.set("local_review", v)} />
          <Toggle label="Check again in the cloud" help="Off, the machine checks its finished change in a fresh copy and your repository's CI decides on the pull request. On, CoderHelm's cloud runs the checks once more first, which takes longer and uses your team's cloud budget." on={p.cloud_recheck === true} edit={edit} dirty={form.isDirty("cloud_recheck")} onChange={(v) => form.set("cloud_recheck", v)} />
          <SettingsRow
            label="Lowest Claude Code version"
            help="Machines below this get no tickets, and their owners see the one line that fixes it. Empty: any."
            unsaved={form.isDirty("min_claude_version")}
            control={(ids) => <input id={ids.inputId} aria-labelledby={ids.labelId} disabled={!edit} value={p.min_claude_version ?? ""} placeholder="2.3.0" onChange={(e) => form.set("min_claude_version", e.target.value.trim())} className={`${inputClass} w-32 font-mono`} />}
          />
          <SettingsRow
            label="Lowest CoderHelm runner version"
            help="Older runners get no tickets; they update themselves between runs."
            unsaved={form.isDirty("min_runner_version")}
            control={(ids) => <input id={ids.inputId} aria-labelledby={ids.labelId} disabled={!edit} value={p.min_runner_version ?? ""} placeholder="0.4.0" onChange={(e) => form.set("min_runner_version", e.target.value.trim())} className={`${inputClass} w-32 font-mono`} />}
          />
        </SettingsSection>

        <SettingsSection id="ci" title="CI on machines">
          <Toggle
            label="Reproduce failed checks on machines"
            help="The runner reads the failing job at the pull request's commit and runs its test steps. Secrets and cloud sign-ins are never sent."
            on={p.ci_reproduce ?? true}
            edit={edit}
            dirty={form.isDirty("ci_reproduce")}
            onChange={(v) => form.set("ci_reproduce", v)}
          />
          <JobContainerRow value={p.services} turnedOff={p.turned_off} edit={edit} dirty={form.isDirty("services")} onChange={(v) => form.set("services", v)} />
        </SettingsSection>

        <SettingsSection id="send-back" title="What machines send back" description="Test results and CI reproductions, as notes for people. CI on the pull request still decides.">
          <SettingsRow
            label="Largest upload per round"
            help="Logs are cut to their last 8 KB after secrets are removed."
            unsaved={form.isDirty("evidence_max_mb")}
            control={(ids) => (
              <Select
                id={ids.inputId}
                aria-labelledby={ids.labelId}
                disabled={!edit}
                value={String(p.evidence_max_mb ?? 20)}
                onChange={(v) => form.set("evidence_max_mb", Number(v))}
                options={[{ value: "20", label: "20 MB" }, { value: "10", label: "10 MB" }, { value: "5", label: "5 MB" }, { value: "0", label: "Nothing" }]}
              />
            )}
          />
        </SettingsSection>

        <SettingsSection id="commands" title="Commands people may allow" description="People can allow only these on their own machine, one repo at a time. Docker, cloud logins, kubectl, production databases and GitHub tokens are never allowed.">
          {(p.allowable_commands ?? []).length === 0 && <p className="px-4 py-4 text-sm text-fg-muted">None. Runs use only each repo&rsquo;s own build and test commands.</p>}
          {(p.allowable_commands ?? []).map((c, i) => (
            <div key={`${c.repo}:${c.shape}`} className="flex min-w-0 flex-wrap items-center gap-3 px-4 py-3">
              <Code>{c.shape}</Code>
              <span className="text-sm text-fg-muted">{c.repo && c.repo !== "*" ? c.repo : "Every repo"}{c.note ? `, ${c.note}` : ""}</span>
              {edit && (
                <button type="button" aria-label={`Remove ${c.shape}`} onClick={() => form.set("allowable_commands", (p.allowable_commands ?? []).filter((_, j) => j !== i))} className={`${buttonClass("ghost", "sm")} ml-auto w-8 px-0`}>
                  <Ico><XIcon /></Ico>
                </button>
              )}
            </div>
          ))}
          {edit && <AddCommand onAdd={(c) => form.set("allowable_commands", [...(p.allowable_commands ?? []), c])} />}
        </SettingsSection>

        <LocalServicesSection value={p.services} turnedOff={p.turned_off} edit={edit} dirty={form.isDirty("services")} onChange={(v) => form.set("services", v)} />

        <LocalDataSection value={p.data} turnedOff={p.turned_off} edit={edit} dirty={form.isDirty("data")} onChange={(v) => form.set("data", v)} />

        <SettingsSection
          id="own-mcp"
          title="People’s own MCP servers"
          description="Runs on a person's machine can use the MCP servers they set up in Claude Code. Tools marked read only run; every other tool asks the person first. The servers' keys and addresses never leave the machine."
        >
          <Toggle
            label="People may use their own MCP servers"
            help="On: each person sees their servers on Your machine, the safe ones already on. Off: runs use only CoderHelm's own tools."
            on={(p.own_mcp ?? OWN_MCP_DEFAULT).on}
            edit={edit}
            dirty={form.isDirty("own_mcp")}
            onChange={(v) => form.set("own_mcp", { ...(p.own_mcp ?? OWN_MCP_DEFAULT), on: v })}
          />
          {(p.own_mcp ?? OWN_MCP_DEFAULT).on && (
            <div className="px-4 py-4">
              <Words
                label="Only these servers"
                help="Names as claude mcp list shows them. Empty: any server a person turns on."
                values={p.own_mcp?.only ?? []}
                placeholder="aws-readonly"
                empty="Any server a person turns on."
                ok={serverNameOk}
                bad="Use the server's name as Claude Code shows it: letters, digits, - and _."
                edit={edit}
                testId="admin-own-mcp-only"
                onChange={(v) => form.set("own_mcp", { ...(p.own_mcp ?? OWN_MCP_DEFAULT), only: v })}
              />
            </div>
          )}
        </SettingsSection>

        <OwnSetupAdmin value={p.own_setup} turnedOff={p.turned_off} edit={edit} dirty={form.isDirty("own_setup")} onChange={(v) => form.set("own_setup", v)} />

        <Radios
          id="isolation"
          title="Isolation"
          value={p.isolation ?? "sandbox"}
          onChange={(v) => edit && form.set("isolation", v)}
          options={[
            { value: "sandbox", label: "Claude Code's sandbox", help: "Its own copy of the repo, no network, nothing outside it. Works on every Mac and Linux machine." },
            { value: "container", label: "A container on the machine (not available yet)", help: "Not available yet: while this is chosen, every run stays in CoderHelm's cloud." },
          ]}
        />
        {p.isolation === "container" && (
          <Callout variant="warning" title="Not available yet: keeps runs in the cloud" testId="isolation-container">
            <p className="text-fg-secondary">Containers on people&rsquo;s machines aren&rsquo;t ready, so with this chosen no ticket runs on a machine. Choose Claude Code&rsquo;s sandbox to use them.</p>
          </Callout>
        )}

        <section aria-labelledby="machines-h" className="min-w-0" data-testid="local-machines">
          <h2 id="machines-h" className="text-sm font-semibold text-fg">Machines</h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">Removing one stops it at once. Any ticket running there moves to CoderHelm&rsquo;s cloud, and it deletes its repo copies next time it connects.</p>
          {live.length === 0 ? (
            <div className="mt-3">
              <EmptyState icon={<LaptopIcon />} title="No machines yet" compact>
                People add theirs from Your machine.
              </EmptyState>
            </div>
          ) : (
            <div className="relative mt-3 overflow-x-auto rounded-lg border border-line bg-surface">
              <table className="w-full min-w-[56rem] text-sm">
                <thead>
                  <tr className="border-b border-line text-left text-xs text-fg-muted">
                    <th className="px-4 py-2.5 font-medium">Machine</th>
                    <th className="px-4 py-2.5 font-medium">Ready</th>
                    <th className="px-4 py-2.5 font-medium">Claude Code</th>
                    <th className="px-4 py-2.5 font-medium">Version</th>
                    <th className="px-4 py-2.5 font-medium">Last seen</th>
                    <th className="px-4 py-2.5 font-medium">Running</th>
                    <th className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {live.map((m) => {
                    const old = !!p.min_claude_version && m.readiness.includes("claude_too_old");
                    return (
                      <tr key={m.device_id} data-testid="local-machine-row" data-device={m.device_id}>
                        <td className="px-4 py-3">
                          <span className="flex items-center gap-3">
                            <Initials name={m.person_name} />
                            <span className="min-w-0">
                              <span className="block whitespace-nowrap font-medium text-fg">{m.machine_name}</span>
                              <span className="block whitespace-nowrap text-xs text-fg-muted">{m.person_name} · {osWord(m.os)}</span>
                            </span>
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          {/* The machine's own answer, in the same words its owner sees (lib/machine-status.ts); removed and left stay as they are. */}
                          {m.verdict && m.state !== "left" && m.state !== "removed" ? (
                            <>
                              <MachinePill state={m.verdict.state} />
                              {m.verdict.reason && <span className="mt-1 block text-xs text-fg-muted">{m.verdict.reason}</span>}
                            </>
                          ) : (
                            <>
                              <MachinePill state={m.state === "left" ? "left" : m.state} />
                              {m.state === "not_ready" && m.readiness[0] && <span className="mt-1 block text-xs text-fg-muted">{readinessLine(m.readiness[0])}</span>}
                            </>
                          )}
                          {m.state === "left" && <span className="mt-1 block text-xs text-fg-muted">Not seen since {m.person_name.split(" ")[0]} left</span>}
                        </td>
                        <td className={`px-4 py-3 font-mono text-xs ${old ? "text-bad" : "text-fg-secondary"}`}>{m.claude_version || "None"}</td>
                        <td className="px-4 py-3 font-mono text-xs text-fg-secondary">{m.runner_version}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-fg-muted"><Time iso={m.last_seen} /></td>
                        <td className="whitespace-nowrap px-4 py-3 text-fg">
                          {m.running.length ? m.running.map((r) => (
                            <Link key={r.run_id} href={runHref(r.run_id)} className={`mr-2 ${linkButton}`}>{r.ticket_key}</Link>
                          )) : <span className="text-fg-muted">Nothing</span>}
                        </td>
                        <td className="px-4 py-3">
                          {edit && (
                            <span className="flex justify-end gap-2 whitespace-nowrap">
                              {m.state !== "left" && (
                                <button type="button" onClick={() => void pauseOne(m)} className={buttonClass("ghost", "sm")}>
                                  {m.state === "paused" ? "Resume" : "Pause"}
                                </button>
                              )}
                              <button type="button" onClick={() => void remove(m)} className={buttonClass("ghost", "sm")} data-testid="remove-machine">
                                Remove machine
                              </button>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-labelledby="activity-h" className="min-w-0">
          <h2 id="activity-h" className="text-sm font-semibold text-fg">Recent activity</h2>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">
            Machines connected and removed, runs offered, claimed, moved to the cloud and refused, and every change to these rules are in the audit log.
          </p>
          <Link href="/audit" className={`${linkButton} mt-2`}>See all in the audit log</Link>
        </section>
      </div>
      {edit && <SaveBar count={form.count} problem={problem} onSave={() => void save()} onDiscard={form.discard} saving={saving} />}
    </Page>
  );
}

function Toggle({ label, help, on, edit, dirty, onChange }: { label: string; help: string; on: boolean; edit: boolean; dirty: boolean; onChange: (v: boolean) => void }) {
  return (
    <SettingsRow
      layout="toggle"
      label={label}
      help={help}
      unsaved={dirty}
      control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={on} disabled={!edit} onChange={onChange} />}
    />
  );
}

function NumberBox({ id, value, min, max, disabled, onChange }: { id: string; value: number; min: number; max: number; disabled: boolean; onChange: (v: number) => void }) {
  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      disabled={disabled}
      value={value}
      onChange={(e) => {
        const n = Math.round(Number(e.target.value));
        if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
      }}
      className={`${inputClass} w-24`}
    />
  );
}

/** A short list of words (repos): chips with Remove, and a box to add one. */
function ListEditor({ values, placeholder, disabled, onChange, empty, mono = false }: { values: string[]; placeholder: string; disabled: boolean; onChange: (v: string[]) => void; empty: string; mono?: boolean }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (!v || values.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    onChange([...values, v]);
    setDraft("");
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {values.length === 0 && <span className="text-sm text-fg-muted">{empty}</span>}
        {values.map((v) => (
          <span key={v} className={`inline-flex items-center gap-1 rounded-full border border-line-strong bg-raised py-0.5 pl-2.5 pr-1 text-sm text-fg ${mono ? "font-mono" : ""}`}>
            {v}
            {!disabled && (
              <button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className={`flex h-5 w-5 items-center justify-center rounded-full text-fg-muted hover:bg-hover hover:text-fg ${focusRing}`}>
                <Ico size="h-3 w-3"><XIcon /></Ico>
              </button>
            )}
          </span>
        ))}
      </div>
      {!disabled && (
        <div className="flex max-w-md gap-2">
          <input
            aria-label="Add a repo"
            value={draft}
            placeholder={placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            className={`${inputClass} ${mono ? "font-mono" : ""}`}
          />
          <button type="button" onClick={add} className={`${buttonClass("secondary", "sm")} shrink-0 whitespace-nowrap`}>Add a repo</button>
        </div>
      )}
    </div>
  );
}

function AddCommand({ onAdd }: { onAdd: (c: { shape: string; repo: string; note?: string }) => void }) {
  const [shape, setShape] = useState("");
  const [repo, setRepo] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-3">
      <input aria-label="Command shape" value={shape} placeholder="make test-integration *" onChange={(e) => setShape(e.target.value)} className={`${inputClass} max-w-xs font-mono`} />
      <input aria-label="Repo, or empty for every repo" value={repo} placeholder="owner/repo, or empty" onChange={(e) => setRepo(e.target.value)} className={`${inputClass} max-w-xs font-mono`} />
      <button
        type="button"
        disabled={!shape.trim()}
        onClick={() => {
          onAdd({ shape: shape.trim(), repo: repo.trim() || "*" });
          setShape("");
          setRepo("");
        }}
        className={buttonClass("secondary", "sm")}
      >
        Add a command
      </button>
    </div>
  );
}
