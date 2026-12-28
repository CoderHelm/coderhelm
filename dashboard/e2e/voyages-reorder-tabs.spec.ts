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

test("Load more that lands after another tab was opened leaves that tab's read alone", async ({ page }) => {
  const [first] = voyageList().voyages;
  const many = { ...voyageList(), voyages: Array.from({ length: 30 }, (_, n) => ({ ...first, id: `v_a${n}`, priority: n + 1, title: `Active voyage ${n + 1}` })) };
  const planning = { ...voyageList("planning"), voyages: DONE_RECENTLY.map((v) => ({ ...v, state: "breakdown" as const })) };
  const db = await mockVoyages(page, { list: many, tabs: { planning } });
  const rows = page.getByTestId("voyage-row");
  await page.goto("/voyages?tab=active");
  await expect(rows).toHaveCount(25);
  // The second page answers first, then the tab opened meanwhile.
  let landed = false;
  await page.route((u) => u.pathname === "/api/voyages" && u.searchParams.has("cursor"), async (r) => {
    await new Promise((x) => setTimeout(x, 700));
    await r.fallback();
    landed = true;
  });
  db.listDelay = { planning: 1600 };
  await page.getByRole("button", { name: "Load more" }).click();
  await page.getByRole("button", { name: /^Planning/ }).click();
  await expect.poll(() => landed).toBe(true);
  await expect(rows).toHaveCount(planning.voyages.length);
  await expect(rows.first()).toHaveAttribute("data-id", planning.voyages[0].id);
  await expect(page.getByTestId("voyage-list")).not.toHaveAttribute("data-stale", "true");
});
