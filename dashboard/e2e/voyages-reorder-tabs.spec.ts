import { expect, test } from "@playwright/test";
import { DONE_RECENTLY, mockVoyages, voyageList } from "./voyages-data";

// The save of a new order can answer when another tab is already open.
for (const seen of [false, true]) {
  test(`a reorder saved after another tab was opened leaves that tab alone (${seen ? "opened before" : "first time"})`, async ({ page }) => {
    const planning = { ...voyageList("planning"), voyages: DONE_RECENTLY.map((v) => ({ ...v, state: "breakdown" as const })) };
    const db = await mockVoyages(page, { tabs: { planning } });
    const rows = page.getByTestId("voyage-row");
    const tab = (name: RegExp) => page.getByRole("button", { name });
    await page.goto("/voyages?tab=active");
    await expect(rows).toHaveCount(4);
    if (seen) {
      await tab(/^Planning/).click();
      await expect(rows.first()).toHaveAttribute("data-id", planning.voyages[0].id);
      await tab(/^Active/).click();
      await expect(rows).toHaveCount(4);
    }
    // The save answers first, then the tab opened meanwhile.
    let saved = false;
    await page.route((u) => u.pathname === "/api/voyages/priority", async (r) => {
      await new Promise((x) => setTimeout(x, 700));
      await r.fallback();
      saved = true;
    });
    db.listDelay = { planning: 1600 };
    await rows.nth(0).getByTestId("voyage-grip").focus();
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(0)).toHaveAttribute("data-id", "v_search");
    await tab(/^Planning/).click();
    await expect.poll(() => saved).toBe(true);
    await page.waitForTimeout(1300);
    await expect(rows).toHaveCount(planning.voyages.length);
    await expect(rows.first()).toHaveAttribute("data-id", planning.voyages[0].id);
    await expect(page.getByTestId("voyage-list")).not.toHaveAttribute("data-stale", "true");
    // The new order is what Active shows on the way back.
    await tab(/^Active/).click();
    await expect(rows.nth(0)).toHaveAttribute("data-id", "v_search");
  });
}
