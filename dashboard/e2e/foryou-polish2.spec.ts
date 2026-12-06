import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { openForYou, type Sent } from "./foryou-data";

// For you's type and content, round two: one small label style for group
// headers, one primary button (the top row), code shown as code, old rows
// folded away, copies of one thing under one row, the accounts card with one
// plain status per account, the Jira link sheet, and an older backend that
// offers no button it can't serve. Screenshots: foryou-polish2-*.png when
// E2E_SHOTS_DIR is set.

const DIR = process.env.E2E_SHOTS_DIR;
const DESKTOP = { width: 1440, height: 900 };

async function shot(page: Page, name: string, full = true) {
  if (DIR) await page.screenshot({ path: path.join(DIR, `foryou-polish2-${name}.png`), fullPage: full });
}

test.describe.configure({ mode: "parallel" });

test("one primary button, on the top row only; group headers in one small label style", async ({ page }) => {
  await openForYou(page);
  await expect(page.getByTestId("fy-need").first()).toBeVisible();
  const primaries = await page.locator("[data-testid=fy-need-action]").evaluateAll((els) => els.filter((e) => e.className.includes("bg-inverse")).length);
  expect(primaries).toBe(1);
  const head = page.getByTestId("fy-needs").getByText("Reviews requested of you", { exact: true });
  const style = await head.evaluate((e) => {
    const s = getComputedStyle(e.parentElement as HTMLElement);
    return { size: s.fontSize, transform: s.textTransform, weight: s.fontWeight };
  });
  expect(style).toEqual({ size: "15px", transform: "none", weight: "600" });
  const title = page.getByTestId("fy-need").first().locator("div.text-sm.font-medium").first();
  expect(await title.evaluate((e) => getComputedStyle(e).fontSize)).toBe("15px");
});

test("old rows fold into one group with Dismiss all; copies sit under one row; code shows as code", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent, { staleAndAlike: true });
  const stale = page.getByTestId("fy-stale");
  await expect(stale).toContainText("Old, probably abandoned");
  await expect(stale).not.toHaveAttribute("open", "");
  const alike = page.getByTestId("fy-need").filter({ hasText: "Save the weekly stock report" });
  await expect(alike).toHaveCount(1);
  await expect(alike.getByTestId("fy-alike")).toContainText("2 more like it");
  const coded = page.getByTestId("fy-need").filter({ hasText: "Fix CI after" });
  await expect(coded.locator("code").first()).toHaveText("cd381bd");
  await expect(coded).not.toContainText("`");
  await shot(page, "stale-alike-1440");
  await stale.locator("summary").click();
  await stale.getByTestId("fy-stale-dismiss").click();
  await expect(page.getByText("1 old item dismissed.")).toBeVisible();
  expect(sent.filter((s) => s.path === "/api/foryou/items").map((s) => JSON.parse(s.body).key)).toEqual(["plan:old-1"]);
});

test("the accounts card: one plain status per account, never a badge beside a contradicting word", async ({ page }) => {
  for (const [state, gh, jira, name] of [
    ["busy", "Linked as @dana-ortiz", "Linked as Dana Ortiz", "accounts-linked"],
    ["nc", "Not linked", "Not linked", "accounts-not-linked"],
    ["partial", "Linked as @dana-ortiz", "Not linked", "accounts-mixed"],
  ] as const) {
    await openForYou(page, state, DESKTOP);
    const card = page.getByTestId("fy-accounts");
    await expect(page.getByTestId("fy-acct-github-status")).toHaveText(gh);
    await expect(page.getByTestId("fy-acct-jira-status")).toHaveText(jira);
    await expect(card).not.toContainText(/\bOn\b/);
    await expect(card.locator(".bg-inverse")).toHaveCount(0);
    for (const id of ["fy-acct-github-status", "fy-acct-jira-status"]) {
      const h = await page.getByTestId(id).evaluate((e) => e.getBoundingClientRect().height);
      expect(h, `${id} on one line`).toBeLessThan(20);
    }
    if (DIR) await card.screenshot({ path: path.join(DIR, `foryou-polish2-${name}.png`) });
  }
});

test("Link Jira: three steps, the code with Copy, and Waiting for Jira turns into Linked as", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await openForYou(page, "partial", DESKTOP, [], { linkFlips: true });
  await page.getByTestId("fy-connect-jira-rail").click();
  const sheet = page.getByTestId("fy-link-code");
  await expect(sheet).toContainText("Open any Jira issue.");
  await expect(sheet).toContainText("Link my CoderHelm account");
  await expect(sheet.getByTestId("fy-link-wait")).toHaveText("Waiting for Jira…");
  await sheet.getByTestId("fy-code-copy").click();
  await expect(sheet.getByTestId("fy-code-copy")).toHaveText("Copied");
  await shot(page, "link-sheet", false);
  await expect(sheet.getByTestId("fy-link-wait")).toHaveText("Linked as Dana Ortiz", { timeout: 15_000 });
});

test("an older backend offers no Jira button and never raises a 404 toast", async ({ page }) => {
  await openForYou(page, "old", DESKTOP);
  await expect(page.getByTestId("fy-fallback")).toBeVisible();
  await expect(page.getByTestId("fy-acct-jira-status")).toHaveText("Arrives with the next update");
  await expect(page.getByTestId("fy-connect-jira-rail")).toHaveCount(0);
  await expect(page.getByTestId("fy-connect-jira")).toHaveCount(0);
  await expect(page.getByText(/error 404|Not found/i)).toHaveCount(0);
});

for (const [size, state] of [
  ["fallback", "old"],
  ["busy", "busy"],
  ["sparse", "sparse"],
] as const) {
  for (const width of [1440, 1280, 1024, 375]) {
    test(`shots: ${size} at ${width}`, async ({ page }) => {
      test.skip(!DIR, "E2E_SHOTS_DIR is not set");
      await openForYou(page, state, { width, height: 900 });
      await expect(page.getByTestId("fy-status")).toBeVisible();
      await page.mouse.move(0, 0);
      await page.waitForTimeout(250);
      await shot(page, `${size}-${width}`);
    });
  }
}
