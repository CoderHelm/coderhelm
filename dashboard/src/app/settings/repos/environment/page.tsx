"use client";

// What a repository's commands run in when CoderHelm works in the cloud:
// read from the repository, tried, edited, saved, and taken back. Without a
// repository in the address it is the team's default.

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BuildReport } from "@/components/cloud-env/build";
import { EnvEditor, toDraft, toEnv, type Draft } from "@/components/cloud-env/editor";
import { EnvHistory } from "@/components/cloud-env/history";
import { EnvSecrets } from "@/components/cloud-env/secrets";
import { EnvSummary } from "@/components/cloud-env/summary";
import { Callout } from "@/components/callout";
import { useConfirm } from "@/components/confirm-dialog";
import { ListError, ListSkeleton } from "@/components/list";
import { Page, PageHeader, Section, cardClass } from "@/components/page";
import { RoleGuard } from "@/components/role-guard";
import { useToast } from "@/components/toast";
import { dangerButton, ghostButton, primaryButton, secondaryButton } from "@/components/ui";
import { EMPTY_ENV, cloudEnvApi, isEmpty, type CloudEnvView, type EnvBuild, type EnvProposal } from "@/lib/cloud-env";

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
  const [editing, setEditing] = useState(false);
  const top = useRef<HTMLDivElement>(null);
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
    setEditing(false);
    setTrial(null);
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
  const tryIt = () =>
    run("try", async () => {
      setTrial((await cloudEnvApi.tryIt(repo, env)).build);
      // The result is under the summary, above the form it was tried from.
      top.current?.scrollIntoView({ block: "start" });
    });
  const cancel = () => {
    setDraft(toDraft(JSON.parse(base)));
    setError("");
    setEditing(false);
  };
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
  const empty = isEmpty(env);
  const canSave = !empty && (!view.saved || dirty);
  const actions = (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="text-sm text-bad" data-testid="cloud-env-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {(editing || canSave) && (
          <button type="button" onClick={save} disabled={!!busy || !canSave} className={primaryButton}>
            {busy === "save" ? "Saving…" : "Save"}
          </button>
        )}
        {repo && (editing || !empty) && (
          <button type="button" onClick={tryIt} disabled={!!busy || empty || !!trialId} className={secondaryButton}>
            {busy === "try" || trialId ? "Trying…" : "Try it"}
          </button>
        )}
        {editing ? (
          <button type="button" onClick={cancel} disabled={!!busy} className={ghostButton}>
            Cancel
          </button>
        ) : (
          <button type="button" onClick={() => setEditing(true)} disabled={!!busy} className={secondaryButton}>
            Edit
          </button>
        )}
        {view.saved && !editing && (
          <button type="button" onClick={() => void remove()} disabled={!!busy} className={dangerButton}>
            Remove
          </button>
        )}
      </div>
    </div>
  );
  return (
    <Page testId="cloud-env-page">
      <PageHeader title={title} lead={lead} />
      <div ref={top} className="mt-6 scroll-mt-20 space-y-4">
        {proposing ? (
          <ListSkeleton rows={3} label="Reading the repository" />
        ) : (
          <>
            {unread && !view.saved && (
              <Callout variant="warning" title="Couldn't read the setup from GitHub" actions={<button type="button" onClick={read} className={secondaryButton}>Try again</button>}>
                <p>{unread}</p>
              </Callout>
            )}
            <EnvSummary view={view} env={env} dirty={dirty} proposal={proposal} actions={editing ? undefined : actions} />
            {trial && (
              <div className={cardClass}>
                <BuildReport build={trial} />
              </div>
            )}
            {editing && (
              <>
                <EnvEditor draft={draft} onChange={setDraft} secrets={names} />
                {actions}
              </>
            )}
          </>
        )}
      </div>

      <Section id="secrets" title="Secrets">
        <EnvSecrets repo={repo} secrets={view.secrets} seen={proposal?.secrets_seen ?? []} onChange={(v) => setView((old) => ({ ...(old ?? v), secrets: v.secrets }))} />
      </Section>

      {view.version > 0 && (
        <Section id="history" title="History">
          <EnvHistory repo={repo} version={view.version} onRestore={restore} />
        </Section>
      )}

      {repo && (
        <p className="mt-10 text-sm text-fg-muted">
          The same setup for every repository?{" "}
          <Link href="/settings/repos/environment" className={LINK}>
            {view.default && !isEmpty(view.default) ? "Open the team's default" : "Set the team's default"}
          </Link>
          .
        </p>
      )}
    </Page>
  );
}
