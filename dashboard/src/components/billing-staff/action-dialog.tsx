"use client";

/**
 * One staff billing action behind a dialog (spec 16.15): what will happen in
 * plain words, the action's own fields, a required reason, and the button
 * that names what it does ("Refund $40.00"). Money and plan actions need a
 * sign-in with a second factor in the last 15 minutes: when the gateway
 * answers `step_up_required`, the dialog says so, keeps what was typed, and
 * offers to sign in again; coming back to the page reopens it filled in.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { attemptKey } from "@/lib/billing";
import { keepPending, needsStepUp, staffError, type PendingAction, type TeamAction } from "@/lib/billing-staff";
import { Callout } from "@/components/callout";
import { Modal, ModalCancel } from "@/components/modal";
import { Field } from "@/components/settings";
import { SmallSpinner } from "@/components/billing/order-summary";
import { buttonClass, focusRing } from "@/components/ui";

export interface ActionField {
  name: string;
  label: string;
  kind?: "text" | "select" | "check" | "file";
  options?: { value: string; label: string }[];
  help?: ReactNode;
  placeholder?: string;
  /** Mono text: ids people paste. */
  mono?: boolean;
  initial?: string;
}

export interface ActionSpec {
  action: TeamAction | "install";
  title: string;
  /** What happens, from the typed fields. */
  body: (f: Record<string, string>) => ReactNode;
  /** The button's words, from the typed fields. */
  confirm: (f: Record<string, string>) => string;
  /** Takes money or a plan away: a red button. */
  danger?: boolean;
  fields?: ActionField[];
  reasonLabel?: string;
  reasonHelp?: string;
  /** What is wrong with the typed fields, or null. */
  check?: (f: Record<string, string>) => string | null;
  /** The request; the reason is added under `reasonKey` (default `reason`). */
  run: (f: Record<string, string>, reason: string, key: string) => Promise<unknown>;
  /** One line for the toast after it went through. */
  done: (f: Record<string, string>) => string;
}

const STEP_UP_WORDS =
  "Money and plan changes need a sign-in with your authenticator code in the last 15 minutes. Sign out, sign in again with your code, then come back to this page: what you typed here is kept.";

export function ActionDialog({
  spec,
  open,
  onOpenChange,
  onDone,
  path,
  target,
  initial,
}: {
  spec: ActionSpec | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDone: (message: string) => void;
  /** The page, for coming back after signing in again. */
  path: string;
  /** The team or install the action is on. */
  target: string;
  /** What was typed before signing in again. */
  initial?: PendingAction | null;
}) {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [stepUp, setStepUp] = useState(false);
  const [tried, setTried] = useState(false);
  // One key per attempt: a resend of the very same body reuses it.
  const attempt = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    if (!open || !spec) return;
    const start: Record<string, string> = {};
    for (const f of spec.fields ?? []) start[f.name] = f.initial ?? (f.kind === "select" ? (f.options?.[0]?.value ?? "") : "");
    const back = initial && initial.action === spec.action ? initial.fields : null;
    setFields({ ...start, ...(back ?? {}) });
    setReason(back?.__reason ?? "");
    setProblem(null);
    setStepUp(false);
    setTried(false);
    attempt.current = null;
  }, [open, spec, initial]);

  if (!spec) return null;
  const set = (name: string, v: string) => setFields((f) => ({ ...f, [name]: v }));
  const fieldError = spec.check?.(fields) ?? null;
  const reasonError = reason.trim() ? null : "Say why. It goes in the audit log and the email to support.";

  const submit = async () => {
    setTried(true);
    if (fieldError || reasonError || busy) return;
    setBusy(true);
    setProblem(null);
    const body = JSON.stringify({ fields, reason: reason.trim() });
    const key = attempt.current?.body === body ? attempt.current.key : attemptKey();
    attempt.current = { body, key };
    try {
      await spec.run(fields, reason.trim(), key);
      onDone(spec.done(fields));
      onOpenChange(false);
    } catch (e) {
      if (needsStepUp(e)) {
        setStepUp(true);
        // The same key may be sent again once signed in: nothing was done.
      } else {
        setProblem(staffError(e));
        attempt.current = null;
      }
    } finally {
      setBusy(false);
    }
  };

  const signInAgain = async () => {
    keepPending({ path, action: spec.action, target, fields: { ...fields, __reason: reason } });
    await api.logout().catch(() => {});
    window.location.assign("/");
  };

  const label = spec.confirm(fields);
  return (
    <Modal
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={spec.title}
      wide="md"
      sheet
      dirty={!busy && !!reason.trim()}
      role="alertdialog"
      testId={`staff-dialog-${spec.action}`}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      footer={
        stepUp ? (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            <ModalCancel />
            <button type="button" className={buttonClass("primary", "md")} onClick={() => void signInAgain()} data-testid="staff-step-up-sign-in">
              Sign out and sign in again
            </button>
          </div>
        ) : (
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            <ModalCancel disabled={busy} />
            <button
              type="submit"
              disabled={busy}
              data-testid="staff-dialog-confirm"
              className={`${buttonClass(spec.danger ? "danger" : "primary", "md")} gap-2`}
            >
              {busy && <SmallSpinner />}
              {busy ? "Working..." : label}
            </button>
          </div>
        )
      }
    >
      <div className="space-y-4">
        <div className="text-sm text-fg-secondary" data-testid="staff-dialog-what">
          {spec.body(fields)}
        </div>
        {stepUp && (
          <Callout variant="warning" title="Confirm it's you first" testId="staff-step-up">
            <p>{STEP_UP_WORDS}</p>
          </Callout>
        )}
        {(spec.fields ?? []).map((f) => {
          const id = `staff-${spec.action}-${f.name}`;
          if (f.kind === "check") {
            return (
              <label key={f.name} htmlFor={id} className="flex items-start gap-3 text-sm text-fg">
                <input
                  id={id}
                  type="checkbox"
                  checked={fields[f.name] === "1"}
                  disabled={busy || stepUp}
                  onChange={(e) => set(f.name, e.target.checked ? "1" : "")}
                  className={`mt-0.5 h-4 w-4 shrink-0 rounded-sm accent-good-solid ${focusRing}`}
                />
                <span>
                  <span className="font-medium">{f.label}</span>
                  {f.help && <span className="mt-0.5 block text-fg-muted">{f.help}</span>}
                </span>
              </label>
            );
          }
          if (f.kind === "select") {
            return (
              <Field
                key={f.name}
                id={id}
                as="select"
                label={f.label}
                help={f.help}
                value={fields[f.name] ?? ""}
                onChange={(v) => set(f.name, v)}
                options={f.options ?? []}
                disabled={busy || stepUp}
              />
            );
          }
          if (f.kind === "file") {
            return (
              <Field key={f.name} id={id} as="custom" label={f.label} help={f.help}>
                {(ids) => (
                  <input
                    {...ids}
                    type="file"
                    accept="application/pdf,image/png,image/jpeg"
                    disabled={busy || stepUp}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return set(f.name, "");
                      const data = await readBase64(file);
                      setFields((x) => ({ ...x, [f.name]: data, [`${f.name}__name`]: file.name, [`${f.name}__type`]: file.type || "application/pdf" }));
                    }}
                    className="block w-full text-sm text-fg-secondary file:mr-3 file:rounded-md file:border file:border-line-strong file:bg-control file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-fg-secondary"
                  />
                )}
              </Field>
            );
          }
          return (
            <Field
              key={f.name}
              id={id}
              label={f.label}
              help={f.help}
              mono={f.mono}
              placeholder={f.placeholder}
              value={fields[f.name] ?? ""}
              disabled={busy || stepUp}
              onChange={(e) => set(f.name, e.target.value)}
              autoComplete="off"
            />
          );
        })}
        {tried && fieldError && (
          <p role="alert" className="text-sm text-bad" data-testid="staff-field-error">
            {fieldError}
          </p>
        )}
        <Field
          id={`staff-${spec.action}-reason`}
          as="textarea"
          label={spec.reasonLabel ?? "Reason"}
          help={spec.reasonHelp ?? "Required. Written to the staff audit log and the team's audit log, and emailed to support."}
          error={tried ? reasonError : undefined}
          value={reason}
          rows={3}
          maxLength={500}
          disabled={busy || stepUp}
          onChange={(e) => setReason(e.target.value)}
        />
        {problem && (
          <Callout variant="error" title="That didn't go through" testId="staff-dialog-problem">
            <p>{problem}</p>
          </Callout>
        )}
      </div>
    </Modal>
  );
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result ?? "");
      resolve(s.slice(s.indexOf(",") + 1));
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}
