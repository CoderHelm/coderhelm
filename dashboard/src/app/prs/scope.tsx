"use client";

// The Pull requests scope, shared by the List and Overview tabs: one repo
// picker whose first choice is "All repos", then every repo the team's
// installation can see. The repos come from the installation (the same list
// Settings > Repos shows), never from the pull requests read so far, so a new
// team sees its repos before any pull request is read.
//
// The address keeps `?repo=owner/name`. An older `?org=owner` link still opens
// and means every repo under that owner. The owner is shown only when the
// installation spans more than one, and then only as context: a muted prefix
// on the trigger and a heading over its repos.

import Link from "next/link";
import { useKept } from "@/lib/kept";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type PrBackfill } from "@/lib/api";
import { Combobox, comboTriggerClass, type ComboGroup, type ComboOption } from "@/components/combobox";
import { splitRepo } from "@/components/repo-combobox";
import { EmptyState } from "@/components/empty-state";
import { secondaryButton } from "@/components/ui";

/** The picker's value for "All repos". */
const ALL = "*";
/** The picker's value for "every repo under one owner". */
const OWNER = "owner:";

/**
 * The repos the team's installation can see, from `/api/repos`. While that
 * reads, and if it can't be read, the repos known from the pull request data
 * stand in, so the picker is never empty for a reason of its own.
 */
export function useInstalledRepos(known: string[]): { repos: string[]; loading: boolean } {
  const [installed, setInstalled] = useKept<string[] | null>("installed-repos", null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    api
      .listRepos()
      .then((d) => live && setInstalled((d.repos ?? []).map((r) => r.name).filter(Boolean)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);
  const knownKey = known.join("\n");
  const repos = useMemo(() => {
    const from = installed ?? (failed ? knownKey.split("\n").filter(Boolean) : []);
    return [...new Set(from)].sort((a, b) => a.localeCompare(b));
  }, [installed, failed, knownKey]);
  return { repos, loading: installed === null && !failed };
}

export function ownersOf(repos: string[]): string[] {
  return [...new Set(repos.map((r) => splitRepo(r).owner).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

/** The scope in words, for a sentence: "acme/web", "every acme repo", "every repo". */
export function scopeWords({ org, repo }: { org: string; repo: string }, many: boolean): string {
  if (repo) return repo;
  if (org && many) return `every ${org} repo`;
  return "every repo";
}

export function RepoScope({
  org,
  repo,
  repos,
  loading,
  hints,
  onPick,
  size = "md",
  className = "",
}: {
  org: string;
  repo: string;
  repos: string[];
  loading: boolean;
  /** A note on the right of a repo's row, e.g. its open pull requests. */
  hints?: Record<string, ReactNode>;
  /** Called with the new address values; `org` is set only for a whole owner. */
  onPick: (next: { org: string; repo: string }) => void;
  size?: "sm" | "md";
  className?: string;
}) {
  // A repo in the address that the installation no longer lists still shows.
  const all = useMemo(() => (repo && !repos.includes(repo) ? [...repos, repo].sort((a, b) => a.localeCompare(b)) : repos), [repos, repo]);
  const owners = useMemo(() => ownersOf(all), [all]);
  const many = owners.length > 1;

  const groups = useMemo((): ComboGroup[] => {
    const option = (full: string): ComboOption => {
      const { owner, name } = splitRepo(full);
      return { value: full, label: name, hint: hints?.[full], keywords: [owner, full], title: full };
    };
    const head: ComboGroup = { options: [{ value: ALL, label: "All repos", hint: many ? `${owners.length} owners` : undefined, keywords: ["all", "every"] }] };
    if (!many) return [head, { heading: "Repositories", options: all.map(option) }];
    return [
      head,
      ...owners.map((o) => ({
        heading: o,
        options: [
          { value: `${OWNER}${o}`, label: `All ${o} repos`, keywords: [o, "all"], title: `Every repo under ${o}` },
          ...all.filter((r) => splitRepo(r).owner === o).map(option),
        ],
      })),
    ];
  }, [all, owners, many, hints]);

  // `?org=` with one owner is the same as all repos.
  const value = repo || (org && many ? `${OWNER}${org}` : ALL);
  const { owner, name } = splitRepo(repo);
  const label: ReactNode = repo ? (
    <>
      {many && owner && <span className="text-fg-muted">{owner} / </span>}
      {name}
    </>
  ) : org && many ? (
    <>
      <span className="text-fg-muted">{org} / </span>All repos
    </>
  ) : (
    "All repos"
  );

  const dims = size === "sm" ? "min-h-11 py-1 pl-2.5 pr-2 text-xs sm:min-h-8" : "min-h-11 sm:min-h-9";
  return (
    <div className={`min-w-0 ${className}`} data-testid="prs-scope" data-scope={repo ? "repo" : org && many ? "owner" : "all"}>
      <Combobox
        label="Repos"
        placeholder="All repos"
        searchPlaceholder="Search repos…"
        emptyText="No repos match"
        value={value}
        valueLabel={label}
        onChange={(v) => {
          if (v === ALL) onPick({ org: "", repo: "" });
          else if (v.startsWith(OWNER)) onPick({ org: v.slice(OWNER.length), repo: "" });
          else onPick({ org: "", repo: v });
        }}
        groups={groups}
        loading={loading && all.length === 0}
        icon={<RepoIcon />}
        className="w-full sm:w-64"
        triggerClassName={`${comboTriggerClass.replace("min-h-9", "")} ${dims}`}
        testId="prs-scope-picker"
      />
    </div>
  );
}

function RepoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3.5 13.5V3a1.5 1.5 0 0 1 1.5-1.5h7.5v10H5a1.5 1.5 0 0 0-1.5 1.5Zm0 0A1.5 1.5 0 0 0 5 15h7.5" />
    </svg>
  );
}

/**
 * The backend answered 404: this install's CoderHelm is older than the page.
 * Says so plainly, says who fixes it and where, and points at what works now.
 */
export function NotAvailable({ what, children, testId }: { what: string; children?: ReactNode; testId: string }) {
  return (
    <EmptyState
      testId={testId}
      icon={<UpdateIcon />}
      title={`${what} is not available on this version yet`}
      action={
        <Link href="/settings/system" className={secondaryButton}>
          Open System settings
        </Link>
      }
    >
      <p>This install runs an older CoderHelm. An admin updates CoderHelm from Settings, System, and this page fills in on its own after the update.</p>
      {children && <p className="mt-2">{children}</p>}
    </EmptyState>
  );
}

/**
 * The backend answers but holds nothing yet: CoderHelm is still reading the
 * team's repos. Shows how far, when the answer says.
 */
export function SettingUp({ read, total, unit, testId }: { read?: number; total?: number; unit: "repos" | "months"; testId: string }) {
  const known = typeof read === "number" && typeof total === "number" && total > 0;
  const share = known ? Math.min(100, Math.round((read! / total!) * 100)) : 0;
  return (
    <EmptyState testId={testId} icon={<ReadingIcon />} title="Pull requests is being set up">
      <p data-testid="prs-setting-up-text">
        {known
          ? unit === "repos"
            ? `CoderHelm is reading your repos (${read} of ${total}).`
            : `CoderHelm is reading your repos (${read} of ${total} months of history).`
          : "CoderHelm is reading your team's repos."}{" "}
        Pull requests show here as they are read; nothing needs doing.
      </p>
      <div
        role="progressbar"
        aria-label="Reading your repos"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? share : undefined}
        aria-busy={!known || undefined}
        className="mx-auto mt-4 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-control"
      >
        {known ? (
          <div className="h-full rounded-full bg-fg-secondary" style={{ width: `${Math.max(share, 4)}%` }} />
        ) : (
          <div className="h-full w-1/3 rounded-full bg-neutral-solid motion-safe:animate-pulse" />
        )}
      </div>
    </EmptyState>
  );
}

/** How far the list's history reading has gone, summed over the owners still reading. */
export function backfillMonths(backfill: PrBackfill[] | undefined): { read: number; total: number } | null {
  const reading = (backfill ?? []).filter((b) => !b.done && b.months_total > 0);
  if (!reading.length) return null;
  return { read: reading.reduce((n, b) => n + b.months_read, 0), total: reading.reduce((n, b) => n + b.months_total, 0) };
}

function UpdateIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 4v5h-5" />
    </svg>
  );
}

function ReadingIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="6" cy="6" r="2.5" />
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="M6 8.5v7M18 15.5V11a3 3 0 0 0-3-3h-4" />
    </svg>
  );
}
