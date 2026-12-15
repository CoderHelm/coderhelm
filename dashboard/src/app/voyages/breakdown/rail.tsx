"use client";

// The breakdown's rail (screen 05): the shape of the voyage, the questions
// (each says what it blocks; none blocks Create), where tickets live, where
// items run, and the risks, with "Add the rule" where one fixes it.

import Link from "next/link";
import { useState } from "react";
import { focusRing, inputClass } from "@/components/ui";
import type { EditOp, Question, QuestionOption, Risk, Settings, Voyage } from "@/lib/voyages";
import { andList, machineName, tokensText } from "../parts";
import { SideCard, Words, problemText } from "../new/shared";

function QuestionBlock({ q, onAnswer }: { q: Question; onAnswer: (q: Question, body: { option?: string; text?: string }) => Promise<void> }) {
  const [text, setText] = useState(q.answer === "text" ? q.answer_text ?? "" : "");
  const [busy, setBusy] = useState(false);
  const answer = async (body: { option?: string; text?: string }) => {
    setBusy(true);
    await onAnswer(q, body);
    setBusy(false);
  };
  return (
    <li className="space-y-2 py-4 first:pt-0 last:pb-0" data-testid="rail-question" data-question={q.id}>
      <p className="text-sm font-medium text-fg" id={`q-${q.id}`}>{q.text}</p>
      {q.why && <p className="text-xs text-fg-muted">{q.why}</p>}
      <div className="space-y-1.5" role="radiogroup" aria-labelledby={`q-${q.id}`}>
        {(q.options ?? []).map((o) => {
          const on = q.answer === o.id;
          return (
            <label key={o.id} className={`flex items-start gap-2 rounded-md border px-3 py-2 text-sm ${on ? "border-accent-line bg-accent-soft text-fg" : "border-line-strong text-fg-secondary hover:bg-hover"}`}>
              <input type="radio" name={`q-${q.id}`} checked={on} disabled={busy} onChange={() => void answer({ option: o.id })} className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`} />
              <span>{o.label}</span>
            </label>
          );
        })}
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && text.trim()) {
              e.preventDefault();
              void answer({ text: text.trim() });
            }
          }}
          aria-label={`Or say something else: ${q.text}`}
          placeholder="Or say something else"
          className={inputClass}
        />
      </div>
      <p className="text-xs text-fg-muted">Affects {q.affects_text || "the whole voyage"}</p>
    </li>
  );
}

/** What a risk's action does: open a page, or add an order rule. */
export function riskAction(a: QuestionOption): { href: string } | { op: EditOp } | null {
  if (a.id.startsWith("/")) return { href: a.id };
  const m = a.id.match(/^add_rule:([^:]+):(.+)$/);
  if (m) {
    // `add_rule:<item>:<voyage>/<item>`: this item starts after the other voyage's.
    // `add_rule:<first>:<then>`: two items of this voyage, the first one first.
    return m[2].includes("/") ? { op: { op: "add_rule", item: m[1], after: m[2] } } : { op: { op: "add_rule", item: m[2], after: m[1] } };
  }
  if (/^[\w.-]+\/[\w.-]+$/.test(a.id)) return { href: "/settings/integrations/github" };
  return null;
}

function RiskRow({ r, onEdit }: { r: Risk; onEdit: (ops: EditOp[]) => Promise<boolean> }) {
  const [done, setDone] = useState(false);
  const act = r.action ? riskAction(r.action) : null;
  const dot = r.tone === "warn" ? "bg-warn-solid" : "bg-line-emphasis";
  return (
    <li className="flex gap-2" data-testid="risk">
      <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${dot}`} />
      <div className="min-w-0">
        <p className="text-fg [overflow-wrap:anywhere]"><Words text={r.title} /></p>
        <p className="text-xs text-fg-muted">
          {r.text}
          {act && r.action && (
            <>
              {" "}
              {"href" in act ? (
                <Link href={act.href} className={`rounded text-accent underline-offset-4 hover:text-accent-strong hover:underline ${focusRing}`}>{r.action.label}</Link>
              ) : done ? (
                <span className="text-good">Rule added.</span>
              ) : (
                <button
                  type="button"
                  onClick={async () => setDone(await onEdit([act.op]))}
                  className={`rounded text-accent underline-offset-4 hover:text-accent-strong hover:underline max-md:min-h-0 ${focusRing}`}
                  data-testid="risk-action"
                >
                  {r.action.label}
                </button>
              )}
            </>
          )}
        </p>
      </div>
    </li>
  );
}

export function Rail({
  voyage: v,
  onEdit,
  onAnswer,
  onSettings,
}: {
  voyage: Voyage;
  onEdit: (ops: EditOp[]) => Promise<boolean>;
  onAnswer: (q: Question, body: { option?: string; text?: string }) => Promise<void>;
  onSettings: (s: Settings) => Promise<void>;
}) {
  const [error, setError] = useState<string | null>(null);
  const s = v.settings;
  const tracker = s.tracker ?? {};
  const where = s.run_where ?? "assignee";
  const items = (v.items ?? []).filter((i) => i.state !== "dropped");
  const shape = v.shape;
  const byHand = items.filter((i) => i.run_where === "person");
  const handNames = [...new Set(byHand.map((i) => (i.assignee ?? "a person").split(" ")[0]))];
  const questions = v.questions ?? [];
  const risks = v.risks ?? [];

  const save = async (next: Settings) => {
    setError(null);
    try {
      await onSettings(next);
    } catch (e) {
      setError(problemText(e, "That wasn't saved. Try again."));
    }
  };

  const whereOpt = (value: "assignee" | "cloud" | "ask", title: string, sub: string) => (
    <label className={`flex items-start gap-2 rounded-md border px-3 py-2 ${where === value ? "border-accent-line bg-accent-soft" : "border-line-strong hover:bg-hover"}`}>
      <input type="radio" name="run-where" checked={where === value} onChange={() => void save({ ...s, run_where: value })} className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`} data-testid={`where-${value}`} />
      <span className="min-w-0">
        <span className="block text-sm text-fg">{title}</span>
        <span className="block text-xs text-fg-muted">{sub}</span>
      </span>
    </label>
  );
  const trackerOpt = (key: "jira" | "github", title: string, sub: string) => {
    const on = !!tracker[key];
    return (
      <label className={`flex items-start gap-2 rounded-md border px-3 py-2 ${on ? "border-accent-line bg-accent-soft" : "border-line-strong hover:bg-hover"}`}>
        <input type="checkbox" checked={on} onChange={(e) => void save({ ...s, tracker: { ...tracker, [key]: e.target.checked } })} className={`mt-0.5 h-4 w-4 shrink-0 accent-accent-solid ${focusRing}`} data-testid={`tracker-${key}`} />
        <span>
          <span className="block text-sm text-fg">{title}</span>
          <span className="block text-xs text-fg-muted">{sub}</span>
        </span>
      </label>
    );
  };

  return (
    <div className="space-y-4" data-testid="breakdown-rail">
      {shape && (
        <SideCard title="The shape of it" testId="shape">
          <div className="grid grid-cols-3 divide-x divide-line rounded-md border border-line bg-inset text-center">
            <div className="px-2 py-2">
              <p className="text-lg font-semibold text-fg-strong text-numeric">{shape.items}</p>
              <p className="text-xs text-fg-muted">items</p>
            </div>
            <div className="px-2 py-2">
              <p className="text-lg font-semibold text-fg-strong text-numeric">{shape.parallel}</p>
              <p className="text-xs text-fg-muted">at most at once</p>
            </div>
            <div className="px-2 py-2">
              <p className="text-lg font-semibold text-fg-strong text-numeric">{shape.days_low === shape.days_high ? shape.days_low : `${shape.days_low}–${shape.days_high}`}</p>
              <p className="text-xs text-fg-muted">working days</p>
            </div>
          </div>
          <p className="mt-2 text-xs text-fg-muted">{shape.text || `About ${tokensText(shape.tokens)} tokens.`}</p>
        </SideCard>
      )}
      {questions.length > 0 && (
        <SideCard title="Questions" testId="questions">
          <ul className="divide-y divide-line">
            {questions.map((q) => <QuestionBlock key={q.id} q={q} onAnswer={onAnswer} />)}
          </ul>
        </SideCard>
      )}
      <SideCard title="Tickets" testId="tickets">
        <div className="space-y-2">
          {trackerOpt("jira", "Jira", `An epic in ${tracker.jira_project ?? "your Jira project"} and a story per item`)}
          {trackerOpt("github", "GitHub issues", "A parent issue with sub-issues, “blocked by” for the order")}
          <p className="text-xs text-fg-muted">Neither ticked: the voyage lives only in CoderHelm. Change it any time; nothing is deleted when you do. One item can differ: open it.</p>
        </div>
      </SideCard>
      <SideCard title="Where items run" testId="where">
        <div className="space-y-2" role="radiogroup" aria-label="Where items run">
          {whereOpt("assignee", "Where the assignee runs their tickets", `${machineName(v.owner_name)} when it’s online, the cloud otherwise`)}
          {whereOpt("cloud", "Always CoderHelm’s cloud", "Nobody’s laptop has to stay awake")}
          {whereOpt("ask", "Ask for each item", "The breakdown shows a choice on every item")}
        </div>
        {byHand.length > 0 && (
          <p className="mt-2 text-xs text-fg-muted">
            {andList(byHand.map((i) => i.n))} {byHand.length === 1 ? "is" : "are"} for {andList(handNames)} by hand: CoderHelm writes the brief, {andList(handNames)} {handNames.length === 1 ? "does" : "do"} the work.
          </p>
        )}
      </SideCard>
      {error && <p className="text-sm text-bad" role="alert">{error}</p>}
      {risks.length > 0 && (
        <SideCard title="Risks" testId="risks">
          <ul className="space-y-3 text-sm">
            {risks.map((r, i) => <RiskRow key={`${r.kind}:${i}`} r={r} onEdit={onEdit} />)}
          </ul>
        </SideCard>
      )}
    </div>
  );
}
