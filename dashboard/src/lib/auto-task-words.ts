// What starts an automatic task, in words, and its cron line from simple fields.

import type { AutoTaskDraft } from "./auto-tasks";

const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
export const DAY_NAMES: { value: string; label: string }[] = [
  { value: "MON", label: "Monday" },
  { value: "TUE", label: "Tuesday" },
  { value: "WED", label: "Wednesday" },
  { value: "THU", label: "Thursday" },
  { value: "FRI", label: "Friday" },
  { value: "SAT", label: "Saturday" },
  { value: "SUN", label: "Sunday" },
];

export interface Repeat {
  every: "day" | "weekday" | "week";
  /** For `week`: MON to SUN. */
  day: string;
  /** 24 hour HH:MM. */
  time: string;
}

/** A cron line the form's simple fields can say, or null for any other. */
export function repeatOf(cron: string): Repeat | null {
  const m = /^(\d{1,2}) (\d{1,2}) \* \* (\*|[A-Za-z]{3}(?:-[A-Za-z]{3})?|\d(?:-\d)?)$/.exec(cron.trim());
  if (!m || Number(m[1]) > 59 || Number(m[2]) > 23) return null;
  const time = `${m[2].padStart(2, "0")}:${m[1].padStart(2, "0")}`;
  const on = m[3].toUpperCase();
  if (on === "*") return { every: "day", day: "MON", time };
  if (on === "MON-FRI" || on === "1-5") return { every: "weekday", day: "MON", time };
  const day = /^\d$/.test(on) ? DAYS[Number(on) % 7] : on;
  return DAYS.includes(day) ? { every: "week", day, time } : null;
}

export function cronOf(r: Repeat): string {
  const [h, m] = r.time.split(":").map(Number);
  return `${m || 0} ${h || 0} * * ${r.every === "day" ? "*" : r.every === "weekday" ? "MON-FRI" : r.day}`;
}

function clock(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** What starts a task, in one line. */
export function triggerWords(t: AutoTaskDraft): string {
  const g = t.trigger;
  if (g.kind === "webhook") return "When your own system calls it";
  if (g.kind === "schedule") {
    const zone = g.timezone.replace(/_/g, " ");
    const r = repeatOf(g.cron);
    if (!r) return `On the schedule ${g.cron} in ${zone}`;
    const day = DAY_NAMES.find((d) => d.value === r.day)?.label ?? r.day;
    return `${r.every === "day" ? "Every day" : r.every === "weekday" ? "Every weekday" : `Every ${day}`} at ${clock(r.time)} (${zone})`;
  }
  const where = g.repo || t.repo;
  if (g.event === "alert") return g.filter ? `When an alert with “${g.filter}” in its title fires` : "When an alert fires";
  if (g.event === "issue_labeled") return `When an issue in ${where} gets the label ${g.filter}`;
  return `When a pull request${g.filter ? ` labeled ${g.filter}` : ""} is merged in ${where}`;
}
