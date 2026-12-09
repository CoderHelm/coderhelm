"use client";

import { Field } from "./field";
import { focusRing, inputClass, monoInputClass, secondaryButton } from "./ui";

export interface ExtraHeader {
  name: string;
  value: string;
}

/** Most extra headers a REST source can send. */
export const MAX_EXTRA_HEADERS = 5;

/** The rows that have a name or a value, as the API takes them. */
export function headersToSend(rows: ExtraHeader[]): ExtraHeader[] {
  return rows
    .map((r) => ({ name: r.name.trim(), value: r.value.trim() }))
    .filter((r) => r.name !== "" || r.value !== "");
}

/**
 * Fixed request headers for a REST source (name and value rows). They are
 * sent on every call beside the key and are shown to everyone, so no key
 * goes in them.
 */
export function ExtraHeadersEditor({
  id,
  rows,
  onChange,
}: {
  id: string;
  rows: ExtraHeader[];
  onChange: (rows: ExtraHeader[]) => void;
}) {
  const set = (i: number, patch: Partial<ExtraHeader>) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Field
      id={`${id}-extra-headers`}
      label="Extra headers"
      helper="Sent on every call, with the key's header. They aren't secret and are shown on this page, so put the key in the key field, not here. Up to 5."
    >
      {() => (
        <div className="flex flex-col gap-2" role="group" aria-label="Extra headers">
          {rows.map((r, i) => (
            <div key={i} className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                aria-label={`Extra header ${i + 1} name`}
                className={`${monoInputClass} sm:w-56`}
                placeholder="X-Camp-Initials"
                value={r.name}
                onChange={(e) => set(i, { name: e.target.value })}
                autoComplete="off"
              />
              <input
                aria-label={`Extra header ${i + 1} value`}
                className={`${inputClass} sm:flex-1`}
                placeholder="ABCD"
                maxLength={199}
                value={r.value}
                onChange={(e) => set(i, { value: e.target.value })}
                autoComplete="off"
              />
              <button
                type="button"
                aria-label={`Remove extra header ${i + 1}`}
                onClick={() => onChange(rows.filter((_, j) => j !== i))}
                className={`self-start rounded-md px-2 py-1 text-sm text-fg-muted hover:text-fg sm:self-auto ${focusRing}`}
              >
                Remove
              </button>
            </div>
          ))}
          <div>
            <button
              type="button"
              disabled={rows.length >= MAX_EXTRA_HEADERS}
              onClick={() => onChange([...rows, { name: "", value: "" }])}
              className={secondaryButton}
            >
              Add a header
            </button>
          </div>
        </div>
      )}
    </Field>
  );
}
