"use client";

// "Run on", on the action that starts a fix: the button does the action on
// the choice it shows ("Fix on CoderHelm cloud"); its caret opens the
// choices (CoderHelm cloud, my machines, team machines), each with its live
// status and, when it can't be picked, why. The team's "Where work runs"
// row is the default, labelled "(team default)". Someone the rules don't let
// choose sees the plain button and the default under it.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { CheckIcon, ChevronDownIcon, CloudIcon, LaptopIcon } from "../icons";
import { Popover, PopoverContent, PopoverTrigger } from "../popover";
import { buttonClass, focusRing, type ButtonSize, type ButtonVariant } from "../ui";
import { runOnApi, useRunOn } from "@/lib/run-on-api";
import { TONES } from "../list/status";
import { useMyMachines, type MyMachines } from "@/hooks/use-machine-status";
import { runsTickets, type MachineStatus } from "@/lib/machine-status";
import { allowWords, buttonWords, defaultHint, deviceOf, groupsOf, initialChoice, labelOf, optionNote, statusDot, whereToSend, type RunOn, type RunOnValue } from "@/lib/run-on";

export interface RunOnPick {
  /** What to send as `where`; absent: the team's default. */
  where?: RunOnValue;
  /** "Sam's Mac Studio", for the line after it started. */
  label: string;
}

export function RunOnButton({
  kind,
  repo,
  verb,
  count,
  onRun,
  disabled,
  busy,
  busyLabel,
  variant = "primary",
  size = "md",
  testId = "run-on",
  hint = true,
}: {
  /** The kind of work (`WorkKind`): `security`, `aws_vulnerability`, `alert`, `flaky_test`, `ci_and_review`. */
  kind: string;
  /** `owner/name`, when the work's repo is known. */
  repo?: string;
  /** The action's word: "Fix", "Open fix PR". */
  verb: string;
  /** Several at once: "Fix 5 on …". */
  count?: number;
  onRun: (pick: RunOnPick) => void;
  disabled?: boolean;
  busy?: boolean;
  busyLabel?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  testId?: string;
  /** The "(team default)" line for someone who can't choose. */
  hint?: boolean;
}) {
  const { r, reload } = useRunOn(kind, repo);
  const [choice, setChoice] = useState<RunOnValue | null>(null);
  // A fresh read keeps the person's pick while it can still be picked.
  useEffect(() => {
    setChoice((c) => (c && r?.options.some((o) => o.value === c && !o.disabled) ? c : initialChoice(r)));
  }, [r]);
  // My own machines' answers: a machine that is online but can't run tickets says so here, before it's picked.
  const mine = useMyMachines();
  const chosenDevice = choice ? deviceOf(choice) : null;
  const chosenStatus = chosenDevice ? mine.byDevice[chosenDevice] : undefined;
  const notReady = chosenStatus && !runsTickets(chosenStatus) ? (
    <span className="text-xs text-fg-muted" data-testid={`${testId}-machine-status`}>
      {chosenStatus.short}. {chosenStatus.reason}
    </span>
  ) : null;
  const run = () => onRun({ where: whereToSend(r, choice), label: labelOf(r, choice) });
  const words = busy ? busyLabel ?? `${verb}…` : buttonWords(verb, r, choice, count);
  const menu = r?.can_choose && r.options.length > 1;
  const base = buttonClass(variant, size);
  if (!menu) {
    return (
      <span className="inline-flex flex-col items-start gap-1" data-testid={`${testId}-group`}>
        <button type="button" onClick={run} disabled={disabled || busy} className={base} data-testid={testId}>
          {words}
        </button>
        {hint && r && (
          <span className="text-xs text-fg-muted" data-testid={`${testId}-hint`}>
            {defaultHint(r)}
          </span>
        )}
        {notReady}
      </span>
    );
  }
  return (
    <span className="inline-flex max-w-full flex-col items-start gap-1">
      <span className="inline-flex max-w-full items-stretch" role="group" aria-label={`${verb}, and where it runs`} data-testid={`${testId}-group`}>
        <button type="button" onClick={run} disabled={disabled || busy} className={`${base} min-w-0 rounded-r-none`} data-testid={testId}>
          <span className="truncate">{words}</span>
        </button>
        <RunOnMenu r={r} kind={kind} reload={reload} value={choice} onPick={setChoice} disabled={disabled || busy} triggerClass={`${base} rounded-l-none border-l border-l-line-strong px-2`} testId={testId} mine={mine} />
      </span>
      {notReady}
    </span>
  );
}

/**
 * "Run on" as a setting, not an action: the same menu, opened from a button
 * that shows the choice ("Run on Sam's Mac Studio"). A voyage's items, or one
 * item, keep the choice until it changes; `value` null is the default
 * (`defaultWords`, e.g. "The team's default" or "The voyage's choice").
 */
export function RunOnSelect({
  kind,
  repo,
  value,
  label,
  defaultWords,
  defaultIsTeam = false,
  onPick,
  disabled,
  testId = "run-on-select",
}: {
  kind: string;
  repo?: string;
  /** The chosen place, or null for the default. */
  value: RunOnValue | null;
  /** The chosen place's words as saved ("Sam's Mac Studio"), shown before the menu is read. */
  label?: string;
  defaultWords: string;
  /** The default is the team's row (a voyage), so it shows checked; else (an item) the default is not on the menu. */
  defaultIsTeam?: boolean;
  onPick: (v: RunOnValue) => void;
  disabled?: boolean;
  testId?: string;
}) {
  const { r, reload } = useRunOn(kind, repo);
  const mine = useMyMachines();
  const shown = value ? labelOf(r, value) || label || value : defaultWords;
  if (!r || !r.can_choose || r.options.length < 2) {
    return (
      <span className="inline-flex flex-col items-start gap-1" data-testid={`${testId}-group`}>
        <span className="text-sm text-fg" data-testid={testId}>{shown}</span>
        {r && !r.can_choose && <span className="text-xs text-fg-muted">{defaultHint(r)}</span>}
      </span>
    );
  }
  return (
    <span className="inline-flex max-w-full" data-testid={`${testId}-group`}>
      <RunOnMenu
        r={r}
        kind={kind}
        reload={reload}
        value={value ?? (defaultIsTeam ? r.default : null)}
        onPick={onPick}
        disabled={disabled}
        triggerClass={`${buttonClass("secondary", "sm")} min-w-0 max-w-full gap-1.5`}
        testId={testId}
        triggerText={shown}
        mine={mine}
      />
    </span>
  );
}

function RunOnMenu({
  r,
  kind,
  reload,
  value,
  onPick,
  disabled,
  triggerClass,
  testId,
  mine,
  triggerText,
}: {
  mine: MyMachines;
  r: RunOn;
  kind: string;
  reload: () => Promise<RunOn | null>;
  value: RunOnValue | null; onPick: (v: RunOnValue) => void; disabled?: boolean; triggerClass: string; testId: string;
  /** Words on the trigger beside the caret (a setting); none: the caret alone (a split button). */
  triggerText?: string }) {
  const [open, setOpen] = useState(false);
  const [allowing, setAllowing] = useState("");
  const [allowError, setAllowError] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const items = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]:not([disabled]), [data-allow]:not([disabled])') ?? []);
  // My own machine, off only for my consent: an explicit "Allow … here"
  // saves it as Your machine does, then the menu is read again and the
  // machine is picked.
  const allow = async (v: RunOnValue) => {
    const device = deviceOf(v);
    if (!device) return;
    setAllowing(v);
    setAllowError("");
    try {
      await runOnApi.allowHere(kind, device);
      const fresh = await reload();
      const o = fresh?.options.find((x) => x.value === v);
      if (o && !o.disabled) {
        onPick(v);
        setOpen(false);
      }
    } catch (e) {
      setAllowError(e instanceof Error && e.message ? e.message : "It wasn't saved. Try again.");
    } finally {
      setAllowing("");
    }
  };
  const onKey = (e: KeyboardEvent) => {
    const els = items();
    if (!els.length) return;
    const i = els.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (e.key === "ArrowDown") next = (i + 1) % els.length;
    else if (e.key === "ArrowUp") next = (i - 1 + els.length) % els.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = els.length - 1;
    else if (e.key === "Tab") return setOpen(false);
    if (next >= 0) {
      e.preventDefault();
      els[next].focus();
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild aria-haspopup="menu">
        <button type="button" disabled={disabled} aria-label={`Run on: ${labelOf(r, value)}. Choose where it runs`} className={triggerClass} data-testid={`${testId}-menu`}>
          {triggerText && <span className="truncate">{triggerText}</span>}
          <ChevronDownIcon />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          const els = items();
          (els.find((el) => el.getAttribute("aria-checked") === "true") ?? els[0])?.focus();
        }}
        className="w-80 max-w-[calc(100vw-1rem)] overflow-y-auto py-1"
      >
        <p className="px-3 pb-1 pt-2 text-xs font-medium text-fg-muted">Run on</p>
        <div ref={list} role="menu" aria-label="Run on" onKeyDown={onKey} data-testid={`${testId}-options`}>
          {groupsOf(r).map((g, gi) => (
            <div key={g.group} role="group" aria-label={g.label} className={gi > 0 ? "mt-1 border-t border-line pt-1" : ""}>
              {g.group !== "cloud" && <p className="px-3 pb-0.5 pt-1.5 text-xs text-fg-muted">{g.label}</p>}
              {g.options.map((o) => {
                // My own machine: its own answer wins over "Online" when it can't run tickets.
                const dev = o.group === "mine" ? deviceOf(o.value) : null;
                const own: MachineStatus | undefined = dev ? mine.byDevice[dev] : undefined;
                const off = own && !runsTickets(own) && own.state !== "offline" && own.state !== "paused" ? own : undefined;
                const note = off ? `${off.short.replace(/^Your [^:]+: /, "").replace(/^./, (c) => c.toUpperCase())}. ${off.reason}` : optionNote(o);
                const on = o.value === value;
                return (
                  <div key={o.value}>
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={on}
                    tabIndex={-1}
                    disabled={o.disabled}
                    onClick={() => {
                      onPick(o.value);
                      setOpen(false);
                    }}
                    data-testid={`${testId}-option-${o.value}`}
                    className={`flex w-full items-start gap-2.5 px-3 py-2 text-left text-sm text-fg hover:bg-control focus:bg-control focus:outline-none disabled:cursor-not-allowed max-md:min-h-12 ${focusRing}`}
                  >
                    <span className={`mt-0.5 shrink-0 text-fg-muted ${o.disabled ? "opacity-50" : ""}`}>{o.group === "cloud" ? <CloudIcon /> : <LaptopIcon />}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`flex items-center gap-2 ${o.disabled ? "text-fg-muted" : ""}`}>
                        {o.group !== "cloud" && <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${off ? TONES[off.tone === "danger" ? "danger" : off.tone === "warning" ? "waiting" : "muted"].dot : statusDot(o.status)}`} />}
                        <span className="truncate">{o.label}</span>
                        {o.default && <span className="shrink-0 text-xs text-fg-muted">(team default)</span>}
                      </span>
                      {note && <span className="mt-0.5 block text-xs text-fg-muted">{note}</span>}
                    </span>
                    <span className="mt-0.5 w-4 shrink-0 text-fg">{on && <CheckIcon />}</span>
                  </button>
                  {o.disabled && o.can_allow && (
                    <div className="-mt-1 pb-2 pl-10 pr-3">
                      <button
                        type="button"
                        role="menuitem"
                        tabIndex={-1}
                        data-allow=""
                        disabled={!!allowing}
                        onClick={() => void allow(o.value)}
                        className={`rounded px-1.5 py-0.5 text-xs font-medium text-fg underline underline-offset-4 hover:bg-control focus:bg-control focus:outline-none disabled:opacity-50 ${focusRing}`}
                        data-testid={`${testId}-allow-${o.value}`}
                      >
                        {allowing === o.value ? "Allowing…" : allowWords(kind)}
                      </button>
                    </div>
                  )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {allowError && (
          <p role="alert" className="px-3 pb-2 pt-1 text-xs text-bad" data-testid={`${testId}-allow-error`}>
            {allowError}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}
