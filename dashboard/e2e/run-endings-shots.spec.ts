import { expect, test } from "@playwright/test";
import path from "node:path";
import { ENDINGS } from "./run-endings-data";
import { mockRun } from "./run-endings-mock";
import { iso, me, mockLocal, runDetail, runLocal } from "./local-runs-mock";
import { bothThemes } from "./theme-shots";

// Pictures of the run page at every ending, sparse and heavy, at 1440 and on
// a phone, dark and light. Taken only with RUN_SHOTS_DIR set.
const DIR = process.env.RUN_SHOTS_DIR;
bothThemes();

for (const [name, e] of Object.entries(ENDINGS)) {
  for (const [size, viewport] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
    test(`shot: ${name} at ${size}`, async ({ page }) => {
      test.skip(!DIR, "RUN_SHOTS_DIR not set");
      await page.setViewportSize(viewport);
      await mockRun(page, e.run, e.others);
      await page.goto("/runs/detail?id=01RUNENDING");
      await expect(page.getByTestId("run-outcome")).toBeVisible();
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(DIR!, `${name}-${size}.png`), fullPage: true });
    });
  }
}

// The same page by who reads it and where the work is.
const CLOUD_USED = { tokens_in: 180_000, tokens_out: 21_000, cache_read_tokens: 1_200_000, cache_write_tokens: 6_000 };
const PLANNING = runDetail({ status: "running", current_pass: "plan", pass_history: [{ pass: "triage", started_at: iso(9), ended_at: iso(8) }], plan_where: { on: "mac", reason: "mac_setting", reason_words: "Plan on this Mac too is on", machine: "Dana's MacBook", folder: "", choice: "", state: "running" } });
const VIEWERS: Record<string, { local: Record<string, unknown>; run?: Record<string, unknown>; tab?: string }> = {
  "viewer-owner": { local: runLocal(), run: runDetail(CLOUD_USED) },
  "viewer-owner-usage": { local: runLocal(), run: runDetail(CLOUD_USED), tab: "details" },
  "viewer-teammate": { local: runLocal({ can_choose_local: false }), run: runDetail(CLOUD_USED) },
  "viewer-cloud": {
    local: runLocal({ executor: "cloud", route_reason: "override_cloud", state: null, progress: [], placement: { stage: "after_plan", executor: "cloud", why: "chose_cloud", chosen_by_viewer: true, mine: true, person_name: "Dana Ortiz", machine_os: "macos", machine_name: "Dana's MacBook", can_local: true, can_cloud: false, can_move: true, kind: "tickets" } }),
    run: runDetail({ ...CLOUD_USED, current_pass: "plan" }),
  },
  "strip-planning-on-mac": { local: runLocal({ round: 0, progress: [], rounds: [{ round: 0, kind: "plan", executor: "local", route_reason: "assignee_runner", state: "working", started_at: iso(7) }] }), run: PLANNING },
  "strip-planning-no-round-yet": { local: runLocal({ round: 0, progress: [], rounds: [] }), run: PLANNING },
};
for (const [name, v] of Object.entries(VIEWERS)) {
  for (const [size, viewport] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
    test(`shot: ${name} at ${size}`, async ({ page }) => {
      test.skip(!DIR, "RUN_SHOTS_DIR not set");
      await page.setViewportSize(viewport);
      await mockLocal(page, { local: v.local, run: v.run, me: me() });
      if (name.startsWith("strip")) await page.route((u) => /\/openspec$/.test(u.pathname), (r) => r.fulfill({ status: 404, body: "{}" }));
      await page.goto(`/runs/detail?id=run_412&tab=${v.tab ?? "overview"}`);
      await expect(page.getByTestId("run-header").or(page.locator("h1")).first()).toBeVisible();
      await page.waitForTimeout(900);
      await page.screenshot({ path: path.join(DIR!, `${name}-${size}.png`), fullPage: true });
    });
  }
}
