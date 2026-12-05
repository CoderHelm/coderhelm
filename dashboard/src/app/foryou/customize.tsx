"use client";

// Customize For you: which sections show and in what order, the right side's
// cards, where CoderHelm opens, and the suggestion kinds you turned off.
// Changes apply as they are made; only this person's page changes.

import { ChevronRightIcon } from "@/components/icons";
import { Modal, ModalFooter } from "@/components/modal";
import { buttonClass, focusRing } from "@/components/ui";
import { DEFAULT_LAYOUT, LANDINGS, RAIL, SECTIONS, type Layout } from "@/lib/foryou";

function move<T>(list: T[], i: number, by: number): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

function Rows<K extends string>({ list, labels, layout, onChange, group }: { list: K[]; labels: { key: K; label: string }[]; layout: Layout; onChange: (order: K[], hidden: string[]) => void; group: string }) {
  return (
    <ul className="space-y-2">
      {list.map((k, i) => {
        const label = labels.find((l) => l.key === k)?.label ?? k;
        const shown = !layout.hidden.includes(k);
        return (
          <li key={k} data-testid="fy-customize-row" data-section={k} className="flex items-center gap-3 rounded-lg border border-zinc-800 px-3 py-2">
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={shown}
                onChange={(e) => onChange(list, e.target.checked ? layout.hidden.filter((h) => h !== k) : [...layout.hidden, k])}
                className={`h-4 w-4 ${focusRing}`}
              />
              <span className="text-sm text-zinc-100">{label}</span>
            </label>
            <button type="button" aria-label={`Move ${label} up`} disabled={i === 0} onClick={() => onChange(move(list, i, -1), layout.hidden)} className={buttonClass("ghost", "sm")} data-testid={`fy-up-${group}`}>
              <span aria-hidden="true" className="inline-block -rotate-90">
                <ChevronRightIcon />
              </span>
            </button>
            <button type="button" aria-label={`Move ${label} down`} disabled={i === list.length - 1} onClick={() => onChange(move(list, i, 1), layout.hidden)} className={buttonClass("ghost", "sm")} data-testid={`fy-down-${group}`}>
              <span aria-hidden="true" className="inline-block rotate-90">
                <ChevronRightIcon />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function Customize({
  open,
  onOpenChange,
  layout,
  muted,
  onChange,
  onUnmute,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  layout: Layout;
  muted: string[];
  onChange: (l: Layout) => void;
  onUnmute: (kind: string) => void;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Customize For you"
      description="Changes apply as you make them. Only your page changes."
      testId="fy-customize"
      footer={
        <ModalFooter>
          <button type="button" onClick={() => onChange({ ...DEFAULT_LAYOUT })} className={buttonClass("ghost")} data-testid="fy-customize-reset">
            Reset
          </button>
          <button type="button" onClick={() => onOpenChange(false)} className={buttonClass("primary")}>
            Done
          </button>
        </ModalFooter>
      }
    >
      <div className="space-y-5">
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">Sections</h3>
          <Rows list={layout.order} labels={SECTIONS} layout={layout} group="sections" onChange={(order, hidden) => onChange({ ...layout, order, hidden })} />
        </div>
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">Right side</h3>
          <Rows list={layout.rail} labels={RAIL} layout={layout} group="rail" onChange={(rail, hidden) => onChange({ ...layout, rail, hidden })} />
        </div>
        <fieldset>
          <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">Open CoderHelm on</legend>
          <div className="flex flex-wrap gap-2">
            {LANDINGS.map((l) => {
              const on = (layout.landing || "") === l.key;
              return (
                <label key={l.key} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${on ? "border-sky-400/60 bg-sky-400/10 text-zinc-100" : "border-zinc-700 text-zinc-300"}`}>
                  <input type="radio" name="fy-landing" checked={on} onChange={() => onChange({ ...layout, landing: l.key })} className={focusRing} data-testid={`fy-landing-${l.key}`} />
                  {l.label}
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-zinc-400">Unset, a phone opens on For you and a wider screen on Runs.</p>
        </fieldset>
        {muted.length > 0 && (
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">Suggestions you turned off</h3>
            <ul className="space-y-2">
              {muted.map((k) => (
                <li key={k} className="flex items-center gap-3 rounded-lg border border-zinc-800 px-3 py-2 text-sm text-zinc-200">
                  <span className="flex-1">{k}</span>
                  <button type="button" onClick={() => onUnmute(k)} className={buttonClass("secondary", "sm")} data-testid="fy-unmute">
                    Turn back on
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}
