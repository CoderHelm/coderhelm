"use client";

// Which repositories a new API key may start runs in: every one its maker can
// read on GitHub, or only the ones picked. A maker with no GitHub account
// linked picks them, because nothing else says which are theirs.

import { useEffect, useId, useState } from "react";
import { focusRing, inputClass } from "@/components/ui";
import { startApi } from "@/lib/start-run";

/** Longer lists get a box to find a repository by name. */
const SEARCH_FROM = 8;

export function KeyRepos({ value, onChange, mustPick }: { value: string[] | null; onChange: (v: string[] | null) => void; mustPick: boolean }) {
  const id = useId();
  const [repos, setRepos] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [find, setFind] = useState("");
  useEffect(() => {
    startApi
      .options()
      .then((o) => setRepos(o.repos.map((r) => r.repo)))
      .catch((e) => setError(e instanceof Error && e.message ? e.message : "Your repositories couldn't be read."));
  }, []);
  const shown = (repos ?? []).filter((r) => r.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <fieldset data-testid="key-repos">
      <legend className="mb-1.5 text-sm font-semibold text-fg">Repositories it may start runs in</legend>
      {mustPick ? (
        <p className="text-sm text-fg-muted">You have no GitHub account linked, so CoderHelm can&apos;t tell which repositories are yours. Pick the ones this key is for.</p>
      ) : (
        <div className="space-y-2 text-sm text-fg-secondary">
          {[
            { label: "Every repository you can read on GitHub", on: value === null, set: null },
            { label: "Only the ones I pick", on: value !== null, set: [] as string[] },
          ].map((c) => (
            <label key={c.label} className="flex items-start gap-2.5">
              <input type="radio" name={`${id}-which`} className={`mt-0.5 ${focusRing}`} checked={c.on} onChange={() => onChange(c.set)} />
              {c.label}
            </label>
          ))}
        </div>
      )}
      {value !== null && (
        <div className="mt-2 space-y-2">
          {error && (
            <p role="alert" className="text-sm text-bad">
              {error}
            </p>
          )}
          {!repos && !error && <p className="text-sm text-fg-muted">Loading your repositories</p>}
          {repos?.length === 0 && <p className="text-sm text-fg-muted">No repository is turned on for runs yet.</p>}
          {(repos?.length ?? 0) >= SEARCH_FROM && (
            <input type="search" aria-label="Find a repository" placeholder="Find a repository" className={inputClass} value={find} onChange={(e) => setFind(e.target.value)} />
          )}
          {!!repos?.length && (
            <ul className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-line px-3 py-2.5" aria-label="Repositories">
              {shown.map((r) => (
                <li key={r}>
                  <label className="flex items-start gap-2.5 text-sm text-fg-secondary">
                    <input type="checkbox" className={`mt-0.5 ${focusRing}`} checked={value.includes(r)} onChange={(e) => onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))} />
                    <span className="min-w-0 wrap-anywhere">{r}</span>
                  </label>
                </li>
              ))}
              {shown.length === 0 && <li className="text-sm text-fg-muted">No repository has that name.</li>}
            </ul>
          )}
        </div>
      )}
    </fieldset>
  );
}
