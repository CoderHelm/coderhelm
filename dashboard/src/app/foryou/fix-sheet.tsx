"use client";

import { useState } from "react";
import { Modal } from "@/components/modal";
import { buttonClass } from "@/components/ui";
import { useToast } from "@/components/toast";
import { api, ApiError } from "@/lib/api";
import { forYouChanged } from "@/lib/foryou";

/** Words for a hand-off the server refused. Its own sentence when it sent one. */
export function fixError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 403) return "Only members can hand work to CoderHelm. Ask an admin for member access.";
    if (e.status === 429) return "The monthly token limit is reached, so no new work can start.";
    if (e.status === 400 || e.status === 409) return e.message && !/error \d+/.test(e.message) ? e.message : "This run can't start again in its current state. Open it to see where it is now.";
  }
  return "CoderHelm didn't get it. Try again in a moment.";
}

/**
 * "Fix with CoderHelm": a short sheet naming the failing checks, then one
 * tap. It picks the run up again on its own pull request (the run's Retry,
 * the same as on the run page), so CoderHelm works on what failed.
 */
export function FixSheet({
  open,
  onOpenChange,
  runId,
  checks,
  where,
  onStarted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  runId: string;
  /** The failing checks' names, when known. */
  checks: string[];
  /** "acme/web · #812". */
  where: string;
  onStarted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { toast } = useToast();
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.retryRun(runId);
      toast("CoderHelm is fixing it. The result shows here when the checks run again.");
      forYouChanged();
      onOpenChange(false);
      onStarted();
    } catch (e) {
      setError(fixError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        if (!o) setError(null);
        onOpenChange(o);
      }}
      sheet
      title="Hand the failing checks to CoderHelm"
      description={where}
      testId="fix-sheet"
      footer={
        <>
          <button type="button" className={buttonClass("secondary")} onClick={() => onOpenChange(false)}>
            Cancel
          </button>
          <button type="button" className={buttonClass("primary")} onClick={start} disabled={busy} data-testid="fix-start">
            {busy ? "Starting…" : "Fix with CoderHelm"}
          </button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-fg-secondary">
        {checks.length > 0 ? (
          <>
            <p>{checks.length === 1 ? "This check fails:" : `These ${checks.length} checks fail:`}</p>
            <ul className="space-y-1" data-testid="fix-checks">
              {checks.map((c) => (
                <li key={c} className="rounded-md border border-bad-line bg-bad-soft px-3 py-2 text-fg-strong [overflow-wrap:anywhere]">
                  {c}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p>A check fails on this pull request.</p>
        )}
        <p className="text-fg-muted">CoderHelm picks its run up again on the same pull request, reads why each check failed and pushes a fix.</p>
        {error && (
          <p role="alert" className="text-bad">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
