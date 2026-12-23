import { expect, test, type Page } from "@playwright/test";
import { ENDINGS } from "./run-endings-data";
import { mockRun } from "./run-endings-mock";
import { iso, me, mockLocal, runDetail, runLocal } from "./local-runs-mock";

// The run page at every ending, sparse and heavy: one layout, one plain
// answer on top with one main button, no repeated or internal notes in the
// story, and nothing wider than the screen. Then the same page by who reads
// it. Invented data only. Pictures: run-endings-shots.spec.ts.

async function open(page: Page, name: string) {
  const e = ENDINGS[name];
  await mockRun(page, e.run, e.others);
  await page.goto("/runs/detail?id=01RUNENDING");
  const card = page.getByTestId("run-outcome");
  await expect(card).toBeVisible();
  return card;
}

for (const name of Object.keys(ENDINGS)) {
  for (const width of [1440, 390]) {
    test(`${name} at ${width}: one main button at most, and nothing runs off the screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const card = await open(page, name);
      expect(await card.locator(".bg-inverse:visible").count()).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await expect(page.getByText(/couldn't ship this run/)).toHaveCount(0);
    });
  }
}

test("a run whose plan waits on another change names it, with its pull request; the raw text is folded", async ({ page }) => {
  const card = await open(page, "failed-planning");
  await expect(card.getByRole("heading")).toHaveText("This ticket needs pull request #307 first");
  await expect(page.getByTestId("waits-for-row")).toContainText("Pull request #307");
  await expect(page.getByTestId("ending-open-change")).toHaveAttribute("href", "https://github.com/fernway/storefront/pull/307");
  // An old record says the run goes on by itself: it doesn't.
  await expect(card).not.toContainText("goes on by itself");
  await expect(card.getByText("couldn't write a usable plan")).toBeHidden();
  // The story: each note once, CoderHelm's own notes apart.
  const story = page.getByTestId("run-tab-overview");
  await expect(story.getByText("Continued with this run's own plan").locator("visible=true")).toHaveCount(0);
  await expect(story.getByText("Planned the change")).toHaveCount(0);
});

test("a failed check is named, with what it printed", async ({ page }) => {
  const card = await open(page, "failed-ci");
  await expect(card.getByRole("heading")).toContainText("Lint");
  await expect(page.getByTestId("run-failure-reason")).toContainText("is defined but never used");
});

test("waiting for another ticket shows the ticket, its pull request and where that work is", async ({ page }) => {
  const card = await open(page, "waiting-change");
  await expect(card.getByRole("heading")).toHaveText("Waiting for SHOP-204 to merge");
  const row = page.getByTestId("waits-for-row");
  await expect(row).toContainText("Gift notes: the note form and the confirmation page");
  await expect(row.getByRole("link", { name: /Pull request #307/ })).toBeVisible();
  await expect(row).toContainText("Waiting for checks");
  await expect(card).toContainText("This run goes on by itself once it merges.");
});

test("no change needed links the pull request that did it, and the ticket to close", async ({ page }) => {
  const card = await open(page, "no-change");
  await expect(card.getByRole("heading")).toHaveText("No change needed: pull request #296 already did it");
  await expect(page.getByTestId("no-change-did")).toHaveAttribute("href", "https://github.com/fernway/storefront/pull/296");
  await expect(page.getByTestId("no-change")).toContainText("already prints the gift note");
});

test("cancelled just as the plan finished still shows what it found", async ({ page }) => {
  const card = await open(page, "cancelled-no-change");
  await expect(card.getByRole("heading")).toContainText("No change needed");
  await expect(page.getByTestId("no-change-cancelled")).toBeVisible();
  await expect(page.getByTestId("no-change-did")).toBeVisible();
});

const PLANNING = { current_pass: "plan", plan_where: { on: "mac", reason: "mac_setting", reason_words: "Plan on this Mac too is on", machine: "Dana's MacBook", folder: "", choice: "", state: "running" } };
const USED = { tokens_in: 180_000, tokens_out: 21_000, cache_read_tokens: 1_200_000, cache_write_tokens: 6_000 };

test("your own run: your Mac, no login names, two token counts that are never added", async ({ page }) => {
  await mockLocal(page, { local: runLocal(), run: runDetail(USED) });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("local-headline")).toContainText("Running on your Mac");
  await expect(page.getByTestId("local-why")).toHaveText("Claude Code works in its own copy of acme/web, on your Claude plan.");
  await expect(page.getByTestId("stat-usage-local")).toContainText("On your Claude plan");
  await expect(page.getByTestId("stat-usage-cloud")).toHaveText(/CoderHelm cloud\s*1\.4M tokens, 1\.2M cached/);
  await expect(page.getByTestId("run-tab-overview")).not.toContainText(/Dana's Claude|Running on Dana|dana-ortiz/);
});

test("a teammate's view: whose machine, and nothing that acts on it as theirs", async ({ page }) => {
  await mockLocal(page, { local: runLocal({ can_choose_local: false }), run: runDetail(USED) });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("local-headline")).toContainText("Running on Dana's MacBook");
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Send to cloud"]);
  await expect(page.getByTestId("stat-usage-local")).toContainText("On Dana's Claude plan");
  await expect(page.getByTestId("run-terminal")).toHaveCount(0);
});

for (const [what, rounds] of [["its round working", [{ round: 0, kind: "plan", executor: "local", route_reason: "assignee_runner", state: "working", started_at: iso(7) }]], ["no round reported yet", []]] as const) {
  test(`planning on the Mac, ${what}: Plan is now on the Mac and Code is next`, async ({ page }) => {
    await mockLocal(page, { local: runLocal({ round: 0, progress: [], rounds: [...rounds] }), run: runDetail(PLANNING), me: me() });
    await page.route((u) => u.pathname.endsWith("/openspec"), (r) => r.fulfill({ status: 404, contentType: "application/json", body: "{}" }));
    await page.goto("/runs/detail?id=run_412&tab=overview");
    await expect(page.getByTestId("local-headline")).toContainText("Planning on your Mac");
    const strip = page.getByTestId("local-stages");
    await expect(strip.locator('[data-stage="plan"]')).toHaveAttribute("data-state", "now");
    await expect(strip.locator('[data-stage="plan"]')).toContainText("Your Mac");
    await expect(strip.locator('[data-stage="code"]')).toHaveAttribute("data-state", "next");
    await expect(page.getByTestId("run-tab-overview")).not.toContainText(/0 tasks|of 0\b/);
  });
}
