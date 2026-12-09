"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Page, PageHeader } from "@/components/page";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { EmptyState } from "@/components/empty-state";
import { CheckIcon, ExternalLinkIcon } from "@/components/icons";
import { buttonClass, linkButton } from "@/components/ui";
import { useCan } from "@/hooks/use-can";
import { api, ApiError, type RunDetail } from "@/lib/api";
import { forYouChanged } from "@/lib/foryou";
import { RunQuestions } from "@/app/runs/detail/run-questions";
import { runHref as runPageHref } from "@/lib/links";

// Answer CoderHelm's question, on one screen: the question and why it
// matters, the run and pull request it belongs to, what CoderHelm did last,
// its suggested answers as large buttons and a reply box (the run page's own
// form, components shared). Sending carries the run on and goes back to
// For you.

export default function AnswerPage() {
  return (
    <Suspense fallback={null}>
      <Answer />
    </Suspense>
  );
}

function Answer() {
  const runId = useSearchParams().get("run") ?? "";
  const router = useRouter();
  const { can } = useCan();
  const [run, setRun] = useState<RunDetail | null>(null);
  const [error, setError] = useState<{ title: string; details?: string } | null>(null);
  const [sent, setSent] = useState(false);

  const load = useCallback(() => {
    if (!runId) {
      setError({ title: "No run in this link" });
      return;
    }
    setError(null);
    api.getRun(runId).then(setRun, (e) =>
      setError(e instanceof ApiError && e.status === 404 ? { title: "This run no longer exists" } : { title: "Couldn't load the question", details: e instanceof Error ? e.message : String(e) }),
    );
  }, [runId]);
  useEffect(load, [load]);

  const runHref = runPageHref(runId);
  const questions = run?.questions ?? [];
  const waiting = run?.status === "needs_input" && questions.length > 0;
  const tried = (run?.progress_notes ?? []).slice(-2).map((n) => n.message.trim()).filter(Boolean);
  const pr = run?.pr_url ? { url: run.pr_url, n: run.pr_number } : null;

  return (
    <Page narrow testId="foryou-answer">
      <PageHeader
        detail
        eyebrow="CoderHelm asks"
        title={run ? run.title : "Question"}
        crumb={run ? "Answer" : false}
        lead={run ? <span className="[overflow-wrap:anywhere]">{run.repo}{run.pr_number ? ` · #${run.pr_number}` : ""}</span> : undefined}
      />
      <div className="mt-4 space-y-4">
        {error ? (
          <Problem title={error.title} details={error.details} onRetry={error.details ? load : undefined} action={<Link href="/foryou" className={buttonClass("secondary")}>Back to For you</Link>}>
            {error.details ? "Nothing was sent. Check your connection and try again." : "It may have been answered or closed already."}
          </Problem>
        ) : !run ? (
          <div role="status" aria-label="Loading the question" className="space-y-2">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : sent ? (
          <EmptyState icon={<CheckIcon />} title="CoderHelm is continuing" testId="answer-sent" action={<Link href="/foryou" className={buttonClass("primary")}>Back to For you</Link>}>
            Your answer is with it. You hear back here when it needs you again or its pull request is ready.
          </EmptyState>
        ) : !waiting ? (
          <EmptyState icon={<CheckIcon />} title="Nothing to answer here now" testId="answer-moved-on" action={<Link href={runHref} className={buttonClass("secondary")}>Open the run</Link>}>
            This run isn&apos;t waiting on a question any more. Someone may have answered it already.
          </EmptyState>
        ) : (
          <>
            {(tried.length > 0 || run.waiting_on?.detail) && (
              <section aria-labelledby="tried" className="rounded-lg border border-line bg-surface p-3 text-sm">
                <h2 id="tried" className="font-semibold text-fg-strong">What CoderHelm did so far</h2>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-fg-secondary">
                  {(tried.length ? tried : [run.waiting_on!.detail]).map((t) => (
                    <li key={t} className="[overflow-wrap:anywhere]">{t}</li>
                  ))}
                </ul>
              </section>
            )}
            <RunQuestions
              run={run}
              canAnswer={can("runs")}
              onAnswered={() => {
                forYouChanged();
                setSent(true);
                window.setTimeout(() => router.push("/foryou"), 2500);
              }}
            />
            <p className="flex flex-wrap gap-x-4 gap-y-1">
              <Link href={runHref} className={linkButton}>Open the whole run</Link>
              {pr && (
                <a href={pr.url} target="_blank" rel="noopener noreferrer" className={`${linkButton} gap-1`}>
                  {pr.n ? `Pull request #${pr.n} on GitHub` : "The pull request on GitHub"}
                  <ExternalLinkIcon />
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              )}
            </p>
          </>
        )}
      </div>
    </Page>
  );
}
