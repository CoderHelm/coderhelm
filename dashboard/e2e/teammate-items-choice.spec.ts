import { expect, test, type Page } from "@playwright/test";
import { me, mockLocal } from "./local-runs-mock";
import { pickOption } from "./select";
import { VOYAGE_ID, mockVoyage } from "./voyages-page-data";

// The choice for items teammates give you, where it matters: beside Accept
// when you answer, and at the top of Your machine with the other choices that
// decide what runs there. It is on unless the person turns it off; a saved
// off is kept. Invented data only.

const settingsOf = (over: Record<string, unknown> = {}) => ({ ...(me().settings as Record<string, unknown>), ...over });

test.describe("Your machine", () => {
  test("the top card shows what runs here, and items teammates give you read as accepted until changed", async ({ page }) => {
    const db = await mockLocal(page, { me: me() });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/machine");
    const card = page.getByTestId("run-choices");
    await expect(card).toBeVisible();
    // Every choice is in view without scrolling.
    for (const id of ["choice-tickets", "choice-teammates", "choice-slots", "choice-awake"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box && box.y + box.height).toBeLessThanOrEqual(900);
    }
    const teammates = page.getByTestId("choice-teammates");
    await expect(teammates.getByRole("combobox")).toContainText("Accepted automatically");
    await expect(page.getByTestId("choice-teammates-help")).toContainText("accepted without asking");
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/machine-run-choices.png` });
    await pickOption(teammates.getByRole("combobox"), "Ask me each time");
    await expect.poll(() => (db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").at(-1)?.body as { accept_voyage_items?: boolean })?.accept_voyage_items).toBe(false);
    await expect(teammates.getByRole("combobox")).toContainText("Ask me each time");
    await expect(page.getByTestId("choice-teammates-help")).toHaveText("Items others give you run in CoderHelm's cloud until you accept; then they can run on your machine.");
  });

  test("a saved ask each time is kept", async ({ page }) => {
    await mockLocal(page, { me: me({ settings: settingsOf({ accept_voyage_items: false }) }) });
    await page.goto("/machine");
    await expect(page.getByTestId("choice-teammates").getByRole("combobox")).toContainText("Ask me each time");
  });

  test("a standing yes already on reads as accepted automatically", async ({ page }) => {
    await mockLocal(page, { me: me({ settings: settingsOf({ accept_voyage_items: true }) }) });
    await page.goto("/machine");
    await expect(page.getByTestId("choice-teammates").getByRole("combobox")).toContainText("Accepted automatically");
  });

  test("the full settings say what off means: the cloud until you accept", async ({ page }) => {
    await mockLocal(page, { me: me() });
    await page.goto("/machine/settings");
    const row = page.getByTestId("setting-teammates");
    await expect(row).toContainText("Accept items teammates give me");
    await expect(row).toContainText("Off: items others give you run in CoderHelm's cloud until you accept; then they can run on your machine.");
    await expect(row).not.toContainText("nothing of yours runs");
  });
});

/** Your machine's settings, as the Answer panel reads them. */
async function standing(page: Page, on: boolean) {
  await page.route("**/api/local-runs/me", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(me({ settings: settingsOf({ accept_voyage_items: on }) })) }),
  );
}

test.describe("answering items a teammate gave you", () => {
  test("the checkbox beside Accept saves the standing yes with the answer", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const db = await mockVoyage(page, "assigned_to_me");
    await standing(page, false);
    await page.goto(`/voyages/detail?id=${VOYAGE_ID}&tab=people`);
    await page.getByTestId("people-answer").click();
    const panel = page.getByTestId("answer-panel");
    const always = panel.getByTestId("answer-always-row");
    await expect(always).toBeVisible();
    await expect(always).toContainText("Accept items teammates give me from now on");
    await expect(always).toContainText("they run in CoderHelm’s cloud until you accept");
    await expect(panel.getByTestId("answer-always")).not.toBeChecked();
    if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/voyage-answer.png` });
    await panel.getByTestId("answer-always").check();
    await panel.getByTestId("answer-submit").click();
    await expect(panel).toHaveCount(0);
    const sent = db.calls.filter((c) => c.method === "POST" && c.path === `/api/voyages/${VOYAGE_ID}/assignment`).at(-1)?.body as { always: boolean };
    expect(sent.always).toBe(true);
  });

  test("with the standing yes already on, there is nothing to offer", async ({ page }) => {
    await mockVoyage(page, "assigned_to_me");
    await standing(page, true);
    await page.goto(`/voyages/detail?id=${VOYAGE_ID}&tab=people`);
    await page.getByTestId("people-answer").click();
    await expect(page.getByTestId("answer-panel")).toBeVisible();
    await expect(page.getByTestId("answer-submit")).toBeVisible();
    await expect(page.getByTestId("answer-always-row")).toHaveCount(0);
  });
});
