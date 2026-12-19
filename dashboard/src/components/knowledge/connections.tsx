"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { StatusDot } from "@/components/list/status";
import { Chip, MoreMenu } from "@/components/list";
import { buttonClass, focusRing } from "@/components/ui";
import { MoreButton } from "@/components/more-button";
import { errorMessage } from "@/lib/data-sources";
import { KIND_LABEL, TOKEN_LIMIT_HREF, fixLabel, itemWord, sourceHealth, syncCount, syncingLabel, truncatedLine, type KnowledgeLimits, type RetryState } from "@/lib/knowledge";
import {
  VIA_SHORT,
  dayWords,
  kbPage,
  liveWords,
  nextTryWords,
  pickedWords,
  placeWords,
  relTime,
  viaWords,
  type ConnectionDetail,
  type PageSource,
} from "@/lib/knowledge-page";
import { ProgressBar } from "./add-flow";
import { RetryButton, RetryResult } from "./base-parts";
import { SourceLogo } from "./logos";

// Connections: one row per source with how it connects and whether it is
// up to date; a row opens into the whole story: how and as whom it
// connects, its scopes and token health (for the people who manage it),
// live updates, what was picked, what happens when the person who
// connected it leaves, and the buttons that act on it. While it syncs, the
// row counts what is searchable against the real total, and its button says
// the same; a source past its limit says so, with a way to raise it.

export interface ConnectionActions {
  onSync: (s: PageSource) => void;
  onFix: (s: PageSource) => void;
  onEdit: (s: PageSource) => void;
  onReconnect: (s: PageSource) => void;
  onSignIn: (s: PageSource) => void;
  onSwitch: (s: PageSource, via: "oauth" | "saved_key") => void;
  onPause: (s: PageSource, paused: boolean) => void;
  onRemove: (s: PageSource) => void;
  onNewExport: (s: PageSource) => void;
  /** A large first sync waiting for an admin: start it. */
  onApprove?: (s: PageSource) => void;
  /** Opens the team's sync limits. */
  onRaiseLimit?: () => void;
  /** A stopped source: sync it now. */
  onRetry: (s: PageSource) => void;
  /** Retries pressed on the page, by source id. */
  retries?: Record<string, RetryState>;
}

export function ConnectionRow({
  kbId,
  source,
  canManage,
  limits,
  open,
  onToggle,
  actions,
}: {
  kbId: string;
  source: PageSource;
  canManage: boolean;
  limits: KnowledgeLimits | null;
  open: boolean;
  onToggle: () => void;
  actions: ConnectionActions;
}) {
  const s = source;
  const label = KIND_LABEL[s.kind];
  const health = sourceHealth(s);
  const fix = s.status === "error" ? fixLabel(s) : null;
  const syncing = s.status === "syncing";
  const count = syncCount(s);
  const place = placeWords(s);
  const panelId = `conn-${s.id}`;
  const tone = health.tone === "attention" ? "attention" : health.tone === "success" ? "success" : health.tone === "muted" ? "muted" : "live";
  return (
    <li className={`min-w-0 ${s.status === "error" ? "bg-severe-soft" : ""}`} data-testid="source-card" data-status={s.status} data-kind={s.kind} data-via={s.via ?? ""} data-items={s.items}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3">
        <SourceLogo kind={s.kind} size="md" />
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panelId}
          className={`min-w-0 flex-1 basis-40 rounded text-left ${focusRing}`}
          data-testid="connection-toggle"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold text-fg" title={s.name}>
              {s.name}
            </span>
            <svg aria-hidden="true" viewBox="0 0 16 16" className={`h-3.5 w-3.5 shrink-0 text-fg-subtle transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`}>
              <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <span className="sr-only">{open ? "Hide details" : "Show details"}</span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-fg-muted" data-testid="connection-meta">
            {[label, place, itemWord(s.kind, s.items), s.via ? VIA_SHORT[s.via] : null].filter(Boolean).join(" · ")}
          </span>
          {s.connection === "sign_in" && s.signin && (
            <span className="mt-0.5 block truncate text-xs text-fg-muted" data-testid="source-signin" title={s.signin.account ? `${label} account: ${s.signin.account}` : undefined}>
              Synced with {s.signin.name}&apos;s {label} sign-in
            </span>
          )}
          {s.kind === "archive" && typeof s.options.file_name === "string" && (
            <span className="mt-0.5 block truncate text-xs text-fg-muted" data-testid="archive-file">
              {s.options.file_name}
            </span>
          )}
        </button>
        <span className="flex w-full min-w-0 items-start gap-2 pl-16 text-sm sm:w-auto sm:max-w-[45%] sm:items-center sm:pl-0" data-testid="source-health" aria-live="polite">
          <StatusDot tone={tone} live={health.tone === "live"} className="mt-1.5 sm:mt-0" />
          <span className={`min-w-0 [overflow-wrap:anywhere] sm:truncate ${health.tone === "attention" ? "text-severe-strong" : "text-fg-secondary"}`} title={health.words}>
            {health.words}
          </span>
        </span>
        {canManage && (
          <span className="flex w-full items-center gap-1.5 pl-16 sm:w-auto sm:pl-0" data-testid="row-actions">
            {actions.retries?.[s.id]?.state === "running" ? (
              <RetryButton retry={actions.retries[s.id]} onRetry={() => actions.onRetry(s)} />
            ) : s.status === "error" ? (
              <>
                {s.error?.action === "budget" ? (
                  <Link href={TOKEN_LIMIT_HREF} className={buttonClass("secondary", "sm")} data-testid="source-budget">
                    Raise the limit
                  </Link>
                ) : (
                  fix && (
                    <button type="button" className={buttonClass("primary", "sm")} onClick={() => actions.onFix(s)} data-testid="source-fix">
                      {fix}
                    </button>
                  )
                )}
                <RetryButton retry={actions.retries?.[s.id]} onRetry={() => actions.onRetry(s)} primary={!fix} />
              </>
            ) : s.retrying && !s.paused && !syncing ? (
              <RetryButton retry={actions.retries?.[s.id]} onRetry={() => actions.onRetry(s)} />
            ) : s.status === "approval" ? (
              <button type="button" className={buttonClass("primary", "sm")} onClick={() => actions.onApprove?.(s)} data-testid="source-approve">
                Start sync
              </button>
            ) : s.paused ? (
              <button type="button" className={buttonClass("secondary", "sm")} onClick={() => actions.onPause(s, false)} data-testid="source-resume">
                Resume updates
              </button>
            ) : (
              <button type="button" className={buttonClass("secondary", "sm")} onClick={() => actions.onSync(s)} disabled={syncing} data-testid="source-sync">
                {syncing ? syncingLabel(s) : "Check for changes"}
              </button>
            )}
            <MoreMenu
              compact
              label={`${s.name} actions`}
              buttonLabel={`More for ${s.name}`}
              items={[
                ...(s.kind === "archive"
                  ? [{ label: "Upload a newer export", onSelect: () => actions.onNewExport(s) }]
                  : s.kind === "s3"
                    ? []
                    : [{ label: "Choose pages", onSelect: () => actions.onEdit(s) }]),
                s.paused
                  ? { label: "Resume updates", onSelect: () => actions.onPause(s, false) }
                  : { label: "Pause updates", onSelect: () => actions.onPause(s, true), note: `Stops bringing in changes from ${label}` },
                { label: "Remove", onSelect: () => actions.onRemove(s), danger: true },
              ]}
            />
          </span>
        )}
      </div>
      {actions.retries?.[s.id]?.state === "done" && (
        <div className="px-4 pb-3 pl-20">
          <RetryResult retry={actions.retries[s.id]} />
        </div>
      )}
      {s.truncated && (
        <div className="px-4 pb-3 pl-20 text-xs text-fg-secondary" data-testid="source-truncated" data-reason={s.limit_reason || "source"}>
          <p>{truncatedLine(s, limits)}</p>
          {canManage && actions.onRaiseLimit && (
            <button type="button" className="mt-1 text-xs text-fg underline underline-offset-4 hover:text-fg-strong" onClick={actions.onRaiseLimit} data-testid="source-raise-limit">
              Raise the limit
            </button>
          )}
        </div>
      )}
      {syncing && (
        <div className="px-4 pb-3">
          <ProgressBar value={count ? count.done / count.total : 0} indeterminate={!count || s.progress?.phase === "waiting" || s.progress?.phase === "removing"} />
        </div>
      )}
      {open && <ConnectionPanel id={panelId} kbId={kbId} source={s} canManage={canManage} limits={limits} actions={actions} />}
    </li>
  );
}

function Row({ term, children, testId }: { term: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="grid min-w-0 gap-0.5 py-2 sm:grid-cols-[9rem_1fr] sm:gap-4" data-testid={testId}>
      <dt className="text-xs font-medium text-fg-muted sm:pt-0.5">{term}</dt>
      <dd className="min-w-0 text-sm text-fg-secondary [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function ConnectionPanel({
  id,
  kbId,
  source: s,
  canManage,
  limits,
  actions,
}: {
  id: string;
  kbId: string;
  source: PageSource;
  canManage: boolean;
  limits: KnowledgeLimits | null;
  actions: ConnectionActions;
}) {
  const label = KIND_LABEL[s.kind];
  const [detail, setDetail] = useState<ConnectionDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  useEffect(() => {
    if (!canManage) return;
    let live = true;
    kbPage
      .connection(kbId, s.id)
      .then((d) => live && setDetail(d))
      .catch((e) => live && setDetailError(errorMessage(e, "Couldn't read the connection.")));
    return () => {
      live = false;
    };
    // Read again after a sync used the connection.
  }, [canManage, kbId, s.id, s.connected_used_at, s.via]);
  const via = detail?.via || s.via || "";
  const who = s.signin?.name || detail?.by || "";
  const switchTo = [
    ...(detail?.switch.oauth ? [{ label: `Use the team's ${label} sign-in`, onSelect: () => actions.onSwitch(s, "oauth") }] : []),
    ...(detail?.switch.saved_key ? [{ label: "Use the saved API token", onSelect: () => actions.onSwitch(s, "saved_key") }] : []),
    ...(detail?.switch.my_sign_in || s.via === "sign_in" ? [{ label: `Use my own ${label} sign-in`, onSelect: () => actions.onSignIn(s) }] : []),
  ];
  const canReconnect = via === "oauth";
  return (
    <div id={id} className="border-t border-line bg-inset px-4 pb-4 pt-1" data-testid="connection-panel">
      <dl className="divide-y divide-line">
        <Row term="How" testId="conn-how">
          {viaWords({ ...s, via: via as PageSource["via"] })}
          {via === "oauth" && <span className="text-fg-subtle"> (OAuth)</span>}
        </Row>
        {canManage && (
          <Row term="Whose" testId="conn-whose">
            {detail ? (
              <>
                {detail.by ? `Connected by ${detail.by}` : via === "saved_key" ? "Saved for the team" : "Not recorded"}
                {detail.connected_at && ` on ${dayWords(detail.connected_at)}`}
                {detail.account && <span className="text-fg-muted"> · as {detail.account}</span>}
              </>
            ) : detailError ? (
              <span className="text-severe">{detailError}</span>
            ) : (
              <span className="text-fg-subtle">Reading…</span>
            )}
          </Row>
        )}
        {canManage && detail?.token && (
          <>
            <Row term="Token" testId="conn-token">
              {detail.token.status === "working" ? (
                <span className="inline-flex items-center gap-2">
                  <StatusDot tone="success" />
                  Working. It renews on its own{detail.token.expires_at ? `; the current one expires ${relTime(detail.token.expires_at)}` : ""}.
                </span>
              ) : (
                <span className="inline-flex items-start gap-2 text-severe-strong">
                  <StatusDot tone="attention" className="mt-1.5" />
                  Stopped{detail.token.status_reason ? `: ${detail.token.status_reason}` : ""}. Reconnect {label} to sign in again.
                </span>
              )}
            </Row>
            {detail.token.scopes.length > 0 && (
              <Row term="Scopes" testId="conn-scopes">
                <span className="flex min-w-0 flex-wrap gap-1.5">
                  {detail.token.scopes.map((sc) => (
                    <Chip key={sc} tone="neutral">
                      {sc}
                    </Chip>
                  ))}
                </span>
              </Row>
            )}
          </>
        )}
        <Row term="Live updates" testId="conn-live">
          {liveWords(s)}
        </Row>
        <Row term="Last checked" testId="conn-checked">
          {s.last_sync_at ? `${relTime(s.last_sync_at)}` : "Not yet"}
          {s.last_success_at && s.last_success_at !== s.last_sync_at && <span className="text-fg-muted"> · last worked {relTime(s.last_success_at)}</span>}
        </Row>
        <Row term="Picked" testId="conn-picked">
          <Picked s={s} />
        </Row>
        {(s.waiting_items ?? 0) > 0 && (
          <Row term="Waiting to retry" testId="conn-waiting">
            {KIND_LABEL[s.kind]} slowed CoderHelm down for {itemWord(s.kind, s.waiting_items ?? 0)} (a rate limit or a busy server). They&apos;re read again on their own, {nextTryWords(s.next_retry_at)}.
          </Row>
        )}
        {s.failed_items > 0 && s.status !== "error" && (
          <Row term="Couldn't read">
            {itemWord(s.kind, s.failed_items)} couldn&apos;t be read. They&apos;re tried again on the next check.
          </Row>
        )}
        {canManage && (
          <Row term={who ? `If ${who.split(/[ @]/)[0]} leaves` : "If they leave"} testId="conn-leaves">
            {detail?.if_they_leave ?? (via === "sign_in" ? `It uses ${who || "a member"}'s own sign-in; any admin can sign in again to take it over.` : "It belongs to the team.")}
          </Row>
        )}
      </dl>
      {canManage && (
        <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2" data-testid="connection-actions">
          {s.kind === "archive" ? (
            <button type="button" className={buttonClass("secondary", "sm")} onClick={() => actions.onNewExport(s)}>
              Upload a newer export
            </button>
          ) : s.kind !== "s3" ? (
            <button type="button" className={buttonClass("secondary", "sm")} onClick={() => actions.onEdit(s)} data-testid="source-edit">
              Change pages
            </button>
          ) : null}
          {canReconnect && (
            <button type="button" className={buttonClass("secondary", "sm")} onClick={() => actions.onReconnect(s)} data-testid="source-reconnect">
              Reconnect
            </button>
          )}
          {switchTo.length > 0 && (
            <MoreMenu compact={false} label="Change connection" buttonLabel="Change connection" items={switchTo} />
          )}
        </div>
      )}
    </div>
  );
}

/** What was picked: two names, then a "3 more pages" button that lists the rest. */
function Picked({ s }: { s: Parameters<typeof pickedWords>[0] }) {
  const [all, setAll] = useState(false);
  const sel = s.selection ?? [];
  // A bucket, a file or nothing picked are said in a few words already.
  if (sel.length <= 2 || (s.kind === "s3" && typeof s.options?.bucket === "string") || (s.kind === "archive" && typeof s.options?.file_name === "string")) return <>{pickedWords(s)}</>;
  const names = (all ? sel : sel.slice(0, 2)).map((x) => x.title || x.id);
  const kids = sel.some((x) => x.include_children) ? " · includes new pages inside" : "";
  return (
    <>
      {names.join(", ")}{" "}
      <MoreButton hidden={sel.length - 2} noun="item" open={all} onToggle={() => setAll((v) => !v)} testId="conn-picked-more" />
      {kids}
    </>
  );
}
