import fs from "node:fs";
import path from "node:path";
import { TAKING } from "./picture-font";
import type { PrRow, PrsOverview } from "../src/lib/api";

// The Pull requests overview's answers, written by the server's own code
// (`common::pr_overview::build` over invented records, so every field is the
// server's serialization), one per size: nothing open, one, all ready, a
// normal team and 220 open. Each file also carries the list's rows for the
// same records (`_rows`), so the overview and the list can be checked to
// agree.

export type Scenario = "empty" | "one" | "ready" | "normal" | "big";
export const SCENARIOS: Scenario[] = ["empty", "one", "ready", "normal", "big"];

type Fixture = PrsOverview & { _rows: PrRow[] };

/**
 * The records are of January 2027. In a picture every date is four weeks
 * earlier (the same weekdays), so no picture is from a day still to come.
 */
export function earlier(text: string): string {
  const DAY = 86_400_000;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const back = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d) - 28 * DAY);
  return text
    .replace(/\b(202\d)-(\d\d)-(\d\d)(?=["T])/g, (_, y, m, d) => back(Number(y), Number(m) - 1, Number(d)).toISOString().slice(0, 10))
    .replace(new RegExp(`\\b(${MONTHS.join("|")}) (\\d{1,2})\\b`, "g"), (_, m, d) => {
      const month = MONTHS.indexOf(m);
      const t = back(month < 6 ? 2027 : 2026, month, Number(d));
      return `${MONTHS[t.getUTCMonth()]} ${t.getUTCDate()}`;
    });
}

const cache = new Map<Scenario, Fixture>();

function load(s: Scenario): Fixture {
  let f = cache.get(s);
  if (!f) {
    const text = fs.readFileSync(path.join(__dirname, "prs-overview-fixtures", `${s}.json`), "utf8");
    f = JSON.parse(TAKING ? earlier(text) : text) as Fixture;
    cache.set(s, f);
  }
  return structuredClone(f);
}

/** The overview's answer for a scenario (and a repo, which keeps only its own pull requests' rows in the list). */
export function overview(s: Scenario = "normal", _repo?: string): PrsOverview {
  const { _rows, ...o } = load(s);
  void _rows;
  return o;
}

/** The list's rows for the same records. */
export function rows(s: Scenario = "normal"): PrRow[] {
  return load(s)._rows;
}

/** An answer as a backend before the plain statuses sent it: the page treats it as not served yet. */
export function oldAnswer(): unknown {
  return { scope: { org: "acme", repo: null, window: "7d" }, open: 3, drafts: 0, strip: [], summary: {}, aging: { dots: [] } };
}
