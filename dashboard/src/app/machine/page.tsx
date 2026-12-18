"use client";

// Your machine: run your tickets in your own Claude Code, on your laptop.
// Before a machine connects it is the install hero, whose status line flips
// from waiting to connected by itself; after, the same page is the machine's
// control centre (what runs now, the queue, recent runs, repos, other
// machines, Pause). A phone can't run the install, so it offers to email the
// link to the computer.

import { RunChoices } from "@/components/local/run-choices";
import { runHref } from "@/lib/links";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Callout } from "@/components/callout";
import { EmptyState } from "@/components/empty-state";
import { LaptopIcon, PauseIcon, CloudIcon, MergeIcon, XIcon, PullRequestIcon } from "@/components/icons";
import { GoodToKnow, InstallHero, OnYourMachine, PhoneSetup, WhatYouGet } from "@/components/local/install";
import { everyRepoChosen, FoundSuggestions, PickRepos, ReadyCard, SlotsHelp, SlotsSelect } from "@/components/local/first-run";
import { CopyLine, Ico, LiveDot, MachinePill, Pill, Segments, Stat } from "@/components/local/parts";
import { Time } from "@/components/list/time";
import { Page, PageHeader, cardClass } from "@/components/page";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { buttonClass, linkButton } from "@/components/ui";
import { usePhone } from "@/hooks/use-phone";
import { PhonePush } from "@/components/local/phone-push";
import { WhatRunsCanDo } from "@/components/local/run-asks";
import { api } from "@/lib/api";
import { can } from "@/lib/capabilities";
import { githubLinkHref } from "@/lib/foryou";
import { apiBase } from "@/lib/runtime-config";
import { authWord, localApi, mainMachine, osWord, readinessFix, readinessLine, shortMachine, type Fallback, type Machine, type Me, type RecentRun } from "@/lib/local-runs";

const POLL_MS = 3000;

export default function MachinePage() {
  const phone = usePhone();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);
  const [admin, setAdmin] = useState(false);
  const [name, setName] = useState("");
  const [justConnected, setJustConnected] = useState<Machine | null>(null);
  const [adding, setAdding] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [asked, setAsked] = useState<string | null>(null);
  const had = useRef<number | null>(null);

  const load = useCallback(async () => {
    try {
      const m = await localApi.me();
      const live = m.machines.filter((x) => x.state !== "removed" && x.state !== "left");
      // The status line flips in place when the first machine connects.
      if (had.current === 0 && live.length > 0) setJustConnected(live[0]);
      had.current = live.length;
      setMe(m);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
    api.me().then((u) => {
      setAdmin(can(u, "agent_settings"));
      setName(u.name ?? "");
    }).catch(() => {});
  }, [load]);

  // Waiting for a machine: look again every few seconds until one connects.
  const waiting = !!me && me.team.policy_on && (adding || me.machines.filter((x) => x.state !== "removed" && x.state !== "left").length === 0);
  useEffect(() => {
    if (!waiting || justConnected) return;
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [waiting, justConnected, load]);

  const header = (
    <PageHeader
      title="Your machine"
      lead={me && mainMachine(me) && !justConnected && !adding ? "Tickets assigned to you run here once someone gives them to CoderHelm or adds the label." : undefined}
      actions={me && mainMachine(me) && !justConnected && !adding ? <PauseButton me={me} onDone={load} /> : undefined}
      more={me && mainMachine(me) && !justConnected ? [{ label: "Add a machine", onSelect: () => setAdding(true) }, { label: "All settings", onSelect: () => window.location.assign(`/machine/settings?id=${encodeURIComponent(mainMachine(me)!.device_id)}`) }] : undefined}
    />
  );

  if (!me) {
    return (
      <Page testId="machine-page">
        {header}
        <div className="mt-6">
          {failed ? (
            <Problem title="Your machine couldn't be read" onRetry={() => void load()}>Nothing changed. It usually works on the next try.</Problem>
          ) : (
            <Skeleton className="h-96 w-full rounded-lg" />
          )}
        </div>
      </Page>
    );
  }

  const machines = me.machines.filter((x) => x.state !== "removed" && x.state !== "left");

  if (!me.team.policy_on) {
    const who = me.admin_name ?? "your admin";
    return (
      <Page testId="machine-page">
        {header}
        <div className="mt-6 max-w-3xl" data-testid="machine-off-by-team">
          <Callout
            variant="info"
            title="Run on my machine"
            actions={
              admin ? (
                <Link href="/settings/local-runs" className={buttonClass("primary", "sm")}>Turn on for the team</Link>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!!asked}
                    className={buttonClass("secondary", "sm")}
                    onClick={() => localApi.askAdmin().then((r) => setAsked(r.to)).catch(() => toast("Couldn't send that. Try again in a moment.", "error"))}
                    data-testid="ask-admin"
                  >
                    {asked ? "Asked" : `Ask ${who.split(" ")[0]} to turn it on`}
                  </button>
                  <span className="text-xs text-fg-muted">{asked ? `Sent to ${asked}.` : `Sends ${who} a note with your name.`}</span>
                </>
              )
            }
          >
            <p className="text-fg-secondary">Your team runs tickets in CoderHelm&rsquo;s cloud. An admin can turn on runs on your own machine.</p>
          </Callout>
        </div>
      </Page>
    );
  }

  if (phone && machines.length === 0) {
    return (
      <Page testId="machine-page">
        <div className="mt-2">
          <PhoneSetup
            email={me.email}
            sent={sent}
            onSend={() => localApi.sendLink().then((r) => setSent(r.to)).catch(() => toast("Couldn't send the link. Try again in a moment.", "error"))}
          />
          <div className="mt-6">
            <PhonePush />
          </div>
        </div>
      </Page>
    );
  }

  if (machines.length === 0 || justConnected || adding) {
    return (
      <Page testId="machine-page">
        {header}
        <div className="mt-6 space-y-6">
          <InstallHero
            command={me.install_command}
            github={{ linked: me.github_linked, href: githubLinkHref(apiBase()) }}
            connected={justConnected ? { name: justConnected.machine_name, mac: justConnected.os === "macos", claude: [justConnected.claude_version && `Claude Code ${justConnected.claude_version}`, authWord(justConnected.auth)].filter(Boolean).join(", ") } : null}
            onOpen={() => {
              setJustConnected(null);
              setAdding(false);
            }}
          />
          {adding && !justConnected && (
            <button type="button" onClick={() => setAdding(false)} className={linkButton}>Back to your machine</button>
          )}
          <div className="grid gap-6 lg:grid-cols-2">
            <WhatYouGet />
            <GoodToKnow minutes={me.team.fallback_minutes} />
          </div>
          <OnYourMachine connected={!!justConnected} />
        </div>
      </Page>
    );
  }

  return (
    <Page testId="machine-page">
      {header}
      {phone && (
        <div className="mb-6">
          <PhonePush />
        </div>
      )}
      <ControlCentre
        me={me}
        name={name}
        onChanged={load}
        onRemove={async (m) => {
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
            void load();
          } catch {
            toast("Couldn't remove it. Try again in a moment.", "error");
          }
        }}
        onAdd={() => setAdding(true)}
      />
    </Page>
  );
}

function PauseButton({ me, onDone }: { me: Me; onDone: () => void }) {
  const { toast } = useToast();
  const m = mainMachine(me);
  const [busy, setBusy] = useState(false);
  if (!m) return null;
  const paused = m.state === "paused" || me.settings.paused;
  return (
    <button
      type="button"
      disabled={busy}
      className={`${buttonClass("secondary", "md")} gap-2`}
      data-testid="machine-pause"
      onClick={async () => {
        setBusy(true);
        try {
          await localApi.pause(m.device_id, !paused);
          toast(paused ? "Taking tickets again" : "Paused. New tickets run in CoderHelm's cloud.", "success");
          onDone();
        } catch {
          toast("Couldn't change that. Try again in a moment.", "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      {!paused && <Ico><PauseIcon /></Ico>}
      {paused ? "Resume" : "Pause"}
    </button>
  );
}

function ControlCentre({ me, onChanged, onRemove, onAdd }: { me: Me; name: string; onChanged: () => void; onRemove: (m: Machine) => void; onAdd: () => void }) {
  const { toast } = useToast();
  const m = mainMachine(me)!;
  const others = me.machines.filter((x) => x.device_id !== m.device_id && x.state !== "removed" && x.state !== "left");
  const queue = me.queue ?? [];
  const nowRun = queue[0] && m.running.some((r) => r.run_id === queue[0].run_id) ? queue[0] : null;
  const waitingLine = nowRun ? queue.slice(1) : queue;
  const runningRefs = nowRun ? [] : m.running;
  const nowTeam = nowRun ? m.running.find((r) => r.run_id === nowRun.run_id)?.team : undefined;
  const fallback = me.team.fallback_minutes;
  const stateWord = me.team.paused ? "team_paused" : m.state === "ready" && m.running.length ? "online" : m.state === "ready" ? "online" : m.state;
  const bits = [m.os !== "other" && osWord(m.os), `CoderHelm ${m.runner_version}`, m.claude_version && `Claude Code ${m.claude_version}`, m.auth !== "unknown" && authWord(m.auth)].filter(Boolean);
  const repoProblems = m.repos.filter((r) => !r.ready && r.code);
  // Right after connecting: no repos chosen here yet, then nothing run yet.
  const [every, setEvery] = useState(false);
  useEffect(() => setEvery(everyRepoChosen(m.device_id)), [m.device_id]);
  const noRepos = me.settings.repos.length === 0 && m.repos.length === 0 && !every;
  const hasRun = !!nowRun || runningRefs.length > 0 || waitingLine.length > 0 || (me.recent?.length ?? 0) > 0 || (me.stats?.runs_30d ?? 0) > 0;

  const [savingChoice, setSavingChoice] = useState(false);
  const saveChoice = async (patch: Partial<Me["settings"]>, what: string) => {
    setSavingChoice(true);
    try {
      await localApi.saveSettings({ ...me.settings, ...patch });
      toast(`${what} saved`, "success");
      onChanged();
    } catch {
      toast("Couldn't save that. Try again in a moment.", "error");
    } finally {
      setSavingChoice(false);
    }
  };

  const sendQueue = async () => {
    try {
      await Promise.all(waitingLine.map((q) => localApi.where(q.run_id, "cloud")));
      toast(`${waitingLine.length === 1 ? "1 ticket" : `${waitingLine.length} tickets`} sent to CoderHelm's cloud`, "success");
      onChanged();
    } catch {
      toast("Couldn't send them all. Try again in a moment.", "error");
    }
  };

  return (
    <div className="mt-6 space-y-6" data-testid="control-centre">
      {me.team.paused && (
        <Callout variant="warning" title="Paused by your team">
          <p className="text-fg-secondary">{me.team.paused_by || "An admin"} paused runs on everyone&rsquo;s machines. New tickets run in CoderHelm&rsquo;s cloud.</p>
        </Callout>
      )}
      <FixState machine={m} fallback={fallback} />
      {repoProblems.map((r) => (
        <Callout key={r.repo} variant="warning" title={readinessLine(r.code, r.repo, r.tool).replace(/\.$/, "")} testId="repo-fix">
          <p className="text-fg-secondary">Other repos still run here. {r.repo} runs in CoderHelm&rsquo;s cloud until it&rsquo;s fixed.</p>
          {readinessFix(r.code, r.tool) && (
            <div className="pt-2">
              <p className="mb-1.5 text-xs text-fg-muted">The fix, in one line</p>
              <CopyLine command={readinessFix(r.code, r.tool)!} />
            </div>
          )}
        </Callout>
      ))}

      <section aria-label="This machine" className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" data-testid="machine-card">
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 p-4 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:p-5">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-raised text-fg-secondary [&>svg]:h-5 [&>svg]:w-5">
            <LaptopIcon />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 break-words text-lg font-semibold text-fg-strong">{m.machine_name}</h2>
              <MachinePill state={stateWord} testId="machine-state" />
            </div>
            <p className="mt-0.5 text-sm text-fg-muted [overflow-wrap:anywhere]">{bits.join(" · ")}</p>
          </div>
          <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1">
            <Link href={`/machine/settings?id=${encodeURIComponent(m.device_id)}`} className={buttonClass("secondary", "sm")} data-testid="machine-settings">
              Settings
            </Link>
            <button type="button" onClick={() => onRemove(m)} className={buttonClass("ghost", "sm")} data-testid="remove-machine">
              Remove
            </button>
          </div>
        </div>
        <div className="grid border-t border-line sm:grid-cols-3 sm:divide-x sm:divide-line max-sm:divide-y max-sm:divide-line">
          <Stat label="Runs, 30 days" value={me.stats ? me.stats.runs_30d : "None yet"} sub={me.stats ? `${me.stats.merged_30d} merged` : "Give it a ticket"} />
          <Stat label="Checked first time" value={me.stats ? `${me.stats.first_try} of ${me.stats.runs_30d}` : "None yet"} sub="on CoderHelm" />
          <Stat label="Last seen" value={<Time iso={m.last_seen} />} sub="heartbeat every 30 s" />
        </div>
      </section>

      <RunChoices settings={me.settings} verb={m.os === "macos" ? "Mac" : "machine"} saving={savingChoice} onSave={(p, w) => void saveChoice(p, w)} />

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
          {noRepos && <PickRepos me={me} machine={m} onChanged={onChanged} onEvery={() => setEvery(true)} />}
          {!noRepos && !hasRun && <ReadyCard me={me} machineName={m.machine_name} onChanged={onChanged} />}
          {hasRun && (
          <section aria-labelledby="now-h" className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" data-testid="machine-now">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line px-4 py-2.5">
              <h2 id="now-h" className="text-sm font-semibold text-fg">Now</h2>
              <span className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
                <span className="max-sm:hidden"><SlotsHelp /></span>
                <SlotsSelect me={me} onChanged={onChanged} />
              </span>
              <span className="w-full sm:hidden"><SlotsHelp /></span>
            </div>
            {nowRun ? (
              <Link href={runHref(nowRun.run_id)} className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 hover:bg-hover">
                <LiveDot className="mt-2" />
                <span className="min-w-0 flex-1 basis-48">
                  <span className="block text-sm font-medium text-fg">{nowRun.title}</span>
                  <span className="mt-0.5 block text-xs text-fg-muted">
                    {nowRun.ticket_key}
                    {nowRun.task_title ? ` · ${nowRun.task_title}` : ""}
                    {nowRun.minutes ? ` · ${nowRun.minutes} min` : ""}
                  </span>
                  {nowTeam && <span className="mt-0.5 block text-xs text-fg-secondary" data-testid="now-team-work">{nowTeam}</span>}
                </span>
                {nowRun.of ? (
                  <span className="flex shrink-0 items-center gap-2 text-sm tabular-nums text-fg-secondary max-sm:pl-5">
                    <Segments done={(nowRun.task ?? 1) - 1} of={nowRun.of} />
                    {nowRun.task} of {nowRun.of}
                  </span>
                ) : null}
              </Link>
            ) : runningRefs.length ? (
              <ul>
                {runningRefs.map((r) => (
                  <li key={r.run_id}>
                    <Link href={runHref(r.run_id)} className="flex items-center gap-3 px-4 py-3 text-sm text-fg hover:bg-hover">
                      <LiveDot />
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        {r.ticket_key}
                        {r.team && <span className="block text-xs text-fg-secondary" data-testid="now-team-work">{r.team}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-4 text-sm text-fg-muted">Nothing running. The next ticket given to CoderHelm for you starts here.</p>
            )}
            {waitingLine.length > 0 && (
              <>
                <p className="border-t border-line px-4 py-2 text-xs text-fg-muted">Queued here</p>
                <ol className="divide-y divide-line border-t border-line">
                  {waitingLine.map((q, i) => (
                    <li key={q.run_id}>
                      <Link href={runHref(q.run_id)} className="flex min-w-0 items-center gap-4 px-4 py-3 text-sm hover:bg-hover">
                        <span className="w-4 text-xs tabular-nums text-fg-muted">{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate text-fg">
                          {q.ticket_key} {q.title}
                        </span>
                        <span className="text-xs text-fg-muted">{i === 0 ? "next" : "then"}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
                <div className="border-t border-line px-4 py-3">
                  <button type="button" onClick={() => void sendQueue()} className={buttonClass("ghost", "sm")} data-testid="queue-to-cloud">
                    Send the queue to cloud
                  </button>
                </div>
              </>
            )}
          </section>
          )}

          {me.recent && me.recent.length > 0 && (
            <section aria-labelledby="recent-h" className="min-w-0">
              <h2 id="recent-h" className="flex items-baseline gap-2 text-section-title text-fg">
                Recent runs here <span className="font-normal text-fg-muted">{me.recent.length}</span>
              </h2>
              <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
                {me.recent.map((r) => (
                  <li key={r.run_id}>
                    <Link href={runHref(r.run_id)} className="flex min-w-0 flex-col gap-1.5 px-4 py-3 hover:bg-hover sm:flex-row sm:items-center sm:gap-4">
                      <span className="flex min-w-0 flex-1 items-baseline gap-3">
                        <span className="shrink-0 text-xs text-fg-muted sm:w-20">{r.ticket_key}</span>
                        <span className="min-w-0 truncate text-sm font-medium text-fg">{r.title}</span>
                      </span>
                      <span className="flex items-center justify-between gap-3 sm:justify-end">
                        <Outcome o={r.outcome} />
                        <Time iso={r.at} className="text-xs text-fg-muted sm:w-20 sm:text-right" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <div className="min-w-0 space-y-6 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {!noRepos && (
          <section aria-labelledby="repos-h" className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" data-testid="machine-repos">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 id="repos-h" className="text-sm font-semibold text-fg">Repos</h2>
              <Link href={`/machine/settings?id=${encodeURIComponent(m.device_id)}#repos`} className={linkButton}>Change</Link>
            </div>
            {m.repos.length ? (
              <ul className="divide-y divide-line">
                {m.repos.map((r) => (
                  <li key={r.repo} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0 font-mono text-sm text-fg [overflow-wrap:anywhere]">{r.repo}</span>
                    <span className={`shrink-0 text-xs ${r.ready ? "text-good" : r.code === "toolchain_missing" ? "text-warn" : "text-fg-muted"}`}>
                      {r.ready ? "Ready" : r.code === "toolchain_missing" ? `Needs ${r.tool ?? "a tool"}` : r.code ? "Not ready" : "Copying"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : me.settings.repos.length ? (
              <ul className="divide-y divide-line">
                {me.settings.repos.map((r) => (
                  <li key={r} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="min-w-0 font-mono text-sm text-fg [overflow-wrap:anywhere]">{r}</span>
                    <span className="shrink-0 text-xs text-fg-muted">Checking</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-4 text-sm text-fg-secondary">Every repo you can read.</p>
            )}
            <FoundSuggestions me={me} machine={m} onChanged={onChanged} />
          </section>
          )}

          <MachineNotes machine={m} />

          {others.length > 0 && (
          <section aria-labelledby="others-h" className={cardClass}>
            <h2 id="others-h" className="text-sm font-semibold text-fg">Other machines</h2>
            <ul className="mt-3 space-y-3">
              {others.map((o) => (
                <li key={o.device_id}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-line-strong px-2 py-0.5 text-sm text-fg">
                      <Ico><LaptopIcon /></Ico>
                      <span className="min-w-0 truncate">{o.machine_name}</span>
                    </span>
                    <MachinePill state={o.state === "ready" ? "online" : o.state} />
                  </div>
                  <p className="mt-1 text-xs text-fg-muted">seen <Time iso={o.last_seen} /></p>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-fg-muted">New tickets go to the one you used last.</p>
            <button type="button" onClick={onAdd} className={`${buttonClass("secondary", "sm")} mt-3`} data-testid="add-machine">
              Add a machine
            </button>
          </section>
          )}

          <WhatRunsCanDo me={me} machine={m} onChanged={onChanged} />

          <WhenOff me={me} machine={m} onChanged={onChanged} />
        </div>
        {/* Nothing has run yet: the commands sit under the next step on a wide screen, and after the side cards on a phone. */}
        {!hasRun && (
          <div className="min-w-0 lg:col-start-1 lg:row-start-2">
            <OnYourMachine connected />
          </div>
        )}
      </div>
      {hasRun && <OnYourMachine connected />}
    </div>
  );
}

/**
 * What happens to a ticket while this machine is asleep or off: the person's
 * own choice for this machine (`machine_offline`), one click to change, saved
 * through the same settings as the machine's settings page.
 */
function WhenOff({ me, machine: m, onChanged }: { me: Me; machine: Machine; onChanged: () => void }) {
  const { toast } = useToast();
  const minutes = me.team.fallback_minutes ?? 10;
  const saved: Fallback = me.settings.machine_offline?.[m.device_id] ?? "wait_then_cloud";
  const [value, setValue] = useState<Fallback>(saved);
  const [busy, setBusy] = useState(false);
  useEffect(() => setValue(saved), [saved]);
  const options: { value: Fallback; label: string; help?: string }[] = [
    { value: "wait_then_cloud", label: `CoderHelm's cloud after ${minutes} minutes`, help: "The default. Good for a laptop that naps." },
    { value: "cloud_now", label: "CoderHelm's cloud right away", help: "Never waits for this machine." },
    { value: "wait", label: `Wait for the ${shortMachine(m.machine_name)}`, help: "Nothing runs until it's back, up to your team's longest wait." },
  ];
  const pick = async (v: Fallback) => {
    if (v === value || busy) return;
    const before = value;
    setValue(v);
    setBusy(true);
    try {
      await localApi.saveSettings({ ...me.settings, machine_offline: { ...(me.settings.machine_offline ?? {}), [m.device_id]: v } });
      toast("When your laptop is off saved", "success");
      onChanged();
    } catch {
      setValue(before);
      toast("Couldn't save that. Try again in a moment.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <section aria-labelledby="off-h" className={cardClass} data-testid="machine-when-off">
      <h2 id="off-h" className="text-sm font-semibold text-fg">When your laptop is off</h2>
      <p className="mt-1 text-xs text-fg-muted">If it&rsquo;s asleep or off when a ticket is ready, you choose what happens.</p>
      <div role="radiogroup" aria-labelledby="off-h" className="mt-3 space-y-1">
        {options.map((o) => (
          <label key={o.value} className="-mx-2 flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-hover">
            <input type="radio" name="when-off" checked={value === o.value} disabled={busy} onChange={() => void pick(o.value)} className="mt-1 h-4 w-4 shrink-0 accent-accent-solid" />
            <span className="min-w-0">
              <span className="block text-sm text-fg">{o.label}</span>
              {o.help && <span className="block text-xs text-fg-muted">{o.help}</span>}
            </span>
          </label>
        ))}
      </div>
      <Link href={`/machine/settings?id=${encodeURIComponent(m.device_id)}`} className={`${linkButton} mt-3 inline-block`}>
        All settings
      </Link>
    </section>
  );
}

/** The machine's own problem, with the one line that fixes it. */
function FixState({ machine: m, fallback }: { machine: Machine; fallback?: number }) {
  if (m.state === "offline") {
    return (
      <Callout variant="neutral" title={`${m.machine_name} is offline`} testId="machine-fix">
        <p className="text-fg-secondary">
          Last seen <Time iso={m.last_seen} />. {fallback ? `Tickets run in CoderHelm's cloud after ${fallback} minutes.` : "Tickets wait for it."}
        </p>
        <div className="pt-2">
          <p className="mb-1.5 text-xs text-fg-muted">Start it again on the {shortMachine(m.machine_name)}</p>
          <CopyLine command="coderhelm resume" />
        </div>
      </Callout>
    );
  }
  const code = m.readiness[0];
  if (m.state !== "not_ready" || !code) return null;
  const fix = readinessFix(code);
  return (
    <Callout variant="warning" title={`${m.machine_name} can't take tickets`} testId="machine-fix">
      <p className="text-fg-secondary">{readinessLine(code)} Tickets run in CoderHelm&rsquo;s cloud until it&rsquo;s fixed.</p>
      {fix ? (
        <div className="pt-2">
          <p className="mb-1.5 text-xs text-fg-muted">The fix, in one line</p>
          <CopyLine command={fix} />
        </div>
      ) : code === "no_github_link" ? (
        <div className="pt-2">
          <a href={githubLinkHref(apiBase())} className={buttonClass("secondary", "sm")}>Link GitHub</a>
        </div>
      ) : null}
    </Callout>
  );
}

function Outcome({ o }: { o: RecentRun["outcome"] }) {
  switch (o) {
    case "pr_open":
      return <span className="inline-flex items-center gap-1 rounded-full border border-done-line bg-done-soft px-2 py-0.5 text-xs font-medium text-done"><Ico size="h-3 w-3"><PullRequestIcon /></Ico>PR open</span>;
    case "merged":
      return <span className="inline-flex items-center gap-1 rounded-full border border-done-line bg-done-soft px-2 py-0.5 text-xs font-medium text-done"><Ico size="h-3 w-3"><MergeIcon /></Ico>Merged</span>;
    case "moved":
      return <span className="inline-flex items-center gap-1 rounded-full border border-line-strong px-2 py-0.5 text-xs font-medium text-fg-secondary"><Ico size="h-3 w-3"><CloudIcon /></Ico>Moved to cloud</span>;
    case "closed":
      return <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs font-medium text-fg-muted"><Ico size="h-3 w-3"><XIcon /></Ico>Closed</span>;
    default:
      return <Pill tone="danger" label="Failed" icon="x" />;
  }
}

/** What the runner noticed about this machine that can stop an unattended run: the ones that can stop it first, then the ones worth knowing. Shown only when there is something. */
function MachineNotes({ machine }: { machine: Machine }) {
  const notes = [...(machine.notes ?? [])].filter((n) => n.line).sort((a, b) => Number(!!b.warn) - Number(!!a.warn));
  if (!notes.length) return null;
  const word = machine.os === "macos" ? "this Mac" : "this machine";
  return (
    <section aria-labelledby="notes-h" className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" data-testid="machine-notes">
      <div className="border-b border-line px-4 py-3">
        <h2 id="notes-h" className="text-sm font-semibold text-fg">About {word}</h2>
        <p className="mt-0.5 text-xs text-fg-muted">What can stop a run while you&rsquo;re away.</p>
      </div>
      <ul className="divide-y divide-line">
        {notes.map((n) => (
          <li key={n.kind} className="flex min-w-0 gap-3 px-4 py-3" data-testid={`machine-note-${n.kind}`}>
            <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.warn ? "bg-warn" : "bg-line-strong"}`} />
            <span className="min-w-0">
              <span className="block text-sm text-fg [overflow-wrap:anywhere]">
                {n.warn && <span className="sr-only">Needs a look: </span>}
                {n.line}
              </span>
              {n.fix && <span className="mt-0.5 block text-xs text-fg-muted [overflow-wrap:anywhere]">{n.fix}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
