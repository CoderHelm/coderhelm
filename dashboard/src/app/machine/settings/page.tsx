"use client";

// One machine's settings: where follow-ups on your runs go and what happens
// when this machine is off, whether it runs your tickets, which repos, the
// commands you allow on it, and which machine gets new tickets. Each change saves at once, with the version it read, so
// two tabs never overwrite each other.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Callout } from "@/components/callout";
import { LaptopIcon, PauseIcon } from "@/components/icons";
import { Ico, MachinePill } from "@/components/local/parts";
import { Radios } from "@/components/local/radios";
import { Page, PageHeader } from "@/components/page";
import { Problem } from "@/components/problem";
import { Select } from "@/components/select";
import { SettingsRow, SettingsSection, Switch } from "@/components/settings";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { Time } from "@/components/list/time";
import { ApiError } from "@/lib/api";
import { MachineServicesSection } from "./services-section";
import { localApi, mainMachine, type Fallback, type FollowUps, type LocalRunsPolicy, type Me, type PersonSettings } from "@/lib/local-runs";
import { MachineDataSection } from "./data-section";
import { OwnSetupSection } from "./own-setup-section";
import { ProjectSection } from "./project-section";
import { foundOnMachine } from "@/components/local/first-run";

export default function MachineSettingsPage() {
  return (
    <Suspense fallback={null}>
      <Inner />
    </Suspense>
  );
}

function Inner() {
  const params = useSearchParams();
  const { toast } = useToast();
  const [me, setMe] = useState<Me | null>(null);
  const [policy, setPolicy] = useState<LocalRunsPolicy | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    localApi.me().then(setMe).catch(() => setFailed(true));
    localApi.policy().then(setPolicy).catch(() => setPolicy(null));
  }, []);
  useEffect(load, [load]);

  const id = params.get("id");
  const machines = me?.machines.filter((m) => m.state !== "removed" && m.state !== "left") ?? [];
  const machine = machines.find((m) => m.device_id === id) ?? (me ? mainMachine(me) : null);

  const save = async (next: PersonSettings, what: string) => {
    if (!me) return;
    const before = me.settings;
    setMe({ ...me, settings: next });
    setSaving(true);
    try {
      const saved = await localApi.saveSettings(next);
      setMe((m) => (m ? { ...m, settings: saved } : m));
      toast(`${what} saved`, "success");
    } catch (e) {
      setMe((m) => (m ? { ...m, settings: before } : m));
      if (e instanceof ApiError && (e.status === 409 || e.status === 412)) {
        toast("These settings changed somewhere else. Showing the newest now.", "error");
        load();
      } else toast("Couldn't save that. Check your connection and try again.", "error");
    } finally {
      setSaving(false);
    }
  };

  if (failed) {
    return (
      <Page>
        <PageHeader title="Machine settings" />
        <div className="mt-6">
          <Problem title="Your machine's settings couldn't be read" onRetry={load}>Nothing changed. It usually works on the next try.</Problem>
        </div>
      </Page>
    );
  }
  if (!me || !machine) {
    return (
      <Page>
        <PageHeader title="Machine settings" />
        <div className="mt-6">
          {me && !machine ? (
            <Callout variant="info" title="No machine yet" actions={<Link href="/machine" className={buttonClass("primary", "sm")}>Set one up</Link>}>
              <p className="text-fg-secondary">Set up your machine first, then its settings are here.</p>
            </Callout>
          ) : (
            <Skeleton className="h-96 w-full rounded-lg" />
          )}
        </div>
      </Page>
    );
  }

  const s = me.settings;
  const set = (patch: Partial<PersonSettings>, what: string) => void save({ ...s, ...patch }, what);
  const paused = machine.state === "paused" || s.paused;
  const offline: Fallback = s.machine_offline?.[machine.device_id] ?? policy?.fallback ?? "wait_then_cloud";
  const minutes = policy?.fallback_minutes ?? me.team.fallback_minutes ?? 10;
  // Only the shapes the team permits can be allowed here.
  const mine = s.allowed_commands?.[machine.device_id] ?? [];
  const commands = (policy?.allowable_commands ?? [])
    .filter((a) => !a.repo || a.repo === "*" || machine.repos.some((r) => r.repo === a.repo) || s.repos.includes(a.repo))
    .map((a) => {
      const repo = !a.repo || a.repo === "*" ? "every repo" : a.repo;
      return { shape: a.shape, repo, note: a.note ?? "", on: mine.some((c) => c.shape === a.shape && c.repo === repo && c.on) };
    });
  const commandsOn = commands.some((c) => c.on);
  const pick = s.preferred_machine?.pick ?? "last_used";
  const followUps: FollowUps = s.follow_ups ?? "origin";
  const followHelp =
    followUps === "any_machine" ? "CI failures, review findings, @coderhelm asks and new plans go to whichever of your machines is on."
      : followUps === "cloud" ? "CI failures, review findings, @coderhelm asks and new plans run in CoderHelm's cloud."
      : "CI failures, review findings, @coderhelm asks and new plans go to the machine the run started on.";
  const allRepos = Array.from(new Set([...machine.repos.map((r) => r.repo), ...s.repos]));
  // Clones found on this machine that aren't picked are listed too, off: suggested, never added by themselves.
  const foundHere = foundOnMachine(machine);
  const repoRows = Array.from(new Set([...allRepos, ...foundHere.map((f) => f.repo)]));
  const teamOff = (repo: string) => !!policy && policy.repos.length > 0 && !policy.repos.some((r) => r.toLowerCase() === repo.toLowerCase());
  const verb = machine.os === "macos" ? "Mac" : "machine";

  return (
    <Page testId="machine-settings-page">
      {machines.length > 1 && (
        <div role="tablist" aria-label="Your machines" className="mb-6 inline-flex max-w-full flex-wrap gap-0.5 rounded-lg border border-line-strong bg-raised p-0.5">
          {machines.map((m) => (
            <Link
              key={m.device_id}
              role="tab"
              aria-selected={m.device_id === machine.device_id}
              href={`/machine/settings?id=${encodeURIComponent(m.device_id)}`}
              className={`inline-flex min-h-8 min-w-0 max-w-full items-center gap-2 rounded-md px-3 text-sm max-md:min-h-11 ${m.device_id === machine.device_id ? "bg-control-hover text-fg" : "text-fg-muted hover:text-fg"} ${focusRing}`}
            >
              <Ico><LaptopIcon /></Ico>
              <span className="min-w-0 truncate">{m.machine_name}</span>
              <span className="text-xs text-fg-muted">{m.state === "ready" ? "Online" : m.state === "offline" ? "Offline" : m.state === "paused" ? "Paused" : "Not ready"}</span>
            </Link>
          ))}
        </div>
      )}
      <PageHeader
        detail
        eyebrow="Your machine"
        title={machine.machine_name}
        status={<MachinePill state={machine.state} />}
        lead={<>CoderHelm {machine.runner_version}{machine.claude_version ? ` · Claude Code ${machine.claude_version}` : ""} · seen <Time iso={machine.last_seen} /></>}
        actions={
          <button type="button" disabled={saving} onClick={() => localApi.pause(machine.device_id, !paused).then(load)} className={`${buttonClass("secondary", "md")} gap-2`}>
            {!paused && <Ico><PauseIcon /></Ico>}
            {paused ? "Resume" : "Pause"}
          </button>
        }
      />

      <div className="mt-6 max-w-4xl space-y-10">
        <SettingsSection id="follow-through" title="Follow-through" description="Where the work on a pull request runs after it opens.">
          <SettingsRow
            label="Follow-ups on my runs"
            help={followHelp}
            testId="setting-follow-ups"
            control={(ids) => (
              <Select
                id={ids.inputId}
                aria-labelledby={ids.labelId}
                value={followUps}
                onChange={(v) => set({ follow_ups: v as FollowUps }, "Follow-ups on my runs")}
                options={[{ value: "origin", label: "Where the run started" }, { value: "any_machine", label: "Any of my machines" }, { value: "cloud", label: "Always the cloud" }]}
              />
            )}
          />
          <SettingsRow
            label="When that machine is off"
            help={`Your choice for this machine. Merge conflicts and reruns always stay on CoderHelm.${offline === "wait" && policy ? ` It waits ${policy.max_hold_hours} hours at most.` : ""}`}
            testId="setting-when-off"
            control={(ids) => (
              <Select
                id={ids.inputId}
                aria-labelledby={ids.labelId}
                value={offline}
                onChange={(v) => set({ machine_offline: { ...(s.machine_offline ?? {}), [machine.device_id]: v as Fallback } }, "When this machine is off")}
                options={[{ value: "wait_then_cloud", label: `Wait ${minutes} min, then cloud` }, { value: "cloud_now", label: "Cloud at once" }, { value: "wait", label: "Wait for it" }]}
              />
            )}
          />
        </SettingsSection>

        <SettingsSection id="tickets" title="Your tickets">
          <Row label={`Run tickets given to CoderHelm on this ${verb} when they're assigned to me`} help="A run starts only when someone adds the CoderHelm label or gives the ticket to CoderHelm. Assigning a ticket never starts anything; it only decides where the run goes." on={s.on !== false} onChange={(v) => set({ on: v }, "Run my tickets")} testId="setting-on" />
          <Row label="Ask before each start" help="A notification asks first. No answer in 2 minutes, and the ticket goes where your offline choice says." on={!!s.ask_before_start} onChange={(v) => set({ ask_before_start: v }, "Ask before each start")} />
          <Row label="Accept items teammates give me" help="On: items a teammate gives you in a voyage are accepted without asking, and can run on your machine; these settings still decide where and when. Off: items others give you run in CoderHelm's cloud until you accept; then they can run on your machine." on={!!s.accept_voyage_items} onChange={(v) => set({ accept_voyage_items: v }, "Accept items teammates give me")} testId="setting-teammates" />
          <Row label="Pause on battery below 20%" help="A run that's going keeps going." on={s.pause_on_low_battery} onChange={(v) => set({ pause_on_low_battery: v }, "Battery pause")} />
          <Row label={`Keep this ${verb} awake while a run is going`} help={`Only while it's plugged in. A closed lid still sleeps most laptops; the run saves its work every 10 minutes and picks up after the ${verb} wakes.`} on={s.keep_awake !== false} onChange={(v) => set({ keep_awake: v }, "Keep awake")} testId="setting-keep-awake" />
          <Row label="Run Claude at lower priority" help="Your own apps get the processor first, so the run never slows you down. A run may take a little longer while you're busy." on={s.low_priority !== false} onChange={(v) => set({ low_priority: v }, "Lower priority")} testId="setting-low-priority" />
          <SettingsRow
            label="Tickets at the same time"
            help="The rest wait in line on this machine."
            control={(ids) => (
              <Select id={ids.inputId} aria-labelledby={ids.labelId} value={String(s.slots)} onChange={(v) => set({ slots: Number(v) }, "Tickets at the same time")} options={[{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "3", label: "3" }]} />
            )}
          />
          <SettingsRow
            label="Fix my PRs on my machine"
            help="Review comments and CI fixes for your local runs. Never sends them to CoderHelm's cloud."
            control={(ids) => (
              <Select id={ids.inputId} aria-labelledby={ids.labelId} value={s.fixes === "never" ? "never" : "always"} onChange={(v) => set({ fixes: v }, "Fix rounds")} options={[{ value: "always", label: "Always" }, { value: "never", label: "Never" }]} />
            )}
          />
          <SettingsRow
            layout="toggle"
            label="Review my change before it uploads"
            help={policy && policy.local_review === false ? "Your team turned this off." : "Your Claude reviews the change with the team's review rules before it uploads. Its notes are advisory and use your plan."}
            testId="setting-local-review"
            control={(ids) => (
              <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={s.local_review !== false && policy?.local_review !== false} disabled={policy?.local_review === false || saving} onChange={(v) => set({ local_review: v }, "Review before upload")} />
            )}
          />
          <SettingsRow
            label="When my Claude plan hits its limit"
            help="Wait for the reset, finish in CoderHelm's cloud, or ask you each time."
            control={(ids) => (
              <Select id={ids.inputId} aria-labelledby={ids.labelId} value={s.limit} onChange={(v) => set({ limit: v }, "Plan limit choice")} options={[{ value: "ask", label: "Ask me" }, { value: "wait", label: "Wait for the reset" }, { value: "cloud", label: "Finish in CoderHelm's cloud" }]} />
            )}
          />
        </SettingsSection>

        <SettingsSection id="repos" title="Repos" description="Only these repos run here. The rest run in CoderHelm's cloud.">
          {repoRows.length === 0 && <p className="px-4 py-4 text-sm text-fg-muted">No repos yet. Run <code className="font-mono text-xs">coderhelm add</code> in a repo&rsquo;s folder on this {verb}, or pick them on Your machine.</p>}
          {repoRows.map((repo) => {
            const r = machine.repos.find((x) => x.repo === repo);
            const off = teamOff(repo);
            const on = !off && s.repos.includes(repo);
            const here = foundHere.find((f) => f.repo === repo);
            return (
              <SettingsRow
                key={repo}
                layout="toggle"
                label={repo}
                marks={off ? <span className="rounded-sm border border-line-strong bg-control px-1.5 text-xs text-fg-secondary">Team rule</span> : undefined}
                help={off ? "This repo runs in CoderHelm's cloud" : !on && here && !s.repos.includes(repo) ? `Found on this ${verb} at ${here.path}. Turn it on to run it here.` : `${r?.ready ? "Ready on this machine" : r?.code === "toolchain_missing" ? `Needs ${r.tool ?? "a tool"}` : "Copies on its first run"}${here ? ` · ${here.path}` : ""}`}
                control={(ids) => (
                  <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={on} disabled={off || saving} onChange={(v) => set({ repos: v ? [...s.repos, repo] : s.repos.filter((x) => x !== repo) }, repo)} />
                )}
              />
            );
          })}
        </SettingsSection>

        <ProjectSection
          machine={machine}
          settings={s}
          allowable={policy?.allowable_commands ?? []}
          repos={allRepos.filter((r) => !teamOff(r))}
          saving={saving}
          onSave={(next, what) => void save(next, what)}
        />

        <SettingsSection id="commands" title="Your own commands">
          <SettingsRow
            layout="toggle"
            label="Commands I allow on this machine"
            help={commandsOn ? "Runs may use these, in their own copy. Blocked actions stay blocked; you allow a command here before a run, never during one." : "Off. Runs only use the repo's own commands, in their own copy. Blocked actions stay blocked; you allow a command here before a run, never during one."}
            control={(ids) => (
              <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={commandsOn} disabled={!commands.length || saving} onChange={(v) => set({ allowed_commands: { ...(s.allowed_commands ?? {}), [machine.device_id]: commands.map((c, i) => ({ ...c, on: v && (c.on || i === 0) })) } }, "Commands")} />
            )}
          >
            <Callout variant="warning" title="Only allow what the work needs" live={false}>
              <p className="text-fg-secondary">Allowed commands run with your access, and a ticket&rsquo;s text can ask for them. Cloud logins, kubectl, production databases and your GitHub token are never allowed.</p>
            </Callout>
            {commands.length ? (
              <ul className="space-y-2">
                {commands.map((c, i) => (
                  <li key={`${c.repo}:${c.shape}`}>
                    <label className="flex items-start gap-3 text-xs text-fg-muted">
                      <input
                        type="checkbox"
                        checked={c.on}
                        className="mt-0.5 h-4 w-4 accent-accent-solid"
                        onChange={(e) => set({ allowed_commands: { ...(s.allowed_commands ?? {}), [machine.device_id]: commands.map((x, j) => (j === i ? { ...x, on: e.target.checked } : x)) } }, c.shape)}
                      />
                      <span>
                        <code className="font-mono text-fg-secondary">{c.shape}</code> {c.repo}, {c.note}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-fg-muted">Your team hasn&rsquo;t listed commands people may allow.</p>
            )}
          </SettingsRow>
        </SettingsSection>

        <MachineServicesSection
          machine={machine}
          repos={allRepos.filter((r) => !teamOff(r))}
          mine={s.services?.[machine.device_id] ?? []}
          team={policy?.services}
          machineWord={verb}
          saving={saving}
          onChange={(next, what) => set({ services: { ...(s.services ?? {}), [machine.device_id]: next } }, what)}
        />

        <MachineDataSection
          team={me.team.data}
          on={!!s.my_dev_database?.[machine.device_id]}
          machineWord={verb}
          saving={saving}
          onChange={(v) => set({ my_dev_database: { ...(s.my_dev_database ?? {}), [machine.device_id]: v } }, "My own dev database")}
        />

        <OwnSetupSection machine={machine} settings={s} policy={policy} repos={allRepos.filter((r) => !teamOff(r))} saving={saving} onSave={(next, what) => void save(next, what)} />

        {machines.length > 1 && (
          <Radios
            id="which"
            title="Which machine gets new tickets"
            value={pick}
            onChange={(v) => set({ preferred_machine: v === "last_used" ? { pick: "last_used" } : { pick: "in_order", order: machines.map((m) => m.device_id) } }, "Which machine gets new tickets")}
            options={[
              { value: "last_used", label: "The one I used last", help: `Right now that's ${mainMachine(me)?.machine_name ?? machine.machine_name}.` },
              { value: "in_order", label: machines.map((m) => m.machine_name).join(" first, then "), help: "The first one that's on, in this order." },
            ]}
          />
        )}
      </div>
    </Page>
  );
}

function Row({ label, help, on, onChange, testId }: { label: string; help: string; on: boolean; onChange: (v: boolean) => void; testId?: string }) {
  return (
    <SettingsRow
      layout="toggle"
      label={label}
      help={help}
      testId={testId}
      control={(ids) => <Switch id={ids.inputId} labelledBy={ids.labelId} describedBy={ids.helpId} checked={on} onChange={onChange} />}
    />
  );
}
