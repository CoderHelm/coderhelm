"use client";

// A repository's codegen environment: the PUBLIC values its code generators
// need in the sandbox (a CMS project id and dataset, for example). The
// sandbox holds no secrets, so these must be values that already ship to the
// browser; the gateway refuses names and values that look like credentials.

import { useCallback, useEffect, useState, useLayoutEffect } from "react";
import { api, type CodegenVar } from "@/lib/api";
import { Callout } from "./callout";
import { ModalFooter } from "./modal";
import { buttonClass, inputClass, primaryButton, secondaryButton } from "./ui";

const empty = (): CodegenVar => ({ name: "", value: "" });
const same = (a: CodegenVar[], b: CodegenVar[]) => {
  const keep = (v: CodegenVar[]) => v.filter((x) => x.name.trim()).map((x) => `${x.name}=${x.value}`).join("\n");
  return keep(a) === keep(b);
};

/**
 * The values' form. On the codegen page its buttons sit under the rows; in
 * the repository panel (`inPanel`) they go to the panel's pinned footer with
 * a Cancel. `asked` pre-fills names a stopped run asked for.
 */
export function CodegenEnvForm({
  repo,
  asked = [],
  inPanel = false,
  onSaved,
  onCancel,
  onDirtyChange,
}: {
  repo: string;
  asked?: string[];
  inPanel?: boolean;
  onSaved: (vars: CodegenVar[]) => void;
  onCancel?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [saved, setSaved] = useState<CodegenVar[]>([]);
  const [vars, setVars] = useState<CodegenVar[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const askedKey = asked.join(",");

  const load = useCallback(() => {
    if (!repo) return;
    setLoading(true);
    setLoadError(false);
    api
      .getCodegenEnv(repo)
      .then((r) => {
        const have = r.vars ?? [];
        const add = askedKey
          .split(",")
          .filter((n) => n && !have.some((v) => v.name === n))
          .map((name) => ({ name, value: "" }));
        const all = [...have, ...add];
        setSaved(have);
        setVars(all.length ? all : [empty()]);
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, [repo, askedKey]);
  useEffect(load, [load]);

  const dirty = !loading && !loadError && !same(vars, saved);
  // Told before the next keystroke or Escape is handled (a layout effect, not
  // a passive one), so the panel never closes over a change it hasn't heard of.
  useLayoutEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const set = (i: number, field: keyof CodegenVar, value: string) =>
    setVars((prev) => prev.map((v, j) => (j === i ? { ...v, [field]: field === "name" ? value.toUpperCase() : value } : v)));

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      const kept = vars.filter((v) => v.name.trim());
      await api.setCodegenEnv(repo, kept);
      setSaved(kept);
      onDirtyChange?.(false);
      onSaved(kept);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  };

  const buttons = (
    <>
      {inPanel && (
        <button type="button" onClick={onCancel} disabled={saving} className={secondaryButton}>
          Cancel
        </button>
      )}
      <button type="submit" form="codegen-env-form" disabled={saving || loading || loadError} className={primaryButton}>
        {saving ? "Saving…" : "Save"}
      </button>
    </>
  );

  return (
    <div className="space-y-4">
      <Callout variant="warning" title="Public values only" live={false} testId="codegen-env-warning">
        <p>
          These values are copied into the build sandbox. Only put values that already ship to the browser, such as a
          project id or a dataset name. Never put tokens, passwords or keys here; names and values that look like
          secrets are refused.
        </p>
      </Callout>
      {loading ? (
        <p className="text-sm text-fg-muted">Loading…</p>
      ) : loadError ? (
        <Callout variant="error" title="Couldn't load the codegen environment" actions={<button type="button" onClick={load} className={secondaryButton}>Try again</button>}>
          <p>Nothing has changed.</p>
        </Callout>
      ) : (
        <form
          id="codegen-env-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
          className="space-y-3"
          data-testid="codegen-env-form"
        >
          {vars.map((v, i) => (
            <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <label className="block text-sm">
                <span className="mb-1 block text-fg-secondary">Name</span>
                <input
                  className={inputClass}
                  value={v.name}
                  onChange={(e) => set(i, "name", e.target.value)}
                  placeholder="SANITY_STUDIO_PROJECT_ID"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-fg-secondary">Value</span>
                <input
                  className={inputClass}
                  value={v.value}
                  onChange={(e) => set(i, "value", e.target.value)}
                  placeholder="public value"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <button
                type="button"
                onClick={() => setVars((prev) => (prev.length > 1 ? prev.filter((_, j) => j !== i) : [empty()]))}
                className={buttonClass("secondary", "sm")}
                aria-label={`Remove ${v.name || "this variable"}`}
              >
                Remove
              </button>
            </div>
          ))}
          {error && (
            <p role="alert" className="text-sm text-bad" data-testid="codegen-env-error">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" onClick={() => setVars((prev) => [...prev, empty()])} className={secondaryButton}>
              Add a variable
            </button>
            {!inPanel && buttons}
          </div>
          {inPanel && <ModalFooter>{buttons}</ModalFooter>}
        </form>
      )}
    </div>
  );
}
