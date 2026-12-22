// A run's tokens where they were used: on a person's own Claude plan (their
// machine) and in CoderHelm's cloud. Two numbers beside each other, never
// added up: only the cloud's count toward the team's token limit. Tokens only;
// money is on Settings, Budget.
//
// Pure, with no imports but types (scripts/run-usage.test.mjs).

import type { RunUsage } from "./local-runs";

export interface UsagePart {
  label: string;
  value: number;
}

export interface UsageSide {
  place: "local" | "cloud";
  /** "On your Claude plan", "On Dana's Claude plan", "CoderHelm cloud". */
  label: string;
  total: number;
  /** Read again from the cache; null when the server didn't tell it apart. */
  cached: number | null;
  /** Whether it counts toward the team's limit, in one sentence. */
  counts: string;
  parts: UsagePart[];
  /** What each step used, when the machine said it. */
  steps: UsagePart[];
}

const STEP: Record<string, string> = { plan: "Plan", initial: "Code", ci_fix: "CI fix", review_fix: "Review fix", human_review: "Review comments", answer: "After the answer", continue: "Carried on" };

export interface UsageInput {
  /** The run's own counts: what CoderHelm's cloud used. */
  cloud: { tokens_in: number; tokens_out: number; cache_read_tokens: number; cache_write_tokens: number };
  /** The machine's side as the server sends it. */
  usage?: RunUsage | null;
  /** The machine's total from its own summaries, on a server that doesn't send `usage`. */
  tokensLocal?: number;
  /** The person whose Claude plan it is; `mine` when that is the viewer. */
  person?: { first: string; mine: boolean } | null;
}

/** The sides that used something, the person's plan first. A side at zero is left out. */
export function usageSides(i: UsageInput): UsageSide[] {
  const out: UsageSide[] = [];
  const plan = i.usage?.claude_plan;
  const local = plan?.total_tokens ?? i.tokensLocal ?? 0;
  if (local > 0) {
    const split = !!plan && plan.split !== false;
    const whose = !i.person || i.person.mine ? "your" : `${i.person.first}'s`;
    out.push({
      place: "local",
      label: `On ${whose} Claude plan`,
      total: local,
      cached: split ? plan.cache_read_tokens : null,
      counts: `Used by Claude Code on ${i.person && !i.person.mine ? "their" : "your"} own machine. It never counts toward the team's token limit.`,
      parts: plan
        ? split
          ? [{ label: "New input", value: plan.input_tokens }, { label: "Read from cache", value: plan.cache_read_tokens }, { label: "Output", value: plan.output_tokens }]
          : [{ label: "Input, cache included", value: plan.input_tokens + plan.cache_read_tokens }, { label: "Output", value: plan.output_tokens }]
        : [],
      steps: (plan?.steps ?? []).filter((s) => s.total_tokens > 0).map((s) => ({ label: `${STEP[s.kind] ?? "Round"}${s.kind !== "plan" && s.kind !== "initial" && s.round > 0 ? ` (round ${s.round})` : ""}`, value: s.total_tokens })),
    });
  }
  const c = i.cloud;
  const total = c.tokens_in + c.tokens_out + c.cache_read_tokens + c.cache_write_tokens;
  if (total > 0) {
    out.push({
      place: "cloud",
      label: "CoderHelm cloud",
      total,
      cached: c.cache_read_tokens,
      counts: "Counts toward the team's token limit.",
      parts: [{ label: "New input", value: c.tokens_in }, { label: "Read from cache", value: c.cache_read_tokens }, { label: "Written to cache", value: c.cache_write_tokens }, { label: "Output", value: c.tokens_out }],
      steps: [],
    });
  }
  return out;
}
