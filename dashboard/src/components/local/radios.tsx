"use client";

import type { ReactNode } from "react";

/** One choice of several, each with a line of help: a radio list in one box. */
export function Radios<T extends string>({ id, title, description, value, onChange, options }: { id: string; title: string; description?: ReactNode; value: T; onChange: (v: T) => void; options: { value: T; label: string; help?: string }[] }) {
  return (
    <section aria-labelledby={`${id}-h`} className="min-w-0" id={id}>
      <h2 id={`${id}-h`} className="text-sm font-semibold text-fg">{title}</h2>
      {description && <p className="mt-1 max-w-prose text-sm text-fg-muted">{description}</p>}
      <div role="radiogroup" aria-labelledby={`${id}-h`} className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {options.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-start gap-3 px-4 py-3 hover:bg-hover">
            <input type="radio" name={id} checked={value === o.value} onChange={() => onChange(o.value)} className="mt-1 h-4 w-4 accent-accent-solid" />
            <span className="min-w-0">
              <span className="block text-sm text-fg">{o.label}</span>
              {o.help && <span className="block text-xs text-fg-muted">{o.help}</span>}
            </span>
          </label>
        ))}
      </div>
    </section>
  );
}
