import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { mockCourse, type Sent } from "./navigator-data";
import { hideDevOverlay, skipLanding } from "./needs-data";
import { mockPlanned, NOW, type PlanOpts } from "./navigator-planned-data";

// Navigator after a sprint was planned in Claude (CoderHelm's sprint_* MCP
// tools): the banner "Planned in Claude by Dana Ortiz, 10:42" with what the
// plan did, the sprint moves that wait for a person, Send sprint changes to
// Jira, the changes one by one, Undo all and Dismiss. The API is mocked with
// invented data (team Acme, ACME tickets, Dana Ortiz, Priya Nair, Sam Lee).
// With E2E_SHOTS_DIR set, each state is saved at 1440 wide.

const SHOTS = process.env.E2E_SHOTS_DIR;
const DESKTOP = { width: 1440, height: 900 };
async function open(page: Page, o: PlanOpts = {}) {
  const sent: Sent[] = [];
  await mockCourse(page, "scrum", sent, {});
  await mockPlanned(page, sent, o);
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript(() => localStorage.setItem("coderhelm:navigator-view", "everyone"));
  await hideDevOverlay(page);
  await skipLanding(page);
  await page.setViewportSize(DESKTOP);
  await page.goto("/navigator");
  await expect(page.getByTestId("navigator-card").first()).toBeVisible();
  return sent;
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false });
}

const banner = (page: Page) => page.getByTestId("navigator-planned");

test.describe.configure({ mode: "parallel" });

test("a plan saved in Claude shows who planned it, what it did and what waits for Jira", async ({ page }) => {
  await open(page);
  const b = banner(page);
  await expect(page.getByTestId("navigator-planned-title")).toHaveText(/^Planned in Claude by Dana Ortiz, \d{2}:\d{2}$/);
  await expect(page.getByTestId("navigator-planned-summary")).toHaveText("Assigned 2 tickets in Jira, ordered 1 ticket, and gave ACME-250 and ACME-244 to CoderHelm.");
  await expect(page.getByTestId("navigator-planned-pending")).toHaveText("Moving ACME-420 and ACME-377 into Sprint 24 waits for a person to send it to Jira.");
  await expect(b.getByRole("button", { name: "Send sprint changes to Jira" })).toBeVisible();
  await expect(b.getByRole("button", { name: "See the 7 changes" })).toBeVisible();
  await expect(b.getByRole("button", { name: "Undo all" })).toBeVisible();
  // It sits above the forecast.
  const top = (await b.boundingBox())!.y;
  expect(top).toBeLessThan((await page.getByTestId("navigator-forecast").boundingBox())!.y);
  await shot(page, "navigator-planned");
  // A ticket the plan changed says so on hover.
  const card = page.locator('[data-testid=navigator-card][data-key="ACME-250"]').first();
  await expect(card.getByTestId("navigator-changed-in")).toBeHidden();
  await card.hover();
  await expect(card.getByTestId("navigator-changed-in")).toHaveText("Changed in Claude by Dana Ortiz");
  await shot(page, "navigator-planned-hover");
  const r = await new AxeBuilder({ page }).include("[data-testid=navigator-planned]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
});

test("the changes one by one say where each saved and what waits", async ({ page }) => {
  await open(page);
  await banner(page).getByRole("button", { name: "See the 7 changes" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Planned in Claude by Dana Ortiz");
  const rows = dialog.getByTestId("navigator-plan-change");
  await expect(rows).toHaveCount(7);
  await expect(rows.nth(0)).toContainText("Assign ACME-420 to Priya Nair");
  await expect(rows.nth(0)).toContainText("Saved in Jira");
  await expect(rows.nth(2)).toContainText("Joins Sprint 24 when sent to Jira");
  await expect(rows.nth(2)).toContainText("Planned: a person sends it to Jira from Navigator");
  await expect(rows.nth(4)).toContainText("Saved in CoderHelm");
  // Where a change saved is said once.
  await expect(rows.nth(0).getByText("Jira", { exact: true })).toHaveCount(0);
  await shot(page, "navigator-planned-changes");
});

test("Send sprint changes to Jira sends the planned moves, and the banner says they went", async ({ page }) => {
  const sent = await open(page);
  await banner(page).getByRole("button", { name: "Send sprint changes to Jira" }).click();
  await expect(page.getByTestId("navigator-planned-sent")).toHaveText(/^Sprint changes sent to Jira by Dana Ortiz, \d{2}:\d{2}\.$/);
  await expect(page.getByTestId("navigator-planned-pending")).toBeHidden();
  await expect(banner(page).getByRole("button", { name: "Send sprint changes to Jira" })).toBeHidden();
  expect(sent.filter((s) => s.path === "/api/navigator/change-sets/01jf7planacme/send")).toHaveLength(1);
  await shot(page, "navigator-planned-sent");
});

test("a move Jira refuses stays planned, with Jira's reason and the way to do it by hand", async ({ page }) => {
  await open(page, { sendFails: true });
  await banner(page).getByRole("button", { name: "Send sprint changes to Jira" }).click();
  await expect(page.getByTestId("navigator-planned-problems")).toContainText("ACME-377: Jira didn't take the sprint change");
  await expect(page.getByTestId("navigator-planned-problems")).toContainText("https://acme.atlassian.net/browse/ACME-377");
  await expect(page.getByTestId("navigator-planned-pending")).toHaveText("Moving ACME-377 into Sprint 24 waits for a person to send it to Jira.");
  // Sending again is offered.
  await expect(banner(page).getByRole("button", { name: "Send sprint changes to Jira" })).toBeVisible();
  await shot(page, "navigator-planned-send-failed");
});

test("Undo all asks first, then says what couldn't be put back", async ({ page }) => {
  const sent = await open(page);
  await banner(page).getByRole("button", { name: "Undo all" }).click();
  const ask = page.getByRole("alertdialog");
  await expect(ask).toContainText("Undo all 7 changes?");
  await ask.getByRole("button", { name: "Keep the plan" }).click();
  expect(sent.filter((s) => s.path.endsWith("/undo"))).toHaveLength(0);
  await banner(page).getByRole("button", { name: "Undo all" }).click();
  await page.getByTestId("navigator-planned-undo-yes").click();
  await expect(page.getByTestId("navigator-planned-title")).toHaveText(/^Undone by Dana Ortiz, \d{2}:\d{2}$/);
  await expect(page.getByTestId("navigator-planned-problems")).toContainText("ACME-250: CoderHelm has already started ACME-250.");
  await expect(banner(page).getByRole("button", { name: "Undo all" })).toBeHidden();
  expect(sent.filter((s) => s.path === "/api/navigator/change-sets/01jf7planacme/undo")).toHaveLength(1);
  await shot(page, "navigator-planned-undone");
});

test("Dismiss takes the banner away", async ({ page }) => {
  const sent = await open(page);
  await banner(page).getByRole("button", { name: "Dismiss" }).click();
  await expect(banner(page)).toBeHidden();
  expect(sent.filter((s) => s.path.endsWith("/dismiss"))).toHaveLength(1);
});

test("with no plan, or a server from before planning, there is no banner", async ({ page }) => {
  await open(page, { latest: null });
  await expect(banner(page)).toBeHidden();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const p2 = await page.context().newPage();
  await open(p2, { latest: "old" });
  await expect(banner(p2)).toBeHidden();
  await expect(p2.getByTestId("navigator-forecast")).toBeVisible();
});
