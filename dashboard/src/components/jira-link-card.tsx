"use client";

// Linking the person's own Jira account, in one place for every page that
// needs it (For you and Navigator). A suggestion is one click ("Yes, that's
// me"); with none, or on "Someone else", an inline search over the team's
// Jira users. Both write only this person's own link, never the team's Jira
// connection. A code from a Jira issue stays as the secondary, strongest proof.

import { useEffect, useState } from "react";
import { AtlassianIcon } from "@/components/icons";
import { buttonClass, inputClass, linkButton } from "@/components/ui";
import { foryouApi, pickWords, type JiraUserHit, type PickAnswer } from "@/lib/foryou";

export interface JiraSuggestion {
  account_id: string;
  name: string;
  avatar_url?: string | null;
  why?: string;
  /** Why this account: "Your email x looks like Name". */
  reason?: string;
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

/** The best guesses first, with why; typing only narrows the list. A pick links that person. */
export function JiraPicker({ onPicked }: { onPicked: (name: string, answer?: PickAnswer) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<JiraUserHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [noEmails, setNoEmails] = useState(false);
  useEffect(() => {
    const words = q.trim();
    let live = true;
    // Nothing typed: the top guesses now. Typed: narrowed after a short pause.
    const t = window.setTimeout(
      () => {
        foryouApi.jiraSearch(words.length < 2 ? "" : words).then(
          (r) => live && (setHits(r.users), setNoEmails(r.emails_seen === false), setError(null)),
          () => live && setError("The list couldn't load. Try again."),
        );
      },
      words.length < 2 ? 0 : 250,
    );
    return () => {
      live = false;
      window.clearTimeout(t);
    };
  }, [q]);
  const pick = async (u: JiraUserHit) => {
    setBusy(u.account_id);
    setError(null);
    try {
      const r = await foryouApi.jiraPick(u.account_id);
      onPicked(r.name || u.name, r);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "That couldn't be saved.");
      setBusy(null);
    }
  };
  return (
    <div className="space-y-3 text-sm">
      {error && (
        <p role="alert" className="text-warn" data-testid="fy-change-error">
          {error}
        </p>
      )}
      {hits === null && !error && (
        <p className="text-fg-muted" role="status" data-testid="fy-change-loading">
          Finding the likeliest people&hellip;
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
            <li key={u.account_id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2" data-testid="fy-change-row">
              <PersonDot name={u.name} url={u.avatar_url} />
              <span className="min-w-0 flex-1 basis-40">
                <span className="block break-words font-medium text-fg-strong">{u.name}</span>
                {u.reason && u.reason !== "Not linked to anyone yet" && (
                  <span className="block break-words text-xs text-fg-secondary" data-testid="fy-change-reason">
                    {u.reason}
                  </span>
                )}
                {u.email_hint && <span className="block break-words text-xs text-fg-muted">{u.email_hint}</span>}
              </span>
              {u.current ? (
                <span className="text-xs text-fg-muted">Current</span>
              ) : (
                <button type="button" disabled={busy !== null} onClick={() => void pick(u)} className={buttonClass("secondary", "sm")} data-testid="fy-change-pick">
                  {busy === u.account_id ? "Linking…" : "This is me"}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {noEmails && (
        <p className="text-xs text-fg-muted" data-testid="fy-change-no-emails">
          Jira hasn&rsquo;t shared email addresses with CoderHelm, so these guesses come from names, not your email.
        </p>
      )}
      <label className="block">
        <span className="text-fg-secondary">Not listed? Narrow by name or email</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputClass} mt-1`} autoComplete="off" data-testid="fy-change-search" />
      </label>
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
  /** `words` is what to say: "Linked as …" only when the pick is enough to act. */
  onLinked: (name: string, words?: string) => void;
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
  // The answer to Yes or a pick, shown at once: the card never waits on the
  // page reading again, and its buttons are never left greyed.
  const [done, setDone] = useState<string | null>(null);
  const linkedNow = (name: string, answer?: PickAnswer) => {
    // "Linked as" only when the server's identity says it is enough to act.
    const w = pickWords(name, answer);
    setDone(w.text);
    setBusy(false);
    setPicking(false);
    onLinked(name, w.text);
  };
  const yes = async (s: JiraSuggestion) => {
    setBusy(true);
    setError(null);
    try {
      const r = await foryouApi.jiraPick(s.account_id);
      linkedNow(r.name || s.name, r);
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
      Use a code from a Jira issue instead
    </button>
  );
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-3 text-sm" data-testid={testId}>
      {done ? (
        <p className="flex items-center gap-2 font-semibold text-fg-strong" role="status" data-testid="jira-link-done">
          <AtlassianIcon /> {done}
        </p>
      ) : picking ? (
        <div className="space-y-3" data-testid="jira-link-picker">
          <p className="flex items-center gap-2 font-semibold text-fg-strong">
            <AtlassianIcon /> Which Jira person is you?
          </p>
          <JiraPicker onPicked={linkedNow} />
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
            <p className="min-w-0 flex-1 break-words font-semibold text-fg-strong" data-testid="jira-link-question">
              Are you {suggestion.name} in Jira?
              {(suggestion.reason || suggestion.why) && (
                <span className="mt-0.5 block text-xs font-normal text-fg-muted" data-testid="jira-link-reason">
                  {suggestion.reason || suggestion.why}
                </span>
              )}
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
              Someone else
            </button>
            <button type="button" disabled={busy} onClick={() => void no(suggestion)} className={`${linkButton} text-xs`} data-testid="jira-link-not-me">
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
