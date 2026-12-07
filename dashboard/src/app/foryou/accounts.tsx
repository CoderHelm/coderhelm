"use client";

// Connected accounts on For you: one row per account, one plain status
// ("Linked as @login", "Not linked"), one small secondary action, never a
// badge beside a contradicting word. And the Jira link sheet: what Connect
// does, in three steps, with the code and a live "Waiting for Jira…" that
// turns into "Linked as …" once Jira has sent it.

import { useEffect, useState } from "react";
import { AtlassianIcon, CheckIcon, GitHubIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { buttonClass } from "@/components/ui";
import { apiBase } from "@/lib/runtime-config";
import { githubLinkHref, loadForYou, type ForYou } from "@/lib/foryou";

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
export function AccountsCard({ accounts, fallback, onLinkJira, onUnlinkJira }: { accounts: Accounts; fallback: boolean; onLinkJira: () => void; onUnlinkJira: () => void }) {
  const gh = accounts.github;
  const jira = accounts.jira;
  const ghLinked = gh.state === "linked" && !!gh.login;
  const jiraHint =
    jira.state === "linked" ? `Linked as ${jira.name || "your Atlassian account"}` : fallback ? "Arrives with the next update" : jira.state === "not_connected" ? "Your team's Jira isn't connected" : "Not linked";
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
            jira.state === "linked" ? (
              <button type="button" onClick={onUnlinkJira} className={buttonClass("ghost", "sm")} data-testid="fy-unlink">
                Unlink
              </button>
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
export function LinkSheet({ code, onClose, onLinked }: { code: { code: string; expires_at?: string } | null; onClose: () => void; onLinked: (name: string) => void }) {
  const [copied, setCopied] = useState(false);
  const [linked, setLinked] = useState<string | null>(null);
  useEffect(() => {
    setCopied(false);
    setLinked(null);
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
  return (
    <Modal open={!!code} onOpenChange={(o) => !o && onClose()} title="Link your Jira account" description="Three steps in Jira. CoderHelm never links you by matching emails." testId="fy-link-code">
      {code && (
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
