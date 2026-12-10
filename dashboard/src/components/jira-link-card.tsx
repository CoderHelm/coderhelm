"use client";

// Linking the person's own Jira account, in one place for every page that
// needs it (For you and Navigator). A suggestion is one click ("Yes, that's
// me"); with none, or on "Pick someone else", an inline search over the team's
// Jira users. Both write only this person's own link, never the team's Jira
// connection. A code from a Jira issue stays as the secondary, strongest proof.

import { useEffect, useState } from "react";
import { AtlassianIcon } from "@/components/icons";
import { buttonClass, inputClass } from "@/components/ui";
import { foryouApi, type JiraUserHit } from "@/lib/foryou";

export interface JiraSuggestion {
  account_id: string;
  name: string;
  avatar_url?: string | null;
  why?: string;
  seen_on?: string[];
}

/** The person's picture, or their initials when Jira sent none. */
export function PersonDot({ name, url }: { name?: string | null; url?: string | null }) {
  const initials = (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className="h-8 w-8 shrink-0 rounded-full border border-line object-cover" />
  ) : (
    <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-inset text-xs font-semibold text-fg-secondary">
      {initials || "?"}
    </span>
  );
}

/** Search the site's Jira users; a pick links that person. */
export function JiraPicker({ onPicked }: { onPicked: (name: string) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<JiraUserHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const words = q.trim();
    if (words.length < 2) {
      setHits(null);
      return;
    }
    let live = true;
    const t = window.setTimeout(() => {
      foryouApi.jiraSearch(words).then(
        (r) => live && (setHits(r.users), setError(null)),
        () => live && setError("The search couldn't run. Try again."),
      );
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [q]);
  const pick = async (u: JiraUserHit) => {
    try {
      await foryouApi.jiraPick(u.account_id);
      onPicked(u.name);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "That couldn't be saved.");
    }
  };
  return (
    <div className="space-y-3 text-sm">
      <label className="block">
        <span className="text-fg-secondary">Name or email</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputClass} mt-1`} autoComplete="off" data-testid="fy-change-search" />
      </label>
      {error && (
        <p role="alert" className="text-warn" data-testid="fy-change-error">
          {error}
        </p>
      )}
      {hits && hits.length === 0 && (
        <p className="text-fg-muted" data-testid="fy-change-none">
          No one on your Jira site matches. People show here once CoderHelm has seen them on a ticket.
        </p>
      )}
      {hits && hits.length > 0 && (
        <ul className="divide-y divide-line rounded-lg border border-line" data-testid="fy-change-results">
          {hits.map((u) => (
            <li key={u.account_id} className="flex items-center gap-3 px-3 py-2">
              <PersonDot name={u.name} url={u.avatar_url} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-fg-strong">{u.name}</span>
                {u.email_hint && <span className="block truncate text-xs text-fg-muted">{u.email_hint}</span>}
              </span>
              {u.current ? (
                <span className="text-xs text-fg-muted">Current</span>
              ) : (
                <button type="button" onClick={() => void pick(u)} className={buttonClass("secondary", "sm")} data-testid="fy-change-pick">
                  This is me
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function JiraLinkCard({
  suggestion,
  lead,
  onLinked,
  onDismissed,
  onUseCode,
  testId = "jira-link-card",
}: {
  suggestion: JiraSuggestion | null | undefined;
  /** The one line shown with no suggestion. */
  lead: string;
  onLinked: (name: string) => void;
  /** After "Not me": the page reads again, so the suggestion is gone. */
  onDismissed: () => void;
  /** Link with a code from a Jira issue (the strongest proof). */
  onUseCode?: () => void;
  testId?: string;
}) {
  // A guess with no name has no one to ask about: it is the plain link line.
  if (suggestion && (typeof suggestion.name !== "string" || !suggestion.name.trim())) suggestion = null;
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const yes = async (s: JiraSuggestion) => {
    setBusy(true);
    setError(null);
    try {
      await foryouApi.jiraPick(s.account_id);
      onLinked(s.name);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "That couldn't be saved.");
      setBusy(false);
    }
  };
  const no = async (s: JiraSuggestion) => {
    setBusy(true);
    setError(null);
    try {
      await foryouApi.notMe(s.account_id);
      onDismissed();
    } catch {
      setError("That couldn't be saved.");
    }
    setBusy(false);
  };
  const code = onUseCode && (
    <button type="button" onClick={onUseCode} className="text-left text-xs text-accent underline underline-offset-4 hover:no-underline" data-testid="jira-link-code">
      Link from Jira instead (strongest proof)
    </button>
  );
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-3 text-sm" data-testid={testId}>
      {picking ? (
        <div className="space-y-3" data-testid="jira-link-picker">
          <p className="flex items-center gap-2 font-semibold text-fg-strong">
            <AtlassianIcon /> Which Jira person is you?
          </p>
          <JiraPicker onPicked={onLinked} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => setPicking(false)} className={buttonClass("ghost", "sm")} data-testid="jira-link-back">
              Back
            </button>
            {code}
          </div>
        </div>
      ) : suggestion ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <PersonDot name={suggestion.name} url={suggestion.avatar_url} />
            <p className="min-w-0 flex-1 font-semibold text-fg-strong" data-testid="jira-link-question">
              Are you {suggestion.name} in Jira?
              {suggestion.why && <span className="mt-0.5 block text-xs font-normal text-fg-muted">{suggestion.why}</span>}
              {suggestion.seen_on && suggestion.seen_on.length > 0 && (
                <span className="block text-xs font-normal text-fg-muted" data-testid="fy-seen-on">
                  Seen on {suggestion.seen_on.join(", ")}
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={busy} onClick={() => void yes(suggestion)} className={buttonClass("primary", "sm")} data-testid="jira-link-yes">
              Yes, that&rsquo;s me
            </button>
            <button type="button" disabled={busy} onClick={() => setPicking(true)} className={buttonClass("secondary", "sm")} data-testid="jira-link-pick">
              Pick someone else
            </button>
            <button type="button" disabled={busy} onClick={() => void no(suggestion)} className={buttonClass("ghost", "sm")} data-testid="jira-link-not-me">
              Not me
            </button>
          </div>
          {code}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-fg-secondary" data-testid="jira-link-lead">
              {lead}
            </p>
            <button type="button" onClick={() => setPicking(true)} className={buttonClass("primary", "sm")} data-testid="jira-link-open">
              Link
            </button>
          </div>
          {code}
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-warn" data-testid="jira-link-error">
          {error}
        </p>
      )}
    </div>
  );
}
