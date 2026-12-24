"use client";

import { useCallback, useEffect, useId, useState, useLayoutEffect } from "react";
import { api, type PreviewAccess, type PreviewAccessKind } from "@/lib/api";
import { Callout } from "./callout";
import { SecretInput } from "./field";
import { ModalFooter } from "./modal";
import { Select } from "./select";
import { Switch } from "./settings/switch";
import { inputClass, primaryButton, secondaryButton } from "./ui";

// A repository's preview access. Most previews need nothing here: CoderHelm
// finds the pull request's preview in its deployments, deploy statuses,
// preview checks and bot comments. This is for the two things only the team
// can give: the preview's address when nothing publishes it, and the secret
// a protected preview takes. The secret is never shown again and is sent
// only to the preview's own host.

const PLACEHOLDERS = ["{pr}", "{branch}", "{branch_slug}", "{sha}", "{short_sha}", "{owner}", "{repo}"];

/** The reason an address template is refused, or "" when it is fine. */
export function templateProblem(raw: string): string {
  const t = raw.trim();
  if (!t) return "";
  if (!t.startsWith("https://")) return "The address starts with https://.";
  const unknown = (t.match(/\{[^}]*\}/g) ?? []).find((b) => !PLACEHOLDERS.includes(b));
  if (unknown) return `${unknown} isn't filled in; use ${PLACEHOLDERS.join(", ")}.`;
  if (!["{pr}", "{branch}", "{branch_slug}", "{sha}", "{short_sha}"].some((p) => t.includes(p)))
    return "The address needs {pr}, {branch}, {branch_slug}, {sha} or {short_sha}, so each pull request gets its own preview.";
  return "";
}

const KINDS: { value: PreviewAccessKind; label: string }[] = [
  { value: "none", label: "Not protected" },
  { value: "header", label: "A header (a bypass token or a service token pair)" },
  { value: "query", label: "A query parameter" },
  { value: "basic", label: "A user name and password" },
];

/** What is set in a line, for the repository panel's overview. */
export function previewSummary(a: PreviewAccess | null): string {
  if (!a) return "";
  if (!a.configured) return "Nothing set. CoderHelm finds each preview on its own.";
  const by: Record<string, string> = { header: "a header", query: "a query parameter", basic: "a user name and password" };
  const where = a.address ? "Address set" : "Found on its own";
  const line = a.kind && a.kind !== "none" ? `${where}, protected by ${by[a.kind] ?? "a secret"}` : `${where}, not protected`;
  return a.ui_proof_required ? `${line}. UI proof required` : line;
}

/**
 * The preview access form, drawn inside the repository panel: its buttons go
 * to the panel's pinned footer. `onDone` runs after a save or a removal,
 * `onCancel` on Cancel; `onDirtyChange` tells the panel there are changes.
 */
export function PreviewAccessForm({
  repo,
  onDone,
  onCancel,
  onDirtyChange,
}: {
  repo: string;
  onDone: (a: PreviewAccess) => void;
  onCancel: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [saved, setSaved] = useState<PreviewAccess | null>(null);
  const [address, setAddress] = useState("");
  const [kind, setKind] = useState<PreviewAccessKind>("none");
  // Header kind: up to two `name: value` pairs (a token, or an id and a secret).
  const [names, setNames] = useState(["", ""]);
  const [values, setValues] = useState(["", ""]);
  // Query kind: `name=value`; password kind: user and password.
  const [single, setSingle] = useState("");
  const [user, setUser] = useState("");
  const [required, setRequired] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ids = { required: useId(), address: useId(), kind: useId(), single: useId(), user: useId(), h0: useId(), h1: useId(), v0: useId(), v1: useId() };

  // Reads what is saved; the secret is never sent back. The fields show only
  // once it is read: text typed before then would be replaced by the answer,
  // and Escape would close the panel without asking.
  const load = useCallback(() => {
    setLoadError(false);
    setError("");
    setSaved(null);
    setNames(["", ""]);
    setValues(["", ""]);
    setSingle("");
    setUser("");
    api
      .getPreviewAccess(repo)
      .then((a) => {
        setSaved(a);
        setAddress(a.address ?? "");
        setKind(a.kind ?? "none");
        setRequired(!!a.ui_proof_required);
      })
      .catch(() => setLoadError(true));
  }, [repo]);
  useEffect(load, [load]);

  const problem = templateProblem(address);
  const keepsSecret = !!saved?.secret_set && saved?.kind === kind;

  const secret = (): string => {
    if (kind === "header")
      return names
        .map((n, i) => (n.trim() && values[i].trim() ? `${n.trim()}: ${values[i].trim()}` : ""))
        .filter(Boolean)
        .join("\n");
    if (kind === "basic") return user.trim() && single.trim() ? `${user.trim()}:${single.trim()}` : "";
    if (kind === "query") return single.trim();
    return "";
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const s = secret();
      const a = await api.savePreviewAccess(repo, { kind, address: address.trim(), secret: s || undefined, ui_proof_required: required });
      setSaved(a);
      onDirtyChange?.(false);
      onDone(a);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "Couldn't save. Try again.");
    }
    setBusy(false);
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await api.deletePreviewAccess(repo);
      onDirtyChange?.(false);
      onDone({ configured: false, repo });
    } catch {
      setError("Couldn't remove the preview access. Try again.");
    }
    setBusy(false);
  };

  const dirty =
    !!saved &&
    (address !== (saved.address ?? "") || kind !== (saved.kind ?? "none") || required !== !!saved.ui_proof_required || !!secret());
  // Told before the next keystroke or Escape is handled (a layout effect, not
  // a passive one), so the panel never closes over a change it hasn't heard of.
  useLayoutEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const secretHint = keepsSecret ? "Saved. Enter a new one to replace it." : "";

  if (loadError)
    return (
      <Callout variant="error" title="Couldn't load the preview access" actions={<button type="button" onClick={load} className={secondaryButton}>Try again</button>}>
        <p>Nothing has changed.</p>
      </Callout>
    );
  if (!saved) return <p role="status" className="text-sm text-fg-muted">Loading…</p>;

  return (
      <form
        id="preview-access-form"
        data-testid="preview-access-dialog"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!problem) void save();
        }}
      >
        <p className="text-sm text-fg-muted">
          CoderHelm finds each pull request&apos;s preview on its own, in the commit&apos;s deployments, deploy statuses,
          preview checks and bot comments, and checks the changed pages there. Set this only when nothing publishes the
          preview&apos;s address, or when the preview asks for a sign-in.
        </p>
        <div>
          <label htmlFor={ids.address} className="mb-1 block text-sm font-medium text-fg">
            Preview address <span className="font-normal text-fg-subtle">(optional)</span>
          </label>
          <input
            id={ids.address}
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="https://pr-{pr}.preview.your-domain.example"
            className={inputClass}
            autoComplete="off"
            aria-invalid={!!problem || undefined}
            aria-describedby={`${ids.address}-help`}
          />
          <p id={`${ids.address}-help`} className={`mt-1 text-xs ${problem ? "text-bad" : "text-fg-muted"}`}>
            {problem ||
              "Used only when nothing on the commit publishes the address. {pr} is the pull request number, {branch_slug} the branch as hosts put it in a host name, {sha} and {short_sha} the commit."}
          </p>
        </div>
        <div>
          <label htmlFor={ids.kind} className="mb-1 block text-sm font-medium text-fg">
            How the preview is protected
          </label>
          <Select id={ids.kind} value={kind} onChange={(v) => setKind(v)} options={KINDS} />
        </div>
        {kind === "header" &&
          [0, 1].map((i) => (
            <div key={i} className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor={i ? ids.h1 : ids.h0} className="mb-1 block text-sm font-medium text-fg">
                  Header name{i ? <span className="font-normal text-fg-subtle"> (optional second)</span> : null}
                </label>
                <input
                  id={i ? ids.h1 : ids.h0}
                  type="text"
                  value={names[i]}
                  onChange={(e) => setNames((n) => n.map((x, j) => (j === i ? e.target.value : x)))}
                  className={inputClass}
                  autoComplete="off"
                />
              </div>
              <div>
                <label htmlFor={i ? ids.v1 : ids.v0} className="mb-1 block text-sm font-medium text-fg">
                  Value
                </label>
                <SecretInput
                  id={i ? ids.v1 : ids.v0}
                  value={values[i]}
                  onChange={(e) => setValues((v) => v.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder={i === 0 ? secretHint : ""}
                />
              </div>
            </div>
          ))}
        {kind === "basic" && (
          <div>
            <label htmlFor={ids.user} className="mb-1 block text-sm font-medium text-fg">
              User name
            </label>
            <input id={ids.user} type="text" value={user} onChange={(e) => setUser(e.target.value)} className={inputClass} autoComplete="off" />
          </div>
        )}
        {(kind === "basic" || kind === "query") && (
          <div>
            <label htmlFor={ids.single} className="mb-1 block text-sm font-medium text-fg">
              {kind === "basic" ? "Password" : "Parameters (name=value, join several with &)"}
            </label>
            <SecretInput id={ids.single} value={single} onChange={(e) => setSingle(e.target.value)} placeholder={secretHint} />
          </div>
        )}
        {kind !== "none" && (
          <p className="text-xs text-fg-muted">
            Kept sealed, never shown again, and sent only to the preview&apos;s own host when CoderHelm opens its pages.
          </p>
        )}
        <div className="flex items-start justify-between gap-4 border-t border-line pt-4">
          <div className="min-w-0">
            <p id={`${ids.required}-label`} className="text-sm font-medium text-fg">
              UI proof required
            </p>
            <p id={`${ids.required}-help`} className="mt-1 text-xs text-fg-muted">
              CoderHelm clicks through each acceptance criterion in a browser on the pull request and on its base. Off, the
              CoderHelm UI proof check doesn&apos;t block merging and only reports. On, it&apos;s required to merge and fails when a criterion isn&apos;t shown working.
            </p>
          </div>
          <Switch
            id={ids.required}
            checked={required}
            onChange={setRequired}
            labelledBy={`${ids.required}-label`}
            describedBy={`${ids.required}-help`}
            testId="preview-access-ui-proof-required"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-bad">
            {error}
          </p>
        )}
        <ModalFooter>
          {saved?.configured && (
            <button type="button" onClick={remove} disabled={busy} className={`${secondaryButton} sm:mr-auto`}>
              Remove
            </button>
          )}
          <button type="button" onClick={onCancel} disabled={busy} className={secondaryButton}>
            Cancel
          </button>
          <button type="submit" form="preview-access-form" disabled={busy || !!problem} className={primaryButton}>
            {busy ? "Saving…" : "Save"}
          </button>
        </ModalFooter>
      </form>
  );
}
