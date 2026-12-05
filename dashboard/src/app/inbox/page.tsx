"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Page, PageHeader } from "@/components/page";
import { EmptyState } from "@/components/empty-state";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { Time } from "@/components/list";
import { CheckIcon, InboxIcon } from "@/components/icons";
import { buttonClass, focusRing, linkButton } from "@/components/ui";
import { useToast } from "@/components/toast";
import { loadInbox, readSnoozed, rememberInboxCount, SNOOZE_HOURS, writeSnoozed, type InboxKind, type InboxResult, type InboxRow } from "@/lib/inbox";
import { FixSheet } from "./fix-sheet";

// The phone's home: every decision waiting on this person, one row each,
// what blocks work first (lib/inbox.ts). Each row names the ask and opens the
// exact item. A swipe to the left snoozes a row; the Snooze button on every
// row does the same, so nothing needs the gesture.

const KIND_LABEL: Record<InboxKind, string> = {
  question: "Question",
  approval: "Approval",
  plan: "Plan",
  handoff: "Handed to you",
  pr: "Pull request",
  security: "Security",
};

const KIND_TONE: Record<InboxKind, string> = {
  question: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  approval: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  plan: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  handoff: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  pr: "border-violet-400/40 bg-violet-400/10 text-violet-200",
  security: "border-red-400/40 bg-red-400/10 text-red-200",
};

/** How far a finger moves left before a release snoozes the row. */
const SWIPE_PX = 96;

export default function InboxPage() {
  const [data, setData] = useState<InboxResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [readAt, setReadAt] = useState<string | null>(null);
  const [snoozed, setSnoozed] = useState<Record<string, number>>({});
  const [showSnoozed, setShowSnoozed] = useState(false);
  const [fixing, setFixing] = useState<Set<string>>(new Set());
  const [fixRow, setFixRow] = useState<InboxRow | null>(null);
  const { toast } = useToast();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await loadInbox();
      setData(r);
      setReadAt(new Date().toISOString());
      setSnoozed(readSnoozed());
      if (r.sources.some((s) => s.read === "ok")) rememberInboxCount(r.rows.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const snooze = (row: InboxRow) => {
    const next = { ...readSnoozed(), [row.key]: Date.now() + SNOOZE_HOURS * 3_600_000 };
    writeSnoozed(next);
    setSnoozed(next);
    toast(`Snoozed for ${SNOOZE_HOURS} hours. It comes back by itself.`);
  };
  const unsnooze = (row: InboxRow) => {
    const next = { ...readSnoozed() };
    delete next[row.key];
    writeSnoozed(next);
    setSnoozed(next);
  };

  const sources = data?.sources ?? [];
  const anyRead = sources.some((s) => s.read === "ok");
  const failed = sources.filter((s) => s.read === "failed");
  const allOld = sources.length > 0 && sources.every((s) => s.read === "old");
  const rows = data?.rows ?? [];
  const active = rows.filter((r) => !snoozed[r.key]);
  const asleep = rows.filter((r) => snoozed[r.key]);

  return (
    <Page narrow testId="inbox">
      <PageHeader
        title="Inbox"
        lead="Decisions only you can make, what blocks work first."
        actions={
          <button type="button" onClick={() => void load()} disabled={loading} className={buttonClass("secondary", "sm")} data-testid="inbox-refresh">
            {loading && data ? "Refreshing…" : "Refresh"}
          </button>
        }
      />

      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-400" data-testid="inbox-status">
        {data?.working != null && (
          <span>
            {data.working === 0 ? "CoderHelm has nothing running." : data.working === 1 ? "CoderHelm is working on 1 run." : `CoderHelm is working on ${data.working} runs.`}{" "}
            <Link href="/" className={linkButton}>
              See runs
            </Link>
          </span>
        )}
        {readAt && !loading && (
          <span>
            Updated <Time iso={readAt} />
          </span>
        )}
      </p>

      <div className="mt-4" aria-busy={loading}>
        {loading && !data ? (
          <div role="status" aria-label="Loading what needs you" data-testid="inbox-loading" className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="rounded-lg border border-zinc-800 bg-zinc-900/50 p-4">
                <Skeleton className="mb-2 h-4 w-24" />
                <Skeleton className="mb-2 h-5 w-full" />
                <Skeleton className="h-4 w-40" />
              </div>
            ))}
          </div>
        ) : error || (data && !anyRead && failed.length > 0) ? (
          <Problem title="Couldn't read what needs you" onRetry={() => void load()} details={error ?? failed.map((f) => f.name).join(", ")} testId="inbox-error">
            Nothing was changed. Check your connection and try again.
          </Problem>
        ) : allOld ? (
          <EmptyState
            icon={<InboxIcon />}
            title="This install can't list what needs you yet"
            testId="inbox-old"
            action={
              <>
                <Link href="/" className={buttonClass("secondary")}>
                  Runs
                </Link>
                <Link href="/plans" className={buttonClass("secondary")}>
                  Plans
                </Link>
              </>
            }
          >
            Update CoderHelm to see questions, approvals and pull requests in one place. Until then, runs waiting on you are under Runs.
          </EmptyState>
        ) : (
          <>
            {failed.length > 0 && (
              <Problem tone="warning" title={`Couldn't read ${failed.map((f) => f.name.toLowerCase()).join(" and ")}`} onRetry={() => void load()} testId="inbox-partial">
                What else needs you is below; this list may be missing some.
              </Problem>
            )}
            {active.length === 0 ? (
              <EmptyState icon={<CheckIcon />} title="Nothing needs you" testId="inbox-empty">
                When CoderHelm asks a question, a plan waits for your approval or a pull request is your turn, it shows here.
              </EmptyState>
            ) : (
              <ul className="mt-2 space-y-2" aria-label="Waiting on you" data-testid="inbox-rows">
                {active.map((row) => (
                  <InboxItem key={row.key} row={row} fixing={fixing.has(row.key)} onSnooze={() => snooze(row)} onFix={() => setFixRow(row)} />
                ))}
              </ul>
            )}
            {sources.some((s) => s.read === "old" && s.name === "Pull requests") && anyRead && (
              <p className="mt-3 text-sm text-zinc-400" data-testid="inbox-old-prs">
                Pull requests waiting on your review show here once this install is updated.
              </p>
            )}
            {asleep.length > 0 && (
              <div className="mt-4">
                <button type="button" onClick={() => setShowSnoozed((v) => !v)} aria-expanded={showSnoozed} className={buttonClass("ghost", "sm")} data-testid="inbox-snoozed-toggle">
                  {showSnoozed ? "Hide snoozed" : `Snoozed (${asleep.length})`}
                </button>
                {showSnoozed && (
                  <ul className="mt-2 space-y-2" aria-label="Snoozed">
                    {asleep.map((row) => (
                      <InboxItem key={row.key} row={row} snoozed fixing={fixing.has(row.key)} onSnooze={() => unsnooze(row)} onFix={() => setFixRow(row)} />
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {fixRow?.fix && (
        <FixSheet
          open={!!fixRow}
          onOpenChange={(o) => !o && setFixRow(null)}
          runId={fixRow.fix.runId}
          checks={fixRow.fix.checks}
          where={fixRow.where}
          onStarted={() => setFixing((s) => new Set(s).add(fixRow.key))}
        />
      )}
    </Page>
  );
}

/** The button that does the row's ask: answer, open the pull request, open the item. */
function primaryLabel(row: InboxRow): string {
  switch (row.kind) {
    case "question":
      return "Answer";
    case "pr":
      return row.verb === "Merge" ? "Review and merge" : "Open";
    case "handoff":
      return row.pr && row.href.startsWith("/inbox/pr") ? "Open" : "Open run";
    case "plan":
      return "Open plan";
    case "security":
      return "Open finding";
    default:
      return "Open";
  }
}

function InboxItem({
  row,
  snoozed = false,
  fixing,
  onSnooze,
  onFix,
}: {
  row: InboxRow;
  snoozed?: boolean;
  fixing: boolean;
  onSnooze: () => void;
  onFix: () => void;
}) {
  // Swipe left to snooze, on touch only; the Snooze button does the same.
  const start = useRef<{ x: number; y: number } | null>(null);
  const [dx, setDx] = useState(0);
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType !== "touch" || snoozed) return;
    start.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    const x = e.clientX - s.x;
    if (Math.abs(e.clientY - s.y) > Math.abs(x)) {
      start.current = null;
      setDx(0);
      return;
    }
    setDx(Math.min(0, x));
  };
  const onPointerUp = () => {
    if (start.current && dx <= -SWIPE_PX) onSnooze();
    start.current = null;
    setDx(0);
  };
  const titleId = `inbox-${row.key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

  return (
    <li
      data-testid="inbox-row"
      data-kind={row.kind}
      aria-labelledby={titleId}
      className="relative min-w-0 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900/60"
    >
      {dx < 0 && (
        <span aria-hidden="true" className="absolute inset-y-0 right-0 flex items-center px-4 text-sm font-medium text-zinc-300">
          Snooze
        </span>
      )}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={dx ? { transform: `translateX(${dx}px)` } : undefined}
        className="relative touch-pan-y bg-zinc-900 p-3 motion-safe:transition-transform"
      >
        <Link href={row.href} prefetch={false} className={`block min-w-0 rounded-md ${focusRing}`} data-testid="inbox-row-open">
          <span className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`rounded-full border px-2 py-0.5 font-medium ${KIND_TONE[row.kind]}`}>{KIND_LABEL[row.kind]}</span>
            {row.since && <Time iso={row.since} className="text-zinc-400" />}
          </span>
          <span id={titleId} className="mt-1.5 block text-base text-zinc-50 [overflow-wrap:anywhere]">
            <span className="font-semibold">{row.verb}:</span> {row.ask}
          </span>
          <span className="mt-1 block text-sm text-zinc-400 [overflow-wrap:anywhere]">{row.where}</span>
          {fixing && (
            <span className="mt-1 block text-sm text-sky-300" role="status">
              CoderHelm is fixing it.
            </span>
          )}
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link href={row.href} prefetch={false} className={buttonClass(row.kind === "question" ? "primary" : "secondary", "sm")} aria-describedby={titleId}>
            {primaryLabel(row)}
          </Link>
          {row.fix && !fixing && (
            <button type="button" onClick={onFix} className={buttonClass("secondary", "sm")} aria-describedby={titleId} data-testid="inbox-fix">
              Fix with CoderHelm
            </button>
          )}
          <button type="button" onClick={onSnooze} className={`${buttonClass("ghost", "sm")} ml-auto`} aria-describedby={titleId} data-testid="inbox-snooze">
            {snoozed ? "Bring back" : "Snooze"}
          </button>
        </div>
      </div>
    </li>
  );
}
