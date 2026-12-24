"use client";

import { useCallback, useEffect, useId, useState, useLayoutEffect } from "react";
import { api, type StagingCms } from "@/lib/api";
import { Callout } from "./callout";
import { SecretInput } from "./field";
import { ModalFooter } from "./modal";
import { inputClass, primaryButton, secondaryButton } from "./ui";

// A repository's staging CMS write connection. When a feature changes the CMS
// schema and the end-to-end tests read pages from the CMS, CoderHelm updates
// the staging content those tests read through this connection, never
// production. Without one, the run stops and lists the content to change.

/** Dataset names CoderHelm refuses: they look like production. */
const PRODUCTION_WORDS = ["production", "prod", "prd", "live", "master", "main"];

export function looksLikeProduction(dataset: string): boolean {
  return dataset
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((w) => PRODUCTION_WORDS.includes(w));
}

/** What the connection says in a line, for the repository panel's overview. */
export function stagingSummary(c: StagingCms | null): string {
  if (!c) return "";
  if (!c.configured) return "Not set up. A run that needs new content stops and lists it.";
  return `Sanity project ${c.project_id ?? ""}, dataset ${c.dataset ?? ""}`;
}

/**
 * The connection's form, drawn inside the repository panel: its buttons go
 * to the panel's pinned footer. `onDone` runs after a save or a removal,
 * `onCancel` on Cancel; `onDirtyChange` tells the panel there are changes.
 */
export function StagingCmsForm({
  repo,
  onDone,
  onCancel,
  onDirtyChange,
}: {
  repo: string;
  onDone: (c: StagingCms) => void;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [conn, setConn] = useState<StagingCms | null>(null);
  const [projectId, setProjectId] = useState("");
  const [dataset, setDataset] = useState("");
  const [prodDataset, setProdDataset] = useState("");
  const [token, setToken] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ids = { project: useId(), dataset: useId(), prod: useId(), token: useId() };

  // Reads the saved connection; the token is never sent back. The fields show
  // only once it is read: text typed before then would be replaced by the
  // answer, and Escape would close the panel without asking.
  const load = useCallback(() => {
    setLoadError(false);
    setError("");
    setToken("");
    setConn(null);
    api
      .getStagingCms(repo)
      .then((c) => {
        setConn(c);
        setProjectId(c.project_id ?? "");
        setDataset(c.dataset ?? "");
        setProdDataset(c.production_dataset ?? "");
      })
      .catch(() => setLoadError(true));
  }, [repo]);
  useEffect(load, [load]);

  const dirty =
    !!conn &&
    (projectId !== (conn.project_id ?? "") || dataset !== (conn.dataset ?? "") || prodDataset !== (conn.production_dataset ?? "") || !!token);
  // Told before the next keystroke or Escape is handled (a layout effect, not
  // a passive one), so the panel never closes over a change it hasn't heard of.
  useLayoutEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const production = looksLikeProduction(dataset) || (!!prodDataset && prodDataset === dataset);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const c = await api.saveStagingCms(repo, {
        provider: "sanity",
        project_id: projectId.trim(),
        dataset: dataset.trim(),
        production_dataset: prodDataset.trim(),
        token: token.trim() || undefined,
      });
      setConn(c);
      onDirtyChange?.(false);
      onDone(c);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Couldn't save. Try again.");
    }
    setBusy(false);
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await api.deleteStagingCms(repo);
      onDirtyChange?.(false);
      onDone({ configured: false, repo });
    } catch {
      setError("Couldn't remove the connection. Try again.");
    }
    setBusy(false);
  };

  if (loadError)
    return (
      <Callout variant="error" title="Couldn't load the connection" actions={<button type="button" onClick={load} className={secondaryButton}>Try again</button>}>
        <p>Nothing has changed.</p>
      </Callout>
    );
  if (!conn) return <p role="status" className="text-sm text-fg-muted">Loading…</p>;

  return (
      <form
        id="staging-cms-form"
        data-testid="staging-cms-dialog"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!production) void save();
        }}
      >
        <p className="text-sm text-fg-muted">
          When a new feature changes the CMS schema and the end-to-end tests read pages from the CMS, CoderHelm updates
          the staging content those tests read. It never writes to production. Without a connection, the run stops and
          lists the content to change.
        </p>
        <p className="text-sm text-fg-secondary">CMS: Sanity</p>
        <div>
          <label htmlFor={ids.project} className="mb-1 block text-sm font-medium text-fg">
            Project id
          </label>
          <input
            id={ids.project}
            type="text"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className={inputClass}
            autoComplete="off"
            required
          />
        </div>
        <div>
          <label htmlFor={ids.dataset} className="mb-1 block text-sm font-medium text-fg">
            Staging dataset
          </label>
          <input
            id={ids.dataset}
            type="text"
            value={dataset}
            onChange={(e) => setDataset(e.target.value)}
            className={inputClass}
            autoComplete="off"
            aria-invalid={production || undefined}
            aria-describedby={`${ids.dataset}-help`}
            required
          />
          <p id={`${ids.dataset}-help`} className={`mt-1 text-xs ${production ? "text-bad" : "text-fg-muted"}`}>
            {production
              ? "This looks like production. CoderHelm writes only to staging; enter the staging dataset."
              : "The dataset your end-to-end tests read on staging."}
          </p>
        </div>
        <div>
          <label htmlFor={ids.prod} className="mb-1 block text-sm font-medium text-fg">
            Production dataset <span className="font-normal text-fg-subtle">(optional)</span>
          </label>
          <input
            id={ids.prod}
            type="text"
            value={prodDataset}
            onChange={(e) => setProdDataset(e.target.value)}
            className={inputClass}
            autoComplete="off"
          />
          <p className="mt-1 text-xs text-fg-muted">Named so CoderHelm refuses it, whatever it is called.</p>
        </div>
        <div>
          <label htmlFor={ids.token} className="mb-1 block text-sm font-medium text-fg">
            Token with write access to the staging dataset
          </label>
          <SecretInput
            id={ids.token}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder={conn?.token_set ? "Saved. Enter a new one to replace it." : ""}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-bad">
            {error}
          </p>
        )}
        <ModalFooter>
          {conn?.configured && (
            <button type="button" onClick={remove} disabled={busy} className={`${secondaryButton} sm:mr-auto`}>
              Remove connection
            </button>
          )}
          <button type="button" onClick={onCancel} disabled={busy} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" form="staging-cms-form" disabled={busy || production} className={primaryButton}>
            {busy ? "Saving…" : "Save"}
          </button>
        </ModalFooter>
      </form>
  );
}
