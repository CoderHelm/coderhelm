"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Page, PageHeader } from "@/components/page";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { Modal } from "@/components/modal";
import { ExternalLinkIcon } from "@/components/icons";
import { buttonClass, linkButton } from "@/components/ui";
import { useToast } from "@/components/toast";
import { api, ApiError, request, type GateDetail, type RunDetail } from "@/lib/api";
import { forYouChanged } from "@/lib/foryou";
import { FixSheet } from "../fix-sheet";
import { reviewSessionHref } from "@/lib/links";
import { CHECKS_WAIT_OUTSIDE } from "@/lib/waiting-line";
import { InlineCode } from "@/components/inline-code";

// Approve or merge a pull request, on one screen. What it is and why, its
// checks and CoderHelm's review verdict come first; the diff after them, one
// tap away. Approve and Merge sit in a bar at the bottom, in the thumb's
// reach. Merge asks first, in a sheet that names the target branch and what
// still blocks it; a red check offers the hand-off to CoderHelm instead.
//
// Read from `GET /api/prs/detail` (newer backends), else from the run that
// opened the pull request. The dashboard has no approve or merge endpoint of
// its own: both are done on GitHub from here, except re-arming a stopped
// CoderHelm auto-merge, which is.

interface Check {
  name: string;
  url?: string | null;
}

interface PrView {
  repo: string;
  number: number;
  title: string;
  url: string | null;
  base: string | null;
  author: string | null;
  /** What changed and why, in CoderHelm's words or the needs sentence. */
  summary: string | null;
  next: string | null;
  checks: { passed: number; failed: number; running: number; failing: Check[] } | null;
  verdict: string | null;
  reviewHref: string | null;
  approvals: { have: number; need: number } | null;
  size: { additions: number; deletions: number } | null;
  conflict: boolean;
  /** Its failing check waits on something outside the code: no fix to ask for. */
  outside: boolean;
  runId: string | null;
}

/** The parts of `GET /api/prs/detail` this screen reads. */
interface PrDetailReply {
  pr: {
    repo: string;
    number: number;
    title: string;
    url?: string;
    base?: string;
    author?: { login: string };
    next?: { code?: string; text?: string } | null;
    checks?: { passed: number; failed: number; running: number; required_failed?: string[] } | null;
    reviews?: { approvals: number; required: number; coderhelm_verdict?: string | null } | null;
    conflict?: boolean | null;
    size?: { additions: number; deletions: number } | null;
    coderhelm?: { run_id?: string | null; session_id?: string | null; what?: string } | null;
  };
}

function fromPrs(d: PrDetailReply): PrView {
  const p = d.pr;
  return {
    repo: p.repo,
    number: p.number,
    title: p.title,
    url: p.url ?? null,
    base: p.base ?? null,
    author: p.author?.login ?? null,
    summary: p.coderhelm?.what?.trim() || null,
    next: p.next?.text?.trim() || null,
    checks: p.checks ? { passed: p.checks.passed, failed: p.checks.failed, running: p.checks.running, failing: (p.checks.required_failed ?? []).map((name) => ({ name })) } : null,
    verdict: p.reviews?.coderhelm_verdict ?? null,
    reviewHref: p.coderhelm?.session_id ? reviewSessionHref(p.coderhelm.session_id) : null,
    approvals: p.reviews ? { have: p.reviews.approvals, need: p.reviews.required } : null,
    size: p.size ?? null,
    conflict: !!p.conflict,
    outside: p.next?.code === CHECKS_WAIT_OUTSIDE,
    runId: p.coderhelm?.run_id ?? null,
  };
}

function fromRun(r: RunDetail, repo: string, number: number): PrView {
  const c = r.checks;
  const s = r.merge_standing;
  const outside = s?.code === CHECKS_WAIT_OUTSIDE;
  const pr = (r.prs ?? []).find((p) => p.repo === repo && p.pr_number === number);
  return {
    repo,
    number,
    title: r.title,
    url: pr?.url ?? r.pr_url ?? null,
    base: null,
    author: "CoderHelm",
    summary: s?.text?.trim() || null,
    // The line repeats the cause the summary already names: what to do about it instead.
    next: (outside && s?.next?.trim()) || r.waiting_line?.trim() || s?.next?.trim() || null,
    checks: c ? { passed: c.counts.passed, failed: c.counts.failed, running: c.counts.running + c.counts.queued, failing: c.items.filter((i) => i.state === "failed").map((i) => ({ name: i.name, url: i.url })) } : null,
    verdict: r.pr_review?.verdict ?? null,
    reviewHref: r.pr_review?.review_sk ? `/reviewer/detail?sk=${encodeURIComponent(r.pr_review.review_sk)}` : null,
    approvals: s?.approvals ? { have: 0, need: s.approvals } : null,
    size: null,
    conflict: s?.code === "conflict" || s?.code === "conflict_refused",
    outside,
    runId: r.run_id,
  };
}

/** What still stands between the pull request and a merge, in plain words. */
function blockers(v: PrView): string[] {
  const out: string[] = [];
  if (v.conflict) out.push("It conflicts with its base branch.");
  if (v.outside) out.push("A check waits on something outside the code.");
  else if (v.checks && v.checks.failed > 0) out.push(v.checks.failed === 1 ? "1 check fails." : `${v.checks.failed} checks fail.`);
  if (v.checks && v.checks.running > 0) out.push(v.checks.running === 1 ? "1 check is still running." : `${v.checks.running} checks are still running.`);
  if (v.approvals && v.approvals.have < v.approvals.need) {
    const n = v.approvals.need - v.approvals.have;
    out.push(n === 1 ? "It needs 1 more approval." : `It needs ${n} more approvals.`);
  }
  if (v.verdict === "REQUEST_CHANGES") out.push("CoderHelm's review asked for changes.");
  return out;
}

const VERDICT: Record<string, { words: string; tone: string }> = {
  APPROVE: { words: "Approved", tone: "text-good" },
  approve: { words: "Approved", tone: "text-good" },
  REQUEST_CHANGES: { words: "Changes requested", tone: "text-bad" },
  request_changes: { words: "Changes requested", tone: "text-bad" },
  comment: { words: "Commented", tone: "text-fg" },
};

export default function PrDecisionPage() {
  return (
    <Suspense fallback={null}>
      <PrDecision />
    </Suspense>
  );
}

function PrDecision() {
  const params = useSearchParams();
  const repo = params.get("repo") ?? "";
  const number = Number(params.get("number") ?? 0);
  const runParam = params.get("run");
  const [view, setView] = useState<PrView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [fixOpen, setFixOpen] = useState(false);
  const [fixing, setFixing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    if (!repo || !number) {
      setError("This link names no pull request.");
      return;
    }
    try {
      const d = await request<PrDetailReply>(`/api/prs/detail?repo=${encodeURIComponent(repo)}&number=${number}`);
      setView(fromPrs(d));
      return;
    } catch (e) {
      const old = e instanceof ApiError && (e.status === 404 || e.status === 405);
      if (!old || !runParam) {
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    }
    try {
      setView(fromRun(await api.getRun(runParam), repo, number));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [repo, number, runParam]);
  useEffect(() => {
    void load();
  }, [load]);

  const block = view ? blockers(view) : [];
  const failing = view?.checks?.failing ?? [];
  const canFix = !!view?.runId && !view.outside && (view.checks?.failed ?? 0) > 0 && !fixing;
  const where = `${repo} · #${number}`;

  return (
    <Page narrow testId="foryou-pr">
      <PageHeader detail eyebrow={<span className="[overflow-wrap:anywhere]">{where}</span>} title={view?.title ?? `Pull request #${number || ""}`} crumb={`#${number}`} />
      {error ? (
        <div className="mt-4">
          <Problem title="Couldn't load this pull request" details={error} onRetry={() => void load()} action={<Link href="/foryou" className={buttonClass("secondary")}>Back to For you</Link>}>
            Nothing was changed.
          </Problem>
        </div>
      ) : !view ? (
        <div role="status" aria-label="Loading the pull request" className="mt-4 space-y-2">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        // Room at the bottom for the action bar, above the phone's own bar.
        <div className="mt-4 space-y-4 pb-24 md:pb-0">
          <Block title="What it does" testId="pr-summary">
            <p className="text-fg [overflow-wrap:anywhere]"><InlineCode text={view.summary ?? view.title} /></p>
            {view.next && <p className="mt-1 text-fg-muted [overflow-wrap:anywhere]"><InlineCode text={view.next} /></p>}
            {view.author && <p className="mt-1 text-sm text-fg-muted">By {view.author}{view.base ? `, into ${view.base}` : ""}</p>}
          </Block>

          <Block title="Checks" testId="pr-checks">
            {view.checks ? (
              <>
                <p className={view.checks.failed ? "text-bad" : view.checks.running ? "text-warn" : "text-good"}>
                  {view.checks.failed ? `${view.checks.failed} failing` : view.checks.running ? `${view.checks.running} running` : "All passing"}
                  <span className="text-fg-muted">
                    {" "}
                    · {view.checks.passed} passed
                  </span>
                </p>
                {failing.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {failing.map((c) => (
                      <li key={c.name} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-bad-line bg-bad-soft px-3 py-2">
                        <span className="min-w-0 text-fg-strong [overflow-wrap:anywhere]">{c.name}</span>
                        {c.url && (
                          <a href={c.url} target="_blank" rel="noopener noreferrer" className={linkButton}>
                            Log<span className="sr-only"> for {c.name} (opens in a new tab)</span>
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {canFix && (
                  <button type="button" onClick={() => setFixOpen(true)} className={`${buttonClass("secondary", "sm")} mt-2`} data-testid="pr-fix">
                    Fix with CoderHelm
                  </button>
                )}
                {view.outside && (
                  <p className="mt-2 text-fg-muted" data-testid="pr-outside">
                    It waits on something outside the code, so there is no fix to ask CoderHelm for.
                  </p>
                )}
                {fixing && <p role="status" className="mt-2 text-accent">CoderHelm is fixing it.</p>}
              </>
            ) : (
              <p className="text-fg-muted">No checks reported yet.</p>
            )}
          </Block>

          <Block title="CoderHelm's review" testId="pr-verdict">
            {view.verdict ? (
              <p className={VERDICT[view.verdict]?.tone ?? "text-fg"}>
                {VERDICT[view.verdict]?.words ?? view.verdict}
                {view.reviewHref && (
                  <>
                    {" · "}
                    <Link href={view.reviewHref} className={linkButton}>
                      Read the review
                    </Link>
                  </>
                )}
              </p>
            ) : (
              <p className="text-fg-muted">Not reviewed yet.</p>
            )}
            {view.approvals && view.approvals.need > 0 && (
              <p className="mt-1 text-fg-secondary">
                {view.approvals.have} of {view.approvals.need} {view.approvals.need === 1 ? "approval" : "approvals"} from people
              </p>
            )}
          </Block>

          <Block title="The changes" testId="pr-diff">
            {view.size && (
              <p className="text-fg-secondary">
                <span className="text-good">{view.size.additions} added</span>, <span className="text-bad">{view.size.deletions} removed</span>
              </p>
            )}
            {view.url ? (
              <a href={`${view.url}/files`} target="_blank" rel="noopener noreferrer" className={`${linkButton} gap-1`}>
                Read the diff on GitHub
                <ExternalLinkIcon />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              <p className="text-fg-muted">The diff is on GitHub.</p>
            )}
          </Block>

          {/* The decision: at the bottom of the screen on a phone, in the page from md up. */}
          <div
            data-testid="pr-actions"
            className="fixed inset-x-0 bottom-[var(--bottom-bar)] z-30 flex gap-2 border-t border-line bg-raised px-4 py-3 backdrop-blur md:static md:z-auto md:border-0 md:bg-transparent md:p-0"
          >
            {view.url ? (
              <a href={`${view.url}/files`} target="_blank" rel="noopener noreferrer" className={`${buttonClass("secondary")} flex-1 md:flex-none`}>
                Approve on GitHub<span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : null}
            <button type="button" onClick={() => setMergeOpen(true)} className={`${buttonClass("primary")} flex-1 md:flex-none`} data-testid="pr-merge">
              Merge
            </button>
          </div>
        </div>
      )}

      {view && (
        <MergeSheet
          open={mergeOpen}
          onOpenChange={setMergeOpen}
          view={view}
          blocks={block}
          onFix={canFix ? () => { setMergeOpen(false); setFixOpen(true); } : undefined}
        />
      )}
      {view?.runId && (
        <FixSheet open={fixOpen} onOpenChange={setFixOpen} runId={view.runId} checks={failing.map((c) => c.name)} where={where} onStarted={() => setFixing(true)} />
      )}
    </Page>
  );
}

function Block({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} data-testid={testId} className="rounded-lg border border-line bg-surface p-3 text-sm">
      <h2 className="mb-1 text-sm font-semibold text-fg-strong">{title}</h2>
      {children}
    </section>
  );
}

/**
 * The merge, confirmed: the target branch, how it merges, and what still
 * blocks it. A stopped CoderHelm auto-merge is re-armed here (it checks every
 * condition again before merging); any other merge is done on GitHub.
 */
function MergeSheet({ open, onOpenChange, view, blocks, onFix }: { open: boolean; onOpenChange: (o: boolean) => void; view: PrView; blocks: string[]; onFix?: () => void }) {
  const [gate, setGate] = useState<GateDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();
  useEffect(() => {
    if (!open || !view.runId) return;
    let live = true;
    api.getGate(view.repo, view.number).then(
      (g) => live && setGate(g),
      () => live && setGate(null),
    );
    return () => {
      live = false;
    };
  }, [open, view.repo, view.number, view.runId]);
  const rearm = !!gate?.can_control && !!gate.gate?.stopped;
  const doRearm = async () => {
    setBusy(true);
    try {
      const r = await api.controlGate(view.repo, view.number, "rearm");
      toast(r.message, r.ok ? undefined : "error");
      if (r.ok) {
        forYouChanged();
        onOpenChange(false);
      }
    } catch {
      toast("Couldn't re-arm auto-merge. Try again, or merge it on GitHub.", "error");
    } finally {
      setBusy(false);
    }
  };
  const blocked = blocks.length > 0;
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      sheet
      title={`Merge #${view.number}?`}
      description={view.base ? `Into ${view.base}, in ${view.repo}.` : `In ${view.repo}.`}
      testId="merge-sheet"
      footer={
        <>
          <button type="button" className={buttonClass("secondary")} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          {blocked && onFix ? (
            <button type="button" className={buttonClass("primary")} onClick={onFix} data-testid="merge-fix">
              Fix with CoderHelm
            </button>
          ) : rearm && !blocked ? (
            <button type="button" className={buttonClass("primary")} onClick={doRearm} disabled={busy} data-testid="merge-rearm">
              {busy ? "Re-arming…" : "Re-arm auto-merge"}
            </button>
          ) : view.url ? (
            <a href={view.url} target="_blank" rel="noopener noreferrer" className={buttonClass(blocked ? "secondary" : "primary")} data-testid="merge-github" onClick={() => onOpenChange(false)}>
              Merge on GitHub<span className="sr-only"> (opens in a new tab)</span>
            </a>
          ) : null}
        </>
      }
    >
      <div className="space-y-3 text-sm text-fg-secondary">
        {blocked ? (
          <div data-testid="merge-blocked">
            <p className="font-medium text-fg-strong">Not ready to merge:</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {blocks.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-good" data-testid="merge-ready">
            Checks pass and nothing blocks it.
          </p>
        )}
        <p className="text-fg-muted">
          {rearm && !blocked
            ? "Its auto-merge was stopped. Re-arming checks every condition again, then CoderHelm merges it."
            : "GitHub merges it with this repository's default merge method. Merging can't be undone from here."}
        </p>
      </div>
    </Modal>
  );
}
