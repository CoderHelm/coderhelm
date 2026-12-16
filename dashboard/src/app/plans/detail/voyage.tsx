"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Modal, ModalCancel, modalActions } from "@/components/modal";
import { Callout } from "@/components/callout";
import { useToast } from "@/components/toast";
import { buttonClass } from "@/components/ui";
import { errorStatus, type FullPlan } from "@/lib/api";
import { voyagesApi, type VoyageState } from "@/lib/voyages";

// A plan becomes a voyage: its tasks are the voyage's items, in one
// milestone, and the person reviews the breakdown next. CoderHelm suggests it
// when a plan is big for one run (its tasks, its repos or its estimate).

const breakdownHref = (id: string) => `/voyages/new?id=${encodeURIComponent(id)}`;
const PLANNING: VoyageState[] = ["describing", "reading", "breakdown", "creating"];

/** The dialog that says what turning the plan into a voyage does, then does it and opens the breakdown. */
export function TurnIntoVoyage({ plan, open, onOpenChange, onAlready }: { plan: FullPlan; open: boolean; onOpenChange: (o: boolean) => void; onAlready: (voyageId: string) => void }) {
  const router = useRouter();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const n = plan.tasks.length;
  const go = async () => {
    setBusy(true);
    try {
      const v = await voyagesApi.turnPlanIntoVoyage(plan.plan_id, {});
      router.push(breakdownHref(v.id));
    } catch (e) {
      if (errorStatus(e) === 409) {
        onAlready(plan.plan_id);
        onOpenChange(false);
        toast("This plan is already a voyage.");
      } else {
        toast((e as Error).message || "That didn’t work. Try again.", "error");
      }
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title="Turn this plan into a voyage?"
      description="A voyage runs bigger work in milestones, in order, with a forecast."
      testId="turn-into-voyage"
      footer={
        <div className={modalActions}>
          <ModalCancel disabled={busy} />
          <button type="button" className={buttonClass("primary")} onClick={go} disabled={busy} data-testid="turn-confirm">
            {busy ? "Turning it into a voyage…" : "Turn into a voyage"}
          </button>
        </div>
      }
    >
      <ul className="list-disc space-y-1.5 pl-5 text-sm text-fg-secondary">
        <li>
          Its {n} task{n === 1 ? "" : "s"} become{n === 1 ? "s an item" : " items"} in one milestone, in the same order, with their files, tickets and keys, checks, decisions and chat.
        </li>
        <li>Work already running keeps going.</li>
        <li>Nothing is made in Jira or GitHub.</li>
        <li>You review the breakdown next: add milestones, order and where each item runs.</li>
      </ul>
    </Modal>
  );
}

/** In place of the action once the plan is a voyage: it says so and links to it. */
export function NowAVoyage({ voyageId }: { voyageId: string }) {
  const [href, setHref] = useState(`/voyages/detail?id=${encodeURIComponent(voyageId)}`);
  useEffect(() => {
    let live = true;
    voyagesApi
      .getVoyage(voyageId)
      .then((v) => live && PLANNING.includes(v.state) && setHref(breakdownHref(v.id)))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [voyageId]);
  return (
    <Callout
      variant="info"
      live={false}
      title="This plan is now a voyage"
      testId="now-a-voyage"
      actions={
        <Link href={href} className={buttonClass("secondary", "sm")} data-testid="open-voyage">
          Open the voyage
        </Link>
      }
    >
      <p className="text-fg-secondary">Its tasks are the voyage’s items. Follow and run them there.</p>
    </Callout>
  );
}

const dismissKey = (planId: string) => `coderhelm.voyage-suggestion.${planId}`;

/** A quiet card on a big plan: make it a voyage, in one click, or not now (for this session). */
export function VoyageSuggestionCard({ plan, onTurn }: { plan: FullPlan; onTurn: () => void }) {
  const s = plan.voyage_suggestion;
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    try {
      setHidden(window.sessionStorage.getItem(dismissKey(plan.plan_id)) === "1");
    } catch {
      // Storage can be blocked; the card shows.
    }
  }, [plan.plan_id]);
  if (!s || plan.voyage_id || hidden) return null;
  const dismiss = () => {
    setHidden(true);
    try {
      window.sessionStorage.setItem(dismissKey(plan.plan_id), "1");
    } catch {
      // Hidden until the page reloads.
    }
  };
  return (
    <section
      aria-label="A suggestion"
      data-testid="voyage-suggestion"
      data-signals={s.signals.join(" ")}
      className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3"
    >
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-sm font-medium text-fg">This is big for one pull request. Make it a voyage?</p>
        <p className="mt-0.5 text-xs text-fg-muted" data-testid="voyage-suggestion-reason">{s.reason}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button type="button" className={buttonClass("secondary", "sm")} onClick={onTurn} data-testid="suggestion-turn">
          Make it a voyage
        </button>
        <button type="button" className={buttonClass("ghost", "sm")} onClick={dismiss} data-testid="suggestion-dismiss">
          Not now
        </button>
      </div>
    </section>
  );
}
