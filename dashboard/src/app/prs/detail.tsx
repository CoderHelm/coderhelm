"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, type PrDetail, type PrRow, type PrTimelineEvent } from "@/lib/api";
import { Chip, ShapeIcon, StatusText, Time, TONES, type Shape, type Tone } from "@/components/list";
import { ChevronRightIcon } from "@/components/icons";
import { AfterDeployPanel } from "@/components/after-deploy";
import { SectionHeading } from "@/components/page";
import { useCan } from "@/hooks/use-can";
import { CoderHelmAvatar } from "@/components/support";
import { RiskCard } from "@/components/risk/card";
import { KeepReadyCard } from "@/components/keep-ready/card";
import { focusRing, linkButton, secondaryButton } from "@/components/ui";
import { actorWords, foldTimeline, isCoderHelm, ledgerLook, ledgerShares, longSecs, nextActor, RULE_WORDS, stateLook, type TimelineItem } from "./model";
import { runHref, reviewSessionHref } from "@/lib/links";

/** How often an open pull request is read again while the tab is visible. */
const DETAIL_POLL_MS = 15_000;

const MARK: Record<string, { shape: Shape; tone: Tone; words: string }> = {
  done: { shape: "check", tone: "success", words: "Done" },
  waiting: { shape: "ring", tone: "waiting", words: "Waiting" },
  blocked: { shape: "cross", tone: "danger", words: "Blocked" },
  none: { shape: "square", tone: "muted", words: "Not needed" },
};

type Filter = "all" | "people" | "coderhelm" | "checks";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "people", label: "People" },
  { value: "coderhelm", label: "CoderHelm" },
  { value: "checks", label: "Checks" },
];

function keep(filter: Filter, e: PrTimelineEvent): boolean {
  if (filter === "all") return true;
  const helm = isCoderHelm(e.actor, e.coderhelm) || !!e.run_id;
  if (filter === "coderhelm") return helm;
  if (filter === "checks") return e.kind === "check" || e.kind === "queue";
  return !helm && e.kind !== "check" && e.actor !== "ci";
}

/**
 * One pull request beside the list (wide screens) or over it (a phone, full
 * screen): what it needs, its path to merge, who held it and for how long,
 * and what happened, with CoderHelm's runs folded.
 */
export function PrDetailPanel({
  row,
  prKey,
  viewer,
  overlay,
  onClose,
}: {
  /** The list's row, shown at once while the detail loads. */
  row: PrRow | undefined;
  prKey: { repo: string; number: number };
  viewer?: string | null;
  /** Drawn over the page (a phone or a narrow window): traps focus. */
  overlay: boolean;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<PrDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const { repo, number } = prKey;
  const { can } = useCan();

  useEffect(() => {
    let live = true;
    setDetail(null);
    setError(null);
    setMissing(false);
    const load = () =>
      api
        .getPr(repo, number)
        .then((d) => {
          if (!live) return;
          setDetail(d);
          setError(null);
        })
        .catch((e) => {
          if (!live) return;
          if (e instanceof ApiError && e.status === 404) setMissing(true);
          else setError(e instanceof Error ? e.message : String(e));
        });
    load();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, DETAIL_POLL_MS);
    return () => {
      live = false;
      window.clearInterval(id);
    };
  }, [repo, number]);

  // Opening moves focus to the heading.
  useEffect(() => {
    heading.current?.focus();
  }, [repo, number]);

  // Over the page, Tab stays inside the panel.
  useEffect(() => {
    if (!overlay) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !box.current) return;
      const f = Array.from(box.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),[tabindex='0'],h2[tabindex]"));
      if (f.length === 0) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const body = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = body;
    };
  }, [overlay]);

  const pr = detail?.pr ?? row;
  const look = stateLook(pr?.state, pr?.state_label, pr?.status);
  const headingId = "pr-detail-heading";
  const close = (
    <button
      type="button"
      onClick={onClose}
      aria-label="Close the pull request"
      aria-keyshortcuts="Escape"
      className={`inline-flex h-11 min-w-11 shrink-0 items-center justify-center rounded-lg px-3 text-sm text-fg-secondary hover:bg-control hover:text-fg ${focusRing}`}
    >
      Close
    </button>
  );

  return (
    <div
      ref={box}
      role={overlay ? "dialog" : "region"}
      aria-modal={overlay || undefined}
      aria-labelledby={headingId}
      data-testid="pr-detail"
      className={
        overlay
          ? "fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-canvas p-4 sm:left-auto sm:w-[34rem] sm:border-l sm:border-line sm:shadow-2xl"
          : "sticky top-4 max-h-[calc(100dvh-2rem)] min-w-0 overflow-y-auto rounded-lg border border-line bg-raised/40 p-4"
      }
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs text-fg-muted">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              {repo}#{number}
            </span>
            {pr?.head && pr.base && (
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {pr.head} into {pr.base}
              </span>
            )}
            {detail?.synced_at && (
              <span>
                synced <Time iso={detail.synced_at} />
              </span>
            )}
          </p>
          <h2 id={headingId} ref={heading} tabIndex={-1} className="mt-1 text-lg font-semibold text-fg-strong [overflow-wrap:anywhere] focus:outline-none">
            {pr?.title || `${repo}#${number}`}
          </h2>
        </div>
        {close}
      </div>

      {/* A merged change is still watched after its row has left the list. */}
      <div className="mt-3 empty:hidden">
        <AfterDeployPanel repo={repo} pr={number} canAct={can("runs")} level={3} />
      </div>

      {missing ? (
        <p className="mt-4 text-sm text-fg-secondary" data-testid="pr-detail-missing">
          This pull request isn&apos;t open in your team&apos;s repos any more, or it was never one of them.
        </p>
      ) : (
        <>
          {pr && (
            <div className="mt-3 min-w-0 rounded-lg border border-line bg-canvas/60 p-3">
              <StatusText look={look} />
              <p className={`mt-1.5 text-base font-medium [overflow-wrap:anywhere] ${TONES[look.tone].text}`} data-testid="pr-detail-needs">
                {pr.next?.text}
              </p>
              <p className="mt-1 text-sm text-fg-muted">
                Next: <span className="text-fg-secondary">{nextActor(pr, viewer)}</span>
                {pr.next?.rule && <> · {RULE_WORDS[pr.next.rule] ?? pr.next.rule}</>}
                {pr.next?.since && (
                  <>
                    {" "}
                    · since <Time iso={pr.next.since} />
                  </>
                )}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {pr.url && (
                  <a href={pr.url} target="_blank" rel="noreferrer" className={`${secondaryButton} min-h-11 sm:min-h-9`}>
                    Open on GitHub<span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
                {pr.coderhelm?.run_id && (
                  <Link href={runHref(pr.coderhelm.run_id)} className={`${secondaryButton} min-h-11 sm:min-h-9`}>
                    CoderHelm&apos;s run
                  </Link>
                )}
                {pr.coderhelm?.session_id && (
                  <Link href={reviewSessionHref(pr.coderhelm.session_id)} className={`${secondaryButton} min-h-11 sm:min-h-9`}>
                    CoderHelm&apos;s review
                  </Link>
                )}
              </div>
            </div>
          )}

          {pr && !isCoderHelm(pr.author?.login ?? "", false) && <KeepReadyCard repo={repo} number={number} className="mt-3" />}

          {pr && <RiskCard repo={repo} number={number} className="mt-3" />}

          {error && (
            <p role="alert" className="mt-3 text-sm text-bad">
              Couldn&apos;t read this pull request: {error}
            </p>
          )}

          {!detail && !error && (
            <p role="status" className="mt-4 text-sm text-fg-muted">
              Reading the pull request…
            </p>
          )}

          {detail && (
            <>
              <Checklist detail={detail} />
              <Ledger detail={detail} />
              <Timeline detail={detail} />
              <Links pr={detail.pr} />
              <People pr={detail.pr} />
            </>
          )}
        </>
      )}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <SectionHeading level={3} className="mb-2 mt-5">
      {children}
    </SectionHeading>
  );
}

function Checklist({ detail }: { detail: PrDetail }) {
  if (!detail.checklist?.length) return null;
  return (
    <section aria-label="Path to merge">
      <SectionTitle>Path to merge</SectionTitle>
      <ul className="space-y-1.5" data-testid="pr-checklist">
        {detail.checklist.map((c) => {
          const m = MARK[c.mark] ?? MARK.none;
          return (
            <li key={c.key} className="flex min-w-0 items-start gap-2 text-sm" data-mark={c.mark}>
              <ShapeIcon shape={m.shape} tone={m.tone} live={false} className="mt-1" />
              <span className="sr-only">{m.words}: </span>
              <span className="min-w-0 flex-1 text-fg-secondary [overflow-wrap:anywhere]">
                {c.text}
                {c.source && <span className="text-fg-muted"> ({RULE_WORDS[c.source] ?? c.source})</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const BAR: Record<Tone, string> = {
  live: "bg-info-solid",
  queued: "bg-info-solid/60",
  waiting: "bg-warn-solid",
  attention: "bg-severe-solid",
  success: "bg-good-solid",
  merged: "bg-done-solid",
  danger: "bg-bad-solid",
  info: "bg-accent-solid",
  neutral: "bg-fg-muted",
  muted: "bg-line-emphasis",
};

/** Who held the turn, for how long: one bar, and the same in words under it. */
function Ledger({ detail }: { detail: PrDetail }) {
  const shares = ledgerShares(detail);
  if (shares.length === 0) return null;
  const words = shares.map((s) => `${ledgerLook(s.who).label} ${longSecs(s.secs)}`).join(", ");
  return (
    <section aria-label="Wait ledger" data-testid="pr-ledger">
      <SectionTitle>Wait ledger · open {longSecs(detail.ledger.open_secs)}</SectionTitle>
      <div role="img" aria-label={`Who held it: ${words}`} className="flex h-3 w-full overflow-hidden rounded-full bg-control">
        {shares.map((s, i) => (
          <span
            key={s.who}
            className={`${BAR[ledgerLook(s.who).tone]} ${i ? "border-l border-canvas" : ""} ${s.who === "nobody" ? "bg-[repeating-linear-gradient(45deg,transparent_0_3px,rgba(0,0,0,.35)_3px_6px)]" : ""}`}
            style={{ width: `${Math.max(s.pct, 1.5)}%` }}
          />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-secondary">
        {shares.map((s) => {
          const l = ledgerLook(s.who);
          return (
            <li key={s.who} className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={`inline-block h-2 w-2 rounded-sm ${BAR[l.tone]}`} />
              {l.label} {longSecs(s.secs)}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function EventLine({ e }: { e: PrTimelineEvent }) {
  const helm = isCoderHelm(e.actor, e.coderhelm);
  return (
    <li className="flex min-w-0 items-start gap-2 py-1 text-sm">
      {helm ? <CoderHelmAvatar /> : <span aria-hidden="true" className="mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full bg-neutral-solid" />}
      <span className="min-w-0 flex-1 text-fg-secondary [overflow-wrap:anywhere]">
        <span className="font-medium text-fg">{helm ? "CoderHelm" : e.actor === "ci" ? "CI" : `@${e.actor}`}</span> {e.text}
      </span>
      <Time iso={e.at} className="shrink-0 text-xs text-fg-muted" />
    </li>
  );
}

function RunBlock({ item }: { item: Extract<TimelineItem, { kind: "run" }> }) {
  const [open, setOpen] = useState(item.status === "running");
  const id = `run-${item.runId}`;
  return (
    <li className="my-1 rounded-lg border border-info-line bg-info-soft" data-testid="pr-run-block">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-2 text-left text-sm text-fg-secondary sm:min-h-9 ${focusRing}`}
      >
        <span aria-hidden="true" className={`shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`}>
          <ChevronRightIcon />
        </span>
        <CoderHelmAvatar />
        <span className="min-w-0 flex-1 truncate">
          {item.title}
          <span className="text-fg-muted"> · {item.events.length} {item.events.length === 1 ? "step" : "steps"}</span>
        </span>
        {item.status && <Chip tone={item.status === "running" ? "live" : item.status === "failed" ? "danger" : "neutral"}>{item.status}</Chip>}
      </button>
      {open && (
        <div id={id} className="border-t border-info-line px-2 pb-2">
          <ul>
            {item.events.map((e, i) => (
              <EventLine key={`${e.at}-${i}`} e={e} />
            ))}
          </ul>
          {item.url && (
            <Link href={item.url} className={`${linkButton} !text-xs`}>
              The whole run
            </Link>
          )}
        </div>
      )}
    </li>
  );
}

function Timeline({ detail }: { detail: PrDetail }) {
  const [filter, setFilter] = useState<Filter>("all");
  const items = foldTimeline({
    runs: detail.runs,
    timeline: (detail.timeline ?? []).filter((e) => keep(filter, e)),
  }).filter((i) => i.kind === "event" || filter === "all" || filter === "coderhelm");
  return (
    <section aria-label="Timeline" data-testid="pr-timeline">
      <SectionTitle>Timeline</SectionTitle>
      <div role="group" aria-label="Show in the timeline" className="mb-2 inline-flex max-w-full flex-wrap gap-0.5 rounded-lg border border-line-strong bg-raised p-0.5">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={`inline-flex min-h-11 items-center rounded-md px-2.5 text-sm sm:min-h-8 ${
              filter === f.value ? "bg-inverse font-medium text-fg-inverse" : "text-fg-muted hover:bg-control hover:text-fg"
            } ${focusRing}`}
          >
            {f.label}
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-fg-muted">Nothing of this kind happened on it yet.</p>
      ) : (
        <ul>
          {items.map((it, i) =>
            it.kind === "run" ? <RunBlock key={it.runId} item={it} /> : <EventLine key={`${it.event.at}-${i}`} e={it.event} />,
          )}
        </ul>
      )}
    </section>
  );
}

function Links({ pr }: { pr: PrRow }) {
  if (!pr.links?.length) return null;
  const words: Record<string, string> = { stack_base: "Stacked on", stack_child: "Stacked under it", plan: "Same plan", depends: "Waits on" };
  return (
    <section aria-label="Linked pull requests">
      <SectionTitle>Links</SectionTitle>
      <ul className="space-y-1.5 text-sm">
        {pr.links.map((l) => (
          <li key={`${l.kind}-${l.repo}-${l.number}`} className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-fg-muted">{words[l.kind] ?? l.kind}</span>
            {l.url ? (
              <a href={l.url} target="_blank" rel="noreferrer" className={`${linkButton} min-w-0`}>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {l.repo}#{l.number}
                </span>
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              <span className="min-w-0 text-fg-secondary [overflow-wrap:anywhere]">
                {l.repo}#{l.number}
              </span>
            )}
            {l.state && <StatusText look={stateLook(l.state)} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function People({ pr }: { pr: PrRow }) {
  const people = pr.people ?? [];
  const helmAuthor = isCoderHelm(pr.author?.login, pr.author?.coderhelm);
  return (
    <section aria-label="People">
      <SectionTitle>People</SectionTitle>
      <ul className="space-y-1.5 text-sm">
        <li className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-fg-muted">Author</span>
          {helmAuthor ? (
            <span className="inline-flex items-center gap-1.5 text-fg">
              <CoderHelmAvatar /> CoderHelm <Chip tone="live">AI</Chip>
              {pr.for && <span className="text-fg-secondary">for @{pr.for}</span>}
            </span>
          ) : (
            <span className="text-fg">@{pr.author?.login}</span>
          )}
        </li>
        {people
          .filter((p) => p.login !== pr.author?.login)
          .map((p) => (
            <li key={p.login} className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="text-fg">{isCoderHelm(p.login, p.coderhelm) ? "CoderHelm" : `@${p.login}`}</span>
              <span className="text-fg-muted">{p.roles.join(", ")}</span>
            </li>
          ))}
        <li className="text-fg-muted">
          Turn: <span className="text-fg-secondary">{(pr.next?.from ?? []).map((w) => actorWords(w)).join(", ") || "nobody"}</span>
        </li>
      </ul>
    </section>
  );
}
