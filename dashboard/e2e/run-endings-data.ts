// Runs at every ending, invented (the Fernway shop): the shapes and text
// lengths the gateway sends, old records included. Used by the run endings
// specs and their pictures.

export const NOW = Date.UTC(2030, 2, 4, 15, 30);
export const at = (minsAgo: number) => new Date(NOW - minsAgo * 60_000).toISOString();

type Run = Record<string, unknown> & { run_id: string; status: string };

const PR = { pr_number: 318, pr_url: "https://github.com/fernway/storefront/pull/318" };

export function run(over: Partial<Run> = {}): Run {
  return {
    run_id: "01RUNENDING",
    status: "running",
    ticket_source: "jira",
    ticket_id: "SHOP-210",
    title: "Saved carts: email shoppers before a cart expires",
    repo: "fernway/storefront",
    current_pass: "plan",
    tokens_in: 12_400,
    tokens_out: 6_500,
    cache_read_tokens: 342_000,
    cache_write_tokens: 63_000,
    duration_s: 20,
    created_at: at(300),
    updated_at: at(4),
    pass_history: [{ pass: "triage", started_at: at(299) }, { pass: "plan", started_at: at(298) }],
    progress_notes: [],
    trigger: { kind: "jira", label: "Jira", ref: "SHOP-210", by: "Dana Ortiz" },
    models: { planned_with: "claude-opus-5-5" },
    plan_where: { on: "cloud", reason: "not_local", machine: "", folder: "", choice: "", state: "" },
    ...over,
  };
}

const CAUSE =
  "The reminder reads each cart's expiry date, and carts have no expiry date yet: the `saved_carts` table and the job that clears old carts haven't been merged and are only in the open PR #307.";
const STOPPED = `CoderHelm couldn't write a usable plan for this ticket: the plan stopped on a change outside the code that leaves nothing for a person and waits for nothing (${CAUSE}), after asking the planner again for what was missing and planning ag.`;
/** As old records keep it: cut mid-word, and saying the run goes on when it failed. */
export const OLD_PLAN_ERROR = `${STOPPED} This is a problem of CoderHelm's own: its maintainers were alerted, and the run goes on by itself from its checkpoint.`;
const CUT = STOPPED.slice(0, STOPPED.indexOf("been merged") + 8);

const n = (minsAgo: number, message: string) => ({ message, timestamp: at(minsAgo) });

/** A run that failed while planning, as an old record keeps it: the same error over and over among CoderHelm's own notes. */
export const FAILED_PLANNING = run({
  status: "failed",
  error: OLD_PLAN_ERROR,
  pass_history: [{ pass: "triage", started_at: at(299) }, { pass: "plan", started_at: at(298.9) }, { pass: "plan", started_at: at(293) }],
  progress_notes: [
    n(299, "Triaged as simple complexity"),
    n(295.6, "Plan check (format): proposal.md, design.md, tasks.md missing or cut off; asked the planner for just those (1 time): got them."),
    n(295.5, "Plan check (format): the planner's answer had no fix_location block; asked the planner again for the block: got it."),
    n(295.4, 'Decided without asking ("How long before a cart expires should the email go out? The ticket says soon, the help page says two days, and the emails already leave every morning at nine. Recommended default: two days."): the choice the code and the ticket point to, which a later answer can still change.'),
    n(294, "Plan reviewed by requirements-reviewer (12 gaps), value-chain-analyst (12 gaps); kept as written (the revision didn't hold) · 5.9K tokens"),
    n(293.9, "Plan generated"),
    n(293.8, "Scope decided at plan time, held in every round: out of scope Clearing old carts (that is another ticket); A text message beside the email (nobody asked for one yet)"),
    n(293.2, "Plan check (format): the plan stopped on a change outside the code that leaves nothing for a person and waits for nothing (A cart's expiry date does not exist on `main` yet. The `saved_carts` table that holds it is only in open PR #307, with the nightly job that clears old carts. Without the date there is nothing to count two days back from, and a reminder could go out for a cart that is already gone, which is worse for a shopper than no email.); planning again: continuing in step 2 with its own time budget"),
    n(293, "Continued planning with this run's own triage"),
    n(291.4, 'Decided without asking ("Should the email list every item in the cart, or only the first three with a link to the rest? I recommend the first three. The other choice makes a long email for shoppers with full carts."): the choice the code and the ticket point to, which a later answer can still change.'),
    n(291.3, "Decided without asking: Three."),
    n(290.5, "Plan reviewed by requirements-reviewer (7 gaps), value-chain-analyst (11 gaps); kept as written (the revision didn't hold) · 4.9K tokens"),
    n(290.4, "Plan generated"),
    n(290.2, `${STOPPED} Trying the same pass again from its checkpoint in 30 seconds.`),
    n(290.1, `${CUT}: continuing in step 3 with its own time budget`),
    n(289.6, "Continued with this run's own plan"),
    n(289.4, `${STOPPED} Trying the same pass again from its checkpoint in 60 seconds.`),
    n(289.3, `${CUT}: continuing in step 4 with its own time budget`),
    n(288.3, "Continued with this run's own plan"),
    n(288.2, `${STOPPED} Trying the same pass again from its checkpoint in 120 seconds.`),
    n(288.1, `${CUT}: continuing in step 5 with its own time budget`),
    n(286.1, "Continued with this run's own plan"),
    n(285.8, OLD_PLAN_ERROR),
    n(120, OLD_PLAN_ERROR),
    n(4, OLD_PLAN_ERROR),
  ],
});

const BUILT = [
  { pass: "triage", started_at: at(180) },
  { pass: "plan", started_at: at(179) },
  { pass: "implement", started_at: at(170) },
  { pass: "test", started_at: at(140) },
  { pass: "security", started_at: at(130) },
  { pass: "pr", started_at: at(125) },
  { pass: "review", started_at: at(120) },
];

/** What a long build writes down: the story, and CoderHelm's own bookkeeping between it. */
const BUILD_NOTES = [
  n(179.5, "Triaged as medium complexity"),
  n(171, "Plan generated"),
  n(170.8, "Scope decided at plan time, held in every round: out of scope Gift wrapping (another ticket)"),
  n(170.5, "Created branch coderhelm/shop-210 from main"),
  ...[165, 160, 155, 150].map((m) => n(m, "Continued with this run's own plan")),
  n(158, "Tool: read_file — path: src/cart/GiftNote.tsx"),
  n(149, "This step reached its time limit with work left: continuing in step 3 with its own time budget"),
  n(142, "Implemented changes across 9 files"),
  n(139, "Running the 4 changed test files with and without the change now"),
  n(136, "Tests run with and without the change: 4 of 4 (not run: 0)"),
  n(134, "Proof check found 2 gaps, fixing"),
  n(132, "Proof check: 1 gap remains, listed under Open items in the pull request"),
  n(131, "New-feature rules checked: 0 checklist items failing"),
  n(129, "Security audit passed"),
  n(124, "Draft PR created: #318"),
];

export const LINT_CHECK = { name: "Lint", state: "failed", conclusion: "failure", required: true, started_at: at(30), completed_at: at(28), url: "https://github.com/fernway/storefront/actions/runs/1/job/1", environment: null };
const passed = (name: string) => ({ name, state: "passed", conclusion: "success", required: true, started_at: at(30), completed_at: at(27), url: "https://github.com/fernway/storefront/actions/runs/1/job/2", environment: null });
const CHECKS_RED = { sha: "8c1f22e4b7d0", items: [LINT_CHECK, passed("Unit tests"), passed("Type check"), passed("Build")], counts: { passed: 3, failed: 1, running: 0, queued: 0, skipped: 0 } };

export const CI_ERROR =
  "CI is failing on `8c1f22e`: lint. main is green on these checks. CoderHelm ran 1 CI fix round and pushed 1 fix; the check still fails. CI is failing: Lint: src/cart/GiftNote.tsx 41:9 error 'formatNote' is defined but never used (no-unused-vars). Received 1342. CoderHelm ran 1 CI fix round and pushed 1 fix; the check still fails.";

export const REVIEW_ERROR =
  "CoderHelm's review still asks for changes after 3 fix rounds: the note is saved without a length check, so a very long note breaks the packing slip. The last round changed no code.";

export const ENDINGS: Record<string, { run: Run; others?: Run[] }> = {
  "failed-planning": { run: FAILED_PLANNING, others: [] },
  "failed-planning-sparse": { run: run({ status: "failed", error: "The repository's default branch couldn't be read.", created_at: at(6), pass_history: [{ pass: "plan", started_at: at(5) }], updated_at: at(4) }) },
  "failed-ci": {
    run: run({
      ...PR, status: "failed", current_pass: "implement", title: "Add a gift note to the cart", error: CI_ERROR, checks: CHECKS_RED, duration_s: 9100, branch: "coderhelm/shop-210",
      files_modified: ["src/cart/GiftNote.tsx", "src/cart/api.ts", "src/cart/GiftNote.test.tsx"],
      pass_history: [...BUILT, { pass: "ci_fix", started_at: at(60) }, { pass: "implement", started_at: at(55) }],
      progress_notes: [...BUILD_NOTES, n(60, "Fixing CI, step 1 of 3: started"), n(50, "Fixing CI, step 2 of 3: started"), n(45, "The CI fix round (fix 1) used its time budget with work left: continuing in step 3 with its own time budget"), n(20, CI_ERROR), n(4, CI_ERROR)],
    }),
  },
  "failed-ci-sparse": { run: run({ ...PR, status: "failed", current_pass: "review", title: "Add a gift note to the cart", error: "CI is failing on `8c1f22e`: lint. main is green on these checks.", pass_history: BUILT.slice(0, 3) }) },
  "failed-review": {
    run: run({
      ...PR, status: "failed", current_pass: "review", title: "Add a gift note to the cart", error: REVIEW_ERROR, duration_s: 9100,
      checks: { sha: "8c1f22e4b7d0", items: [passed("Lint"), passed("Unit tests")], counts: { passed: 2, failed: 0, running: 0, queued: 0, skipped: 0 } },
      pr_review: { verdict: "REQUEST_CHANGES", review_sk: "REVIEW#1", session_id: null, reviewed_sha: "8c1f22e4b7d0", at: at(6) },
      files_modified: ["src/cart/GiftNote.tsx", "src/cart/api.ts"], pass_history: BUILT, progress_notes: BUILD_NOTES,
    }),
  },
  "failed-review-sparse": { run: run({ ...PR, status: "failed", current_pass: "review", title: "Add a gift note to the cart", error: "CoderHelm's review still asks for changes after 1 fix round.", pass_history: BUILT.slice(0, 3) }) },
  "stopped-limit": {
    run: run({
      status: "failed", current_pass: "implement", title: "Add a gift note to the cart", pass_history: BUILT.slice(0, 3), progress_notes: BUILD_NOTES.slice(0, 9), duration_s: 5200,
      error: "The run reached its limit of 4000000 tokens with 3 of 7 planned tasks left. Its work so far is on branch coderhelm/shop-210.", branch: "coderhelm/shop-210",
    }),
  },
  "stopped-limit-sparse": { run: run({ status: "failed", current_pass: "implement", title: "Add a gift note to the cart", pass_history: BUILT.slice(0, 3), error: "The run reached its time limit." }) },
  "cancelled": { run: run({ status: "cancelled", title: "Add a gift note to the cart", current_pass: "implement", pass_history: BUILT.slice(0, 3), progress_notes: BUILD_NOTES.slice(0, 11), duration_s: 5200 }) },
  "cancelled-sparse": { run: run({ status: "cancelled", current_pass: null, pass_history: [], models: undefined, plan_where: undefined, tokens_in: 0, tokens_out: 0, cache_read_tokens: 0, cache_write_tokens: 0, duration_s: 0 }) },
  "cancelled-no-change": {
    run: run({
      status: "cancelled", title: "Show the gift note on the packing slip", pass_history: [{ pass: "triage", started_at: at(9) }, { pass: "plan", started_at: at(8) }], created_at: at(10), duration_s: 300,
      no_change: { reason: "The packing slip already prints the gift note. It was added in #296, merged on 1 March.", checks: ["`src/orders/PackingSlip.tsx` prints `order.giftNote` under the address", "The test `prints the gift note` passes on main"], open_pr: null },
      progress_notes: [n(5, "No change needed. The packing slip already prints the gift note. It was added in #296, merged on 1 March.")],
    }),
  },
  "waiting-person": {
    run: run({
      ...PR, status: "needs_input", current_pass: "review", title: "Add a gift note to the cart", pass_history: BUILT, progress_notes: BUILD_NOTES, duration_s: 9100, files_modified: ["src/cart/GiftNote.tsx", "src/cart/api.ts"],
      waiting_on: { action: "Set BASE_URL in the repository's test settings", detail: "The end to end tests can't reach a shop to test against. Once it is set, the run goes on by itself.", url: "https://github.com/fernway/storefront/settings/environments", since: at(50) },
    }),
  },
  "waiting-person-sparse": { run: run({ status: "needs_input", error: "Which carts keep the note when they are merged?", pass_history: [{ pass: "plan", started_at: at(20) }], created_at: at(21) }) },
  "waiting-change": {
    run: run({ status: "awaiting_change", current_pass: "waiting", error: "Waiting for SHOP-204 (fernway/storefront#307) to merge; this run continues by itself after that.", created_at: at(100), pass_history: [{ pass: "triage", started_at: at(100) }, { pass: "plan", started_at: at(99) }], progress_notes: [n(99.5, "Triaged as simple complexity"), n(95, "Plan generated"), n(94, "Waiting for SHOP-204 (fernway/storefront#307) to merge; this run continues by itself after that.")] }),
    others: [run({ run_id: "01RUNOTHER", ticket_id: "SHOP-204", title: "Gift notes: the note form and the confirmation page", status: "awaiting_ci", current_pass: "review", pr_number: 307, pr_url: "https://github.com/fernway/storefront/pull/307" })],
  },
  "waiting-change-sparse": { run: run({ status: "awaiting_change", current_pass: "waiting", error: "Waiting for SHOP-204 to merge; this run continues by itself after that.", created_at: at(20), pass_history: [] }) },
  "running": { run: run({ status: "running", current_pass: "implement", title: "Add a gift note to the cart", created_at: at(180), pass_history: BUILT.slice(0, 3), progress_notes: BUILD_NOTES.slice(0, 11) }) },
  "running-sparse": { run: run({ status: "running", current_pass: "triage", created_at: at(1), pass_history: [], tokens_in: 0, tokens_out: 0, cache_read_tokens: 0, cache_write_tokens: 0, models: undefined, plan_where: undefined }) },
  "done": {
    run: run({
      ...PR, status: "completed", current_pass: "done", title: "Add a gift note to the cart", duration_s: 9100, pass_history: BUILT, progress_notes: BUILD_NOTES, files_modified: ["src/cart/GiftNote.tsx", "src/cart/api.ts", "src/cart/GiftNote.test.tsx"],
      checks: { sha: "8c1f22e4b7d0", items: [passed("Lint"), passed("Unit tests")], counts: { passed: 2, failed: 0, running: 0, queued: 0, skipped: 0 } },
      merge_standing: { code: "needs_person_approval", text: "Checks passed. The repository asks for one approval from a person.", next: "Review it and approve on GitHub.", needs_person: true, link: null },
      waiting_line: "Needs 1 approval from a person (repo rule) on #318. Ready for review: checks passed.",
    }),
  },
  "done-sparse": { run: run({ status: "merged", ...PR, title: "Add a gift note to the cart", current_pass: "done", pass_history: BUILT.slice(0, 3) }) },
  "no-change": {
    run: run({
      status: "no_change", current_pass: "done", title: "Show the gift note on the packing slip", created_at: at(20), duration_s: 400, pass_history: [{ pass: "triage", started_at: at(19) }, { pass: "plan", started_at: at(18) }],
      no_change: { reason: "The packing slip already prints the gift note. It was added in #296, merged on 1 March.", checks: ["`src/orders/PackingSlip.tsx` prints `order.giftNote` under the address", "The test `prints the gift note` passes on main"], open_pr: null },
    }),
  },
  "no-change-sparse": { run: run({ status: "no_change", current_pass: "done", title: "Show the gift note on the packing slip", created_at: at(20), pass_history: [], no_change: null }) },
};
