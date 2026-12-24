import { expect, test } from "@playwright/test";
import path from "node:path";
import { iso, me, mockLocal, RUN_STATES, runDetail, runLocal } from "./local-runs-mock";
import { bothThemes } from "./theme-shots";

// Pictures of the run page's strip (what happens now, where, and what comes
// after) in each kind of moment, at 1440, 900 and on a phone, dark and light.
// Taken only with STRIP_SHOTS_DIR set.
const DIR = process.env.STRIP_SHOTS_DIR;
bothThemes();

const PLANNING = runDetail({ status: "running", current_pass: "plan", pass_history: [{ pass: "triage", started_at: iso(9), ended_at: iso(8) }] });
const state = (name: string) => RUN_STATES[name];
const CASES: Record<string, { local: Record<string, unknown>; run?: Record<string, unknown>; me?: Record<string, unknown> }> = {
  "planning-on-mac": { local: runLocal({ round: 0, progress: [], rounds: [{ round: 0, kind: "plan", executor: "local", route_reason: "assignee_runner", state: "working", started_at: iso(3) }] }), run: PLANNING },
  coding: state("r05-running"),
  "checked-on-mac": { local: runLocal({ state: "checking", trust: "checked_in_fresh_copy" }) },
  "moved-to-cloud": state("r09-moved-to-cloud"),
  "waiting-for-mac": state("r03-offline-at-assign"),
  "needs-answer": state("r07-needs-answer"),
  failed: state("r21-recheck-failed"),
  cancelled: { ...state("r12-blocked-command"), run: { status: "cancelled" } },
  done: state("r25-finished"),
};
for (const [name, c] of Object.entries(CASES)) {
  for (const [size, viewport] of [["1440", { width: 1440, height: 900 }], ["900", { width: 900, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
    test(`strip: ${name} at ${size}`, async ({ page }) => {
      test.skip(!DIR, "STRIP_SHOTS_DIR not set");
      await page.setViewportSize(viewport);
      await mockLocal(page, { local: c.local, run: runDetail(c.run ?? {}), me: me(c.me ?? {}) });
      await page.route((u) => /\/openspec$/.test(u.pathname), (r) => r.fulfill({ status: 404, body: "{}" }));
      await page.goto("/runs/detail?id=run_412&tab=overview");
      const strip = page.getByTestId("local-stages");
      await expect(strip).toBeVisible();
      await strip.evaluate((e) => e.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(500);
      await strip.screenshot({ path: path.join(DIR!, `${name}-${size}.png`) });
      await page.evaluate(() => window.scrollTo(0, 0));
      if (size !== "900") await page.screenshot({ path: path.join(DIR!, `page-${name}-${size}.png`) });
    });
  }
}
