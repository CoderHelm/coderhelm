"use client";

// Type a task, or paste a ticket's address, and CoderHelm starts it. Where it
// will run is the server's own decision for this person and repository, said
// in the run page's words (lib/run-where.ts); until a repository is picked
// nothing is decided, so no place is named.
//
// Most visits only read the list below, so it is one line until it is used.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Callout } from "@/components/callout";
import { CloudIcon, LaptopIcon } from "@/components/icons";
import { Ico } from "@/components/local/parts";
import { cardClass } from "@/components/page";
import { repoOptions, useRecentRepos } from "@/components/repo-combobox";
import { Combobox } from "@/components/combobox";
import { inputClass, linkButton, primaryButton, smallSecondaryButton } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { runHref } from "@/lib/links";
import type { Placement } from "@/lib/local-runs";
import { rememberRepo } from "@/lib/recent-repos";
import { whereWords } from "@/lib/run-where";
import { newStartKey, startApi, type StartBody, type StartOptions, type StartResult } from "@/lib/start-run";
import { choiceOf, ticketIn, type RepoChoice } from "@/lib/start-run-words";

// The picker needs a value for "Let CoderHelm choose"; the request sends none.
const ANY = "any";

export function StartBox() {
  const router = useRouter();
  const recent = useRecentRepos();
  const [open, setOpen] = useState(false);
  const [options, setOptions] = useState<StartOptions | null>(null);
  const [loadError, setLoadError] = useState("");
  const [text, setText] = useState("");
  const [repo, setRepo] = useState(ANY);
  const [planFirst, setPlanFirst] = useState(false);
  const [cloud, setCloud] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<RepoChoice | null>(null);
  const [has, setHas] = useState<StartResult | null>(null);
  // One key for what the box says now: a second press of Start, or a retry
  // after a lost answer, is the same run. Any change is a new start.
  const key = useRef(newStartKey());

  useEffect(() => {
    if (!open) return;
    let live = true;
    startApi
      .options()
      .then((o) => {
        if (!live) return;
        const repos = o.repos ?? [];
        setOptions({ repos, stopped: o.stopped ?? null });
        if (repos.length === 1) setRepo(repos[0].repo);
      })
      .catch((e) => live && setLoadError(e instanceof Error ? e.message : "The repositories couldn't be read."));
    return () => {
      live = false;
    };
  }, [open]);

  const ticket = ticketIn(text);
  const changed = () => {
    key.current = newStartKey();
    setError("");
    setChoice(null);
    setHas(null);
  };

  const picker = useMemo(() => {
    const o = repoOptions((options?.repos ?? []).map((r) => ({ name: r.repo })), { recent });
    return { ...o, groups: [{ options: [{ value: ANY, label: "Let CoderHelm choose" }] }, ...o.groups] };
  }, [options, recent]);

  const start = async (more: StartBody = {}) => {
    if (busy || !text.trim()) return;
    setBusy(true);
    setError("");
    try {
      const body: StartBody = ticket
        ? { ticket, ...more }
        : { task: text.trim(), repo: repo === ANY ? undefined : repo, plan_first: planFirst, where: cloud ? "cloud" : undefined, ...more };
      const r = await startApi.start(body, key.current);
      if (r.status !== "queued") {
        setHas(r);
        return;
      }
      if (r.repo) rememberRepo(r.repo);
      router.push(runHref(r.run_id));
    } catch (e) {
      const c = e instanceof ApiError ? choiceOf(e.code, e.body) : null;
      if (c) setChoice(c);
      else setError(e instanceof Error ? e.message : "The run couldn't start. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const stopped = options?.stopped || loadError;
  return (
    <form
      aria-label="Start a task"
      data-testid="start-box"
      className={open ? `${cardClass} mt-6 space-y-3` : "mt-6"}
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <label htmlFor="start-task" className={open ? "block text-section-title text-fg" : "sr-only"}>
        What should CoderHelm do?
      </label>
      <textarea
        id="start-task"
        rows={open ? 2 : 1}
        maxLength={20000}
        className={`${inputClass} block resize-none ${open ? "field-sizing-content max-h-80 min-h-16" : "overflow-hidden whitespace-nowrap max-sm:py-2.5"}`}
        placeholder={open ? "Describe a task, or paste an issue or ticket link" : "Start a task, or paste a ticket link"}
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          changed();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !text) {
            e.currentTarget.blur();
            setOpen(false);
          } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void start();
          }
        }}
      />
      {open && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {!ticket && (
              <>
                <Combobox
                  label="Repository"
                  className="sm:w-64"
                  searchPlaceholder="Find a repository"
                  value={repo}
                  groups={picker.groups}
                  recent={picker.recent}
                  loading={!options && !loadError}
                  onChange={(v) => {
                    setRepo(v);
                    setCloud(false);
                    changed();
                  }}
                  testId="start-repo"
                />
                <label className="flex min-h-9 items-center gap-2 text-sm text-fg-secondary">
                  <input
                    type="checkbox"
                    checked={planFirst}
                    onChange={(e) => {
                      setPlanFirst(e.target.checked);
                      changed();
                    }}
                  />
                  Show me the plan first
                </label>
              </>
            )}
            <button type="submit" className={`${primaryButton} sm:ml-auto`} disabled={busy || !text.trim() || !!options?.stopped}>
              {busy ? "Starting" : "Start"}
            </button>
          </div>
          {stopped ? (
            <p role="status" className="text-sm text-warn" data-testid="start-stopped">
              {stopped}
            </p>
          ) : ticket ? (
            <p className="text-sm text-fg-muted" data-testid="start-where">
              Starts {ticket}. It runs where its assignee&apos;s tickets run.
            </p>
          ) : (
            <Where
              repo={repo === ANY ? "" : repo}
              cloud={cloud}
              onCloud={(v) => {
                setCloud(v);
                changed();
              }}
            />
          )}
          {error && (
            <p role="alert" className="text-sm text-bad">
              {error}
            </p>
          )}
          {choice && (
            <div role="group" aria-label="Pick the repository" className="space-y-2 border-t border-line pt-3" data-testid="start-choose">
              <p className="text-sm font-medium text-fg">Which repository is this for?</p>
              {choice.why && <p className="text-sm text-fg-muted">{choice.why}</p>}
              <div className="flex flex-wrap gap-2">
                {choice.candidates.map((c) => (
                  <button
                    key={c.repo}
                    type="button"
                    title={c.about}
                    className={smallSecondaryButton}
                    disabled={busy}
                    onClick={() => {
                      setRepo(c.repo);
                      setChoice(null);
                      void start({ repo: c.repo });
                    }}
                  >
                    {c.repo}
                  </button>
                ))}
              </div>
            </div>
          )}
          {has && (
            <Callout
              testId="start-has"
              actions={
                <>
                  <Link href={runHref(has.run_id)} className={smallSecondaryButton}>
                    Open the run
                  </Link>
                  {has.status === "pr_open" && (
                    <button type="button" className={linkButton} disabled={busy} onClick={() => void start({ again: true })}>
                      Start again anyway
                    </button>
                  )}
                </>
              }
            >
              <p>{has.message}</p>
            </Callout>
          )}
        </>
      )}
    </form>
  );
}

/** One line: where the task will run, and why when that isn't plain. */
function Where({ repo, cloud, onCloud }: { repo: string; cloud: boolean; onCloud: (v: boolean) => void }) {
  const [read, setRead] = useState<{ repo: string; placement: Placement | null; error: string } | null>(null);
  useEffect(() => {
    if (!repo) return;
    let live = true;
    startApi
      .where(repo)
      .then((r) => live && setRead({ repo, placement: r.placement, error: "" }))
      .catch((e) => live && setRead({ repo, placement: null, error: e instanceof Error ? e.message : "" }));
    return () => {
      live = false;
    };
  }, [repo]);

  if (!repo) {
    return (
      <p className="text-sm text-fg-muted" data-testid="start-where">
        CoderHelm picks the repository first. Your own machine then runs it when it is ready for that repository.
      </p>
    );
  }
  if (!read || read.repo !== repo) {
    return (
      <p className="text-sm text-fg-muted" role="status" data-testid="start-where">
        Checking where it will run
      </p>
    );
  }
  if (!read.placement) {
    return (
      <p className="text-sm text-warn" role="status" data-testid="start-where">
        {read.error || "CoderHelm couldn't check where it will run."}
      </p>
    );
  }
  const w = whereWords(read.placement, { viewerOnMac: typeof navigator !== "undefined" && /Mac/.test(navigator.userAgent) });
  const local = w.place === "local";
  return (
    <p className="flex min-w-0 items-start gap-2 text-sm" data-testid="start-where" data-place={cloud ? "cloud" : w.place}>
      <Ico size="mt-1.5 h-3.5 w-3.5" className="text-fg-muted">
        {local && !cloud ? <LaptopIcon /> : <CloudIcon />}
      </Ico>
      <span className="min-w-0 wrap-anywhere">
        <span className="font-medium text-fg">{cloud ? "Runs in CoderHelm's cloud" : w.line}</span>
        {!cloud && w.reason && <span className="text-fg-muted"> · {w.reason}</span>}
        {!cloud && w.fix && (
          <>
            {" "}
            <Link href={w.fix.href} className={linkButton}>
              {w.fix.label}
            </Link>
          </>
        )}
        {local && (
          <>
            {" "}
            <button type="button" className={linkButton} onClick={() => onCloud(!cloud)}>
              {cloud ? "Use my machine" : "Run it in the cloud instead"}
            </button>
          </>
        )}
      </span>
    </p>
  );
}
