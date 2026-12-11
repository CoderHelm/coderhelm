"use client";

// "After which ticket, and how far": the ticket to wait for (searchable, with
// its title and stage, never one that would close a loop) and the condition.
// The give sheet and a waiting ticket's Change use the same picker.

import { useId, useMemo } from "react";
import { Combobox, comboTriggerClass, type ComboGroup } from "@/components/combobox";
import { Select } from "@/components/select";
import { CONDITION_OPTIONS, STAGES, wouldCycle, type Condition, type CourseItem, type Rule } from "@/lib/navigator";

export interface After {
  ticket: string;
  condition: Condition;
}

/** The tickets `subject` may wait for, by stage: not itself, not done, never one that waits for it. */
export function candidates(subject: string, items: CourseItem[], rules: Rule[]): CourseItem[] {
  return items.filter((i) => i.key !== subject && i.stage !== "done" && !wouldCycle(rules, subject, i.key));
}

export function StartPicker({ subject, items, rules, value, onChange, testId = "start-picker" }: { subject: string; items: CourseItem[]; rules: Rule[]; value: After; onChange: (v: After) => void; testId?: string }) {
  const condId = useId();
  const pickId = useId();
  const groups: ComboGroup[] = useMemo(() => {
    const open = candidates(subject, items, rules);
    return STAGES.map((s) => ({
      heading: s.key === "building" ? "In progress" : s.label,
      options: open
        .filter((i) => i.stage === s.key)
        .map((i) => ({ value: i.key, label: i.key, sub: i.title, keywords: [i.title], title: `${i.key} · ${i.title}` })),
    })).filter((g) => g.options.length > 0);
  }, [subject, items, rules]);
  const picked = items.find((i) => i.key === value.ticket);
  return (
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]" data-testid={testId}>
      <div className="min-w-0">
        <label htmlFor={pickId} className="mb-1 block text-xs font-medium text-fg-secondary">
          Ticket to wait for
        </label>
        <Combobox
          id={pickId}
          label="Ticket to wait for"
          placeholder="Pick a ticket"
          searchPlaceholder="Search by key or title…"
          emptyText="No ticket matches"
          value={value.ticket}
          valueLabel={picked ? <><span className="text-data">{picked.key}</span> <span className="text-fg-secondary">{picked.title}</span></> : value.ticket || undefined}
          onChange={(ticket) => onChange({ ...value, ticket })}
          groups={groups}
          testId={`${testId}-ticket`}
          // As tall as the select beside it.
          triggerClassName={comboTriggerClass.replace("py-1.5", "py-2")}
        />
      </div>
      <div className="min-w-0">
        <label id={condId} className="mb-1 block text-xs font-medium text-fg-secondary">
          Starts when it
        </label>
        <Select aria-labelledby={condId} value={value.condition} onChange={(v) => onChange({ ...value, condition: v as Condition })} options={CONDITION_OPTIONS} className="w-full" />
      </div>
    </div>
  );
}
