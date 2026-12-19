"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { api, ApiError, type RunDetail } from "@/lib/api";
import { inputClass, smallPrimaryButton } from "@/components/ui";
import { runHref } from "@/lib/links";
import { MAX_MESSAGE, checkMessage, sayHint, sayRoute } from "@/lib/run-say";

// "Tell CoderHelm…": a message box on every run. A working run reads the
// message at its next step and changes course without starting over; a
// finished run starts a round with it on the same pull request, or goes on
// in a new run. The conversation shows in "What happened" above, live.

function sendError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 403) return "Only members can send a run a message. Ask an admin for member access.";
    if (e.status === 429) return "The monthly token limit is reached, so no new round can start.";
    if (e.message && e.status !== 500) return e.message;
  }
  return "The message couldn't be sent. Try again.";
}

export function RunSay({ runId, run, onSent }: { runId: string; run: RunDetail; onSent: () => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<{ line: string; followup?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const route = sayRoute(run.status, run.pr_number);
  if (route === "none") return null;

  const send = () => {
    const c = checkMessage(text);
    if (!c.ok) {
      setError(c.why);
      return;
    }
    setSending(true);
    setError(null);
    api
      .messageRun(runId, c.text)
      .then((r) => {
        setText("");
        setSaid({ line: r.said, followup: r.followup_run_id || undefined });
        onSent();
      })
      .catch((e: unknown) => setError(sendError(e)))
      .finally(() => setSending(false));
  };

  return (
    <form
      className="space-y-2 rounded-lg border border-line bg-surface p-3"
      data-testid="run-say"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <label htmlFor={id} className="sr-only">
        Tell CoderHelm what to do differently
      </label>
      <textarea
        id={id}
        rows={2}
        maxLength={MAX_MESSAGE}
        value={text}
        placeholder="Tell CoderHelm… e.g. don't touch the migration, use the existing helper"
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            send();
          }
        }}
        className={`${inputClass} min-h-[3.5rem] resize-y`}
        aria-describedby={`${id}-hint`}
        data-testid="run-say-text"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p id={`${id}-hint`} className="min-w-0 flex-1 text-xs text-fg-muted" data-testid="run-say-hint">
          {sayHint(run.status, run.pr_number)}
        </p>
        <button type="submit" className={smallPrimaryButton} disabled={sending || !text.trim()} data-testid="run-say-send">
          {sending ? "Sending…" : "Send"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-bad" data-testid="run-say-error">
          {error}
        </p>
      )}
      {said && !error && (
        <p role="status" className="text-sm text-fg-muted" data-testid="run-say-said">
          {said.line}{" "}
          {said.followup && (
            <Link href={runHref(said.followup)} className="underline underline-offset-4 hover:text-fg">
              Open the new run
            </Link>
          )}
        </p>
      )}
    </form>
  );
}
