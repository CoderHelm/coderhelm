import fs from "node:fs";
import path from "node:path";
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

const cache = new Map<Scenario, Fixture>();

function load(s: Scenario): Fixture {
  let f = cache.get(s);
  if (!f) {
    f = JSON.parse(fs.readFileSync(path.join(__dirname, "prs-overview-fixtures", `${s}.json`), "utf8")) as Fixture;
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
