"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { api, ApiError, type RunDetail, type RunQuestion } from "@/lib/api";
import { buttonClass, fullWidthOnPhone, inputClass, primaryButton } from "@/components/ui";
import { useToast } from "@/components/toast";

// A run that was refused AWS reads asks one plain question: what it needs
// to read and in which account, with a button that opens the account's AWS
// access page with that read ticked. An AWS admin of the account applies
// the update there; CoderHelm checks the access again and the run carries
// on by itself. The other answer is an export attached to the ticket.

export const EXPORT_ANSWER = "I'll attach an export instead";

export function AwsGrantQuestion({
  run,
  question: q,
  canAnswer,
  limitTitle,
  onAnswered,
}: {
  run: RunDetail;
  question: RunQuestion;
  canAnswer: boolean;
  limitTitle?: string;
  onAnswered: () => void;
}) {
  const g = q.aws_grant!;
  const [exporting, setExporting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxId = useId();
  const { toast } = useToast();
  const where = run.ticket_source === "jira" ? "Jira ticket" : "issue";

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const answer = note.trim() ? `${EXPORT_ANSWER}: ${note.trim()}` : `${EXPORT_ANSWER}. It is attached to the ${where}.`;
    try {
      await api.answerRun(run.run_id, [{ question_id: q.id, answer }]);
      toast(`Sent. CoderHelm carries on with the export from the ${where}.`);
      onAnswered();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        toast(err.message, "error");
        onAnswered();
      } else {
        setError(err instanceof ApiError && err.message && err.status !== 500 ? err.message : "Your answer wasn't sent. Try again in a moment.");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 pt-1" data-testid="aws-grant-question">
      <div className="min-w-0 rounded-lg border border-line bg-inset p-3">
        <p className="font-medium text-fg [overflow-wrap:anywhere]" data-testid="aws-grant-text">
          {q.question}
        </p>
        <p className="mt-1 text-fg-muted">
          Read-only: nothing in the account is changed, and secret values are never read.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Link href={g.path} className={`${primaryButton} ${fullWidthOnPhone}`} data-testid="aws-grant-button">
            {g.button}
          </Link>
          {canAnswer && (
            <button
              type="button"
              onClick={() => setExporting((x) => !x)}
              aria-expanded={exporting}
              className={`${buttonClass("secondary")} ${fullWidthOnPhone}`}
              data-testid="aws-grant-export"
            >
              {EXPORT_ANSWER}
            </button>
          )}
        </div>
        {q.why && <p className="mt-3 text-sm text-fg-muted">{q.why}</p>}
      </div>
      {exporting && canAnswer && (
        <form onSubmit={send} noValidate className="space-y-2" aria-label="Send an export instead">
          <label htmlFor={boxId} className="block text-sm font-medium text-fg">
            Where is the export? (optional)
          </label>
          <textarea
            id={boxId}
            rows={2}
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={busy}
            placeholder={`Attached to the ${where} as routes.json`}
            className={`${inputClass} min-h-16 resize-y`}
          />
          {error && (
            <p role="alert" className="text-sm text-bad">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy || !!limitTitle} title={limitTitle} className={`${primaryButton} ${fullWidthOnPhone}`}>
            {busy ? "Sending…" : "Send and continue"}
          </button>
        </form>
      )}
    </div>
  );
}
