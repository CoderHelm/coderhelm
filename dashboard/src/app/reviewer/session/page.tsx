"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { api, errorStatus, type Review, type ReviewSession } from "@/lib/api";
import { RoleGuard } from "@/components/role-guard";
import { Callout } from "@/components/callout";
import { Skeleton } from "@/components/skeleton";
import { secondaryButton } from "@/components/ui";
import { ExternalLinkIcon } from "@/components/icons";
import { Page, PageHeader } from "@/components/page";
import { ReReviewButton } from "@/components/re-review-button";
import { useCan } from "@/hooks/use-can";
import { ANY_CHANGE } from "@/lib/capabilities";
import { bySeverity, reviewParts, type Finding } from "../detail/findings";
import {
  checksLabel,
  countsLabel,
  findingsLabel,
  decision,
  type FindingCounts,
  isPart,
  isSessionId,
  SESSION_POLL_MS,
  partHeading,
  timeline,
  verificationFromBody,
} from "./session";
import { SessionActivity, SessionOverview } from "./sections";
import { BlockingFindings, DecisionCard, DetailsPanel, FindingsError, FindingsLoading, NoteFindings, VerificationCard } from "./summary";
import { prUrlOrRepo } from "@/lib/links";

// One review job (`?id=<job id>`): what CoderHelm decided and why, what holds
// the merge, the checks it ran, its notes, and how the review went. A PR's
// "CoderHelm review" check links here from its Details link. Each job has its
// own page, so an older check keeps showing its own review. The page
// refreshes while the review runs and the tab is visible.

export default function SessionPageGuarded() {
  return (
    <RoleGuard need="view">
      <Suspense fallback={<SessionSkeleton />}>
        <SessionPage />
      </Suspense>
    </RoleGuard>
  );
}

function SessionSkeleton() {
  return (
    <Page>
      <div className="space-y-3" aria-busy="true" aria-label="Loading the review">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-6 w-72" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    </Page>
  );
}

type LoadState = "loading" | "ready" | "missing" | "forbidden" | "error";

/** The review the session posted, read once it has one: its findings and its own reason. */
function usePostedReview(sk: string | null | undefined) {
  const [review, setReview] = useState<Review | null>(null);
  const [state, setState] = useState<"none" | "loading" | "ready" | "error">("none");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!sk) {
      setState("none");
      return;
    }
    let live = true;
    setState("loading");
    api
      .getReview(sk)
      .then((r) => {
        if (!live) return;
        setReview(r);
        setState("ready");
      })
      .catch(() => live && setState("error"));
    return () => {
      live = false;
    };
  }, [sk, attempt]);
  return { review, state, retry: () => setAttempt((n) => n + 1) };
}

/** The findings split by whether they hold the merge, most serious first. */
function splitFindings(review: Review | null) {
  if (!review) return null;
  const { findings } = reviewParts(review);
  const known = findings.every((f) => f.holds !== null);
  const blocking: Finding[] = known ? findings.filter((f) => f.holds).sort(bySeverity) : [];
  const notes: Finding[] = known ? findings.filter((f) => !f.holds).sort(bySeverity) : [];
  const unknown: Finding[] = known ? [] : [...findings].sort(bySeverity);
  const counts: FindingCounts = { blocking: blocking.length, notes: notes.length, unknown: unknown.length };
  return { blocking, notes, unknown, counts };
}

/** What the reviewer is on now: the newest step, or the newest thing it set out to check. */
function nowDoing(session: ReviewSession): string {
  const all = timeline(session.steps ?? [], session.activity ?? []).filter((e) => e.kind === "step" || e.group.kind === "note");
  const last = all[all.length - 1];
  if (!last) return "";
  return last.kind === "step" ? last.step.text : last.group.title;
}

function SessionPage() {
  const id = useSearchParams().get("id") || "";
  const valid = isSessionId(id);
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [state, setState] = useState<LoadState>(valid ? "loading" : "missing");
  const [now, setNow] = useState(() => Date.now());
  // Anyone may read a session; asking for a new review is for those who may.
  const { can } = useCan();

  const load = useCallback(() => {
    if (!valid) return;
    api
      .getReviewSession(id)
      .then((s) => {
        setSession(s);
        setNow(Date.now());
        setState("ready");
      })
      .catch((e: unknown) => {
        const code = errorStatus(e);
        // A failed refresh keeps the session on screen; the next one retries.
        setState((prev) =>
          code === 400 || code === 404 ? "missing" : code === 403 ? "forbidden" : prev === "ready" ? "ready" : "error",
        );
      });
  }, [id, valid]);

  useEffect(() => {
    load();
  }, [load]);

  // Refresh while the review runs, only while the tab is visible; coming
  // back to the tab refreshes at once.
  const inFlight = !!session?.in_flight;
  useEffect(() => {
    if (!inFlight) return;
    const tick = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, SESSION_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [inFlight, load]);

  const posted = usePostedReview(session?.review_sk);
  const split = useMemo(() => splitFindings(posted.review), [posted.review]);
  // The timeline starts open while there is no verdict to read (running,
  // stopped, read in parts) and folded once there is one. Set once, so it
  // never snaps shut while someone is reading it.
  const [timelineOpen, setTimelineOpen] = useState<boolean | null>(null);
  useEffect(() => {
    if (session && timelineOpen === null) setTimelineOpen(!(session.status === "done" && !!session.verdict));
  }, [session, timelineOpen]);

  if (state === "loading") return <SessionSkeleton />;
  if (state !== "ready" || !session) return <SessionProblem state={state} onRetry={() => { setState("loading"); load(); }} />;

  const prUrl = prUrlOrRepo(session.repo, session.pr_number);
  const name = `${session.repo.split("/").pop()} #${session.pr_number}`;
  const sha = posted.review?.head_sha || session.head_sha;
  const d = decision(session, {
    verdictReason: posted.review?.verdict_reason,
    counts: split?.counts ?? null,
    now: session.in_flight ? nowDoing(session) : undefined,
  });
  const hasVerdict = session.status === "done" && !!session.verdict && !isPart(session);
  const bodyChecks = posted.review && !session.verification ? verificationFromBody(posted.review.body) : "";
  const stopped = ["failed", "stalled", "retrying"].includes(session.status);
  const mayReview = can("reviews") && !session.in_flight;
  // Before the review is read (or on a session that links none), the session's own count stands in.
  const counts = !hasVerdict ? "" : split ? countsLabel(split.counts) : (findingsLabel(session.findings) ?? "");

  const part = isPart(session);
  const hasOverview = !!session.overview && (session.overview.files?.length ?? 0) > 0;
  const primary =
    hasVerdict || hasOverview ? (
      <>
        {hasVerdict && posted.state === "loading" && <FindingsLoading />}
        {hasVerdict && posted.state === "error" && <FindingsError onRetry={posted.retry} reviewUrl={session.review_url} />}
        {hasVerdict && split && (
          <>
            <BlockingFindings list={split.blocking} repo={session.repo} sha={sha} />
            {split.unknown.length > 0 && (
              <NoteFindings list={split.unknown} repo={session.repo} sha={sha} title="Findings" hint="The review doesn't say which hold the merge." />
            )}
          </>
        )}
        {hasVerdict && <VerificationCard session={session} bodySection={bodyChecks} />}
        {hasVerdict && split && <NoteFindings list={split.notes} repo={session.repo} sha={sha} />}
        {hasOverview && <SessionOverview session={session} folded />}
      </>
    ) : null;

  return (
    <Page className="space-y-6" testId="review-session">
      <PageHeader
        detail
        crumb={name}
        title={session.pr_title || `${session.repo} #${session.pr_number}`}
        eyebrow="Code review"
        lead={<span className="[overflow-wrap:anywhere]">{session.repo} #{session.pr_number}</span>}
        actions={
          <>
            <a href={prUrl} target="_blank" rel="noreferrer" className={`${secondaryButton} gap-1.5`}>
              Open pull request
              <span aria-hidden="true" className="inline-flex"><ExternalLinkIcon /></span>
              <span className="sr-only"> (opens on GitHub in a new tab)</span>
            </a>
            {mayReview && (stopped || hasVerdict) && <ReReviewButton repo={session.repo} pr={session.pr_number} size="md" />}
          </>
        }
      />

      <DecisionCard
        d={d}
        counts={counts}
        checks={hasVerdict ? checksLabel(session.verification?.checks ?? []) : ""}
        summary={session.overview?.summary ?? ""}
        reviewUrl={session.review_url}
        live={session.in_flight}
      />

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
        {primary && <div className="min-w-0 space-y-6 lg:col-start-1">{primary}</div>}

        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <DetailsPanel session={session} now={now} canRate={can(ANY_CHANGE)} />
        </div>

        <div className={`min-w-0 lg:col-start-1 ${primary ? "" : "lg:row-start-1"}`}>
          {timelineOpen !== null && (
            <SessionActivity session={session} now={now} defaultOpen={timelineOpen} heading={part ? partHeading(session.reason) : undefined} />
          )}
        </div>
      </div>
    </Page>
  );
}

function SessionProblem({ state, onRetry }: { state: LoadState; onRetry: () => void }) {
  if (state === "forbidden") {
    return (
      <Page className="space-y-4">
        <Callout variant="info" title="You can't open this review">
          <p>Your role can&apos;t see reviews. A team admin can change it.</p>
          <Link href="/" className={`mt-2 ${secondaryButton}`}>Back to Runs</Link>
        </Callout>
      </Page>
    );
  }
  if (state === "error") {
    return (
      <Page className="space-y-4">
        <Callout variant="error" title="Could not load the review">
          <p>Check your connection and try again.</p>
          <button type="button" onClick={onRetry} className={`mt-2 ${secondaryButton}`}>Try again</button>
        </Callout>
      </Page>
    );
  }
  return (
    <Page className="space-y-4">
      <Callout variant="warning" title="Review not found">
        <p>
          This link doesn&apos;t point to a review of your team. If you belong to more than one team, switch to the team
          that owns the repo and open the link again. Older reviews are kept for a while, then removed.
        </p>
        <Link href="/reviewer" className={`mt-2 ${secondaryButton}`}>See the Reviewer</Link>
      </Callout>
    </Page>
  );
}
