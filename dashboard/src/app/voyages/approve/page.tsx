"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Page, PageHeader, cardClass } from "@/components/page";
import { Callout } from "@/components/callout";
import { EmptyState } from "@/components/empty-state";
import { Skeleton } from "@/components/skeleton";
import { buttonClass, fullWidthOnPhone, inputClass } from "@/components/ui";
import { errorStatus } from "@/lib/api";
import { tokenShort } from "@/lib/token-count";
import { voyagesApi, type PlanToApprove } from "@/lib/voyages";

// Approve a plan (screen 14), on a phone first and on a desktop too: whose
// plan it is, what one yes covers, its steps with their files, its size in
// files and tokens and where it runs. Nothing waits on a timer: if nobody
// answers, it waits.

export default function ApprovePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Approve />
    </Suspense>
  );
}

function Loading() {
  return (
    <Page className="[overflow-wrap:anywhere]" narrow>
      <div className="space-y-3" aria-busy="true" aria-label="Loading the plan">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-7 w-64" />
        <Skeleton className="mt-6 h-72 w-full" />
      </div>
    </Page>
  );
}

const voyageHref = (id: string) => `/voyages/detail?id=${encodeURIComponent(id)}`;

function Approve() {
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const [plan, setPlan] = useState<PlanToApprove | null>(null);
  const [title, setTitle] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "none" | "error" | "approved" | "changes">("loading");
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) {
      setState("none");
      return;
    }
    voyagesApi.getVoyage(id).then((v) => setTitle(v.title)).catch(() => {});
    voyagesApi
      .getVoyageApproval(id)
      .then((p) => {
        setPlan(p);
        setState("ready");
      })
      .catch((e: Error) => {
        if (errorStatus(e) === 404) setState("none");
        else {
          setError(e.message || "The plan didn’t load.");
          setState("error");
        }
      });
  }, [id]);

  const send = async (decision: "approve" | "changes") => {
    if (!plan) return;
    setBusy(true);
    setError("");
    try {
      await voyagesApi.approveVoyagePlan(id, { decision, item: plan.item_id, note: decision === "changes" ? note.trim() : null });
      setState(decision === "approve" ? "approved" : "changes");
    } catch (e) {
      setError((e as Error).message || "That didn’t go through. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (state === "loading") return <Loading />;

  return (
    <Page className="[overflow-wrap:anywhere]" narrow testId="approve-page">
      <PageHeader title="Approve a plan" eyebrow={title || undefined} crumb={false} />
      {state === "none" && (
        <div className="mt-6">
          <EmptyState
            title="No plan waits for a yes"
            action={
              id ? (
                <Link href={voyageHref(id)} className={buttonClass("secondary")}>
                  Back to the voyage
                </Link>
              ) : undefined
            }
          >
            It was approved, or the voyage moved on. Plans that need a yes show in For you.
          </EmptyState>
        </div>
      )}
      {state === "error" && (
        <div className="mt-6">
          <Callout variant="error" title="The plan didn’t load">
            {error}
          </Callout>
        </div>
      )}
      {(state === "approved" || state === "changes") && plan && (
        <div className="mt-6">
          <Callout
            variant={state === "approved" ? "success" : "neutral"}
            title={state === "approved" ? "Approved" : "Sent back for changes"}
            testId="approve-done"
            actions={
              <Link href={voyageHref(id)} className={buttonClass("secondary", "sm")}>
                Back to the voyage
              </Link>
            }
          >
            {state === "approved"
              ? `${plan.item_key} starts when its order allows. Your yes covers the later items whose plans keep this shape; one that changes shape asks again.`
              : `CoderHelm rewrites the plan for ${plan.item_key} with your note and asks again. Nothing runs until then.`}
          </Callout>
        </div>
      )}
      {state === "ready" && plan && (
        <>
          <div className="mt-6">
            <div className={cardClass} data-testid="plan-card">
              <p className="text-xs text-fg-muted">
                {plan.item_key} · {plan.position}
              </p>
              <h2 className="mt-1 text-lg font-semibold text-fg-strong">Approve the plan for “{plan.title}”?</h2>
              <p className="mt-2 text-sm text-fg-secondary" data-testid="covers">
                {plan.covers_text}
              </p>
              <ol className="mt-3 divide-y divide-line">
                {plan.steps.map((s, i) => (
                  <li key={s.title} className="flex gap-3 py-2.5">
                    <span aria-hidden="true" className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-control text-xs font-medium text-fg text-numeric">
                      {i + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm text-fg">{s.title}</p>
                      {s.files.length > 0 && <p className="text-xs text-fg-muted [overflow-wrap:anywhere]">{s.files.join(", ")}</p>}
                    </div>
                  </li>
                ))}
              </ol>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
                <span>{plan.files} files</span>
                <span>About {tokenShort(plan.tokens)} tokens</span>
                <span>{plan.runs_on}</span>
              </div>
            </div>
          </div>
          {error && (
            <div className="mt-4">
              <Callout variant="error">{error}</Callout>
            </div>
          )}
          {asking ? (
            <form
              className="mt-4 space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (note.trim()) void send("changes");
              }}
            >
              <label htmlFor="changes-note" className="text-sm font-medium text-fg">
                What should change?
              </label>
              <textarea id="changes-note" data-testid="changes-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} placeholder="Keep the form on one page; no modal." />
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button type="button" className={`${buttonClass("ghost")} ${fullWidthOnPhone}`} onClick={() => setAsking(false)}>
                  Cancel
                </button>
                <button type="submit" className={`${buttonClass("primary")} ${fullWidthOnPhone}`} disabled={busy || !note.trim()}>
                  {busy ? "Sending…" : "Send the note"}
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-4 flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
              <button type="button" className={`${buttonClass("primary")} ${fullWidthOnPhone}`} disabled={busy} onClick={() => send("approve")} data-testid="approve">
                {busy ? "Approving…" : "Approve"}
              </button>
              <button type="button" className={`${buttonClass("secondary")} ${fullWidthOnPhone}`} disabled={busy} onClick={() => setAsking(true)} data-testid="ask-changes">
                Ask for changes
              </button>
            </div>
          )}
          <p className="mt-3 text-center text-xs text-fg-muted sm:text-right">If nobody answers, it waits. Nothing runs without a yes.</p>
        </>
      )}
    </Page>
  );
}
