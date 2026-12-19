"use client";

// A voyage synced with a Jira epic: the rail's card (synced with which
// epic, when it was last read, two-way or one-way, why it can't read, each
// clash with both values and the two keeps, Sync now) and the settings row
// that links or unlinks an epic.

import { useState } from "react";
import type { EpicSync, SyncConflict, Voyage } from "@/lib/voyages";
import { SectionHeading, cardClass } from "@/components/page";
import { buttonClass, focusRing, inputClass } from "@/components/ui";
import { clashTitle, epicKeyOk, keptLine, syncHeadline, syncMeta } from "@/lib/epic-sync";

/** Runs one sync action; `done` is the toast. */
export type SyncEpic = (body: EpicSync, done: string) => Promise<boolean>;

/** The epic's address, from the sync state. */
function EpicLink({ v }: { v: Voyage }) {
  const key = v.sync?.parent_key || v.settings.tracker?.jira_epic || "";
  if (!v.sync?.parent_url) return <span className="font-medium">{key}</span>;
  return (
    <a href={v.sync.parent_url} target="_blank" rel="noreferrer" className={`rounded font-medium text-accent underline decoration-accent-line underline-offset-4 hover:text-accent-strong ${focusRing}`}>
      {key}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Clash({ c, act, busy }: { c: SyncConflict; act: SyncEpic; busy: string | null }) {
  const keep = (side: "jira" | "coderhelm") =>
    act({ action: "keep", conflict: c.id, keep: side }, side === "jira" ? `Kept Jira’s for ${c.key}.` : `Kept the voyage’s for ${c.key}.`);
  const epicStatus = c.field === "epic_status";
  const jiraLabel = epicStatus ? "Pause the voyage" : c.field === "status" || c.field === "epic" ? "Keep Jira’s (stops the run)" : "Keep Jira’s";
  const oursLabel = epicStatus ? "Keep going" : "Keep the voyage’s";
  const waiting = !c.kept;
  return (
    <li className="py-3 first:pt-0 last:pb-0" data-testid="sync-clash">
      <p className="text-sm font-medium text-fg">{clashTitle(c)}</p>
      <dl className="mt-1.5 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5 text-xs">
        <dt className="text-fg-muted">Jira</dt>
        <dd className="min-w-0 text-fg [overflow-wrap:anywhere]">{c.jira}</dd>
        <dt className="text-fg-muted">This voyage</dt>
        <dd className="min-w-0 text-fg [overflow-wrap:anywhere]">{c.coderhelm}</dd>
      </dl>
      <p className="mt-1.5 text-xs text-fg-muted">{keptLine(c)}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {c.kept !== "jira" && (
          <button type="button" className={buttonClass(waiting ? "primary" : "secondary", "sm")} disabled={busy === "epic"} onClick={() => keep("jira")}>
            {jiraLabel}
          </button>
        )}
        {c.kept !== "coderhelm" && (
          <button type="button" className={buttonClass("secondary", "sm")} disabled={busy === "epic"} onClick={() => keep("coderhelm")}>
            {oursLabel}
          </button>
        )}
      </div>
    </li>
  );
}

/** The rail's Jira card for a voyage synced with an epic. */
export function EpicSyncCard({ v, act, busy }: { v: Voyage; act?: SyncEpic; busy: string | null }) {
  const s = v.sync;
  if (!s) return null;
  const head = syncHeadline(s);
  const conflicts = s.conflicts ?? [];
  const dot = head.tone === "good" ? "bg-good-solid" : head.tone === "warn" ? "bg-warn-solid" : "bg-bad-solid";
  return (
    <section className={cardClass} data-testid="rail-sync">
      <div className="flex items-center justify-between gap-2">
        <SectionHeading>Jira</SectionHeading>
        {act && (
          <button type="button" className={buttonClass("secondary", "sm")} disabled={busy === "epic"} onClick={() => act({ action: "sync_now" }, "Read the epic again.")} data-testid="sync-now">
            {busy === "epic" ? "Syncing…" : "Sync now"}
          </button>
        )}
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-2 text-sm text-fg" data-testid="sync-headline">
        <span className={`inline-block size-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
        <span>
          {head.text} <EpicLink v={v} />
          {conflicts.length > 0 && <span className="text-fg-muted"> · {conflicts.length === 1 ? "1 clash" : `${conflicts.length} clashes`}</span>}
        </span>
      </p>
      <p className="mt-1 text-xs text-fg-muted text-numeric">{syncMeta(s)}</p>
      {s.reason && <p className="mt-2 rounded-md bg-inset px-2.5 py-2 text-xs text-fg [overflow-wrap:anywhere]" data-testid="sync-reason">{s.reason}</p>}
      {s.last_change && !s.reason && <p className="mt-1 text-xs text-fg-muted">{s.last_change}</p>}
      {conflicts.length > 0 && act && (
        <ul className="mt-3 divide-y divide-line border-t border-line pt-3" aria-label="Clashes with Jira">
          {conflicts.map((c) => (
            <Clash key={c.id} c={c} act={act} busy={busy} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** Settings: sync with an epic, or stop. */
export function EpicSettings({ v, editable, act, busy }: { v: Voyage; editable: boolean; act: SyncEpic; busy: string | null }) {
  const [key, setKey] = useState("");
  const epic = v.settings.tracker?.jira_epic;
  const valid = epicKeyOk(key);
  if (epic && v.sync?.status !== "off") {
    return (
      <div className="space-y-2" data-testid="epic-settings">
        <p className="text-sm text-fg">
          Synced with <EpicLink v={v} />
          {v.sync?.epic_title ? <> “{v.sync.epic_title}”</> : null}.
        </p>
        <p className="text-xs text-fg-muted">Jira owns each issue’s summary, description, assignee, rank and estimate, and which issues are in the epic. The voyage keeps run state and its order links. Nothing is ever deleted on either side.</p>
        <button
          type="button"
          className={buttonClass("secondary", "sm")}
          disabled={!editable || busy === "epic"}
          onClick={() => act({ action: "unlink" }, `Stopped syncing with ${epic}. Both sides keep what they have.`)}
          data-testid="epic-unlink"
        >
          Stop syncing
        </button>
      </div>
    );
  }
  return (
    <form
      className="space-y-2"
      data-testid="epic-settings"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) act({ action: "link", epic: key.trim().toUpperCase() }, `Synced with ${key.trim().toUpperCase()}. Its issues are the voyage’s items.`);
      }}
    >
      <p className="text-xs text-fg-muted">Its child issues become this voyage’s items, in rank order with their “blocks” links, and changes on either side follow. An epic syncs with one voyage.</p>
      <div className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="epic-key">Epic key</label>
        <input id="epic-key" className={`${inputClass} w-36`} placeholder="ACME-511" value={key} onChange={(e) => setKey(e.target.value)} disabled={!editable} autoComplete="off" />
        <button type="submit" className={buttonClass("primary", "sm")} disabled={!editable || !valid || busy === "epic"} data-testid="epic-link">
          {busy === "epic" ? "Syncing…" : "Sync with the epic"}
        </button>
      </div>
    </form>
  );
}
