"use client";

import { useEffect, useState } from "react";
import { Callout } from "@/components/callout";
import { useConfirm } from "@/components/confirm-dialog";
import { Modal, modalActions } from "@/components/modal";
import { Field } from "@/components/settings";
import { useToast } from "@/components/toast";
import { buttonClass } from "@/components/ui";
import { takeoverApi, type Takeover } from "@/lib/run-takeover";

// Taking a cloud run over: who has it, and the buttons that take it and give
// it back. The terminal under it is run-live-terminal.tsx.

const minutes = (n: number) => `${n} ${n === 1 ? "minute" : "minutes"}`;

/** What everybody reads while a person has the run. */
export function holdWords(h: Takeover): { title: string; line: string } {
  const who = h.yours ? "You have" : `${h.by} has`;
  const asked = h.yours ? "You asked" : `${h.by} asked`;
  const used = `${minutes(h.minutes)} so far, counted as build minutes.`;
  switch (h.stage) {
    case "stopping":
      return { title: `${asked} to take this run over`, line: "CoderHelm finishes its current step first. What it wrote so far is on the branch." };
    case "starting":
      return { title: `A machine is starting for ${h.yours ? "you" : h.by}`, line: `It is a fresh machine with ${h.branch || "the run's branch"} checked out. This can take a few minutes.` };
    case "saving":
      return { title: "Saving the changes", line: "They go on the branch as one commit. Then CoderHelm goes on from there." };
    default:
      return {
        title: `${who} this run`,
        line: h.yours
          ? `CoderHelm waits until you give it back. After ${minutes(h.limits.stop_min)} without use, your work is saved and the run goes on. ${used}`
          : `CoderHelm waits until it is given back. ${used}`,
      };
  }
}

function useLeft(h: Takeover): number | null {
  const [left, setLeft] = useState(h.stops_in_secs);
  useEffect(() => {
    setLeft(h.stops_in_secs);
    if (h.stops_in_secs === null) return;
    const from = Date.now();
    const t = setInterval(() => setLeft(Math.max(0, (h.stops_in_secs ?? 0) - Math.round((Date.now() - from) / 1000))), 1000);
    return () => clearInterval(t);
  }, [h.stops_in_secs]);
  return left;
}

export function RunTakeover({ runId, hold, onHold, onStay }: { runId: string; hold: Takeover; onHold: (h: Takeover) => void; onStay: () => void }) {
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [giving, setGiving] = useState(false);
  const [note, setNote] = useState("");
  const left = useLeft(hold);

  const act = async (what: () => Promise<Takeover>, done?: string) => {
    setBusy(true);
    try {
      onHold(await what());
      if (done) toast(done, "success");
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't do that just now. Try again in a moment.", "error");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const take = async () => {
    const yes = await confirm({
      title: "Take this run over?",
      message: `CoderHelm stops after its current step. You get a terminal on a fresh machine with the run's branch checked out: files that aren't in the branch, such as build output, aren't there. Its time counts as build minutes, ${minutes(hold.limits.max_min)} at most. Give it back when you're done and CoderHelm goes on from your changes.`,
      confirmLabel: "Take over",
    });
    if (yes === "primary") await act(() => takeoverApi.take(runId));
  };
  const giveBack = async () => {
    if (await act(() => takeoverApi.giveBack(runId, note), "Given back. CoderHelm goes on from your changes.")) {
      setGiving(false);
      setNote("");
    }
  };
  const endForThem = async () => {
    const yes = await confirm({
      title: `Give the run back for ${hold.by}?`,
      message: `${hold.by} can't type any more. Their changes are saved on the branch and CoderHelm goes on.`,
      confirmLabel: "Give it back",
    });
    if (yes === "primary") await act(() => takeoverApi.giveBack(runId, ""), "Given back.");
  };
  const download = async () => {
    try {
      const { patch } = await takeoverApi.patch(runId);
      const url = URL.createObjectURL(new Blob([patch], { type: "text/x-patch" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${runId}.patch`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      toast(e instanceof Error ? e.message : "The changes couldn't be downloaded.", "error");
    }
  };

  if (!hold.active) {
    return (
      <>
        {hold.problem && (
          <Callout
            variant="warning"
            title="The last changes aren't on the branch"
            testId="takeover-problem"
            actions={hold.patch ? <button type="button" className={buttonClass("secondary", "sm")} onClick={() => void download()}>Download the changes</button> : undefined}
          >
            {hold.problem}
          </Callout>
        )}
        {hold.may_take && (
          <div className="flex flex-wrap items-center justify-between gap-3" data-testid="takeover">
            <p className="min-w-0 flex-1 basis-64 text-sm text-fg-muted">Work on this run yourself in a terminal here, then give it back.</p>
            <button type="button" disabled={busy} onClick={() => void take()} className={buttonClass("secondary", "md")}>Take over</button>
          </div>
        )}
      </>
    );
  }

  const words = holdWords(hold);
  const closing = left !== null && hold.stage === "held";
  return (
    <>
      <Callout
        variant={closing || hold.problem ? "warning" : "info"}
        title={words.title}
        testId="takeover"
        actions={
          hold.may_end && hold.stage !== "saving" ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} className={buttonClass("primary", "sm")} onClick={() => (hold.yours ? setGiving(true) : void endForThem())}>Give it back</button>
              {closing && hold.yours && <button type="button" className={buttonClass("secondary", "sm")} onClick={onStay}>I&apos;m still here</button>}
            </div>
          ) : undefined
        }
      >
        {hold.problem ? <p>The changes couldn&apos;t be saved. {hold.problem}</p> : null}
        <p>{words.line}</p>
        {closing && (
          <p className="mt-1 tabular-nums">
            Saved and given back in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}.
          </p>
        )}
      </Callout>
      <Modal open={giving} onOpenChange={setGiving} title="Give it back" sheet testId="give-back" description="Every change in the machine goes on the branch as one commit, except files git ignores. The machine is then removed." onSubmit={(e) => { e.preventDefault(); void giveBack(); }}
        footer={
          <div className={modalActions}>
            <button type="button" className={buttonClass("secondary", "md")} onClick={() => setGiving(false)}>Cancel</button>
            <button type="submit" disabled={busy} className={buttonClass("primary", "md")}>Give it back</button>
          </div>
        }
      >
        <Field as="textarea" label="Note for CoderHelm (optional)" rows={4} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
      </Modal>
    </>
  );
}
