"use client";

import { useState } from "react";
import { SecretInput } from "@/components/field";
import { Field } from "@/components/settings/field";
import { useConfirm } from "@/components/confirm-dialog";
import { useToast } from "@/components/toast";
import { List, Time } from "@/components/list";
import { buttonClass, secondaryButton } from "@/components/ui";
import { cloudEnvApi, type CloudEnvView, type EnvSecret } from "@/lib/cloud-env";

/** The saved secrets by name, with the form to add or replace one folded away. A value is never shown again. */
export function EnvSecrets({ repo, secrets, seen, onChange }: { repo: string; secrets: EnvSecret[]; seen: string[]; onChange: (v: CloudEnvView) => void }) {
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const missing = seen.filter((n) => !secrets.some((s) => s.name === n));

  const show = (first = "") => {
    setName(first);
    setValue("");
    setError("");
    setOpen(true);
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      onChange(await cloudEnvApi.putSecret(repo, name.trim(), value));
      setOpen(false);
      setName("");
      setValue("");
      toast("Secret saved. Pick the setup steps that get it.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the secret. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: EnvSecret) => {
    if (!(await confirm({ title: `Remove ${s.name}?`, message: "Setup steps can't use it any more. Its value can't be brought back.", confirmLabel: "Remove", destructive: true }))) return;
    try {
      onChange(await cloudEnvApi.deleteSecret(repo, s.name));
      toast("Secret removed");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't remove the secret. Try again.", "error");
    }
  };

  return (
    <div className="space-y-4" data-testid="cloud-env-secrets">
      {secrets.length > 0 && (
        <List label="Secrets">
          {secrets.map((s) => (
            <li key={s.name} className="flex min-w-0 items-center gap-3 px-4 py-2">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-mono text-sm text-fg">{s.name}</span>
                <span className="block text-xs text-fg-muted">
                  {s.team && repo ? "The team's, saved by " : "Saved by "}
                  {s.by} <Time iso={s.at} />
                </span>
              </span>
              {(!s.team || !repo) && (
                <button type="button" onClick={() => void remove(s)} aria-label={`Remove ${s.name}`} className={buttonClass("ghost", "sm")}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </List>
      )}
      {!open && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 text-sm text-fg-muted wrap-anywhere">
            {missing.length > 0 ? `Your CI uses ${missing.join(", ")}` : secrets.length ? "Saving a name again replaces its value." : "None saved."}
          </p>
          <button type="button" onClick={() => show(missing[0])} aria-label={missing.length ? `Add ${missing[0]}` : "Add a secret"} className={buttonClass("secondary", "sm")}>
            Add
          </button>
        </div>
      )}
      {open && (
      <form
        className="grid items-start gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Name" mono autoComplete="off" spellCheck={false} placeholder="NPM_TOKEN" value={name} onChange={(e) => setName(e.target.value)} />
        <Field as="custom" label="Value" help="Saving a name again replaces its value." error={error || undefined}>
          {(ids) => <SecretInput {...ids} value={value} onChange={(e) => setValue(e.target.value)} />}
        </Field>
        <p className="max-w-prose text-sm text-fg-muted sm:col-span-2">
          Only the setup steps you pick get it, only when your default branch is built. The commands of a run, a pull request and the agent never see it.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={busy || !name.trim() || !value} className={secondaryButton}>
            {busy ? "Saving…" : "Save secret"}
          </button>
          <button type="button" onClick={() => setOpen(false)} disabled={busy} className={buttonClass("ghost")}>
            Cancel
          </button>
        </div>
      </form>
      )}
    </div>
  );
}
