import type { ReactNode } from "react";

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** "grow" takes the spare width (a title); "fit" stays as narrow as its content (a number). Default "fit". */
  width?: "grow" | "fit";
  align?: "left" | "right";
  /** Cut long text to two lines (the full text in `title`). */
  clamp?: boolean;
  /** Hover text for a clamped cell. */
  title?: (row: T) => string | undefined;
  /** Hide this column on the phone card (it is shown elsewhere in the card). */
  hideOnPhone?: boolean;
}

/**
 * The one data table. Columns say how wide they are ("grow" for the title,
 * "fit" for numbers); the title column wraps or clamps, so the other columns
 * never get pushed out of the card. On a phone each row becomes a small card
 * of label and value pairs, so nothing hides off the right edge.
 */
/** Where a table turns into one card per row. A table with many columns
 * switches at a wider breakpoint so it never needs sideways scrolling. */
const CARDS_BELOW = {
  sm: { table: "hidden sm:table", list: "sm:hidden" },
  lg: { table: "hidden lg:table", list: "lg:hidden" },
  xl: { table: "hidden xl:table", list: "xl:hidden" },
} as const;

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  label,
  empty,
  testId,
  cardsBelow = "sm",
  wrapHeaders = false,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  /** What the table is, for screen readers. */
  label: string;
  /** Shown instead of the table with no rows. */
  empty?: ReactNode;
  testId?: string;
  /** Below this width each row is a card (default `sm`, a phone). */
  cardsBelow?: keyof typeof CARDS_BELOW;
  /** Let headers of narrow columns wrap onto two lines instead of widening the column. */
  wrapHeaders?: boolean;
}) {
  if (rows.length === 0 && empty) return <>{empty}</>;
  const bp = CARDS_BELOW[cardsBelow];
  const [first, ...rest] = columns;
  return (
    <div data-testid={testId} className="min-w-0 overflow-hidden rounded-lg border border-line bg-surface">
      <table aria-label={label} className={`${bp.table} w-full table-auto text-sm`}>
        <thead>
          <tr className="border-b border-line text-left text-xs text-fg-muted">
            {columns.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={`px-4 py-2.5 font-medium ${c.width === "grow" ? "w-full" : wrapHeaders ? "w-px min-w-16 align-bottom" : "w-px whitespace-nowrap"} ${c.align === "right" ? "text-right" : "text-left"}`}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={rowKey(r, i)} className="align-top">
              {columns.map((c) => (
                <td
                  key={c.key}
                  title={c.title?.(r)}
                  className={`px-4 py-2.5 ${c.width === "grow" ? "min-w-48 text-fg" : "whitespace-nowrap tabular-nums text-fg-secondary"} ${
                    c.align === "right" ? "text-right" : "text-left"
                  }`}
                >
                  {c.clamp ? <span className="line-clamp-2 [overflow-wrap:anywhere]">{c.cell(r)}</span> : c.width === "grow" ? <span className="[overflow-wrap:anywhere]">{c.cell(r)}</span> : c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {/* Phone: one card per row. */}
      <ul aria-label={label} className={`divide-y divide-line ${bp.list}`}>
        {rows.map((r, i) => (
          <li key={rowKey(r, i)} className="min-w-0 px-4 py-3">
            <div className="text-sm font-medium text-fg [overflow-wrap:anywhere]">{first.cell(r)}</div>
            <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
              {rest
                .filter((c) => !c.hideOnPhone)
                .map((c) => (
                  <div key={c.key} className="contents">
                    <dt className="text-fg-muted">{c.header}</dt>
                    <dd className="min-w-0 text-right tabular-nums text-fg [overflow-wrap:anywhere]">{c.cell(r)}</dd>
                  </div>
                ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}
