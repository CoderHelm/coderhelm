"use client";

// The choices that decide what runs on your machine, in one short card at the
// top of Your machine and its settings: whether your tickets run here, what
// happens to items teammates give you, how many run at once, and keeping the
// machine awake. Each one reads as its current value and changes in place,
// through the same settings as the full page.

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { Select } from "@/components/select";
import { buttonClass } from "@/components/ui";
import { localApi, type PersonSettings } from "@/lib/local-runs";

type Patch = Partial<PersonSettings>;

/** What items teammates give you do, in words, for the card and the docs. */
export const TEAMMATE_ITEMS = {
  ask: "Ask me each time",
  auto: "Accepted automatically",
  /** What "ask" means, so nobody reads it as "nothing runs". */
  askHelp: "Items others give you run in CoderHelm's cloud until you accept; then they can run on your machine.",
  autoHelp: "Items others give you are accepted without asking, and can run on your machine. Your settings here still decide where and when.",
} as const;

/** One choice: what it is and what it does now, with its select. */
export function Choice<T extends string>({ label, help, value, options, onChange, disabled, testId }: { label: string; help: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean; testId: string }) {
  return (
    <li className="grid min-w-0 gap-x-4 gap-y-1.5 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_15rem] sm:items-center" data-testid={testId}>
      <div className="min-w-0">
        <p className="text-sm text-fg">{label}</p>
        <p className="text-xs text-fg-muted" data-testid={`${testId}-help`}>{help}</p>
      </div>
      <Select<T> aria-label={label} value={value} onChange={onChange} options={options} disabled={disabled} className="w-full" />
    </li>
  );
}

/**
 * The choices that decide what runs on this machine. `verb` names it
 * ("Mac", "machine"); `onSave` saves the change with its name for the toast.
 */
export function RunChoices({ settings: s, verb, saving, onSave, extra }: { settings: PersonSettings; verb: string; saving?: boolean; onSave: (patch: Patch, what: string) => void; /** More rows at the end, such as what happens while this machine is off. */ extra?: ReactNode }) {
  const teammates = (s.accept_voyage_items ?? true) ? "auto" : "ask";
  // Notifications on this machine: on when any moment goes to the desktop app.
  const [desktop, setDesktop] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    localApi
      .notify()
      .then((n) => live && setDesktop(n ? Object.values(n.grid).some((c) => !!c?.desktop) : null))
      .catch(() => live && setDesktop(null));
    return () => {
      live = false;
    };
  }, []);
  return (
    <section aria-labelledby="run-choices-h" className="min-w-0 rounded-lg border border-line bg-surface" data-testid="run-choices">
      <h2 id="run-choices-h" className="px-4 pt-3 text-sm font-semibold text-fg">What runs on this {verb}</h2>
      <ul className="divide-y divide-line">
        <Choice
          label="Tickets assigned to you"
          help={s.on !== false ? `Given to CoderHelm, they run on this ${verb} when it's ready.` : "They run in CoderHelm's cloud."}
          value={s.on !== false ? "here" : "cloud"}
          options={[{ value: "here", label: `Run on this ${verb}` }, { value: "cloud", label: "Run in CoderHelm's cloud" }]}
          onChange={(v) => onSave({ on: v === "here" }, "Run my tickets")}
          disabled={saving}
          testId="choice-tickets"
        />
        <Choice
          label="Items teammates give you"
          help={teammates === "auto" ? TEAMMATE_ITEMS.autoHelp : TEAMMATE_ITEMS.askHelp}
          value={teammates}
          options={[{ value: "ask", label: TEAMMATE_ITEMS.ask }, { value: "auto", label: TEAMMATE_ITEMS.auto }]}
          onChange={(v) => onSave({ accept_voyage_items: v === "auto" }, "Items teammates give you")}
          disabled={saving}
          testId="choice-teammates"
        />
        <Choice
          label="Tickets at the same time"
          help={`The rest wait in line on this ${verb}.`}
          value={String(s.slots || 1) as "1" | "2" | "3"}
          options={[{ value: "1", label: "1" }, { value: "2", label: "2" }, { value: "3", label: "3" }]}
          onChange={(v) => onSave({ slots: Number(v) }, "Tickets at the same time")}
          disabled={saving}
          testId="choice-slots"
        />
        <Choice
          label="Keep awake while a run is going"
          help="Only while it's plugged in."
          value={s.keep_awake !== false ? "on" : "off"}
          options={[{ value: "on", label: "Keep it awake" }, { value: "off", label: "Let it sleep" }]}
          onChange={(v) => onSave({ keep_awake: v === "on" }, "Keep awake")}
          disabled={saving}
          testId="choice-awake"
        />
        <li className="grid min-w-0 gap-x-4 gap-y-1.5 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_15rem] sm:items-center" data-testid="choice-notify">
          <div className="min-w-0">
            <p className="text-sm text-fg">Notifications on this {verb}</p>
            <p className="text-xs text-fg-muted" data-testid="choice-notify-help">
              {desktop === null ? "From the CoderHelm app, when a run needs you or opens a pull request." : desktop ? "On: the CoderHelm app tells you when a run needs you or opens a pull request." : `Off: nothing pops up on this ${verb}; the bell in CoderHelm still has everything.`}
            </p>
          </div>
          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <span className="text-sm text-fg" data-testid="choice-notify-value">{desktop === null ? "" : desktop ? "On" : "Off"}</span>
            <Link href="/settings/notifications#notify-desktop" className={buttonClass("secondary", "sm")} data-testid="choice-notify-change">
              Change
            </Link>
          </div>
        </li>
        {extra}
      </ul>
    </section>
  );
}
