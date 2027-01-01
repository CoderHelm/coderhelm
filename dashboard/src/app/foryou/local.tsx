"use client";

// For you, with local runs on: after what needs you, what runs on your
// machine now (progress inline, nothing to do), then your runs elsewhere
// (the cloud, or waiting for a machine that is off). A run parked on a
// question stays here as "Waiting on you". Someone who hasn't set
// a machine up sees one banner offering it, until they dismiss it.

import { runHref } from "@/lib/links";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LaptopIcon, XIcon } from "@/components/icons";
import { Ico, Pill, Segments, WhereChip } from "@/components/local/parts";
import { SectionHeading } from "@/components/page";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { localApi, mainMachine, shortMachine, type LocalForYou, type LocalForYouRun, type Me } from "@/lib/local-runs";

const DISMISS = "ch.local.banner.dismissed";

export function useLocalForYou() {
  const [me, setMe] = useState<Me | null>(null);
  const [runs, setRuns] = useState<LocalForYou | null>(null);
  const load = useCallback(() => {
    localApi.me().then(setMe).catch(() => {});
    localApi.forYou().then(setRuns).catch(() => {});
  }, []);
  useEffect(load, [load]);
  return { me, runs, reload: load };
}

/** The banner that offers setting a machine up. */
export function LocalBanner({ me }: { me: Me | null }) {
  const [gone, setGone] = useState(true);
  useEffect(() => setGone(typeof window !== "undefined" && window.localStorage.getItem(DISMISS) === "1"), []);
  if (!me || !me.team.policy_on || mainMachine(me) || gone) return null;
  return (
    <section aria-label="Run your tickets on your own Claude" className="flex min-w-0 flex-wrap items-center gap-4 rounded-lg border border-accent-line bg-accent-soft px-4 py-3" data-testid="fy-local-banner">
      <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-accent-line bg-surface text-accent [&>svg]:h-4 [&>svg]:w-4">
        <LaptopIcon />
      </span>
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm font-medium text-fg-strong">Run your tickets on your own Claude</p>
        <p className="text-sm text-fg-secondary">Set up in 2 minutes. CoderHelm still plans, checks and opens the PR.</p>
      </div>
      <Link href="/machine" className={buttonClass("primary", "sm")} data-testid="fy-local-setup">Set up</Link>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => {
          window.localStorage.setItem(DISMISS, "1");
          setGone(true);
        }}
        className={`${buttonClass("ghost", "sm")} w-8 px-0`}
      >
        <Ico><XIcon /></Ico>
      </button>
    </section>
  );
}

/** "Running on your MacBook" and "Elsewhere", with progress inline. */
export function LocalRunsBlock({ me, runs, onChanged }: { me: Me | null; runs: LocalForYou | null; onChanged: () => void }) {
  const m = me ? mainMachine(me) : null;
  if (!me || !m || !runs) return null;
  const name = shortMachine(m.machine_name);
  const waiting = runs.waiting ?? [];
  return (
    <div className="flex flex-col gap-8" data-testid="fy-local">
      {waiting.length > 0 && (
        <section aria-labelledby="fy-local-waiting">
          <SectionHeading id="fy-local-waiting" count={waiting.length}>Waiting on you</SectionHeading>
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {waiting.map((r) => (
              <li key={r.run_id} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-hover" data-testid="fy-local-waiting-row">
                <Link href={runHref(r.run_id)} className={`min-w-0 flex-1 basis-60 rounded text-sm font-medium text-fg ${focusRing}`}>
                  {r.title || r.ticket_key}
                </Link>
                <span className="text-xs text-fg-muted">{r.line} · {r.ticket_key}</span>
                <Link href={`/foryou/answer?run=${encodeURIComponent(r.run_id)}`} className={buttonClass("primary", "sm")}>
                  Answer
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {runs.running.length > 0 && (
        <section aria-labelledby="fy-local-running">
          <SectionHeading id="fy-local-running" count={runs.running.length}><span className="min-w-0 break-words">Running on your {name}</span></SectionHeading>
          <p className="mt-1 text-xs text-fg-muted">
            {runs.running.some((r) => r.awaiting_start) ? "Something here waits for your choice." : "Nothing to do here. It asks above when it needs you."}
          </p>
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {runs.running.map((r) => (
              <Row key={r.run_id} r={r} onChanged={onChanged} />
            ))}
          </ul>
        </section>
      )}
      {runs.elsewhere.length > 0 && (
        <section aria-labelledby="fy-local-else">
          <SectionHeading id="fy-local-else" count={runs.elsewhere.length}>Elsewhere</SectionHeading>
          <ul className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {runs.elsewhere.map((r) => (
              <Row key={r.run_id} r={r} elsewhere onChanged={onChanged} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Row({ r, elsewhere = false, onChanged }: { r: LocalForYouRun; elsewhere?: boolean; onChanged?: () => void }) {
  const { toast } = useToast();
  const toCloud = () =>
    localApi.where(r.run_id, "cloud").then(() => {
      toast(`${r.ticket_key} runs in CoderHelm's cloud now`, "success");
      onChanged?.();
    }).catch(() => toast("Couldn't move it. Try again in a moment.", "error"));
  const waitingMin = r.fallback_at ? Math.max(0, Math.round((Date.parse(r.fallback_at) - Date.now()) / 60000)) : null;
  return (
    <li className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 hover:bg-hover" data-testid="fy-local-row">
      <Link href={runHref(r.run_id)} className={`min-w-0 flex-1 basis-60 rounded text-sm font-medium text-fg ${focusRing}`}>
        {r.title}
      </Link>
      {r.awaiting_start && r.work_sent ? (
        <>
          <span className="text-xs text-fg-muted">Your machine can&apos;t go on from the work it sent. Open the run to choose.</span>
          <button type="button" className={buttonClass("primary", "sm")} data-testid="fy-local-cloud" aria-label={`Run it in the cloud: ${r.ticket_key}`} onClick={toCloud}>
            Run it in the cloud
          </button>
        </>
      ) : r.awaiting_start ? (
        <>
          <span className="text-xs text-fg-muted">Waits for your yes · or run <code className="font-mono">coderhelm start {r.ticket_key}</code></span>
          <button
            type="button"
            className={buttonClass("primary", "sm")}
            data-testid="fy-local-start"
            onClick={() =>
              localApi.start(r.run_id).then(() => {
                toast(`Starting ${r.ticket_key} on your machine`, "success");
                onChanged?.();
              }).catch(() => toast("Couldn't start it. It may have moved already.", "error"))
            }
          >
            Start
          </button>
        </>
      ) : elsewhere && waitingMin !== null && r.machine_name ? (
        <>
          <Pill tone="muted" label="Offline" icon="offline" />
          <span className="text-xs text-fg-muted">{r.machine_name} is offline · cloud in {waitingMin} min</span>
          <button
            type="button"
            className={buttonClass("secondary", "sm")}
            aria-label={`Run in cloud now: ${r.ticket_key}`}
            onClick={toCloud}
          >
            Run in cloud now
          </button>
        </>
      ) : (
        <span className="flex flex-wrap items-center gap-3 text-xs text-fg-muted">
          {elsewhere && <WhereChip place={r.executor} label={r.executor === "cloud" ? "Cloud" : r.machine_name ?? "A machine"} />}
          <Segments done={Math.max(0, r.task - 1)} of={r.of} />
          <span className="tabular-nums text-fg-secondary">{r.task} of {r.of}</span>
          {!elsewhere && <span>{r.line}</span>}
          <span>{r.ticket_key}</span>
        </span>
      )}
    </li>
  );
}
