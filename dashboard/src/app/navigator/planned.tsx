"use client";

// The newest sprint plan saved from Claude (CoderHelm's planning tools), on
// Navigator: who planned it and when, what it did, the sprint moves still
// waiting for a person to send them to Jira, every change with its value
// before and after, and Undo all. It stays until dismissed or until the next
// plan is saved.

import { useState } from "react";
import { InfoIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { useToast } from "@/components/toast";
import { buttonClass, focusRing } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { sprintPlanApi, stateWords, whenWords, type ChangeSet, type PlannedChange } from "@/lib/sprint-plan";

function valueWords(kind: string, v: Record<string, unknown> | null): string {
  if (!v) return "";
  const x = Object.values(v)[0];
  if (kind === "assign") return x ? "assigned" : "nobody";
  if (kind === "estimate") return x === null || x === undefined ? "no estimate" : `${x} ${x === 1 ? "point" : "points"}`;
  if (kind === "priority") return x ? String(x) : "no priority";
  if (kind === "sprint") return x ? "in a sprint" : "the backlog";
  return "";
}

function ChangeRow({ c }: { c: PlannedChange }) {
  const was = c.kind === "estimate" || c.kind === "priority" ? valueWords(c.kind, c.before) : "";
  const bad = c.state === "kept" || c.state === "send_failed" || c.state === "failed";
  return (
    <li className="py-3" data-testid="navigator-plan-change" data-key={c.key} data-state={c.state}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="text-sm text-fg">
          {c.words}
          {was && <span className="text-fg-muted"> (was {was})</span>}
        </span>
        <span className={`text-xs ${bad ? "text-warn-strong" : "text-fg-muted"}`}>{stateWords(c)}</span>
      </div>
      {!["done", "sent", "undone", "reverted"].includes(c.state) && <div className="mt-0.5 text-xs text-fg-muted">{c.saves_in}</div>}
      {c.note && bad && <p className="mt-1 text-xs text-warn-strong [overflow-wrap:anywhere]">{c.note}</p>}
    </li>
  );
}

export function PlannedBanner({ set, onChanged, onGone }: { set: ChangeSet; onChanged: (s: ChangeSet) => void; onGone: () => void }) {
  const { toast } = useToast();
  const [seeing, setSeeing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState<"" | "send" | "undo" | "dismiss">("");
  const when = whenWords(set.at);
  const undone = set.state === "undone";

  const act = async (what: "send" | "undo") => {
    setBusy(what);
    try {
      const next = what === "send" ? await sprintPlanApi.send(set.change_set_id) : await sprintPlanApi.undo(set.change_set_id);
      onChanged(next);
      if (what === "send") toast(next.send_failed.length ? "Some sprint changes weren’t taken by Jira. The banner says which." : "Sprint changes sent to Jira.", next.send_failed.length ? "error" : undefined);
      else toast(next.not_undone.length ? "Undone, except what the banner lists." : "Undone. Everything was put back.");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "That didn’t go through. Try again.", "error");
    } finally {
      setBusy("");
      setAsking(false);
    }
  };
  const dismiss = async () => {
    setBusy("dismiss");
    try {
      await sprintPlanApi.dismiss(set.change_set_id);
      onGone();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "That didn’t go through. Try again.", "error");
    } finally {
      setBusy("");
    }
  };

  const title = undone ? `Undone by ${set.undone_by || set.by}, ${whenWords(set.undone_at)}` : `Planned in ${set.planned_in} by ${set.by}${when ? `, ${when}` : ""}`;
  const n = set.count;
  return (
    <section aria-labelledby="h-planned" className="mt-6 rounded-lg border border-line bg-surface px-5 py-4" data-testid="navigator-planned" data-state={set.state}>
      <div className="flex gap-3">
        <span className="mt-0.5 shrink-0 text-fg-muted" aria-hidden="true">
          <InfoIcon />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="h-planned" className="text-sm font-semibold text-fg-strong" data-testid="navigator-planned-title">
            {title}
          </h2>
          {undone ? (
            <p className="mt-1 text-sm text-fg" data-testid="navigator-planned-summary">
              {set.not_undone.length ? `Undone, except ${set.not_undone.length === 1 ? "1 change" : `${set.not_undone.length} changes`} that couldn’t be put back:` : `The plan from ${set.planned_in} by ${set.by} was undone. Everything was put back.`}
            </p>
          ) : (
            set.summary && (
              <p className="mt-1 text-sm text-fg" data-testid="navigator-planned-summary">
                {set.summary}
              </p>
            )
          )}
          {!undone && set.pending && (
            <p className="mt-1 text-xs text-fg-secondary" data-testid="navigator-planned-pending">
              {set.pending}
            </p>
          )}
          {!undone && !set.sprint_moves_waiting && set.sent_at && (
            <p className="mt-1 text-xs text-fg-secondary" data-testid="navigator-planned-sent">
              Sprint changes sent to Jira by {set.sent_by}, {whenWords(set.sent_at)}.
            </p>
          )}
          {(undone ? set.not_undone : set.send_failed).length > 0 && (
            <ul className="mt-2 space-y-1" data-testid="navigator-planned-problems">
              {(undone ? set.not_undone : set.send_failed).map((p) => (
                <li key={p.key} className="text-xs text-warn-strong [overflow-wrap:anywhere]">
                  {p.key}: {p.why}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!undone && set.sprint_moves_waiting && (
              <button type="button" className={buttonClass("primary", "sm")} disabled={!!busy} onClick={() => void act("send")} data-testid="navigator-planned-send">
                {busy === "send" ? "Sending…" : "Send sprint changes to Jira"}
              </button>
            )}
            <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setSeeing(true)} data-testid="navigator-planned-see">
              See the {n === 1 ? "change" : `${n} changes`}
            </button>
            {!undone && (
              <button type="button" className={buttonClass("ghost", "sm")} disabled={!!busy} onClick={() => setAsking(true)} data-testid="navigator-planned-undo">
                Undo all
              </button>
            )}
            <button type="button" className={`ml-auto rounded text-xs text-fg-muted underline underline-offset-4 hover:text-fg max-md:py-2 ${focusRing}`} disabled={!!busy} onClick={() => void dismiss()} data-testid="navigator-planned-dismiss">
              Dismiss
            </button>
          </div>
        </div>
      </div>
      <Modal open={seeing} onOpenChange={setSeeing} wide="md" title={`Planned in ${set.planned_in} by ${set.by}${when ? `, ${when}` : ""}`} description={set.summary || undefined} testId="navigator-planned-changes">
        <ul className="divide-y divide-line">
          {set.changes.map((c) => (
            <ChangeRow key={`${c.kind}-${c.key}`} c={c} />
          ))}
        </ul>
        {(set.sent_at || set.undone_at) && (
          <p className="mt-3 text-xs text-fg-muted">
            {set.sent_at && `Sprint changes sent to Jira by ${set.sent_by}, ${whenWords(set.sent_at)}. `}
            {set.undone_at && `Undone by ${set.undone_by}, ${whenWords(set.undone_at)}.`}
          </p>
        )}
      </Modal>
      <Modal
        open={asking}
        onOpenChange={setAsking}
        title={`Undo all ${n === 1 ? "of this plan" : `${n} changes`}?`}
        description="Jira's fields go back where nobody changed them since, order rules are removed, tickets given to CoderHelm are taken back if their run hasn't started, and planned sprint moves are dropped. Anything that can't be undone is listed."
        testId="navigator-planned-undo-confirm"
        role="alertdialog"
        footer={
          <>
            <button type="button" className={buttonClass("secondary", "md")} onClick={() => setAsking(false)}>
              Keep the plan
            </button>
            <button type="button" className={buttonClass("primary", "md")} disabled={busy === "undo"} onClick={() => void act("undo")} data-testid="navigator-planned-undo-yes">
              {busy === "undo" ? "Undoing…" : "Undo all"}
            </button>
          </>
        }
      />
    </section>
  );
}
