"use client";

// Confirm your Jira account, in place. Giving a ticket needs Jira itself to
// say which account is yours (only a ticket's assignee gives it), and a
// pick or a match isn't that. When a give answers `needs: "jira_proof"`,
// the sheet shows this instead of sending the person to another page: one
// click with Atlassian sign-in when the install has it (it comes back to the
// same sheet), else a one-time code for Jira's "Link my CoderHelm account",
// with the sheet trying again by itself until Jira has confirmed it.

import { useEffect, useState } from "react";
import { AtlassianIcon } from "@/components/icons";
import { buttonClass, focusRing } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { atlassianLinkHref, foryouApi } from "@/lib/foryou";
import { apiBase } from "@/lib/runtime-config";

/** A give's answer when the person's Jira account isn't proven yet. */
export type JiraProofNeed = {
  error: string;
  needs: "jira_proof";
  jira: { state: "not_linked" | "unproven" | "held"; name?: string | null; method?: string | null };
  atlassian?: boolean;
};

/** The needs-proof answer inside an error or a preview, if it is one. */
export function proofNeedOf(v: unknown): JiraProofNeed | null {
  const body = v instanceof ApiError ? v.body : v;
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  return b.needs === "jira_proof" && typeof b.error === "string" ? (b as unknown as JiraProofNeed) : null;
}

const RESUME_KEY = "coderhelm.give-after-link";
/** How long a sheet waits to be reopened after Atlassian sign-in. */
const RESUME_MS = 15 * 60_000;

/** Kept before Atlassian sign-in so the same sheet opens again on return. */
export function rememberGive<T>(target: T) {
  try {
    window.sessionStorage.setItem(RESUME_KEY, JSON.stringify({ at: Date.now(), target }));
  } catch {
    // Without storage the person opens Give again; nothing is lost.
  }
}

/** The sheet to open again after Atlassian sign-in, once. */
export function resumeGive<T>(): T | null {
  try {
    const raw = window.sessionStorage.getItem(RESUME_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(RESUME_KEY);
    const v = JSON.parse(raw) as { at?: number; target?: T };
    return v.target && typeof v.at === "number" && Date.now() - v.at < RESUME_MS ? v.target : null;
  } catch {
    return null;
  }
}

const POLL_MS = 4000;

/**
 * The inline confirm. `retry` asks the give again; it resolves when the give
 * no longer needs proof (the sheet then shows the preview), and is called
 * every few seconds while a code is out.
 */
export function JiraProofInline({ need, retry, onLeave, testId = "jira-proof" }: { need: JiraProofNeed; retry: () => Promise<boolean>; onLeave?: () => void; testId?: string }) {
  const [code, setCode] = useState<{ code: string; expires_at?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!code) return;
    let live = true;
    const t = window.setInterval(() => {
      retry().then(
        (done) => {
          if (live && done) window.clearInterval(t);
        },
        () => {},
      );
    }, POLL_MS);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [code, retry]);

  const getCode = async () => {
    setBusy(true);
    setError(null);
    try {
      const c = await foryouApi.linkCode();
      setCode({ code: c.code, expires_at: c.expires_at });
    } catch (e) {
      setError(e instanceof Error ? e.message : "A code couldn't be made. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const minutes = code?.expires_at ? Math.max(1, Math.round((Date.parse(code.expires_at) - Date.now()) / 60_000)) : 15;
  const title = need.jira.state === "unproven" ? "Confirm it's you in Jira" : "Link your Jira account";

  return (
    <div className="space-y-3 rounded-lg border border-warn-line bg-warn-soft p-4 text-sm" data-testid={testId} role="region" aria-label={title}>
      <div>
        <p className="font-medium text-fg-strong">{title}</p>
        <p className="mt-1 text-fg-secondary" data-testid={`${testId}-why`}>
          {need.error}
        </p>
        <p className="mt-1 text-xs text-fg-muted">Only a ticket&rsquo;s assignee can give it. You do this once; your team&rsquo;s Jira connection doesn&rsquo;t change.</p>
      </div>
      {!code && (
        <div className="flex flex-wrap items-center gap-2">
          {need.atlassian && (
            <a href={atlassianLinkHref(apiBase())} onClick={onLeave} className={buttonClass("primary", "sm")} data-testid={`${testId}-atlassian`}>
              <span aria-hidden="true" className="mr-2 inline-flex [&_svg]:h-4 [&_svg]:w-4">
                <AtlassianIcon />
              </span>
              Confirm with Atlassian
            </a>
          )}
          <button type="button" onClick={() => void getCode()} disabled={busy} className={buttonClass(need.atlassian ? "secondary" : "primary", "sm")} data-testid={`${testId}-code`}>
            {busy ? "Making a code…" : need.atlassian ? "Use a code from Jira" : "Get a code for Jira"}
          </button>
        </div>
      )}
      {code && (
        <ol className="space-y-2 text-fg-secondary" data-testid={`${testId}-steps`}>
          <li>1. Open any Jira issue, choose <b className="font-medium text-fg-strong">•••</b> and then <b className="font-medium text-fg-strong">Link my CoderHelm account</b>.</li>
          <li>
            2. Paste this code (it works once, for {minutes} min):
            <span className="mt-2 flex items-center gap-2">
              <code className="flex-1 rounded-md border border-line-strong bg-inset px-3 py-2 text-center font-mono text-base tracking-widest text-fg-strong" data-testid={`${testId}-value`}>
                {code.code}
              </code>
              <button type="button" onClick={() => void copy()} className={`${buttonClass("secondary", "sm")} ${focusRing}`}>
                {copied ? "Copied" : "Copy"}
              </button>
            </span>
          </li>
          <li role="status" className="flex items-center gap-2 pt-1" data-testid={`${testId}-wait`}>
            <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-accent-solid motion-reduce:animate-none" />
            Waiting for Jira… this sheet carries on by itself.
          </li>
        </ol>
      )}
      {error && <p className="text-bad" role="alert">{error}</p>}
    </div>
  );
}
