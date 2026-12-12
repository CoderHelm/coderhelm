"use client";

// Customize For you: which parts show, where CoderHelm opens, and the
// suggestion kinds you turned off. The order is fixed, so the page reads the
// same way every day: Do this next, Yours now, Waiting on others, CoderHelm is
// working, then the folded parts. Changes apply as they are made; only this
// person's page changes.

import { ModalFooter, SidePanel } from "@/components/modal";
import { buttonClass, focusRing } from "@/components/ui";
import { DEFAULT_LAYOUT, HIDEABLE, LANDINGS, type Layout } from "@/lib/foryou";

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
    <SidePanel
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
          <h3 className="mb-1 text-section-title text-fg">Show on your page</h3>
          <p className="mb-2 text-xs text-fg-muted">Do this next and Yours now always show. The order stays the same so the page reads the same way every day.</p>
          <ul className="space-y-2">
            {HIDEABLE.map(({ key, label }) => {
              const shown = !layout.hidden.includes(key);
              return (
                <li key={key} data-testid="fy-customize-row" data-section={key} className="rounded-lg border border-line px-3 py-2">
                  <label className="flex min-w-0 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={shown}
                      onChange={(e) => onChange({ ...layout, hidden: e.target.checked ? layout.hidden.filter((h) => h !== key) : [...layout.hidden, key] })}
                      className={`h-4 w-4 ${focusRing}`}
                    />
                    <span className="text-sm text-fg-strong">{label}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </div>
        <fieldset>
          <legend className="mb-2 text-section-title text-fg">Open CoderHelm on</legend>
          <div className="flex flex-wrap gap-2">
            {LANDINGS.map((l) => {
              const on = (layout.landing || "") === l.key;
              return (
                <label key={l.key} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${on ? "border-accent-line bg-accent-soft text-fg-strong" : "border-line-strong text-fg-secondary"}`}>
                  <input type="radio" name="fy-landing" checked={on} onChange={() => onChange({ ...layout, landing: l.key })} className={focusRing} data-testid={`fy-landing-${l.key}`} />
                  {l.label}
                </label>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-fg-muted">Unset, a phone opens on For you and a wider screen on Runs.</p>
        </fieldset>
        {muted.length > 0 && (
          <div>
            <h3 className="mb-2 text-section-title text-fg">Suggestions you turned off</h3>
            <ul className="space-y-2">
              {muted.map((k) => (
                <li key={k} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm text-fg">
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
    </SidePanel>
  );
}
