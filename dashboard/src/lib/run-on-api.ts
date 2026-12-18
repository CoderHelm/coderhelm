// The call behind "Run on" (gateway `local_runs::dash::run_on`), read once
// per kind and repo while the page is open.

import { useEffect, useState } from "react";
import { request } from "./api";
import type { RunOn } from "./run-on";

const cache = new Map<string, Promise<RunOn | null>>();

export const runOnApi = {
  get: (kind: string, repo?: string) => {
    const q = new URLSearchParams({ kind });
    if (repo) q.set("repo", repo);
    return request<RunOn>(`/api/local-runs/run-on?${q.toString()}`);
  },
};

/** Where this kind of work can run, for this repo; `null` while reading or when it couldn't be read (the plain button then). */
export function useRunOn(kind: string, repo?: string): RunOn | null {
  const key = `${kind}|${repo ?? ""}`;
  const [v, setV] = useState<RunOn | null>(null);
  useEffect(() => {
    let live = true;
    let p = cache.get(key);
    if (!p) {
      p = runOnApi.get(kind, repo).catch(() => null);
      cache.set(key, p);
      // A failed read is tried again next time the button shows.
      p.then((r) => {
        if (!r) cache.delete(key);
      });
    }
    p.then((r) => {
      if (live) setV(r && Array.isArray(r.options) ? r : null);
    });
    return () => {
      live = false;
    };
  }, [key, kind, repo]);
  return v;
}
