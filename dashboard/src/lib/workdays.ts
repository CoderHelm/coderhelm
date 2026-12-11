// Working days (Monday to Friday), counted one way for every page: For you and
// Navigator must say the same of the same sprint.

const at = (ms: number) => {
  const x = new Date(ms);
  x.setHours(12, 0, 0, 0);
  return x;
};

export const isWorkday = (d: Date) => d.getDay() !== 0 && d.getDay() !== 6;

/** The working days from the day of `from` to the day before the moment `end`, both included. */
export function workdaysBetween(from: number, end: number): number {
  const day = at(from);
  const last = at(end - 1);
  let n = 0;
  // Wild dates stop at two years.
  for (let i = 0; day <= last && i < 730; i++) {
    if (isWorkday(day)) n++;
    day.setDate(day.getDate() + 1);
  }
  return n;
}

/** "7 working days left", today included; "" when the end isn't known. */
export function daysLeftWords(end: string | null | undefined, now = Date.now()): string {
  const b = end ? Date.parse(end) : NaN;
  if (!Number.isFinite(b)) return "";
  if (now >= b) return "ended";
  const n = workdaysBetween(now, b);
  return n === 0 ? "no working days left" : `${n} working ${n === 1 ? "day" : "days"} left`;
}
