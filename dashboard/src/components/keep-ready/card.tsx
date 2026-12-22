"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { api, ApiError, type PrCare } from "@/lib/api";
import { apiBase } from "@/lib/runtime-config";
import { githubLinkHref } from "@/lib/foryou";
import { runHref } from "@/lib/links";
import { AnswerBox } from "@/components/answer-box";
import { StatusText, type StatusLook } from "@/components/list";
import { SectionHeading } from "@/components/page";
import { linkButton, primaryButton, secondaryButton } from "@/components/ui";

/** How often it is read again while CoderHelm works and the tab is visible. */
const POLL_MS = 15_000;

const LOOK: Record<string, StatusLook> = {
  on: { label: "On", tone: "live", live: true },
  stopped: { label: "Stopped", tone: "muted", shape: "square" },
  handed_over: { label: "Needs an answer", tone: "attention", shape: "triangle" },
  finished: { label: "Done", tone: "success", shape: "check" },
};

/** Older installs don't serve it: the card isn't drawn. */
const notServed = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 405);

/**
 * Asks CoderHelm to work on a pull request, whoever opened it, until it is
 * ready to merge; then what it is doing there, and Stop.
 */
export function KeepReadyCard({ repo, number, open = true, className = "" }: { repo: string; number: number; open?: boolean; className?: string }) {
  const [care, setCare] = useState<PrCare | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [needsGithub, setNeedsGithub] = useState(false);
  const [missing, setMissing] = useState(false);
  const [answer, setAnswer] = useState("");
  const [unanswered, setUnanswered] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const boxId = useId();
  const errorId = useId();

  const load = useCallback(
    () =>
      api
        .getPrCare(repo, number)
        .then((c) => {
          setCare(c);
          setMissing(false);
        })
        .catch((e) => setMissing(notServed(e))),
    [repo, number],
  );

  useEffect(() => {
    setCare(null);
    setProblem("");
    void load();
  }, [load]);

  const on = care?.state === "on";
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [on, load]);

  if (missing || !care || (!open && care.state === "off")) return null;

  const set = async (keep: boolean, said?: string) => {
    if (busy) return;
    setBusy(true);
    setProblem("");
    try {
      const r = await api.setPrCare(repo, number, keep, said);
      setNeedsGithub(r.reason === "no_github_login");
      if (r.state === "refused") setProblem(r.message);
      else {
        setCare(r);
        setAnswer("");
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Something went wrong. Nothing changed.");
    } finally {
      setBusy(false);
    }
  };

  const c = care.care;
  const look = LOOK[care.state];
  const asks = care.state === "handed_over";
  const ends = asks || on;
  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const said = answer.trim();
    setUnanswered(!said);
    if (said) void set(true, said);
    else box.current?.focus();
  };
  const stop = (
    <button type="button" disabled={busy} onClick={() => void set(false)} className={secondaryButton}>
      Stop
    </button>
  );
  return (
    <section aria-label="Get it ready to merge" className={`min-w-0 rounded-lg border border-line bg-surface p-4 ${className}`} data-testid="keep-ready" data-state={care.state}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <SectionHeading level={3}>Get it ready to merge</SectionHeading>
            {look && <StatusText look={on ? { ...look, label: c?.status ?? look.label } : look} />}
          </div>
          {care.state === "off" && (
            <p className="mt-1 max-w-prose text-sm text-fg-muted">
              CoderHelm fixes failing checks, answers review comments and resolves conflicts until this pull request can merge. It only adds commits and
              never merges by itself.
            </p>
          )}
          {care.state === "stopped" && <p className="mt-1 text-sm text-fg-muted">CoderHelm pushes nothing more here.</p>}
          {c?.needs && !asks && <p className="mt-1 max-w-prose text-sm text-fg [overflow-wrap:anywhere]">{c.needs}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {on && stop}
          {!ends && open && (
            <button type="button" disabled={busy} onClick={() => void set(true)} className={care.state === "off" ? primaryButton : secondaryButton}>
              {care.state === "off" ? (busy ? "Starting…" : "Get it ready") : "Start again"}
            </button>
          )}
        </div>
      </div>
      {asks && (
        <form onSubmit={send} noValidate aria-label="CoderHelm's question" className="mt-3" data-testid="keep-ready-question">
          <p className="max-w-prose font-medium text-fg [overflow-wrap:anywhere]">{c?.needs || "Say how CoderHelm should go on."}</p>
          <AnswerBox
            id={boxId}
            boxRef={box}
            value={answer}
            onChange={(v) => {
              setAnswer(v);
              setUnanswered(false);
            }}
            errorId={unanswered ? errorId : undefined}
            invalid={unanswered}
            disabled={busy}
          />
          {unanswered && (
            <p id={errorId} role="alert" className="mt-1 text-sm text-bad">
              Write your answer first.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className={primaryButton}>
              {busy ? "Sending…" : "Answer"}
            </button>
            {stop}
          </div>
        </form>
      )}
      {c && ends && (c.red.length > 0 || c.red_on_base.length > 0 || c.open_comments > 0 || (on && c.unpushed)) && (
        <ul className="mt-3 space-y-1 text-sm text-fg-secondary [overflow-wrap:anywhere]" data-testid="keep-ready-facts">
          {c.red.length > 0 && <li>Failing because of this pull request: {c.red.join(", ")}</li>}
          {c.red_on_base.length > 0 && <li>Failing on {c.base || "the base branch"} too: {c.red_on_base.join(", ")}. Left alone.</li>}
          {c.open_comments > 0 && <li>{c.open_comments === 1 ? "1 review comment to answer" : `${c.open_comments} review comments to answer`}</li>}
          {on && c.unpushed && <li>A fix is written and not pushed yet: {c.unpushed}</li>}
        </ul>
      )}
      {c && c.tried.length > 0 && asks && (
        <div className="mt-3 text-sm text-fg-muted">
          What it tried:
          <ul className="mt-1 list-disc space-y-1 pl-5 [overflow-wrap:anywhere]">
            {c.tried.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      {c?.run_id && ends && (
        <Link href={runHref(c.run_id)} className={`mt-2 ${linkButton}`}>
          See the run
        </Link>
      )}
      <p role="status" aria-live="polite" className="mt-3 text-sm text-bad empty:hidden" data-testid="keep-ready-problem">
        {problem}
        {problem && needsGithub && (
          <>
            {" "}
            <a href={githubLinkHref(apiBase())} className={linkButton}>
              Link GitHub
            </a>
          </>
        )}
      </p>
    </section>
  );
}
