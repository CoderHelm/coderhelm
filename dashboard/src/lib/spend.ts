// The words and dates of "Where tokens went": which months the picker offers,
// when the viewer's own days start, and how a period and its comparison read.

import type { UsageSpend } from "./api";

export const usd = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A round amount without its cents: "$25", "$12.50". */
export const usdShort = (n: number) => usd(n).replace(/\.00$/, "");

/** Dollars for a small part: a real cost under a cent never reads as nothing. */
export const usdSmall = (n: number) => (n > 0 && n < 0.005 ? "under $0.01" : usd(n));

/** A price per million tokens: cents, or more digits when the price has them ($0.125). */
export const price = (n: number) => `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

const utcDay = (iso: string) => new Date(`${iso}T00:00:00Z`);

/** "December", or "December 2025" when it isn't this year (or `full`). */
export function monthName(month: string, now = new Date(), full = false): string {
  const year = full || month.slice(0, 4) !== String(now.getUTCFullYear());
  return utcDay(`${month}-01`).toLocaleDateString(undefined, { month: "long", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
}

/** "Dec 10, 2026" for a plain date. */
export const dateName = (day: string) => utcDay(day).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** This month and the one before, UTC: months are counted as the monthly limits are. */
export function thisMonth(now = new Date()): string {
  return now.toISOString().slice(0, 7);
}
export function lastMonth(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
}

/** When the viewer's period began: their midnight today, or six days before. Months have none. */
export function sinceOf(period: string, now = new Date()): string | undefined {
  if (period !== "today" && period !== "week") return undefined;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (period === "week" ? 6 : 0)).toISOString();
}

/** The days a period covers: "December 1 to 10, 10 of 31 days so far". */
export function periodLine(d: UsageSpend, now = new Date()): string {
  if (d.month) {
    const name = monthName(d.period, now, true);
    if (d.month.over) return name;
    return d.month.days_so_far === 1 ? `${name}: day 1 of ${d.month.days} so far` : `${name}: day 1 to ${d.month.days_so_far} of ${d.month.days} so far`;
  }
  const at = (t: Date, utc: boolean) => t.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", ...(utc ? { timeZone: "UTC" } : {}) });
  const utc = d.utc_days !== null;
  const from = at(new Date(d.from), utc);
  const to = at(now, utc);
  return from === to ? `${to} so far` : `${from} to ${to} so far`;
}

/** Said only when it changes what a day means to this viewer; null otherwise. */
export function zoneLine(d: UsageSpend, now = new Date()): string | null {
  if (d.utc_days === null || now.getTimezoneOffset() === 0) return null;
  if (d.utc_days === "month") return "Months start and end at midnight UTC, like the monthly limits.";
  const start = new Date(Date.UTC(2026, 0, 1) + (Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - Date.UTC(2026, 0, 1)));
  const at = start.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const days = `Days here are UTC days, which start at ${at} your time`;
  if (d.utc_days === "hours_not_kept") return `${days}. Spend by the hour isn't kept for the first day shown, so it can't be split at your midnight.`;
  if (d.utc_days === "part_hour") return `${days}. Spend is kept by the hour, and your midnight is not on one.`;
  return `${days}.`;
}

/** "$12.40 (18%) more than November 1 to 10". Null with nothing to compare. */
export function compareLine(d: UsageSpend, now = new Date()): string | null {
  const c = d.compare;
  if (!c || !d.month) return null;
  const name = monthName(c.month, now);
  if (c.usd === null) return `No comparison with ${name}: not all of it was counted call by call.`;
  const whole = c.days === new Date(Date.UTC(Number(c.month.slice(0, 4)), Number(c.month.slice(5)), 0)).getUTCDate();
  const span = whole ? name : c.days === 1 ? `${name} 1` : `${name} 1 to ${c.days}`;
  const diff = d.total.usd - c.usd;
  if (Math.abs(diff) < 0.005) return `The same as ${span}`;
  const share = c.usd > 0 ? Math.round((Math.abs(diff) / c.usd) * 100) : 0;
  return `${usd(Math.abs(diff))}${c.usd > 0 && share > 0 ? ` (${share}%)` : ""} ${diff > 0 ? "more" : "less"} than ${span} (${usd(c.usd)})`;
}

/** Share of a total, as people read it: "under 1%", never "0%" for a real part. */
export function shareLabel(part: number, total: number): string {
  if (total <= 0 || part <= 0) return "0%";
  const pct = (part / total) * 100;
  if (pct < 1) return "under 1%";
  const r = Math.round(pct);
  return r === 100 && part < total - 0.005 ? "over 99%" : `${r}%`;
}
