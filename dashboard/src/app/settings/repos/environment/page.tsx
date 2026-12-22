"use client";

// What a repository's commands run in when CoderHelm works in the cloud:
// read from the repository, tried, edited, saved, and taken back. Without a
// repository in the address it is the team's default.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { BuildReport, buildLook } from "@/components/cloud-env/build";
import { EnvEditor, toDraft, toEnv, type Draft } from "@/components/cloud-env/editor";
import { EnvHistory } from "@/components/cloud-env/history";
import { EnvSecrets } from "@/components/cloud-env/secrets";
import { Callout } from "@/components/callout";
import { useConfirm } from "@/components/confirm-dialog";
import { Disclosure } from "@/components/disclosure";
import { ListError, ListSkeleton, StatusText, Time } from "@/components/list";
import { Page, PageHeader, Section, cardClass } from "@/components/page";
import { RoleGuard } from "@/components/role-guard";
import { useToast } from "@/components/toast";
import { dangerButton, primaryButton, secondaryButton } from "@/components/ui";
import { EMPTY_ENV, cloudEnvApi, envSummary, isEmpty, type CloudEnvView, type EnvBuild, type EnvProposal } from "@/lib/cloud-env";

const LINK = "text-accent underline-offset-2 hover:underline";

export default function CloudEnvPageGuarded() {
  return (
    <RoleGuard need="repos">
      <Suspense fallback={null}>
        <ByRepo />
      </Suspense>
    </RoleGuard>
  );
}

function ByRepo() {
  const repo = useSearchParams().get("repo") ?? "";
  return <CloudEnvPage key={repo} repo={repo} />;
}

function CloudEnvPage({ repo }: { repo: string }) {
  const [view, setView] = useState<CloudEnvView | null>(null);
  const [failed, setFailed] = useState(false);
  const [proposal, setProposal] = useState<EnvProposal | null>(null);
  const [proposing, setProposing] = useState(false);
  const [unread, setUnread] = useState("");
  const [draft, setDraft] = useState<Draft>(toDraft(EMPTY_ENV));
  const [base, setBase] = useState(JSON.stringify(EMPTY_ENV));
  const [trial, setTrial] = useState<EnvBuild | null>(null);
  const [busy, setBusy] = useState<"" | "save" | "try">("");
  const [error, setError] = useState("");
  const { confirm } = useConfirm();
  const { toast } = useToast();

  const start = useCallback((env = EMPTY_ENV) => {
    setDraft(toDraft(env));
    setBase(JSON.stringify(env));
  }, []);

  const read = useCallback(() => {
    if (!repo) return;
    setProposing(true);
    setUnread("");
    cloudEnvApi
      .proposal(repo)
      .then((r) => {
        setProposal(r.proposal);
        // Shown ready to edit, and not yet a change of the person's own.
        start(r.proposal.env);
      })
      .catch((e) => setUnread(e instanceof Error ? e.message : "Couldn't read the repository."))
      .finally(() => setProposing(false));
  }, [repo, start]);

  const load = useCallback(() => {
    setFailed(false);
    cloudEnvApi
      .get(repo)
      .then((v) => {
        setView(v);
        if (v.saved) start(v.saved.env);
        else read();
      })
      .catch(() => setFailed(true));
  }, [repo, read, start]);
  useEffect(load, [load]);

  // A build under way is looked at every few seconds until it ends.
  const running = view?.builds?.some((b) => !b.over && !b.trial) ?? false;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => cloudEnvApi.get(repo).then(setView).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [running, repo]);
  const trialId = trial && !trial.over ? trial.id : "";
  useEffect(() => {
    if (!trialId) return;
    const t = setInterval(() => cloudEnvApi.build(repo, trialId).then((r) => setTrial(r.build)).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [trialId, repo]);

  const env = useMemo(() => toEnv(draft), [draft]);
  const dirty = JSON.stringify(env) !== base;
  const said = (e: unknown) => setError(e instanceof Error ? e.message : "Something went wrong. Try again.");

  const took = (v: CloudEnvView) => {
    setView(v);
    if (v.saved) start(v.saved.env);
    else read();
  };
  const run = async (what: "save" | "try", work: () => Promise<void>) => {
    setBusy(what);
    setError("");
    try {
      await work();
    } catch (e) {
      said(e);
    } finally {
      setBusy("");
    }
  };
  const save = () =>
    run("save", async () => {
      took(await cloudEnvApi.save(repo, env, view?.version ?? 0));
      toast(repo ? "Saved. Building it now." : "Saved. Each repository picks it up with its next run.");
    });
  const tryIt = () => run("try", async () => setTrial((await cloudEnvApi.tryIt(repo, env)).build));
  const restore = (to: number) =>
    run("save", async () => {
      took(await cloudEnvApi.restore(repo, to, view?.version ?? 0));
      toast(`Went back to version ${to}`);
    });
  const remove = async () => {
    const ok = await confirm({
      title: "Remove this environment?",
      message: repo ? "Runs go back to copying your CI job. The history stays, so you can bring it back." : "Repositories keep their own settings. The history stays, so you can bring it back.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (ok) await run("save", async () => took(await cloudEnvApi.remove(repo, view?.version ?? 0)));
  };

  const title = repo ? "Cloud environment" : "Default cloud environment";
  const lead = repo
    ? `What ${repo}'s commands run in when CoderHelm works in the cloud. Runs on a person's own machine use that machine.`
    : "What every repository starts from. A repository's own settings win over these.";

  if (failed)
    return (
      <Page>
        <PageHeader title={title} lead={lead} />
        <div className="mt-6">
          <ListError title="Couldn't load the cloud environment" onRetry={load}>
            Nothing has changed.
          </ListError>
        </div>
      </Page>
    );
  if (!view)
    return (
      <Page>
        <PageHeader title={title} lead={lead} />
        <div className="mt-6">
          <ListSkeleton rows={3} label="Loading the cloud environment" />
        </div>
      </Page>
    );

  const names = view.secrets.map((s) => s.name);
  return (
    <Page testId="cloud-env-page">
      <PageHeader title={title} lead={lead} />
      {repo && (
        <div className="mt-6">
          <InUse view={view} />
        </div>
      )}

      <Section
        id="setup"
        title="Setup"
        description={
          view.saved ? undefined : repo ? "CoderHelm read this from your repository. Runs already copy your CI job, so save it only to change something or to start faster." : undefined
        }
      >
        {proposing ? (
          <ListSkeleton rows={3} label="Reading the repository" />
        ) : (
          <div className="space-y-4">
            {unread && !view.saved && (
              <Callout variant="warning" title="Couldn't read the setup from GitHub" actions={<button type="button" onClick={read} className={secondaryButton}>Try again</button>}>
                <p>{unread}</p>
              </Callout>
            )}
            {proposal && !view.saved && <Read proposal={proposal} />}
            {repo && view.default && !isEmpty(view.default) && (
              <p className="text-sm text-fg-muted">
                On top of the{" "}
                <Link href="/settings/repos/environment" className={LINK}>
                  team&apos;s default
                </Link>
                : {envSummary(view.default)}.
              </p>
            )}
            <EnvEditor draft={draft} onChange={setDraft} secrets={names} />
            {error && (
              <p role="alert" className="text-sm text-bad" data-testid="cloud-env-error">
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={save} disabled={!!busy || isEmpty(env) || (!!view.saved && !dirty)} className={primaryButton}>
                {busy === "save" ? "Saving…" : "Save"}
              </button>
              {repo && (
                <button type="button" onClick={tryIt} disabled={!!busy || isEmpty(env) || !!trialId} className={secondaryButton}>
                  {busy === "try" || trialId ? "Trying…" : "Try it without saving"}
                </button>
              )}
              {view.saved && (
                <button type="button" onClick={() => void remove()} disabled={!!busy} className={dangerButton}>
                  Remove
                </button>
              )}
            </div>
            {trial && (
              <div className={cardClass}>
                <BuildReport build={trial} />
              </div>
            )}
          </div>
        )}
      </Section>

      <Section
        id="secrets"
        title="Secrets"
        description="Only the setup steps you pick get one, only when your default branch is built. The commands of a run, a pull request and the agent never see it."
      >
        <EnvSecrets repo={repo} secrets={view.secrets} seen={proposal?.secrets_seen ?? []} onChange={(v) => setView((old) => ({ ...(old ?? v), secrets: v.secrets }))} />
      </Section>

      {view.version > 0 && (
        <Section id="history" title="History">
          <EnvHistory repo={repo} version={view.version} onRestore={restore} />
        </Section>
      )}

      {repo && !(view.default && !isEmpty(view.default)) && (
        <p className="mt-10 text-sm text-fg-muted">
          The same setup for every repository?{" "}
          <Link href="/settings/repos/environment" className={LINK}>
            Set the team&apos;s default
          </Link>
          .
        </p>
      )}
    </Page>
  );
}

/** What runs use now, and how the last build went. */
function InUse({ view }: { view: CloudEnvView }) {
  const last = view.builds?.find((b) => !b.trial);
  const now = view.in_use;
  const on = !!view.saved || !!(view.default && !isEmpty(view.default));
  const words = !on
    ? "Runs copy your CI job. Services such as Postgres start once you save an environment."
    : now
      ? `Runs use: ${envSummary(now.env)}.`
      : last && !last.over
        ? "Runs copy your CI job until this is built."
        : "Nothing is built yet. Runs copy your CI job until a build works.";
  return (
    <div className={`${cardClass} space-y-3`} data-testid="cloud-env-in-use">
      <div>
        <p className="text-sm text-fg">{words}</p>
        {on && now && (
          <p className="mt-1 text-xs text-fg-muted">
            Built <Time iso={now.at} /> from <span className="text-data">{now.commit.slice(0, 7)}</span>. CoderHelm builds it again when your lock files change.
          </p>
        )}
      </div>
      {on && last && last.stage === "failed" && (
        <Callout variant="warning" live={false} title={now ? "The last build failed, so runs keep the one that worked" : "The last build failed"}>
          <BuildReport build={last} />
        </Callout>
      )}
      {on && last && last.stage !== "failed" && (
        <Disclosure
          summary={
            <span className="flex flex-wrap items-center gap-2">
              Last build <StatusText look={buildLook(last)} />
            </span>
          }
        >
          <BuildReport build={last} />
        </Disclosure>
      )}
    </div>
  );
}

/** Where each line of the proposal came from, and what it leaves out. */
function Read({ proposal }: { proposal: EnvProposal }) {
  if (!proposal.reasons.length && !proposal.left_out.length)
    return <p className="text-sm text-fg-muted">CoderHelm found no CI job, compose file or lock file to read a setup from.</p>;
  return (
    <div className="space-y-3">
      {proposal.reasons.length > 0 && (
        <Disclosure summary="Where this came from">
          <ul className="space-y-1">
            {proposal.reasons.map((r, i) => (
              <li key={i}>
                <span className="text-fg">{r.what}</span> from <span className="wrap-anywhere font-mono text-xs">{r.from}</span>
              </li>
            ))}
          </ul>
        </Disclosure>
      )}
      {proposal.left_out.length > 0 && (
        <Callout live={false} title="Not included">
          <ul className="space-y-1">
            {proposal.left_out.map((r, i) => (
              <li key={i}>
                {r.what} (<span className="wrap-anywhere font-mono text-xs">{r.from}</span>)
              </li>
            ))}
          </ul>
          <p>CoderHelm runs Postgres, MySQL and Redis itself. Start anything else in a setup step.</p>
        </Callout>
      )}
    </div>
  );
}
