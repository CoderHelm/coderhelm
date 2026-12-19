import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { VOYAGE_ID, mockVoyage, type VoyageDb } from "./voyages-page-data";
import { bothThemes } from "./theme-shots";

bothThemes();

// Giving voyage items to people. Priya runs the voyage: she gives items to a
// teammate from the People tab and the item panel, choosing how they get
// done, and sees who still owes a yes and who declined. Dana answers: Accept,
// or Decline with a reason, in a side panel. Nothing someone else gave runs on
// a laptop before its owner says yes. Invented team acme; see
// voyages-page-data.ts.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const DESKTOP = { width: 1440, height: 900 };
const PEOPLE = `/voyages/detail?id=${VOYAGE_ID}&tab=people`;
const posted = (db: VoyageDb, path: string) => db.calls.filter((c) => c.method !== "GET" && c.path === `/api/voyages/${VOYAGE_ID}${path}`);

async function open(page: Page, state: string, url = PEOPLE): Promise<VoyageDb> {
  await page.setViewportSize(DESKTOP);
  const db = await mockVoyage(page, state);
  await page.goto(url);
  return db;
}

async function axe(page: Page, include = "main") {
  const r = await new AxeBuilder({ page }).include(include).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/${name}.png`, fullPage: true });
};

test.describe("a project manager gives items to people", () => {
  test("the People tab says who owes a yes, who declined and what has nobody", async ({ page }) => {
    await open(page, "assigning");
    await expect(page.getByTestId("people-tab")).toBeVisible();
    await expect(page.getByTestId("people-waiting")).toContainText("Dana Ortiz hasn't answered yet");
    await expect(page.getByTestId("people-declined")).toContainText("Sam Lee declined 3.5");
    await expect(page.getByTestId("people-declined")).toContainText("Not my area");
    const dana = page.locator('[data-testid="people-row"][data-person="u_dana"]');
    await expect(dana).toContainText("2 waiting for a yes");
    await expect(page.locator('[data-testid="people-row"][data-person="nobody"]')).toContainText("Nobody");
    await expect(page.locator("main")).not.toContainText("$");
    await shot(page, "voyage-people");
    await axe(page);
  });

  test("give the items nobody has to a teammate, on their machine: a request, not a start", async ({ page }) => {
    const db = await open(page, "assigning");
    await page.getByTestId("people-assign-nobody").click();
    const panel = page.getByTestId("assign-panel");
    await expect(panel).toBeVisible();
    // Leo hasn't linked GitHub: his machine isn't offered, with why.
    await panel.locator('[data-testid="assign-person"][data-person="u_leo"]').click();
    await expect(panel.getByTestId("how-machine").locator("input")).toBeDisabled();
    await expect(panel.getByTestId("how-machine")).toContainText("Leo hasn’t linked GitHub yet");
    // Ana: her machine, which runs only after she accepts.
    await panel.locator('[data-testid="assign-person"][data-person="u_ana"]').click();
    await panel.getByTestId("how-machine").click();
    await expect(panel.getByTestId("how-machine")).toContainText("Runs only after Ana accepts");
    await expect(panel.getByTestId("assign-load")).toContainText("Ana would answer for 2 open items; the team’s middle is 1.");
    await shot(page, "voyage-give");
    await panel.getByTestId("assign-submit").click();
    await expect(panel).toHaveCount(0);
    const call = posted(db, "/breakdown").at(-1)?.body as { ops: { op: string; items: string[]; to: string; how: string }[] };
    expect(call.ops[0]).toEqual({ op: "assign", items: ["t521", "t522"], to: "u_ana", how: "machine" });
    await expect(page.locator('[data-testid="people-row"][data-person="u_ana"]')).toContainText("2 waiting for a yes");
  });

  test("a declined item goes to someone else from its card", async ({ page }) => {
    const db = await open(page, "assigning");
    await page.getByTestId("people-declined").getByRole("button", { name: "Give it to someone else" }).click();
    const panel = page.getByTestId("assign-panel");
    await panel.locator('[data-testid="assign-person"][data-person="u_ana"]').click();
    await panel.getByTestId("how-person").click();
    await panel.getByTestId("assign-submit").click();
    const call = posted(db, "/breakdown").at(-1)?.body as { ops: { to: string; how: string; items: string[] }[] };
    expect(call.ops[0]).toMatchObject({ items: ["t523"], to: "u_ana", how: "person" });
    await expect(page.getByTestId("people-declined")).toHaveCount(0);
  });
});

test.describe("the assignee answers", () => {
  test("Dana sees her items wait for her yes, accepts one and declines one with a reason", async ({ page }) => {
    const db = await open(page, "assigned_to_me");
    await expect(page.getByTestId("people-mine")).toContainText("2 items wait for your yes");
    await page.getByTestId("people-answer").click();
    const panel = page.getByTestId("answer-panel");
    await expect(panel).toBeVisible();
    await expect(panel).toContainText("Answer Priya");
    const rows = panel.getByTestId("answer-item");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("CoderHelm on your machine, with your Claude plan");
    await rows.nth(1).getByTestId("answer-no").click();
    // A no needs a reason before it can be sent.
    await expect(panel.getByTestId("answer-submit")).toBeDisabled();
    await rows.nth(1).getByRole("button", { name: "Too much on now" }).click();
    await expect(panel.getByTestId("answer-submit")).toHaveText("Send: 1 accepted, 1 declined");
    await shot(page, "voyage-answer");
    await panel.getByTestId("answer-submit").click();
    await expect(panel).toHaveCount(0);
    const call = posted(db, "/assignment").at(-1)?.body as { answers: { item: string; yes: boolean; reason: string }[]; always: boolean };
    expect(call.answers).toEqual([
      { item: "t517", yes: true, reason: "" },
      { item: "t518", yes: false, reason: "Too much on now" },
    ]);
    expect(call.always).toBe(false);
    await expect(page.getByTestId("people-mine")).toHaveCount(0);
  });

  test("the item panel says what accepting means and opens the answer", async ({ page }) => {
    await open(page, "assigned_to_me", `/voyages/detail?id=${VOYAGE_ID}&item=t517`);
    const who = page.getByTestId("who-has-it");
    await expect(who).toContainText("Dana Ortiz");
    await expect(who).toContainText("waits for a yes");
    await expect(page.getByTestId("who-line")).toHaveText("Priya Shah gave it to you. It runs on your machine, with your Claude plan, only after you accept; your machine settings still decide.");
    await page.getByTestId("answer-open").click();
    await expect(page.getByTestId("answer-panel")).toBeVisible();
    await shot(page, "voyage-item-given");
  });
});
