"use client";

// The browser half of `coderhelm setup`: the terminal opens this page with
// the request's id. It shows the machine, its OS user and the four digits the
// terminal printed; Allow binds the machine to this person and team. A person
// with no linked GitHub login can't allow it (the server refuses), so the page
// says so in step 2's words and links GitHub, coming back here.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Callout } from "@/components/callout";
import { CheckIcon, LaptopIcon } from "@/components/icons";
import { Ico } from "@/components/local/parts";
import { Page, PageHeader } from "@/components/page";
import { Problem } from "@/components/problem";
import { Skeleton } from "@/components/skeleton";
import { buttonClass } from "@/components/ui";
import { GITHUB_NEEDED } from "@/components/local/install";
import { githubLinkHref } from "@/lib/foryou";
import { apiBase } from "@/lib/runtime-config";
import { ApiError } from "@/lib/api";
import { localApi, osWord, type ConsentView } from "@/lib/local-runs";

export default function ConnectPage() {
  return (
    <Suspense fallback={null}>
      <Consent />
    </Suspense>
  );
}

function Consent() {
  const id = useSearchParams().get("request") ?? "";
  const [view, setView] = useState<ConsentView | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [noGithub, setNoGithub] = useState(false);

  const load = useCallback(() => {
    if (!id) return;
    setFailed(false);
    localApi.consent(id).then(setView).catch(() => setFailed(true));
  }, [id]);
  useEffect(load, [load]);

  const answer = async (allow: boolean) => {
    setBusy(true);
    try {
      setView(await localApi.answerConsent(id, allow));
    } catch (e) {
      if (e instanceof ApiError && e.code === "no_github_link") setNoGithub(true);
      else setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const title = view ? `Allow ${view.machine_name} to run your tickets?` : "Allow a machine";
  return (
    <Page narrow testId="consent-page">
      <PageHeader detail title={title} crumb="Allow a machine" />
      <div className="mt-6 space-y-6">
        {!id && <Problem title="This link is missing its request">Run <code className="font-mono">coderhelm setup</code> again in your terminal; it opens the right page.</Problem>}
        {failed && <Problem title="This request couldn't be read" onRetry={load}>It may have expired. Run <code className="font-mono">coderhelm setup</code> again in your terminal.</Problem>}
        {id && !view && !failed && <Skeleton className="h-64 w-full rounded-lg" />}
        {view && <Body view={view} busy={busy} noGithub={noGithub || !view.github_linked} onAnswer={answer} />}
      </div>
    </Page>
  );
}

function Body({ view, busy, noGithub, onAnswer }: { view: ConsentView; busy: boolean; noGithub: boolean; onAnswer: (allow: boolean) => void }) {
  if (view.state === "allowed") {
    return (
      <section className="rounded-lg border border-good-line bg-good-soft p-6 text-center" data-testid="consent-allowed" role="status">
        <span aria-hidden="true" className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-good-soft text-good"><Ico size="h-5 w-5"><CheckIcon /></Ico></span>
        <p className="mt-3 text-lg font-semibold text-fg-strong">You&rsquo;re set. Go back to your terminal.</p>
        <p className="mt-1 text-sm text-fg-secondary">{view.machine_name} finishes setup there, with one Claude sign in for CoderHelm runs.</p>
        <Link href="/machine" className={`${buttonClass("secondary", "sm")} mt-4`}>Open Your machine</Link>
      </section>
    );
  }
  if (view.state === "denied" || view.state === "expired") {
    return (
      <Callout variant="neutral" title={view.state === "denied" ? "You said no to this machine" : "This request expired"} testId="consent-closed">
        <p className="text-fg-secondary">Nothing was connected. To try again, run <code className="font-mono">coderhelm setup</code> in your terminal.</p>
      </Callout>
    );
  }
  if (!view.local_runs_on) {
    return (
      <Callout variant="info" title="Runs on people's machines are off for your team">
        <p className="text-fg-secondary">An admin can turn them on in Settings, Local runs. Until then nothing can connect.</p>
      </Callout>
    );
  }
  if (noGithub) {
    return (
      <Callout variant="warning" title={`Link GitHub to allow ${view.machine_name}`} testId="consent-no-github" actions={<a href={githubLinkHref(apiBase())} className={buttonClass("primary", "sm")} data-testid="consent-link-github">Link GitHub</a>}>
        <p className="text-fg-secondary">Allowing it {GITHUB_NEEDED.charAt(0).toLowerCase()}{GITHUB_NEEDED.slice(1)} Linking brings you back to this page.</p>
      </Callout>
    );
  }
  return (
    <section className="rounded-lg border border-line bg-surface p-5 sm:p-6" data-testid="consent-pending">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-lg border border-line-strong bg-raised text-fg-secondary"><Ico size="h-5 w-5"><LaptopIcon /></Ico></span>
        <p className="text-sm text-fg-secondary">
          CoderHelm will send tickets assigned to you to this machine. It runs them with your Claude Code, in its own copy of each repo, under locked-down permissions. It never pushes to GitHub and never reads your SSH, AWS or .env files.
        </p>
      </div>
      <dl className="mt-5 grid divide-y divide-line overflow-hidden rounded-lg border border-line bg-inset text-center sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-3 py-3"><dt className="text-xs text-fg-muted">Machine</dt><dd className="mt-1 break-words text-sm text-fg">{view.machine_name}</dd></div>
        <div className="px-3 py-3"><dt className="text-xs text-fg-muted">User</dt><dd className="mt-1 truncate font-mono text-sm text-fg">{view.os_user}</dd></div>
        <div className="px-3 py-3"><dt className="text-xs text-fg-muted">Code</dt><dd className="mt-1 font-mono text-lg font-semibold tracking-widest text-fg-strong" data-testid="consent-code">{view.match_code}</dd></div>
      </dl>
      <p className="mt-3 text-xs text-fg-muted">{osWord(view.os)} · {view.team_name}. Make sure your terminal shows the same code.</p>
      <div className="mt-5 flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => onAnswer(true)} className={buttonClass("primary", "md")} data-testid="consent-allow">Allow</button>
        <button type="button" disabled={busy} onClick={() => onAnswer(false)} className={buttonClass("secondary", "md")}>Cancel</button>
      </div>
      <p className="mt-4 text-xs text-fg-muted">If the codes don&rsquo;t match, press Cancel. Someone else may be trying to connect a machine to your account.</p>
    </section>
  );
}
