import type { PrsOverview } from "../src/lib/api";
import { overview } from "./prs-overview-data";

// The trends in the shape a newly installed org sends: twelve weeks of open
// counts whose first two months are one long-lived pull request (history
// before CoderHelm read the org), a stage split that starts five days ago,
// and 800 merges packed into the last four weeks, from people, CoderHelm and
// other bots. All names are invented.

const DAY = 86_400_000;

/** A small seeded generator, so every run draws the same chart. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const PEOPLE = ["octocat", "mona", "hubot-fan", "ada", "grace", "linus-t", "margaret", "alan"];
const REPOS = ["acme/bookstore", "acme/web", "acme/api", "acme/payments", "acme/infra"];
const TITLES = ["Fix the cart total rounding", "Add a search box to the catalog", "Bump the image library", "Retry the checkout webhook", "Speed up the order list", "Clean up the old feature flags", "Show the shipping date on the receipt", "Split the inventory job"];

export function dayOf(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

/** The owner's shape: a long flat prefix, then dense recent data. */
export function ownerOverview(now = Date.now()): PrsOverview {
  const o = overview("normal");
  const rnd = seeded(7);
  const today = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const flowDays = 84;
  const splitAt = flowDays - 5;
  const flow: NonNullable<PrsOverview["trends"]>["flow"] = [];
  for (let i = 0; i < flowDays; i++) {
    const t = today - (flowDays - 1 - i) * DAY;
    const weekend = [0, 6].includes(new Date(t).getUTCDay());
    // One old pull request for two months, then the org's real flow.
    const total = i < 56 ? 1 : Math.round(18 + (i - 56) * 1.1 + (weekend ? -4 : 0) + rnd() * 6);
    const stages: Partial<Record<string, number>> = {};
    if (i >= splitAt) {
      let left = total;
      const share: [string, number][] = [
        ["draft", 0.12],
        ["first_review", 0.24],
        ["in_review", 0.18],
        ["blocked", 0.06],
        ["coderhelm_working", 0.15],
      ];
      for (const [k, f] of share) {
        const n = Math.round(total * f);
        stages[k] = n;
        left -= n;
      }
      stages.approved = Math.max(0, left);
    }
    flow.push({ day: dayOf(t), stages, total, unknown: i >= splitAt ? 0 : total });
  }
  const merged: NonNullable<PrsOverview["trends"]>["merged"] = [];
  for (let k = 0; k < 800; k++) {
    // Merges over the last 28 days, more of them lately.
    const ago = Math.floor(28 * Math.pow(rnd(), 1.4) * DAY);
    const at = now - ago;
    const r = rnd();
    const type = r < 0.55 ? "person" : r < 0.85 ? "coderhelm" : "bot";
    // Cycle times spread over a log scale: minutes for bots, hours to days for people.
    const base = type === "bot" ? 40 * 60 : type === "coderhelm" ? 5 * 3600 : 20 * 3600;
    const cycle = Math.max(300, Math.round(base * Math.exp((rnd() - 0.5) * 3.2)));
    const repo = REPOS[Math.floor(rnd() * REPOS.length)];
    const number = 1000 + k;
    merged.push({
      key: `${repo}#${number}`,
      repo,
      number,
      title: TITLES[k % TITLES.length],
      merged_at: new Date(at).toISOString(),
      cycle_secs: cycle,
      coderhelm: type === "coderhelm",
      author: type === "coderhelm" ? "coderhelm[bot]" : type === "bot" ? "dependabot[bot]" : PEOPLE[k % PEOPLE.length],
      author_type: type,
    });
  }
  merged.sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at));
  o.trends = { flow, split_from: flow[splitAt].day, merged, cycle_days: 90, flow_days: flowDays };
  return o;
}
