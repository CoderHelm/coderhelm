"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Repo } from "@/lib/api";
import { readKept, useKept, writeKept } from "@/lib/kept";
import { useConfirm } from "@/components/confirm-dialog";
import { useDirtyForm } from "@/components/settings";
import type { Scope } from "./scope-bar";

const NO_REPOS: Repo[] = [];

/**
 * One markdown text per scope (every repository, or one repository), edited
 * with a save bar: the voice and instructions pages. Switching scope with
 * unsaved text asks first.
 */
export function useScopedText({
  loadGlobal,
  loadRepo,
  keep,
}: {
  /** The page's name, to show its last text at once on the way back. */
  keep: string;
  loadGlobal: () => Promise<string>;
  loadRepo: (repo: string) => Promise<string>;
}) {
  const { confirm } = useConfirm();
  const [scope, setScopeRaw] = useState<Scope>("global");
  const [repos, setRepos] = useKept<Repo[]>("settings-repos", NO_REPOS);
  const [repo, setRepoRaw] = useKept(`${keep}-repo`, repos[0]?.name ?? "");
  const [loading, setLoading] = useState(true);
  // The kept text is on screen while the saved one is read: seen, not yet edited.
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState(false);
  const form = useDirtyForm({ content: "" }, { disabled: loading || checking || failed });
  const { reset, markSaved } = form;
  // The text on screen: every repository's, or one repository's.
  const target = scope === "global" ? "" : repo;
  const key = `${keep}-text:${scope}:${target}`;
  const open = useRef(key);
  open.current = key;
  const turn = useRef(0);
  const reading = useRef(false);

  useEffect(() => {
    api.listRepos().then((data) => {
      const enabled = data.repos.filter((r) => r.enabled);
      setRepos(enabled);
      if (enabled.length > 0) setRepoRaw((r) => (enabled.some((x) => x.name === r) ? r : enabled[0].name));
    }).catch(() => {});
  }, [setRepos, setRepoRaw]);

  const load = useCallback(async () => {
    // Asked for a while ago, and the person has moved on to another text.
    if (key !== open.current) return;
    if (scope === "repo" && !target) {
      reset({ content: "" });
      setLoading(false);
      return;
    }
    reading.current = true;
    const mine = ++turn.current;
    const kept = readKept<string>(key);
    if (kept !== undefined) reset({ content: kept });
    setLoading(kept === undefined);
    setChecking(kept !== undefined);
    setFailed(false);
    try {
      const content = scope === "global" ? await loadGlobal() : await loadRepo(target);
      if (mine !== turn.current) return;
      writeKept(key, content);
      reset({ content });
    } catch {
      if (mine !== turn.current) return;
      setFailed(true);
      reset({ content: "" });
    } finally {
      if (mine === turn.current) {
        reading.current = false;
        setLoading(false);
        setChecking(false);
      }
    }
    // The loaders are plain functions from the page; the scope and repo pick what to load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, target, key, reset]);

  useEffect(() => {
    load();
  }, [load]);

  /** The text was saved: it is what the page shows next time, too. */
  const saved = (content: string) => {
    writeKept(key, content);
    // Another repository was picked while this was being saved.
    if (key !== open.current) return;
    if (!reading.current) return markSaved({ content });
    // A read from before the save would show the old text.
    turn.current++;
    reading.current = false;
    reset({ content });
    setLoading(false);
    setChecking(false);
  };

  /** Asks before throwing away unsaved text. */
  const leave = async () =>
    !form.dirty ||
    !!(await confirm({ title: "Discard unsaved changes?", message: "What you typed here has not been saved.", confirmLabel: "Discard", destructive: true }));

  const setScope = async (s: Scope) => {
    if (s !== scope && (await leave())) setScopeRaw(s);
  };
  const setRepo = async (r: string) => {
    if (r !== repo && (await leave())) setRepoRaw(r);
  };

  return { scope, setScope, repos, repo, setRepo, loading, checking, failed, reload: load, saved, form };
}
