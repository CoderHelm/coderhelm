"use client";

// The outline's selection actions as small dialogs: Split, Merge with…,
// Move, Run on…, and Ask CoderHelm to change it. Each sends one breakdown
// edit; the server re-checks order and overlaps and answers with the new
// breakdown (or why it refused).

import { useEffect, useState } from "react";
import { Callout } from "@/components/callout";
import { Modal, ModalCancel } from "@/components/modal";
import { buttonClass, inputClass } from "@/components/ui";
import type { EditOp, Item, Milestone, RunWhere } from "@/lib/voyages";
import { machineName } from "../parts";

export type Action = "split" | "merge" | "move" | "run_on" | "ask";

function Choice({ name, value, checked, onChange, title, sub, testId }: { name: string; value: string; checked: boolean; onChange: (v: string) => void; title: string; sub?: string; testId?: string }) {
  return (
    <label className={`flex items-start gap-2 rounded-md border px-3 py-2 ${checked ? "border-accent-line bg-accent-soft" : "border-line-strong hover:bg-hover"}`} data-testid={testId}>
      <input type="radio" name={name} value={value} checked={checked} onChange={() => onChange(value)} className="mt-0.5 h-4 w-4 shrink-0 accent-accent-solid" />
      <span className="min-w-0">
        <span className="block text-sm text-fg">{title}</span>
        {sub && <span className="block text-xs text-fg-muted">{sub}</span>}
      </span>
    </label>
  );
}

const nums = (its: Item[]) => its.map((i) => i.n).join(", ");

/** What the message says when picked items left the breakdown while the dialog was open. */
function goneWords(action: Action | null, left: Item[]): string {
  if (action === "ask") return left.length ? `CoderHelm is asked about ${nums(left)} only. What you typed is still here.` : "CoderHelm is asked about the whole breakdown. What you typed is still here.";
  if ((action === "move" || action === "run_on") && left.length) return `This changes ${nums(left)} only.`;
  return `Close this and pick again.${action === "split" ? " What you typed is still here to copy." : ""}`;
}

export function EditDialog({
  action,
  selected: selectedNow,
  items,
  milestones,
  people,
  onClose,
  onEdit,
}: {
  action: Action | null;
  selected: Item[];
  items: Item[];
  milestones: Milestone[];
  people: string[];
  onClose: () => void;
  onEdit: (ops: EditOp[]) => Promise<boolean>;
}) {
  const [titles, setTitles] = useState("");
  const [other, setOther] = useState("");
  const [milestone, setMilestone] = useState("");
  const [where, setWhere] = useState("cloud");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  // The items the dialog opened for, as they were then.
  const [picked, setPicked] = useState<Item[]>([]);

  useEffect(() => {
    if (!action) return;
    const selected = selectedNow;
    setPicked(selected);
    setTitles("");
    setOther("");
    setText("");
    setMilestone(milestones.find((m) => m.id !== selected[0]?.milestone_id)?.id ?? milestones[0]?.id ?? "");
    const first = selected[0];
    setWhere(first?.run_where === "person" ? `person:${first.assignee ?? ""}` : first?.run_where === "machine" ? `machine:${first.assignee ?? ""}` : first?.run_where ?? "cloud");
    // Only when it opens: the voyage is read again while people type, and that
    // must not clear what they typed or picked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action]);

  // The voyage can change under the dialog: go on with the picked items still in it.
  const selected = picked.flatMap((p) => items.find((i) => i.id === p.id) ?? []);
  const gone = busy ? [] : picked.filter((p) => !items.some((i) => i.id === p.id));
  // Merging the picked items together, or one item with another chosen here.
  const together = picked.length > 1;
  const ids = selected.map((i) => i.id);
  const submit = async () => {
    let ops: EditOp[] = [];
    if (action === "split") ops = [{ op: "split", item: ids[0], titles: titles.split("\n").map((t) => t.trim()).filter(Boolean) }];
    if (action === "merge") ops = [{ op: "merge", items: together ? ids : [ids[0], other] }];
    if (action === "move") ops = [{ op: "move", items: ids, milestone }];
    if (action === "run_on") {
      const [kind, person] = where.split(":");
      ops = [{ op: "run_on", items: ids, run_where: kind as RunWhere, assignee: person || null }];
    }
    if (action === "ask") ops = [{ op: "ask", items: ids, text: text.trim() }];
    setBusy(true);
    const ok = await onEdit(ops);
    setBusy(false);
    if (ok) onClose();
  };

  const one = selected[0] ?? picked[0];
  const ready =
    action === "merge"
      ? together ? selected.length > 1 : selected.length === 1 && items.some((i) => i.id === other)
      : action === "move" ? selected.length > 0 && milestones.some((m) => m.id === milestone)
      : action === "ask" ? text.trim().length > 2
      : action === "split" ? selected.length === 1
      : selected.length > 0;
  const named = selected.length ? selected : picked;
  const title =
    action === "split" ? `Split ${one?.n ?? ""}` : action === "merge" ? (together ? `Merge ${nums(named)}` : `Merge ${one?.n ?? ""} with…`) : action === "move" ? `Move ${nums(named)}` : action === "run_on" ? `Where ${nums(named)} ${named.length === 1 ? "runs" : "run"}` : "Ask CoderHelm to change it";
  const verb = action === "split" ? "Split" : action === "merge" ? "Merge" : action === "move" ? "Move" : action === "run_on" ? "Save" : "Ask";

  return (
    <Modal
      open={!!action}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      sheet
      wide={action === "merge" || action === "run_on" ? "md" : undefined}
      testId="edit-dialog"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) void submit();
      }}
      footer={
        <>
          <ModalCancel />
          <button type="submit" disabled={!ready || busy} className={buttonClass("primary", "md")} data-testid="edit-submit">
            {busy ? "Saving…" : verb}
          </button>
        </>
      }
    >
      {gone.length > 0 && (
        <div className="mb-4">
          <Callout variant="warning" title={`${gone.map((i) => `“${i.title}”`).join(", ")} ${gone.length === 1 ? "is" : "are"} no longer in the breakdown`} testId="edit-gone">
            <p>{goneWords(action, selected)}</p>
          </Callout>
        </div>
      )}
      {action === "split" && one && (
        <div className="space-y-3">
          <p className="text-sm text-fg-muted">
            “{one.title}” becomes two or more items, each about one pull request.{one.size_note ? ` ${one.size_note}` : ""}
          </p>
          <label className="block">
            <span className="text-sm font-medium text-fg">New items</span>
            <span className="mt-0.5 block text-xs text-fg-muted">One title per line. Leave it empty and CoderHelm proposes the split.</span>
            <textarea rows={4} value={titles} onChange={(e) => setTitles(e.target.value)} className={`${inputClass} mt-1.5 resize-y`} data-testid="split-titles" />
          </label>
        </div>
      )}
      {action === "merge" &&
        (together ? (
          <p className="text-sm text-fg-muted">{nums(named)} become one item. Their checks, files and order rules are kept.</p>
        ) : (
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm text-fg-muted">Which item does {one?.n} merge with? Their checks, files and order rules are kept.</legend>
            <div className="max-h-80 space-y-1.5 overflow-y-auto">
              {items
                .filter((i) => i.id !== one?.id)
                .map((i) => (
                  <Choice key={i.id} name="merge-with" value={i.id} checked={other === i.id} onChange={setOther} title={`${i.n} ${i.title}`} sub={i.repo} testId={`merge-${i.n}`} />
                ))}
            </div>
          </fieldset>
        ))}
      {action === "move" && (
        <fieldset className="space-y-1.5">
          <legend className="mb-2 text-sm text-fg-muted">To the end of a milestone. Drag in the outline to place it exactly.</legend>
          {milestones.map((m) => (
            <Choice key={m.id} name="move-to" value={m.id} checked={milestone === m.id} onChange={setMilestone} title={`Milestone ${m.n}: ${m.title}`} testId={`move-m${m.n}`} />
          ))}
        </fieldset>
      )}
      {action === "run_on" && (
        <fieldset className="space-y-1.5">
          <legend className="mb-2 text-sm text-fg-muted">The assignee decides by default. Any item can run somewhere else.</legend>
          <Choice name="run-on" value="assignee" checked={where === "assignee"} onChange={setWhere} title="Where the assignee runs their tickets" sub="Their MacBook when it’s online, the cloud otherwise" />
          <Choice name="run-on" value="cloud" checked={where === "cloud"} onChange={setWhere} title="The cloud" sub="Nobody’s laptop has to stay awake" testId="run-cloud" />
          {people.map((p) => (
            <Choice key={`m:${p}`} name="run-on" value={`machine:${p}`} checked={where === `machine:${p}`} onChange={setWhere} title={machineName(p)} sub={`On ${p.split(" ")[0]}’s own Claude Code, with their toolchain and caches`} testId={`run-machine-${p.split(" ")[0]}`} />
          ))}
          {people.map((p) => (
            <Choice key={`p:${p}`} name="run-on" value={`person:${p}`} checked={where === `person:${p}`} onChange={setWhere} title={`${p} by hand`} sub="CoderHelm writes the brief; they do the work" testId={`run-person-${p.split(" ")[0]}`} />
          ))}
        </fieldset>
      )}
      {action === "ask" && (
        <label className="block">
          <span className="text-sm font-medium text-fg">What should change?</span>
          <span className="mt-0.5 block text-xs text-fg-muted">{selected.length ? `About ${nums(selected)}. ` : ""}For example: “fewer items in milestone 3”. You see the new breakdown before anything is made.</span>
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} className={`${inputClass} mt-1.5 resize-y`} data-testid="ask-text" />
        </label>
      )}
    </Modal>
  );
}
