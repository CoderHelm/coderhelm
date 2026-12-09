"use client";

// Adding an order rule: this ticket starts after, deploys after or runs
// alongside another one, or runs after all sprint work is out. The server
// validates it and refuses a cycle; whatever it says is shown right under the
// form, and nothing is added until it accepts.

import { useEffect, useId, useMemo, useState } from "react";
import { Field } from "@/components/settings/field";
import { buttonClass } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { CONDITION_OPTIONS, hasRuleBetween, KIND_OPTIONS, rulePhrase, wouldCycle, type Condition, type CourseItem, type Rule, type RuleKind } from "@/lib/navigator";

export function RuleForm({
  items,
  rules,
  subject,
  onAdded,
  testId = "navigator-rule-form",
}: {
  items: CourseItem[];
  /** The rules there are now: a ticket that would make a cycle is not offered, and one that has a rule with this ticket is not the default. */
  rules: Rule[];
  /** The ticket the rule is about. Without it the form asks which ticket. */
  subject?: string;
  onAdded: (rule: Rule) => void;
  testId?: string;
}) {
  const [who, setWho] = useState(subject ?? items[0]?.key ?? "");
  const subj = subject ?? who;
  const [kind, setKind] = useState<RuleKind>("start_after");
  const waits = kind === "start_after" || kind === "deploy_after";
  const others = useMemo(() => items.filter((i) => i.key !== subj && !(waits && wouldCycle(rules, subj, i.key))), [items, rules, subj, waits]);
  const fresh = useMemo(() => others.find((i) => !hasRuleBetween(rules, subj, i.key)) ?? others[0], [others, rules, subj]);
  const [other, setOther] = useState("");
  const [cond, setCond] = useState<Condition>("merged");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const errorId = useId();

  // The other ticket stays one that exists and isn't the subject.
  useEffect(() => {
    if (!others.some((o) => o.key === other)) setOther(fresh?.key ?? "");
  }, [others, other, fresh]);

  const needsOther = kind !== "after_sprint_out";
  const needsCond = kind === "start_after" || kind === "deploy_after";
  const draft = { subject_key: subj, kind, object_key: needsOther ? other : undefined, condition: needsCond ? cond : undefined };
  const preview = subj && (!needsOther || other) ? rulePhrase(draft, subject) : "";

  const submit = async () => {
    if (busy || !subj || (needsOther && !other)) return;
    setBusy(true);
    setError(null);
    try {
      const rule = await api.courseAddRule({ subject_key: subj, kind, ...(needsOther ? { object_key: other } : {}), ...(needsCond ? { condition: cond } : {}) });
      onAdded(rule);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That rule couldn't be added. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      data-testid={testId}
      aria-label="Add a rule"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      className="flex flex-col gap-3"
    >
      <div className={`grid gap-2 ${subject ? "sm:grid-cols-3" : "sm:grid-cols-2"} [&>*]:min-w-0`}>
        {!subject && (
          <Field as="select" label="Ticket" value={who} onChange={setWho} options={items.map((i) => ({ value: i.key, label: i.key, description: i.title }))} />
        )}
        <Field as="select" label={subject ? "This ticket" : "Should"} value={kind} onChange={(v) => setKind(v as RuleKind)} options={KIND_OPTIONS} />
        {needsOther && (
          <Field
            as="select"
            label="Other ticket"
            value={other}
            onChange={setOther}
            placeholder="No other ticket"
            options={others.map((i) => ({ value: i.key, label: i.key, description: i.title }))}
          />
        )}
        {needsCond && <Field as="select" label="When it" value={cond} onChange={(v) => setCond(v as Condition)} options={CONDITION_OPTIONS} />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <p className="min-w-0 text-xs text-fg-muted [overflow-wrap:anywhere]" data-testid="navigator-rule-preview">
          {preview}
        </p>
        <button type="submit" disabled={busy || !subj || (needsOther && !other)} aria-describedby={error ? errorId : undefined} className={buttonClass("primary", "sm")} data-testid="navigator-rule-add">
          {busy ? "Adding…" : "Add"}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="rounded-md border border-bad-line bg-bad-soft px-3 py-2 text-sm text-fg [overflow-wrap:anywhere]" data-testid="navigator-rule-error">
          {error}
        </p>
      )}
    </form>
  );
}
