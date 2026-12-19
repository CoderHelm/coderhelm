"use client";

// Review the breakdown (screens 05 and 06, and Spec coverage): the outline
// with its rail, the order graph, and every requirement against the items
// that cover it. Every change is one breakdown edit; the server re-checks
// order and overlaps and says what it changed by itself, or why it refused
// ("That closes a loop: 2.1, 2.3, 2.1.").

import { useState, type ReactNode } from "react";
import { Callout } from "@/components/callout";
import { Tabs } from "@/components/tabs";
import { useToast } from "@/components/toast";
import { voyagesApi, type EditOp, type Question, type Settings, type Voyage } from "@/lib/voyages";
import { problemText } from "../new/shared";
import { Coverage } from "./coverage";
import { OrderTab } from "./order";
import { Outline } from "./outline";
import { Rail } from "./rail";

export type BreakdownTab = "outline" | "order" | "coverage";

export function Breakdown({ voyage: v, tab, onChange, railTop, base: baseHref }: { voyage: Voyage; tab: BreakdownTab; onChange: (v: Voyage) => void; railTop?: ReactNode; base?: string }) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const { toast } = useToast();
  const base = baseHref ?? `/voyages/new?id=${encodeURIComponent(v.id)}`;
  const uncovered = (v.requirements ?? []).filter((r) => !(r.covered_by ?? []).length).length;

  const edit = async (ops: EditOp[]): Promise<boolean> => {
    setBusy(true);
    setRefused([]);
    try {
      const r = await voyagesApi.editVoyageBreakdown(v.id, { ops });
      onChange(r.voyage);
      setRefused(r.refused);
      setNotes(r.notes);
      if (r.notes.length && !r.refused.length) toast(r.notes.join(" "));
      return r.refused.length === 0;
    } catch (e) {
      setRefused([problemText(e, "That change wasn't saved. Try again.")]);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const answer = async (q: Question, body: { option?: string; text?: string }) => {
    try {
      onChange(await voyagesApi.answerVoyageQuestion(v.id, { question_id: q.id, option: body.option ?? null, text: body.text ?? null }));
    } catch (e) {
      toast(problemText(e, "The answer wasn't saved. Try again."), "error");
    }
  };

  const settings = async (s: Settings) => {
    onChange(await voyagesApi.updateVoyageSettings(v.id, s));
  };

  const messages = (
    <>
      {refused.length > 0 && (
        <div className="mb-4">
          <Callout variant="error" title={refused.length === 1 ? "That change wasn’t made" : "Those changes weren’t made"} testId="refused">
            {refused.map((r) => <p key={r}>{r}</p>)}
          </Callout>
        </div>
      )}
      {notes.length > 0 && refused.length === 0 && (
        <p className="sr-only" role="status">{notes.join(" ")}</p>
      )}
    </>
  );

  const tabs = (
    <Tabs
      label="Breakdown views"
      value={tab}
      className=""
      items={[
        { value: "outline", label: "Outline", href: base },
        { value: "order", label: "Order", href: `${base}&tab=order` },
        { value: "coverage", label: "Spec coverage", href: `${base}&tab=coverage`, count: uncovered ? <span className="rounded-full bg-bad-soft px-1.5 text-xs text-bad text-numeric">{uncovered}<span className="sr-only"> not covered</span></span> : undefined, countText: uncovered ? `${uncovered} not covered` : undefined },
      ]}
    />
  );

  if (tab === "outline") {
    return (
      <div className="mt-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0">
          {tabs}
          <div className="mt-4">
            {messages}
            <Outline voyage={v} busy={busy} onEdit={edit} onVoyage={onChange} />
          </div>
        </div>
        <aside className="min-w-0 xl:pt-12" aria-label="About this voyage">
          <div className="space-y-4 xl:mt-2">
            {railTop}
            <Rail voyage={v} onEdit={edit} onAnswer={answer} onSettings={settings} />
          </div>
        </aside>
      </div>
    );
  }
  return (
    <>
      <div className="mt-6">{tabs}</div>
      <div className="mt-4">
        {messages}
        {tab === "order" ? <OrderTab voyage={v} busy={busy} onEdit={edit} /> : <Coverage voyage={v} busy={busy} onEdit={edit} />}
      </div>
    </>
  );
}
