import { expect, test } from "@playwright/test";
import { me, mockLocal } from "./local-runs-mock";
import { partPicture } from "./shot-colors";
import { bothThemes } from "./theme-shots";

bothThemes();

// Notification settings, from wherever people look for them: the bell's
// gear, the account menu, its own entry in the Settings menu, search, and
// Your machine's "Notifications on this Mac" row, whose Change lands on the
// Desktop app row. One page, many ways in. Invented data only.

test("the bell's gear opens notification settings", async ({ page }) => {
  await mockLocal(page, { inbox: { items: [], on: true } });
  await page.goto("/machine");
  await page.getByTestId("notifications-bell").click();
  await page.getByTestId("notifications-settings-gear").click();
  await expect(page).toHaveURL(/\/settings\/notifications\/?$/);
});

test("the account menu has Notifications", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockLocal(page, {});
  await page.goto("/machine");
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: /^Account:/ }).click();
  await page.getByRole("menuitem", { name: "Notifications" }).click();
  await expect(page).toHaveURL(/\/settings\/notifications\/?$/);
});

test("Notifications is its own entry near the top of the Settings menu", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockLocal(page, {});
  await page.goto("/settings/team");
  const nav = page.getByRole("navigation", { name: "Settings" });
  const link = nav.getByRole("link", { name: "Notifications", exact: true });
  await expect(link).toBeVisible();
  await expect(link).toBeInViewport();
  await link.click();
  await expect(page).toHaveURL(/\/settings\/notifications\/?$/);
});

test("search: typing notif finds notification settings", async ({ page }) => {
  await mockLocal(page, {});
  await page.goto("/machine");
  // The shortcut listens once the page is up: wait for it, then press.
  await expect(page.getByTestId("run-choices")).toBeVisible();
  const palette = page.getByRole("dialog", { name: "Search and commands" });
  await expect(async () => {
    if (!(await palette.isVisible())) await page.keyboard.press("Control+k");
    await expect(palette).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await palette.getByRole("combobox").fill("notif");
  const hit = palette.getByRole("option", { name: /Notification/ }).first();
  await expect(hit).toBeVisible();
  await hit.click();
  await expect(page).toHaveURL(/\/settings\/notifications\/?(#.*)?$/);
});

test("Your machine: Notifications on this Mac says on, and Change lands on the Desktop app row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockLocal(page, { me: me() });
  await page.goto("/machine");
  const row = page.getByTestId("choice-notify");
  await expect(row).toContainText("Notifications on this Mac");
  await expect(page.getByTestId("choice-notify-value")).toHaveText("On");
  const box = await row.boundingBox();
  expect(box && box.y + box.height).toBeLessThanOrEqual(900);
  await page.getByTestId("choice-notify-change").click();
  await expect(page).toHaveURL(/\/settings\/notifications\/?#notify-desktop$/);
  await expect(page.getByTestId("notify-health-desktop")).toBeInViewport();
});

// Docs pictures at 2x, only with SHOTS_DIR set: the bell opened with its
// gear, and Your machine settings' "Your tickets" section.
test.describe("docs shots", () => {
  test.skip(!process.env.SHOTS_DIR, "SHOTS_DIR not set");
  test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 900 } });

  test("the bell and the tickets section", async ({ page }) => {
    const ago = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
    const line = (id: string, kind: string, title: string, body: string, m: number, read = false) => ({ id, kind, ticket_key: title.match(/ACME-\d+/)?.[0] ?? "", run_id: `run_${id}`, title, body, link: `/runs/detail?id=run_${id}`, at: ago(m), read });
    await mockLocal(page, {
      me: me(),
      inbox: {
        on: true,
        items: [
          line("03", "needs_answer", "ACME-431 needs your answer", "CoderHelm asked a question.", 4),
          line("02", "ci_failed_local", "CI failed on ACME-428", "Fixing it on your machine.", 38),
          line("01", "pr_ready", "ACME-412: pull request open", "Written on your machine, checked by CoderHelm.", 300, true),
        ],
      },
    });
    await page.goto("/machine/settings");
    await expect(page.getByTestId("setting-teammates")).toBeVisible();
    await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
    await partPicture(page, page.locator("#tickets"), `${process.env.SHOTS_DIR}/sharing-the-machine.png`);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByTestId("notifications-bell").click();
    await expect(page.getByTestId("notifications-panel")).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${process.env.SHOTS_DIR}/notifications-bell.png`, clip: { x: 860, y: 0, width: 580, height: 400 } });
  });
});
