"use client";

// Your machine: run your tickets in your own Claude Code, on your laptop.
// Before a machine connects it is the install hero, whose status line flips
// from waiting to connected by itself; after, the same page is the machine's
// control centre, one readable column in the order a person asks: is it
// working and what runs here (problems, the machine, the choices, what runs
// now), what needs me (asks from runs), what will it run (the repos and what
// runs can do in each), then what the runner noticed, other machines and the
// commands. A phone can't run the install, so it offers to email the link to
// the computer.

import { Choice, RunChoices } from "@/components/local/run-choices";
import { useKept } from "@/lib/kept";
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
import { Page, PageHeader, SectionHeading, cardClass } from "@/components/page";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { useToast } from "@/components/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { buttonClass, linkButton } from "@/components/ui";
import { usePhone } from "@/hooks/use-phone";
import { PhonePush } from "@/components/local/phone-push";
import { MachineAsks, WhatRunsCanDo } from "@/components/local/run-asks";
import { api } from "@/lib/api";
import { can } from "@/lib/capabilities";
import { githubLinkHref } from "@/lib/foryou";
import { oneOrg, repoName } from "@/lib/repo-names";
import { apiBase } from "@/lib/runtime-config";
import { authWord, localApi, mainMachine, osWord, readinessFix, readinessLine, shortMachine, teamFallback, type Fallback, type Machine, type Me, type RecentRun } from "@/lib/local-runs";
import { byRepo, OWN_MCP_DEFAULT, serverKey, shownName, wentOff, whereWord } from "@/lib/own-mcp";
import { meanwhile, personStatus, type MachineStatus } from "@/lib/machine-status";
import { MachineStatusCard } from "@/components/local/machine-status";
import { machineChanged } from "@/hooks/use-machine-status";

const POLL_MS = 3000;

export default function MachinePage() {
  const phone = usePhone();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [me, setMe] = useKept<Me | null>("machine", null);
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
      // The menu's dot says the same as this page.
      machineChanged(m);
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
      actions={me && mainMachine(me) && !justConnected && !adding && pausable(me) ? <PauseButton me={me} onDone={load} /> : undefined}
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

/** Pause or Resume makes sense only while there is something to pause, or a pause to undo: not while runs here are off or the machine is offline. */
function pausable(me: Me): boolean {
  const st = personStatus(me, mainMachine(me))?.state;
  return st !== "off" && st !== "offline";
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
  // One answer, at the top and on the machine's pill: the server's verdict.
  const status = personStatus(me, m)!;
  const stateWord = status.state;
  // Where tickets go while this machine doesn't take them: the status's line and the empty "Now" say the same.
  const whileOff = meanwhile(status, me.settings.machine_offline?.[m.device_id], me.team.fallback_minutes);
  const bits = [m.os !== "other" && osWord(m.os), `CoderHelm ${m.runner_version}`, m.claude_version && `Claude Code ${m.claude_version}`, m.auth !== "unknown" && authWord(m.auth)].filter(Boolean);
  const repoProblems = m.repos.filter((r) => !r.ready && r.code);
  const org = m.repos.length > 1 ? oneOrg(m.repos.map((r) => r.repo)) : null;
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

  const noRuns = !me.stats || me.stats.runs_30d === 0;
  const verb = m.os === "macos" ? "Mac" : "machine";
  const off = wentOff(m.own_mcp, me.settings.mcp_were_on?.[m.device_id], me.settings.mcp?.[m.device_id] ?? [], OWN_MCP_DEFAULT, byRepo(m));

  return (
    <div className="mt-6 min-w-0 max-w-4xl" data-testid="control-centre">
      {/* Is it working: what stops it first, then the machine itself. */}
      <div className="space-y-6">
        <MachineStatusCard status={status} action={<StatusAction status={status} me={me} />} meanwhile={whileOff} />
        {repoProblems.map((r) => (
          <Callout key={r.repo} variant="warning" title={readinessLine(r.code, repoName(r.repo, org), r.tool).replace(/\.$/, "")} testId="repo-fix">
            <p className="text-fg-secondary">Other repos still run here. {repoName(r.repo, org)} runs in CoderHelm&rsquo;s cloud until it&rsquo;s fixed.</p>
            {readinessFix(r.code, r.tool) && (
              <div className="pt-2">
                <p className="mb-1.5 text-xs text-fg-muted">The fix, in one line</p>
                <CopyLine command={readinessFix(r.code, r.tool)!} />
              </div>
            )}
          </Callout>
        ))}

        {off.length > 0 && (
          <Callout variant="warning" title={off.length === 1 ? "1 MCP server that was on is off now" : `${off.length} MCP servers that were on are off now`} testId="servers-went-off">
            <ul className="space-y-1 text-fg-secondary">
              {off.map((x) => (
                <li key={serverKey(x)}>
                  <span className="font-medium text-fg">{shownName(x)}</span> ({whereWord(x)}): {x.why}.
                </li>
              ))}
            </ul>
            <p className="pt-2">
              <Link href={`/machine/settings?id=${encodeURIComponent(m.device_id)}#own-mcp`} className={linkButton}>
                Turn {off.length === 1 ? "it" : "them"} on in this {verb}&rsquo;s settings
              </Link>
            </p>
          </Callout>
        )}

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
              <p className="mt-0.5 text-sm text-fg-muted">{bits.join(" · ")}</p>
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
          {noRuns ? (
            // Nothing run yet: one line that says when the numbers come, not three tiles of "None yet".
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-t border-line px-4 py-3 sm:px-5" data-testid="machine-stats-empty">
              <p className="text-sm text-fg-secondary">No runs here yet. Runs, merges and first-time checks show after its first ticket.</p>
              <p className="text-xs text-fg-muted">
                Last seen <Time iso={m.last_seen} />
              </p>
            </div>
          ) : (
            <div className="grid border-t border-line sm:grid-cols-3 sm:divide-x sm:divide-line max-sm:divide-y max-sm:divide-line">
              <Stat label="Runs, 30 days" value={me.stats!.runs_30d} sub={`${me.stats!.merged_30d} merged`} />
              <Stat label="Checked first time" value={`${me.stats!.first_try} of ${me.stats!.runs_30d}`} sub="on CoderHelm" />
              <Stat label="Last seen" value={<Time iso={m.last_seen} />} sub="heartbeat every 30 s" />
            </div>
          )}
        </section>

        {/* What runs here: the choices, each read and changed in place, in view without scrolling. */}
        <RunChoices
          settings={me.settings}
          verb={verb}
          saving={savingChoice}
          onSave={(p, w) => void saveChoice(p, w)}
          extra={<WhenOff me={me} machine={m} saving={savingChoice} onSave={(p, w) => void saveChoice(p, w)} />}
        />

        {/* What it does now, or the one next step. */}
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
              <p className="px-4 py-4 text-sm text-fg-muted" data-testid="machine-now-empty">{whileOff ? `Nothing running. ${whileOff}` : "Nothing running. The next ticket given to CoderHelm for you starts here."}</p>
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
      </div>

      {/* What needs you: asks from runs here. */}
      <div className="mt-10 empty:hidden">
        <MachineAsks machine={m} onChanged={onChanged} />
      </div>

      {me.recent && me.recent.length > 0 && (
        <section aria-labelledby="recent-h" className="mt-10 min-w-0">
          <SectionHeading id="recent-h" count={me.recent.length}>Recent runs here</SectionHeading>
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

      {/* What it will run: the repos, and what runs can do in each. */}
      {!noRepos && (
        <div className="mt-10">
          <WhatRunsCanDo me={me} machine={m} onChanged={onChanged} extra={<FoundSuggestions me={me} machine={m} onChanged={onChanged} />} />
        </div>
      )}

      {/* What the runner noticed here, other machines and the commands. */}
      {(m.notes?.some((n) => n.line) || others.length > 0) && (
        <div className={`mt-10 grid min-w-0 items-start gap-6 ${m.notes?.some((n) => n.line) && others.length > 0 ? "lg:grid-cols-2" : ""}`}>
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
        </div>
      )}

      <div className="mt-6">
        <OnYourMachine connected />
      </div>
    </div>
  );
}

/**
 * What happens to a ticket while this machine is asleep or off: the person's
 * own choice for this machine (`machine_offline`), a row of the choices card,
 * saved through the same settings as the machine's settings page.
 */
function WhenOff({ me, machine: m, saving, onSave }: { me: Me; machine: Machine; saving: boolean; onSave: (patch: Partial<Me["settings"]>, what: string) => void }) {
  const minutes = me.team.fallback_minutes ?? 10;
  const value: Fallback = me.settings.machine_offline?.[m.device_id] ?? teamFallback(me.team.fallback_minutes);
  const word = m.os === "macos" ? "Mac" : "machine";
  const options: { value: Fallback; label: string; help: string }[] = [
    { value: "wait", label: `Wait for the ${shortMachine(m.machine_name)}`, help: `The default: work waits for this ${word} while it is asleep, off, busy or not ready, up to your team's longest wait. The run page says why it waits, with Run in the cloud now and Pick another machine.` },
    { value: "wait_then_cloud", label: `Cloud after ${minutes || 10} minutes`, help: `It waits ${minutes || 10} minutes, then runs in CoderHelm's cloud.` },
    { value: "cloud_now", label: "Cloud right away", help: `It runs in CoderHelm's cloud at once, never waiting for this ${word}.` },
  ];
  return (
    <Choice
      label={`When this ${word} is asleep, off, busy or not ready`}
      help={options.find((o) => o.value === value)?.help ?? ""}
      value={value}
      options={options.map(({ value: v, label }) => ({ value: v, label }))}
      onChange={(v) => onSave({ machine_offline: { ...(me.settings.machine_offline ?? {}), [m.device_id]: v } }, `When this ${word} is off`)}
      disabled={saving}
      testId="machine-when-off"
    />
  );
}

/** The button that does the status's fix from here, when there is one (Resume, Link GitHub). */
function StatusAction({ status, me }: { status: MachineStatus; me: Me }) {
  // Resume stays the header's one button.
  if (status.state === "not_ready" && !me.github_linked) return <a href={githubLinkHref(apiBase())} className={buttonClass("secondary", "sm")}>Link GitHub</a>;
  return null;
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

/** What the runner noticed about this machine: what can stop a run while you're away under its own heading, then what's only worth knowing. Shown only when there is something. The words are the server's, so an older runner reads the same. */
function MachineNotes({ machine }: { machine: Machine }) {
  const notes = (machine.notes ?? []).filter((n) => n.line);
  if (!notes.length) return null;
  const stop = notes.filter((n) => n.warn);
  const know = notes.filter((n) => !n.warn);
  const word = machine.os === "macos" ? "this Mac" : "this machine";
  const row = (n: (typeof notes)[number]) => (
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
  );
  return (
    <section aria-labelledby="notes-h" className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface" data-testid="machine-notes">
      <div className="border-b border-line px-4 py-3">
        <h2 id="notes-h" className="text-sm font-semibold text-fg">About {word}</h2>
      </div>
      {stop.length > 0 && (
        <div data-testid="machine-notes-stop">
          <p className="px-4 pt-3 text-xs font-medium text-fg-muted">What can stop a run while you&rsquo;re away</p>
          <ul className="divide-y divide-line">{stop.map(row)}</ul>
        </div>
      )}
      {know.length > 0 && (
        <div data-testid="machine-notes-know" className={stop.length ? "border-t border-line" : undefined}>
          {stop.length > 0 && <p className="px-4 pt-3 text-xs font-medium text-fg-muted">Good to know</p>}
          <ul className="divide-y divide-line">{know.map(row)}</ul>
        </div>
      )}
    </section>
  );
}
