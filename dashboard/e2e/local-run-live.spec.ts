import { test, expect, type Page } from "@playwright/test";
import { RUN_STATES, iso, machine, me, mockLocal, progress, runDetail, runLocal } from "./local-runs-mock";
import { skipLanding } from "./needs-data";

// A run page left open while its machine finishes: what appears must work
// at once, without loading the page again.

const URL = "https://github.com/acme/web/pull/1287";
const withPr = { pr_number: 1287, pr_url: URL };
const pushed = () => runLocal({ state: "pushed", progress: progress(5, null, 0), trust: "verified_on_coderhelm" });

/** What a click would reach something else on, or nothing at all. */
const covered = (page: Page) =>
  page.evaluate(() => {
    const out: string[] = [];
    if (getComputedStyle(document.body).pointerEvents === "none") out.push("the whole page");
    for (const el of document.querySelectorAll<HTMLElement>("main a, main button:not(:disabled)")) {
      el.scrollIntoView({ block: "center" });
      const r = el.getClientRects()[0];
      if (!r || !r.width || !r.height || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!at || !(el.contains(at) || at.contains(el))) out.push(`${el.textContent?.trim()} is under ${at?.outerHTML.slice(0, 160)}`);
    }
    return out;
  });

test("a pull request that opens while the page is open can be opened from it", async ({ page }) => {
  await skipLanding(page);
  const db = await mockLocal(page);
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await covered(page)).toEqual([]);

  // The machine handed its work over; CoderHelm checks it, and there is no pull request yet.
  db.local = pushed();
  await expect(page.getByRole("region", { name: "Where the run is" })).toContainText("Checking the work on CoderHelm");
  await expect(page.getByRole("main")).not.toContainText("PR open");
  await expect(page.locator('[data-action="open_pr"], [data-action="see_review"]')).toHaveCount(0);

  db.run = runDetail({ status: "awaiting_ci", current_pass: "awaiting_ci", ...withPr });
  const open = page.locator('a[data-action="open_pr"]');
  await expect(open).toHaveAttribute("href", URL);
  expect(await covered(page)).toEqual([]);

  db.run = runDetail({ status: "completed", ...withPr });
  await expect(open).toHaveAttribute("href", URL, { timeout: 25_000 });
  expect(await covered(page)).toEqual([]);
});

test("an older answer that comes late never takes the pull request away", async ({ page }) => {
  await skipLanding(page);
  const db = await mockLocal(page, { local: pushed(), run: runDetail() });
  let held: (() => void) | null = null;
  let hold = false;
  await page.route((url) => url.pathname === "/api/runs/run_412/local", async (route) => {
    if (hold) {
      hold = false;
      const old = JSON.stringify({ local: runLocal() });
      await new Promise<void>((r) => { held = r; });
      return route.fulfill({ status: 200, contentType: "application/json", body: old });
    }
    return route.fallback();
  });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByText("Checking the work on CoderHelm")).toBeVisible();
  hold = true;
  await expect.poll(() => held !== null, { timeout: 20_000 }).toBe(true);
  db.run = runDetail({ status: "completed", ...withPr });
  const open = page.locator('a[data-action="open_pr"]');
  await expect(open).toHaveAttribute("href", URL);
  held!();
  await page.waitForTimeout(500);
  await expect(open).toHaveAttribute("href", URL);
});

test("a run that stops to ask before its pull request shows the question", async ({ page }) => {
  await skipLanding(page);
  const { questions } = RUN_STATES["r07-needs-answer"].run as { questions: { question: string }[] };
  await mockLocal(page, { local: pushed(), run: runDetail({ status: "needs_input", questions }) });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("run-questions")).toContainText(questions[0].question);
  await expect(page.getByRole("main")).not.toContainText("PR open");
});

test("going back to a run opens on what its machine was doing", async ({ page }) => {
  await skipLanding(page);
  const db = await mockLocal(page, { local: runLocal({ state: "stopped_reporting", progress: progress(1, 2, 6), fallback_at: iso(-4) }) });
  db.me = me({ machines: [machine({ state: "offline", last_seen: iso(22), running: [] })] });
  let slow = false;
  let letGo = () => {};
  const gate = new Promise<void>((r) => { letGo = r; });
  await page.route((url) => url.pathname === "/api/local-runs/me", async (route) => {
    if (slow) await gate;
    return route.fallback();
  });
  await page.goto("/runs/detail?id=run_412");
  const box = page.getByTestId("local-outcome");
  await expect(box).toHaveAttribute("data-state", "asleep");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Runs", exact: true }).first().click();
  await expect(box).toHaveCount(0);
  slow = true;
  await page.goBack();
  await expect(box).toHaveAttribute("data-state", "asleep");
  await page.waitForTimeout(700);
  await expect(box).toHaveAttribute("data-state", "asleep");
  letGo();
  await expect(box).toHaveAttribute("data-state", "asleep");
});
