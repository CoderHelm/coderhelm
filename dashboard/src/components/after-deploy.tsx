"use client";

// What became of a merged change once it was in production: did the problem
// it was for stop, and did anything get worse? The server compares the hours
// after the deploy with the same hours of earlier days and says when it can't
// tell. When something got worse, a member can ask for a fix run or for
// CoderHelm's revert pull request; neither is ever merged from here.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, type AfterDeploy } from "@/lib/api";
import { Chip, Time, type Tone } from "@/components/list";
import { SectionHeading } from "@/components/page";
import { ExternalLinkIcon } from "@/components/icons";
import { focusRing, smallSecondaryButton } from "@/components/ui";
import { useToast } from "@/components/toast";

const POLL_MS = 60_000;

const VERDICT: Record<string, { label: string; tone: Tone }> = {
  fixed: { label: "Fixed", tone: "success" },
  not_fixed: { label: "Not fixed", tone: "danger" },
  got_worse: { label: "Something got worse", tone: "danger" },
  could_not_tell: { label: "Couldn't tell", tone: "waiting" },
};

const STAGE: Record<string, { label: string; tone: Tone }> = {
  merged: { label: "Waiting for its deploy", tone: "neutral" },
  watching: { label: "Watching", tone: "info" },
};

/** Only an https address is followed. */
const safe = (u: string) => (u.startsWith("https://") ? u : "");
const plain = (s: string) => s.replace(/`/g, "");

function Out({ href, children }: { href: string; children: React.ReactNode }) {
  const url = safe(href);
  if (!url) return <>{children}</>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={`text-info underline-offset-2 [overflow-wrap:anywhere] hover:underline ${focusRing}`}>
      {children}
      <span aria-hidden="true" className="ml-1 inline-block align-[-2px]"><ExternalLinkIcon /></span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="px-4 py-3">
      <dt className="text-sm font-medium text-fg">{title}</dt>
      <dd className="mt-1 space-y-2 text-sm text-fg-secondary [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function AfterDeployPanel({ repo, pr, canAct, level, onRead }: { repo: string | null | undefined; pr: number | null | undefined; canAct: boolean; level?: 2 | 3; onRead?: (w: AfterDeploy | null) => void }) {
  const [watch, setWatch] = useState<AfterDeploy | null>(null);
  const [asking, setAsking] = useState<"fix" | "revert" | null>(null);
  const [confirm, setConfirm] = useState(false);
  const { toast } = useToast();

  const load = useCallback(async () => {
    if (!repo || !pr) return;
    try {
      const r = (await api.getAfterDeploy(repo, pr)).watch;
      setWatch(r);
      onRead?.(r);
    } catch {
      // An older server, or a read that failed: the page goes on without it.
    }
  }, [repo, pr, onRead]);

  useEffect(() => {
    setWatch(null);
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [load]);

  if (!watch || !repo || !pr) return null;

  async function ask(op: "fix" | "revert") {
    if (!repo || !pr) return;
    setAsking(op);
    try {
      toast((await api.askAfterDeploy(repo, pr, op)).effect);
      setConfirm(false);
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "That couldn't be started.", "error");
    } finally {
      setAsking(null);
    }
  }

  const look = watch.verdict ? VERDICT[watch.verdict] : STAGE[watch.stage];
  const watching = watch.stage === "watching" && watch.answer_due_at;
  return (
    <section aria-labelledby="after-deploy-heading" className="space-y-3" data-testid="after-deploy" data-stage={watch.stage} data-verdict={watch.verdict ?? ""}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SectionHeading id="after-deploy-heading" level={level}>After the deploy</SectionHeading>
        {look && <Chip tone={look.tone}>{look.label}</Chip>}
      </div>
      <dl className="divide-y divide-line rounded-lg border border-line bg-surface">
        <Row title="What should change">
          <p>{plain(watch.expected)}</p>
        </Row>
        {watch.fixed && (
          <Row title="Did the problem stop?">
            <p>{plain(watch.fixed.why)}</p>
          </Row>
        )}
        {watch.worse && (
          <Row title="Did anything get worse?">
            <p>{plain(watch.worse.why)}</p>
            {watch.evidence.length > 0 && (
              <ul className="space-y-1 font-mono text-xs text-fg-secondary" data-testid="after-deploy-evidence">
                {watch.evidence.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            )}
          </Row>
        )}
        {(watch.deployed || watching) && (
          <Row title="Deployed">
            {watch.deployed && (
              <p>
                <Out href={watch.deployed.url}>{watch.deployed.environment}</Out> <Time iso={watch.deployed.at} className="text-fg-muted" />
              </p>
            )}
            {watching && (
              <p>
                CoderHelm watches the {watch.hours} hours after it.
                {watch.verdict ? " This can still change." : ""}
              </p>
            )}
          </Row>
        )}
        {watch.also_changed.length > 0 && (
          <Row title="Changed around the same time">
            <p>Any of these could be part of what changed.</p>
            <ul className="space-y-1" data-testid="after-deploy-others">
              {watch.also_changed.slice(0, 5).map((o, i) => (
                <li key={i}>
                  <Out href={o.url}>{o.what}</Out>
                </li>
              ))}
              {watch.also_changed.length > 5 && <li className="text-fg-muted">and {watch.also_changed.length - 5} more</li>}
            </ul>
          </Row>
        )}
        {watch.missing.length > 0 && (
          <Row title="What CoderHelm couldn't see">
            {watch.missing.map((m, i) => (
              <p key={i}>{plain(m)}</p>
            ))}
          </Row>
        )}
      </dl>
      {watch.asked.map((a) => (
        <p key={a.op} className="text-sm text-fg-secondary" data-testid="after-deploy-asked">
          {a.by} asked for a {a.op === "fix" ? "fix" : "revert"}: {a.url.startsWith("/") ? <Link href={a.url} className={`text-info underline-offset-2 hover:underline ${focusRing}`}>{a.what}</Link> : <Out href={a.url}>{a.what}</Out>}
        </p>
      ))}
      {watch.can_ask && canAct && (
        confirm ? (
          <div role="group" aria-label="Open a revert?" className="flex flex-wrap items-center gap-2">
            <p className="basis-full text-sm text-fg-secondary">Open a revert pull request? It is never merged for you.</p>
            <button type="button" className={smallSecondaryButton} disabled={!!asking} onClick={() => void ask("revert")}>
              {asking === "revert" ? "Opening…" : "Open revert"}
            </button>
            <button type="button" className={smallSecondaryButton} disabled={!!asking} onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={smallSecondaryButton} disabled={!!asking} onClick={() => void ask("fix")}>
              {asking === "fix" ? "Starting…" : "Fix with CoderHelm"}
            </button>
            <button type="button" className={smallSecondaryButton} disabled={!!asking} onClick={() => setConfirm(true)}>Revert</button>
          </div>
        )
      )}
    </section>
  );
}
