"use client";

/**
 * What the person is about to pay, next to the button that pays it: the
 * plan and period, tax as its own line, the total today, what comes after,
 * and what Team includes. Plus the Monthly / Annual choice with the saving
 * written beside it.
 */

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { cardClass } from "@/components/page";
import { focusRing } from "@/components/ui";
import {
  money,
  price,
  type BillingConfig,
  type Interval,
  type Preview,
} from "@/lib/billing";

/** "Save 20%": what a year costs against twelve months, rounded down. */
export function yearlySaving(config: BillingConfig, amounts?: { month: number; year: number }): number {
  const month = amounts?.month ?? config.prices.team_month.amount;
  const year = amounts?.year ?? config.prices.team_year.amount;
  if (!month || !year) return 0;
  return Math.floor((1 - year / (month * 12)) * 100);
}

/** Monthly or Annual, as one radio group: arrow keys move, the saving is written beside Annual. */
export function IntervalChoice({
  config,
  value,
  onChange,
  disabled = false,
  amounts,
}: {
  config: BillingConfig;
  value: Interval;
  onChange: (v: Interval) => void;
  disabled?: boolean;
  /** Other prices than Team's (the relay's), in cents: a month, and a whole year. */
  amounts?: { month: number; year: number };
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const month = amounts?.month ?? config.prices.team_month.amount;
  const year = amounts?.year ?? config.prices.team_year.amount;
  const saving = yearlySaving(config, amounts);
  const options: { v: Interval; label: string; note?: ReactNode }[] = [
    { v: "month", label: `Monthly ${price(month)}` },
    {
      v: "year",
      // A year that isn't a whole number a month reads as the year's price.
      label: year % 1200 === 0 ? `Annual ${price(year / 12)}/mo` : amounts ? `Annual ${price(year)}/yr` : `Annual ${price(Math.round(year / 12))}/mo`,
      note: saving > 0 ? `Save ${saving}%` : undefined,
    },
  ];
  const key = (e: KeyboardEvent, i: number) => {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + options.length) % options.length;
    onChange(options[next].v);
    refs.current[next]?.focus();
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      <div
        role="radiogroup"
        aria-label="Billing period"
        className="inline-flex max-w-full gap-0.5 rounded-md border border-line-strong bg-raised p-0.5"
      >
        {options.map((o, i) => {
          const on = o.v === value;
          return (
            <button
              key={o.v}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              disabled={disabled}
              data-testid={`interval-${o.v}`}
              onClick={() => onChange(o.v)}
              onKeyDown={(e) => key(e, i)}
              className={`min-h-8 max-md:min-h-11 whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium transition-colors motion-reduce:transition-none disabled:cursor-default disabled:opacity-50 ${
                on
                  ? "bg-inverse text-fg-inverse"
                  : "text-fg-muted hover:bg-control hover:text-fg"
              } ${focusRing}`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {options[1].note && (
        <span className="text-xs font-medium text-good">{options[1].note}</span>
      )}
    </div>
  );
}

function Spinner() {
  return (
    <svg
      aria-hidden="true"
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      className="animate-spin motion-reduce:animate-none"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="3"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export { Spinner as SmallSpinner };

const periodName = (i: Interval) => (i === "year" ? "Annual" : "Monthly");
const every = (i: Interval) => (i === "year" ? "a year" : "a month");

/** The tax line's words: the amount, "Reverse charge", or why there's no number yet. */
function TaxValue({
  preview,
  addressReady,
  failed,
}: {
  preview: Preview | null;
  addressReady: boolean;
  failed: boolean;
}) {
  if (!addressReady)
    return <span className="text-fg-muted">Enter your address to see tax</span>;
  if (failed && !preview)
    return <span className="text-fg-muted">{"Couldn't work out tax yet"}</span>;
  if (!preview) return <span className="text-fg-muted">Working it out</span>;
  if (preview.tax_note === "reverse_charge") return <span>Reverse charge</span>;
  return <span className="text-numeric">{money(preview.tax)}</span>;
}

export function OrderSummary({
  config,
  interval,
  preview,
  recomputing,
  addressReady,
  previewFailed = false,
  dim = false,
  children,
  testId = "order-summary",
}: {
  config: BillingConfig;
  interval: Interval;
  preview: Preview | null;
  recomputing: boolean;
  addressReady: boolean;
  previewFailed?: boolean;
  /** While paying: the summary steps back. */
  dim?: boolean;
  /** The Pay block, under the total (desktop). */
  children?: ReactNode;
  testId?: string;
}) {
  const base =
    interval === "year"
      ? config.prices.team_year.amount
      : config.prices.team_month.amount;
  const credit = (preview?.lines ?? []).filter((l) => l.amount < 0);
  const subtotal = preview?.subtotal ?? base;
  const total = preview && addressReady ? preview.today : null;
  const then = preview?.then.amount ?? base;
  const stale = recomputing ? "text-fg-muted" : "";
  return (
    <section
      aria-labelledby="order-summary-heading"
      data-testid={testId}
      className={`${cardClass} p-5 transition-opacity motion-reduce:transition-none ${dim ? "opacity-60" : ""}`}
    >
      <h2
        id="order-summary-heading"
        className="text-section-title text-fg-strong"
      >
        Order summary
      </h2>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="min-w-0">
            <span className="font-medium text-fg">Team</span>
            <span className="block text-xs text-fg-muted">
              {periodName(interval)}
              {interval === "year"
                ? `, ${price(Math.round(base / 12))} a month billed yearly`
                : ""}
            </span>
          </dt>
          <dd className="shrink-0 text-numeric text-fg">
            {money(subtotal - credit.reduce((s, l) => s + l.amount, 0))}
          </dd>
        </div>
        {credit.map((l) => (
          <div
            key={l.description}
            className="flex items-baseline justify-between gap-4"
          >
            <dt className="min-w-0 text-fg-secondary">{l.description}</dt>
            <dd className="shrink-0 text-numeric text-fg">{money(l.amount)}</dd>
          </div>
        ))}
        <div
          className="flex items-baseline justify-between gap-4"
          data-testid="summary-tax"
        >
          <dt className="text-fg-secondary">
            {preview?.tax_note === "sales_tax" ? "Sales tax" : "Tax"}
          </dt>
          <dd
            className={`flex shrink-0 items-center gap-2 text-right ${stale}`}
          >
            {recomputing && <Spinner />}
            <TaxValue
              preview={preview}
              addressReady={addressReady}
              failed={previewFailed}
            />
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 border-t border-line pt-3" data-testid="summary-total">
          <dt className="text-lg font-semibold text-fg-strong">Total today</dt>
          <dd className={`flex shrink-0 items-center gap-2 text-lg font-semibold text-numeric text-fg-strong ${stale}`}>
            {recomputing && <Spinner />}
            {total === null ? <span className="text-fg-muted">{money(base)} plus tax</span> : money(total)}
          </dd>
        </div>
      </dl>
      <p className="mt-1 text-xs text-fg-muted">Then {money(then)} plus tax {every(interval)}.</p>
      {preview?.tax_note === "reverse_charge" && (
        <p className="mt-2 text-xs text-fg-muted">{"VAT reverse charge: your business accounts for the VAT. It's noted on the invoice."}</p>
      )}
      {children && <div className="mt-5">{children}</div>}
      <div className="mt-5 border-t border-line pt-4">
        <h3 className="text-xs font-medium text-fg-muted">Includes</h3>
        <ul className="mt-2 space-y-1.5 text-sm text-fg-secondary">
          {[
            "Unlimited repositories",
            "Unlimited runs and reviews",
            "Priority support",
            "Relay included for your self-hosted installs",
          ].map((t) => (
            <li key={t} className="flex items-start gap-2">
              <svg
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="mt-0.5 shrink-0 text-good"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              {t}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
