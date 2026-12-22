"use client";

// A ticket's details and how CoderHelm would do it, in the ticket drawer of
// Navigator and in For you's give sheet.
//
// The details are read (lib/tickets.ts) and always shown: the description,
// the acceptance criteria, the newest comments, linked tickets, pull
// requests and runs. How CoderHelm would do it costs tokens, so it starts
// collapsed with one button and is made only when that button is pressed;
// one already made is shown as it was saved, with when, and "Redo" when the
// ticket changed since.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Skeleton } from "@/components/skeleton";
import { Time } from "@/components/list/time";
import { buttonClass, focusRing } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { runHref } from "@/lib/links";
import { limitRefusal, notServed, ticketsApi, type Approach, type ApproachView, type TicketDetails } from "@/lib/tickets";
import { RunPlaceChip } from "@/components/run-place";

/** How often a making approach is asked for again, and for how long at most. */
const POLL_MS = 4000;
const POLL_FOR_MS = 6 * 60 * 1000;

function Heading({ id, children, aside }: { id: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h3 id={id} className="text-xs font-medium text-fg-muted">
        {children}
      </h3>
      {aside}
    </div>
  );
}

function SubHeading({ children }: { children: ReactNode }) {
  return <h4 className="text-xs font-medium text-fg-muted">{children}</h4>;
}

/** "acme/web#5" for a pull request's address, or "" for anything else. */
function prShort(url: string): string {
  const m = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull\/(\d+)/.exec(url);
  return m ? `${m[1]}#${m[2]}` : "";
}

/** A ticket's words, kept short: three lines until More. */
function Clamped({ text, testId, lines = 4 }: { text: string; testId?: string; lines?: 3 | 4 | 6 }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 280 || text.split("\n").length > lines;
  const clamp = { 3: "line-clamp-3", 4: "line-clamp-4", 6: "line-clamp-6" }[lines];
  return (
    <div data-testid={testId}>
      <p className={`whitespace-pre-line text-sm text-fg-secondary [overflow-wrap:anywhere] ${long && !open ? clamp : ""}`}>{text}</p>
      {long && (
        <button type="button" onClick={() => setOpen((v) => !v)} className={`mt-1 rounded text-xs text-fg-muted underline underline-offset-4 hover:text-fg ${focusRing}`}>
          {open ? "Less" : "More"}
        </button>
      )}
    </div>
  );
}

/**
 * The description without its acceptance criteria when they are listed on
 * their own below: everything before the criteria's heading.
 */
export function withoutCriteria(description: string, criteria: string[]): string {
  if (!criteria.length) return description;
  const lines = description.split("\n");
  const at = lines.findIndex((l) => /^\s*[#*_]*\s*(acceptance criteri(a|on)|done when)\b/i.test(l));
  return at < 0 ? description : lines.slice(0, at).join("\n").trim();
}

/** The ticket's own words and what is linked to it. */
function Details({ d }: { d: TicketDetails }) {
  const words = withoutCriteria(d.description, d.acceptance);
  const prs = d.pull_requests;
  const runs = d.runs.slice(0, 3);
  return (
    <section aria-labelledby={`ticket-details-${d.key}`} className="space-y-4" data-testid="ticket-details">
      <Heading id={`ticket-details-${d.key}`}>Details</Heading>
      {words ? (
        <Clamped text={words} testId="ticket-description" lines={6} />
      ) : !d.acceptance.length ? (
        <p className="text-sm text-fg-muted" data-testid="ticket-description-empty">
          No description in Jira.
        </p>
      ) : null}
      {d.acceptance.length > 0 && (
        <div className="space-y-1.5" data-testid="ticket-acceptance">
          <SubHeading>Acceptance criteria</SubHeading>
          <ul className="space-y-1">
            {d.acceptance.map((a, i) => (
              <li key={i} className="flex gap-2 text-sm text-fg-secondary [overflow-wrap:anywhere]">
                <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-fg-muted" />
                {a}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="space-y-1.5" data-testid="ticket-comments">
        <SubHeading>Newest comments</SubHeading>
        {d.comments.length === 0 ? (
          <p className="text-sm text-fg-muted">No comments yet.</p>
        ) : (
          <ul className="space-y-2.5">
            {d.comments.map((c, i) => (
              <li key={i} className="rounded-lg border border-line bg-inset px-3 py-2" data-testid="ticket-comment">
                <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-fg-muted">
                  <span className="font-medium text-fg-secondary">{c.author || "Someone"}</span>
                  <Time iso={c.created || null} />
                </p>
                <Clamped text={c.text} lines={3} />
              </li>
            ))}
          </ul>
        )}
      </div>
      {d.linked.length > 0 && (
        <div className="space-y-1.5" data-testid="ticket-linked">
          <SubHeading>Linked tickets</SubHeading>
          <ul className="space-y-1">
            {d.linked.map((l) => (
              <li key={`${l.relation}-${l.key}`} className="text-sm text-fg-secondary [overflow-wrap:anywhere]">
                <span className="text-fg-muted">{l.relation.charAt(0).toUpperCase() + l.relation.slice(1)}</span> <span className="text-data text-fg">{l.key}</span>
                {l.summary ? ` ${l.summary}` : ""}
                {l.status ? <span className="text-fg-muted"> · {l.status}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
      {(prs.length > 0 || runs.length > 0) && (
        <div className="space-y-1.5" data-testid="ticket-work">
          <SubHeading>Pull requests and runs</SubHeading>
          <ul className="space-y-1">
            {prs.map((p) => (
              <li key={p.url} className="text-sm [overflow-wrap:anywhere]">
                <a href={p.url} target="_blank" rel="noreferrer" className={`rounded text-fg-secondary underline underline-offset-4 hover:text-fg ${focusRing}`}>
                  {prShort(p.url) || p.title || "Pull request"}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                {p.title && prShort(p.url) ? <span className="text-fg-muted"> {p.title}</span> : null}
              </li>
            ))}
            {runs.map((r) => (
              <li key={r.run_id} className="text-sm text-fg-muted [overflow-wrap:anywhere]">
                <a href={runHref(r.run_id)} className={`rounded text-fg-secondary underline underline-offset-4 hover:text-fg ${focusRing}`}>
                  Run in {r.repo || "its repository"}
                </a>{" "}
                · {r.status.replace(/_/g, " ")} <Time iso={r.created_at || null} />{" "}
                <RunPlaceChip place={r.place} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {d.unknowns.length > 0 && <p className="text-xs text-fg-muted [overflow-wrap:anywhere]">{d.unknowns.join(" ")}</p>}
    </section>
  );
}

function Items({ title, items, ordered, testId }: { title: string; items: string[]; ordered?: boolean; testId: string }) {
  if (!items.length) return null;
  const List = ordered ? "ol" : "ul";
  return (
    <div className="space-y-1.5" data-testid={testId}>
      <SubHeading>{title}</SubHeading>
      <List className="space-y-1">
        {items.map((s, i) => (
          <li key={i} className="flex gap-2 text-sm text-fg-secondary [overflow-wrap:anywhere]">
            {ordered ? (
              <span aria-hidden="true" className="w-4 shrink-0 text-right text-xs leading-6 text-fg-muted text-numeric">
                {i + 1}
              </span>
            ) : (
              <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-fg-muted" />
            )}
            <span className="min-w-0">{s}</span>
          </li>
        ))}
      </List>
    </div>
  );
}

/** The approach: summary first, then each part, compact. */
function Made({ a }: { a: Approach }) {
  return (
    <div className="space-y-4" data-testid="approach-made">
      <p className="text-sm text-fg [overflow-wrap:anywhere]" data-testid="approach-summary">
        {a.summary}
      </p>
      <Items title="Steps" items={a.steps} ordered testId="approach-steps" />
      {a.files.length > 0 && (
        <div className="space-y-1.5" data-testid="approach-files">
          <SubHeading>Files it expects to change</SubHeading>
          <ul className="space-y-1">
            {a.files.map((f) => (
              <li key={`${f.repo}:${f.path}`} className="[overflow-wrap:anywhere]">
                <span className="text-data text-fg">{f.path}</span>
                {(f.why || f.repo) && <span className="block text-xs text-fg-muted">{[f.why, f.repo].filter(Boolean).join(" · ")}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Items title="Tests" items={a.tests} testId="approach-tests" />
      <Items title="Risks" items={a.risks} testId="approach-risks" />
      <Items title="Questions for you" items={a.questions} testId="approach-questions" />
    </div>
  );
}

/**
 * How CoderHelm would do it: collapsed, one button, made only when pressed.
 * `givable`: the ticket can be given from here, and the give uses the
 * saved approach (the server hands it to the run).
 */
export function HowCoderHelmWould({
  ticketKey,
  initial,
  givable,
}: {
  ticketKey: string;
  initial: ApproachView;
  givable?: boolean;
}) {
  const [view, setView] = useState<ApproachView>(initial);
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollStart = useRef<number | null>(null);

  useEffect(() => {
    setView(initial);
    setOpen(initial.state === "making");
    setError(null);
  }, [ticketKey, initial]);

  // While it is made, ask for the saved one again until it is there.
  useEffect(() => {
    if (view.state !== "making") {
      pollStart.current = null;
      return;
    }
    if (pollStart.current === null) pollStart.current = Date.now();
    let live = true;
    const t = setTimeout(() => {
      if (pollStart.current !== null && Date.now() - pollStart.current > POLL_FOR_MS) {
        setError("It is taking longer than usual. Look again in a few minutes.");
        return;
      }
      ticketsApi.approach(ticketKey).then(
        (v) => live && setView(v),
        () => {},
      );
    }, POLL_MS);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [view, ticketKey]);

  const make = useCallback(
    async (refresh: boolean) => {
      setOpen(true);
      setAsking(true);
      setError(null);
      try {
        setView(await ticketsApi.makeApproach(ticketKey, refresh));
      } catch (e) {
        const limit = limitRefusal(e);
        if (limit) setView((v) => ({ ...v, state: v.approach ? v.state : "failed", limit: true, error: limit }));
        else setError(e instanceof ApiError ? e.message : "That couldn't be asked for. Try again.");
      } finally {
        setAsking(false);
      }
    },
    [ticketKey],
  );

  const show = () => {
    // One already made is shown as saved: no request, no tokens.
    if (view.approach && view.state !== "failed") setOpen(true);
    else if (view.state === "making") setOpen(true);
    else void make(false);
  };

  const saved = !!view.approach && view.state !== "making";
  const making = view.state === "making" || asking;
  const limitWords = view.limit ? view.error : null;

  return (
    <section aria-labelledby={`ticket-approach-${ticketKey}`} className="space-y-3" data-testid="ticket-approach" data-state={making ? "making" : view.state}>
      <Heading id={`ticket-approach-${ticketKey}`}>How CoderHelm would do it</Heading>
      {!open ? (
        <div className="flex flex-col gap-2 rounded-lg border border-line bg-inset p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <p className="min-w-0 text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="approach-on-request">
            {saved && view.made_at ? (
              <>
                Made <Time iso={view.made_at} /> on request. Showing it uses no tokens.
              </>
            ) : (
              "Made only when you ask: what to do, the steps, files and tests. It uses tokens."
            )}
          </p>
          <button type="button" onClick={show} className={`${buttonClass("secondary", "sm")} shrink-0`} data-testid="approach-show">
            Show how CoderHelm would do it
          </button>
        </div>
      ) : (
        <div className="space-y-4 rounded-lg border border-line bg-surface p-4">
          {making && !view.approach && (
            <div className="space-y-2.5" aria-busy="true" data-testid="approach-making">
              <p className="text-sm text-fg-secondary" role="status">
                Working out how CoderHelm would do it, from the ticket and the code map. It takes a minute or two.
              </p>
              <Skeleton className="h-4 w-11/12" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          )}
          {making && view.approach && (
            <p className="text-xs text-fg-muted" role="status" data-testid="approach-redoing">
              Making it again from the ticket as it is now. This one stays until the new one is ready.
            </p>
          )}
          {limitWords && (
            <p className="rounded-md border border-warn-line bg-warn-soft px-3 py-2 text-sm text-fg [overflow-wrap:anywhere]" role="alert" data-testid="approach-limit">
              {limitWords}
            </p>
          )}
          {!limitWords && view.state === "failed" && !view.approach && (
            <div className="space-y-2" data-testid="approach-failed">
              <p className="text-sm text-fg-secondary [overflow-wrap:anywhere]">{view.error ? `It couldn't be made: ${view.error}` : "It couldn't be made."}</p>
              <button type="button" onClick={() => void make(true)} className={buttonClass("secondary", "sm")} data-testid="approach-retry">
                Try again
              </button>
            </div>
          )}
          {error && (
            <p className="text-sm text-fg-secondary [overflow-wrap:anywhere]" role="alert" data-testid="approach-error">
              {error}
            </p>
          )}
          {view.approach && <Made a={view.approach} />}
          {view.approach && (
            <div className="space-y-1 border-t border-line pt-3">
              <p className="min-w-0 text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="approach-footer">
                {view.made_at ? (
                  <>
                    Made <Time iso={view.made_at} />
                  </>
                ) : (
                  "Made on request"
                )}
                {view.changed ? (
                  <>
                    {". "}
                    <span className="text-warn" data-testid="approach-changed">
                      The ticket changed since.
                    </span>{" "}
                    <button type="button" disabled={making} onClick={() => void make(true)} className={`rounded font-medium text-fg-secondary underline underline-offset-4 hover:text-fg disabled:opacity-50 ${focusRing}`} data-testid="approach-redo">
                      Redo
                    </button>
                  </>
                ) : (
                  "."
                )}
              </p>
              {givable && (
                <p className="text-xs text-fg-muted" data-testid="approach-uses">
                  Giving the ticket uses this approach.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * Both sections for one ticket: its details (always) and how CoderHelm
 * would do it (on request). Renders nothing on a server without them.
 */
export function TicketDetailsSections({ ticketKey, open, givable }: { ticketKey: string; open: boolean; givable?: boolean }) {
  const [details, setDetails] = useState<TicketDetails | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "absent" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDetails(null);
    setError(null);
    if (!open || !ticketKey) return;
    setState("loading");
    let live = true;
    ticketsApi.details(ticketKey).then(
      (d) => {
        if (!live) return;
        setDetails(d);
        setState("ok");
      },
      (e) => {
        if (!live) return;
        if (notServed(e)) setState("absent");
        else {
          setError(e instanceof ApiError ? e.message : "The ticket's details couldn't be read.");
          setState("error");
        }
      },
    );
    return () => {
      live = false;
    };
  }, [ticketKey, open]);

  if (state === "absent") return null;
  if (state === "loading")
    return (
      <div className="space-y-2.5" aria-busy="true" data-testid="ticket-details-loading">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>
    );
  if (state === "error" || !details)
    return (
      <p className="text-sm text-fg-muted [overflow-wrap:anywhere]" data-testid="ticket-details-error">
        {error || "The ticket's details couldn't be read."}
      </p>
    );
  return (
    <>
      <Details d={details} />
      <HowCoderHelmWould ticketKey={details.key} initial={details.approach} givable={givable} />
    </>
  );
}
