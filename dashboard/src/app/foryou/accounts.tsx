"use client";

// Connected accounts on For you: one row per account, one plain status
// ("Linked as @login", "Not linked"), one small secondary action, never a
// badge beside a contradicting word. And the Jira link sheet: what Connect
// does, in three steps, with the code and a live "Waiting for Jira…" that
// turns into "Linked as …" once Jira has sent it.

import { useEffect, useState } from "react";
import { AtlassianIcon, CheckIcon, GitHubIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { buttonClass, focusRing, fullWidthOnPhone, inputClass } from "@/components/ui";
import { apiBase } from "@/lib/runtime-config";
import { atlassianLinkHref, foryouApi, githubLinkHref, loadForYou, type ForYou, type JiraUserHit } from "@/lib/foryou";

type Accounts = ForYou["accounts"];

function Row({ icon, name, hint, action, testId }: { icon: React.ReactNode; name: string; hint: string; action?: React.ReactNode; testId: string }) {
  return (
    <li className="flex min-h-12 items-center gap-3 py-2" data-testid={testId}>
      <span aria-hidden="true" className="flex h-4 w-4 shrink-0 items-center justify-center text-fg-secondary [&_svg]:h-4 [&_svg]:w-4">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium leading-5 text-fg-strong">{name}</span>
        <span className="block truncate text-xs leading-4 text-fg-muted" data-testid={`${testId}-status`}>
          {hint}
        </span>
      </span>
      {action}
    </li>
  );
}

/** The card. `fallback`: an older backend that serves no link routes, so no button that would fail. */
export function AccountsCard({ accounts, fallback, onLinkJira, onUnlinkJira, onChangeJira, onNotMe }: { accounts: Accounts; fallback: boolean; onLinkJira: () => void; onUnlinkJira: () => void; onChangeJira: () => void; onNotMe: (accountId: string) => void }) {
  const gh = accounts.github;
  const jira = accounts.jira;
  const ghLinked = gh.state === "linked" && !!gh.login;
  // One plain status: "Linked as X", "Matched as X by email" (a match CoderHelm made, to change or refuse), or "Not linked".
  const matched = jira.state === "linked" && (jira.method === "email" || jira.method === "name");
  const jiraHint =
    matched ? `Matched as ${jira.name || "your Atlassian account"} by ${jira.method}` : jira.state === "linked" ? `Linked as ${jira.name || "your Atlassian account"}${jira.method === "atlassian" ? " (Atlassian)" : ""}` : fallback ? "Arrives with the next update" : jira.state === "not_connected" ? "Your team's Jira isn't connected" : "Not linked";
  return (
    <div className="rounded-lg border border-line bg-surface px-4 pb-2 pt-4" data-testid="fy-accounts">
      <h2 className="text-sm font-semibold text-fg-strong">Connected accounts</h2>
      <ul className="mt-1 divide-y divide-line">
        <Row
          icon={<GitHubIcon />}
          name="GitHub"
          hint={ghLinked ? `Linked as @${gh.login}` : "Not linked"}
          testId="fy-acct-github"
          action={
            ghLinked ? undefined : (
              <a href={githubLinkHref(apiBase())} className={buttonClass("secondary", "sm")} data-testid="fy-link-github">
                Link
              </a>
            )
          }
        />
        <Row
          icon={<AtlassianIcon />}
          name="Jira"
          hint={jiraHint}
          testId="fy-acct-jira"
          action={
            matched ? (
              <span className="flex shrink-0 gap-1">
                <button type="button" onClick={onChangeJira} className={buttonClass("secondary", "sm")} data-testid="fy-change-jira">
                  Change
                </button>
                <button type="button" onClick={() => jira.account_id && onNotMe(jira.account_id)} className={buttonClass("ghost", "sm")} data-testid="fy-match-not-me">
                  Not me
                </button>
              </span>
            ) : jira.state === "linked" ? (
              <span className="flex shrink-0 gap-1">
                <button type="button" onClick={onChangeJira} className={buttonClass("secondary", "sm")} data-testid="fy-change-jira">
                  Change
                </button>
                <button type="button" onClick={onUnlinkJira} className={buttonClass("ghost", "sm")} data-testid="fy-unlink">
                  Unlink
                </button>
              </span>
            ) : jira.state === "not_linked" && !fallback ? (
              <button type="button" onClick={onLinkJira} className={buttonClass("secondary", "sm")} data-testid="fy-connect-jira-rail">
                Link
              </button>
            ) : undefined
          }
        />
      </ul>
      <p className="border-t border-line py-2 text-xs text-fg-muted" data-testid="fy-accounts-scope">
        Only links you. Your team&rsquo;s GitHub and Jira connections don&rsquo;t change.
      </p>
    </div>
  );
}

/** What Connect does, the code, and whether Jira has sent it yet. */
export function LinkSheet({ code, onClose, onLinked }: { code: { code: string; expires_at?: string; atlassian?: boolean } | null; onClose: () => void; onLinked: (name: string) => void }) {
  const [copied, setCopied] = useState(false);
  // The one button leads when this install has Atlassian sign-in; the code stays one small link away.
  const [useCode, setUseCode] = useState(false);
  const [linked, setLinked] = useState<string | null>(null);
  useEffect(() => {
    setCopied(false);
    setLinked(null);
    setUseCode(false);
    if (!code) return;
    let live = true;
    // Waiting for Jira: the page is read again every few seconds until the
    // link shows (or the sheet closes).
    const t = window.setInterval(() => {
      loadForYou().then(
        (r) => {
          if (!live || r.accounts.jira.state !== "linked") return;
          const name = r.accounts.jira.name || "your Atlassian account";
          setLinked(name);
          window.clearInterval(t);
          onLinked(name);
        },
        () => {},
      );
    }, 4000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [code, onLinked]);
  const minutes = code?.expires_at ? Math.max(1, Math.round((Date.parse(code.expires_at) - Date.now()) / 60_000)) : 15;
  const copy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const oneClick = !!code?.atlassian && !useCode;
  return (
    <Modal
      open={!!code}
      onOpenChange={(o) => !o && onClose()}
      title="Link your Jira account"
      description={oneClick ? "Sign in with Atlassian and you are linked. A link made this way is the strongest proof and always replaces a match." : "Three steps in Jira. A link made this way is the strongest proof and always replaces a match."}
      testId="fy-link-code"
    >
      {code && oneClick && (
        <div className="space-y-4 text-sm" data-testid="fy-link-atlassian">
          <a href={atlassianLinkHref(apiBase())} className={`${buttonClass("primary", "md")} ${fullWidthOnPhone}`} data-testid="fy-link-atlassian-button">
            <span aria-hidden="true" className="mr-2 inline-flex [&_svg]:h-4 [&_svg]:w-4">
              <AtlassianIcon />
            </span>
            Link with Atlassian
          </a>
          <p className="text-xs text-fg-muted" data-testid="fy-link-atlassian-scope">
            This links only you. Your team&rsquo;s Jira connection doesn&rsquo;t change. CoderHelm asks Atlassian only who you are, and keeps no Atlassian token.
          </p>
          <p className="text-xs text-fg-muted">
            <button type="button" onClick={() => setUseCode(true)} className={`${focusRing} rounded underline underline-offset-2 hover:text-fg-strong`} data-testid="fy-link-use-code">
              Can&rsquo;t use Atlassian sign-in? Use a code
            </button>
          </p>
        </div>
      )}
      {code && !oneClick && (
        <div className="space-y-4 text-sm">
          <ol className="space-y-3">
            {[
              <>Open any Jira issue.</>,
              <>
                Choose <b className="font-medium text-fg-strong">•••</b> and then <b className="font-medium text-fg-strong">Link my CoderHelm account</b>.
              </>,
              <>
                Paste this code (it works once, for {minutes} min):
                <span className="mt-2 flex items-center gap-2">
                  <code className="flex-1 rounded-md border border-line-strong bg-inset px-3 py-2 text-center font-mono text-base tracking-widest text-fg-strong" data-testid="fy-code">
                    {code.code}
                  </code>
                  <button type="button" onClick={() => void copy()} className={buttonClass("secondary", "sm")} data-testid="fy-code-copy">
                    {copied ? "Copied" : "Copy"}
                  </button>
                </span>
              </>,
            ].map((step, i) => (
              <li key={i} className="flex gap-3 text-fg-secondary">
                <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-line-emphasis text-xs text-fg-secondary">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">{step}</span>
              </li>
            ))}
          </ol>
          <p role="status" className="flex items-center gap-2 rounded-md bg-inset px-3 py-2 text-sm" data-testid="fy-link-wait">
            {linked ? (
              <>
                <span aria-hidden="true" className="text-good">
                  <CheckIcon />
                </span>
                <span className="text-fg-strong">Linked as {linked}</span>
              </>
            ) : (
              <>
                <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-accent-solid motion-reduce:animate-none" />
                <span className="text-fg-secondary">Waiting for Jira…</span>
              </>
            )}
          </p>
          <p className="text-xs text-fg-muted">This only tells CoderHelm which Jira person is you. Your admin&rsquo;s Jira connection, and what CoderHelm can read, don&rsquo;t change.</p>
        </div>
      )}
    </Modal>
  );
}


/** Change: search the site's Jira users and pick the right person, or link with a code from Jira. */
export function ChangeJiraSheet({ open, onClose, onPicked, onUseCode }: { open: boolean; onClose: () => void; onPicked: (name: string) => void; onUseCode: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<JiraUserHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) {
      setQ("");
      setHits(null);
      setError(null);
    }
  }, [open]);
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
    <Modal open={open} onOpenChange={(o) => !o && onClose()} title="Which Jira person is you?" description="Search your Jira site's people by name or email. Your pick replaces any match." testId="fy-change-sheet">
      <div className="space-y-4 text-sm">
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
        <div className="border-t border-line pt-3">
          <p className="text-fg-secondary">Or link with a one-time code from a Jira issue. It is the strongest proof.</p>
          <button type="button" onClick={onUseCode} className={`${buttonClass("secondary", "sm")} mt-2 ${focusRing}`} data-testid="fy-change-code">
            Get a code
          </button>
        </div>
      </div>
    </Modal>
  );
}
