import type { Page } from "@playwright/test";
import { iso, me, mockLocal, runDetail, runLocal, type LocalDb } from "./local-runs-mock";

// A CI fix round on Dana's MacBook, invented: the repro brief CoderHelm
// built from the failing job, what the machine recorded, and CI's answer.

const sha = (s: string) => s.padEnd(64, "0").slice(0, 64);

const run = (exit: number, passed: number, failed: number, tail: string, ms = 6200) => ({ exit, passed, failed, skipped: 0, ms, tail, tail_sha256: sha("t") });

const MAC = { os: "macos-15", arch: "arm64", tz: "America/New_York", locale: "en_US.UTF-8", tools: { node: "22.11.0", pnpm: "9.12.3" }, services: [] };

export const REPRO = {
  check: "test (node 22)",
  job: "test",
  workflow: ".github/workflows/ci.yml",
  head_sha: "9c1e2f4",
  matrix: { node: "22" },
  runs_on: ["ubuntu-latest"],
  services: [],
  failing_step: { name: "Run unit tests", run: "pnpm test", shell: "bash -e {0}", working_directory: ".", env_names: ["CI", "DATABASE_URL"] },
  failing_tests: ["web/src/cart/SaveForLater.test.tsx > restores the gift note"],
  narrow: [{ test: "web/src/cart/SaveForLater.test.tsx > restores the gift note", argv: ["pnpm", "vitest", "run", "web/src/cart/SaveForLater.test.tsx"] }],
  tool_versions: { node: "from .nvmrc: 22.11.0", pnpm: "packageManager: pnpm@9.12.3" },
  needs: { secrets: ["VERCEL_TOKEN"], oidc: false, github_token: false },
  reproducible: "partly",
  skipped: [{ step: "Deploy preview", why: "needs_secret", names: ["VERCEL_TOKEN"] }],
  ci_env: { os: "ubuntu-24.04", arch: "x64", tz: "UTC", locale: "", tools: { node: "22.12.0" }, services: [] },
};

export const DEPLOY = {
  check: "preview-deploy",
  job: "preview-deploy",
  runs_on: ["ubuntu-latest"],
  services: [],
  failing_step: { name: "Deploy", run: "pnpm vercel deploy", shell: "bash -e {0}", working_directory: ".", env_names: [] },
  failing_tests: [],
  needs: { secrets: ["VERCEL_TOKEN"], oidc: true, github_token: false },
  reproducible: "no",
  skipped: [{ step: "Deploy", why: "needs_secret", names: ["VERCEL_TOKEN"] }, { step: "Run aws-actions/configure-aws-credentials@v4", why: "needs_oidc" }],
  cannot: "it needs secrets.VERCEL_TOKEN",
  instead: "pnpm build",
};

const TAIL_BEFORE = [
  " FAIL  web/src/cart/SaveForLater.test.tsx > restores the gift note",
  "   AssertionError: expected undefined to be 'Happy birthday'",
  "    at web/src/cart/SaveForLater.test.tsx:48:31",
  " Tests  1 failed | 23 passed (24)",
].join("\n");

export const PROOF = {
  round: 2,
  commit: "4be19c2",
  items: [{
    item: {
      kind: "ci_repro", id: "ev_ci_repro", produced_by: "runner", trust: "recorded_by_runner",
      check: "test (node 22)", step: "Run unit tests", command: "pnpm vitest run web/src/cart/SaveForLater.test.tsx",
      before: run(1, 23, 1, TAIL_BEFORE),
      after: run(0, 24, 0, " Tests  24 passed (24)", 5900),
      full_step: run(0, 1214, 0, " Tests  1214 passed (1214)", 48_000),
      env: MAC,
      skipped: [{ step: "Deploy preview", why: "needs_secret", names: ["VERCEL_TOKEN"] }],
      verdict: "reproduced_then_passed",
      diff_hash: sha("a"),
    },
    trust: "recorded_by_runner", received_at: iso(3), content_sha256: sha("c"),
  }],
};

const PR = { status: "running", pr_number: 1287, pr_url: "https://github.com/acme/web/pull/1287" };
const ev = (seq: number, minsAgo: number, kind: string, rest: Record<string, unknown> = {}) => ({ seq, at: iso(minsAgo), kind, ...rest });

export const EVIDENCE_STATES: Record<string, { local: Record<string, unknown>; run?: Record<string, unknown> }> = {
  "v2-r01-ci-repro": {
    local: runLocal({
      state: "running", round: 2,
      progress: [ev(1, 12, "started", { claude_version: "2.4.0", model: "claude", only_coderhelm_mcp: true }), ev(2, 10, "tests", { passed: 23, failed: 1, skipped: 0, framework: "", ok: false }), ev(3, 1, "editing", { paths: ["web/src/cart/restore.ts"], count: 1 }), ev(4, 0, "usage", { input_tokens: 4_000, output_tokens: 2_000, turns: 6, minutes: 3 })],
      rounds: [{ round: 2, kind: "ci_fix", executor: "local", route_reason: "assignee_runner", state: "working", started_at: iso(13) }],
      repro: REPRO,
    }),
    run: PR,
  },
  "v2-r02-repro-proof": {
    local: runLocal({
      state: "pushed", round: 2, trust: "checked_on_machine_only",
      progress: [ev(1, 20, "started", { claude_version: "2.4.0", model: "claude", only_coderhelm_mcp: true })],
      rounds: [{ round: 2, kind: "ci_fix", executor: "local", route_reason: "assignee_runner", state: "done", started_at: iso(20) }],
      evidence: [PROOF],
    }),
    run: PR,
  },
  "v2-r04-cannot-reproduce": {
    local: runLocal({
      state: "running", round: 3,
      progress: [ev(1, 4, "started", { claude_version: "2.4.0", model: "claude", only_coderhelm_mcp: true })],
      rounds: [{ round: 3, kind: "ci_fix", executor: "local", route_reason: "assignee_runner", state: "working", started_at: iso(4) }],
      repro: DEPLOY,
    }),
    run: PR,
  },
  "v2-r05-differs": {
    local: runLocal({
      state: "pushed", round: 2,
      progress: [ev(1, 30, "started", { claude_version: "2.4.0", model: "claude", only_coderhelm_mcp: true })],
      rounds: [{ round: 2, kind: "ci_fix", executor: "local", route_reason: "assignee_runner", state: "done", started_at: iso(30) }],
      evidence: [PROOF],
      differs: {
        round: 2, check: "test (node 22)", test: "restores the gift note",
        local: MAC,
        ci: { os: "ubuntu-24.04", arch: "x64", tz: "UTC", locale: "", tools: { node: "22.12.0", pnpm: "9.12.3" }, services: [] },
        local_passed: 3, local_runs: 3, ci_failed: 1, ci_runs: 1,
        likeliest: "the time zone: the test builds a date at midnight", likeliest_row: "tz",
      },
    }),
    run: PR,
  },
};

/** Opens one of the evidence states by its mockup's name. */
export async function openEvidenceState(page: Page, name: string): Promise<LocalDb> {
  const s = EVIDENCE_STATES[name];
  const db = await mockLocal(page, { local: s.local, run: runDetail(s.run ?? {}), me: me() });
  await page.goto("/runs/detail?id=run_412");
  return db;
}
