// The call behind "Run on" (gateway `local_runs::dash::run_on`), read once
// per kind and repo while the page is open.

import { useCallback, useEffect, useState } from "react";
import { request } from "./api";
import { localApi } from "./local-runs";
import type { WorkKind } from "./team-work";
import { withConsent, type RunOn } from "./run-on";

const cache = new Map<string, Promise<RunOn | null>>();

export const runOnApi = {
  get: (kind: string, repo?: string) => {
    const q = new URLSearchParams({ kind });
    if (repo) q.set("repo", repo);
    return request<RunOn>(`/api/local-runs/run-on?${q.toString()}`);
  },
  /** "Allow <kind> here" on my own machine: the same save as Your machine's "Run team work here". */
  allowHere: async (kind: string, device: string) => {
    const me = await localApi.me();
    const s = me.settings;
    await localApi.saveSettings({ ...s, team_work: withConsent(s.team_work, device, kind) as Record<string, WorkKind[]> });
  },
};

/** Where this kind of work can run, for this repo; `null` while reading or when it couldn't be read (the plain button then). */
export function useRunOn(kind: string, repo?: string): { r: RunOn | null; reload: () => Promise<RunOn | null> } {
  const key = `${kind}|${repo ?? ""}`;
  const [v, setV] = useState<RunOn | null>(null);
  const reload = useCallback(async () => {
    const p = runOnApi.get(kind, repo).catch(() => null);
    cache.set(key, p);
    const r = await p;
    if (!r) cache.delete(key);
    const ok = r && Array.isArray(r.options) ? r : null;
    setV(ok);
    return ok;
  }, [key, kind, repo]);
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
  return { r: v, reload };
}
