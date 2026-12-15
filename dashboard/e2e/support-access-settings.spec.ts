import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { mockApi, ago, SHOTS_DIR } from "./settings-mock";
import { pickOption } from "./select";

// Settings, Support access, off and on, at desktop and phone width, on the
// same mocked backend as the other Settings pages. Made-up people only.

const LABEL = process.env.SHOTS_LABEL || "after";
const MIN = 60_000;
const HOUR = 60 * MIN;

/** On for 72 hours, given an hour ago, with support's visit in the log. */
function onState() {
  const until = new Date(Date.now() + 71 * HOUR).toISOString();
  return {
    supportGrant: { id: "g1", granted_by_email: "dana@example.com", granted_at: ago(HOUR), until, note: "The nightly run stops at the tests", ticket_id: "", revoked_at: "", revoked_by_email: "", active: true },
    supportLog: [
      { id: "l4", at: ago(5 * MIN), kind: "refused", actor_email: "helper@example.com", method: "POST", route: "/runs/01RUN/retry", ticket_id: "", detail: "" },
      { id: "l3", at: ago(9 * MIN), kind: "read", actor_email: "helper@example.com", method: "GET", route: "/runs?status=failed", ticket_id: "", detail: "" },
      { id: "l2", at: ago(10 * MIN), kind: "session_start", actor_email: "helper@example.com", method: "", route: "", ticket_id: "", detail: "" },
      { id: "l1", at: ago(HOUR), kind: "granted", actor_email: "dana@example.com", method: "", route: "", ticket_id: "", detail: `until ${until} · The nightly run stops at the tests` },
    ],
  };
}

async function open(page: Page, width: number) {
  await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
  await page.goto("/settings/support-access/");
  await expect(page.getByRole("heading", { level: 1, name: "Support access" })).toBeVisible();
  await expect(page.getByTestId("support-access-control")).toBeVisible();
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.screenshot({ path: path.join(SHOTS_DIR, `${LABEL}-support-access-${name}.png`), fullPage: true });
}

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("Settings, Support access", () => {
  test("shots: off and on, desktop and phone", async ({ page }) => {
    for (const [state, init] of [["off", {}], ["on", onState()]] as const) {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await mockApi(page, { role: "owner", ...init });
      for (const width of [1440, 390]) {
        await open(page, width);
        await noSideScroll(page);
        await shot(page, `${state}-${width}`);
      }
    }
  });

  test("off: one status, one sentence, the controls in a row, and what support can see", async ({ page }) => {
    await mockApi(page, { role: "owner" });
    await open(page, 1440);
    const card = page.getByTestId("support-access-card");
    // The status is said once.
    await expect(card.getByTestId("support-access-status")).toHaveText("Off");
    await expect(card.getByText(/^Off\./)).toHaveCount(0);
    // The duration and the note sit on one row, the select no taller than the input.
    const select = page.getByLabel("For how long");
    const note = page.getByLabel(/Note for support/);
    const [s, n] = [await select.boundingBox(), await note.boundingBox()];
    expect(Math.abs(s!.y - n!.y)).toBeLessThan(2);
    expect(s!.height).toBeLessThanOrEqual(n!.height + 1);
    expect(s!.width).toBeLessThan(n!.width);
    // Both labels on one baseline, with the same gap to their field.
    const [ls, ln] = [await page.locator('label[for="support-hours"]').boundingBox(), await page.locator('label[for="support-note"]').boundingBox()];
    expect(Math.abs(ls!.y + ls!.height - (ln!.y + ln!.height))).toBeLessThan(1);
    expect(Math.abs(s!.y - (ls!.y + ls!.height) - (n!.y - (ln!.y + ln!.height)))).toBeLessThan(1);
    // What support can see, in the same card.
    const what = card.getByTestId("support-access-scope");
    await expect(what.getByTestId("support-can")).toContainText("read only");
    await expect(what.getByTestId("support-never")).toContainText("Change anything");
    await expect(what.getByTestId("support-never")).toContainText("secrets");
    await expect(what.getByTestId("support-never")).toContainText("Sign in as you");
    // The log sits in the page grid, empty: one short line.
    await expect(page.getByTestId("support-access-log-empty")).toHaveText("No support visits yet.");
    const [cardBox, logBox] = [await card.boundingBox(), await page.locator("#sa-log").boundingBox()];
    expect(Math.abs(cardBox!.x - logBox!.x)).toBeLessThan(1);

    // Turn it on.
    await pickOption(select, "24");
    await note.fill("Look at the failed run");
    await page.getByTestId("support-access-grant").click();
    await expect(page.getByTestId("support-access-control")).toHaveAttribute("data-active", "true");
    await expect(card.getByTestId("support-access-status")).toContainText("On until");
  });

  test("on: who turned it on, until when and time left, Turn off now, and the log", async ({ page }) => {
    const db = await mockApi(page, { role: "owner", ...onState() });
    await open(page, 1440);
    const card = page.getByTestId("support-access-card");
    await expect(card.getByTestId("support-access-status")).toContainText("On until");
    await expect(card.getByTestId("support-access-status")).toContainText(/left/);
    await expect(card).toContainText("dana@example.com");
    await expect(card).toContainText("The nightly run stops at the tests");
    const log = page.getByTestId("support-access-log");
    await expect(log.getByTestId("support-access-entry")).toHaveCount(4);
    await expect(log).toContainText("Viewed the runs list");
    await expect(log).toContainText("Tried to change a run (refused)");
    await expect(log).not.toContainText("GET /runs");

    await page.getByRole("button", { name: "Turn off now" }).click();
    await expect(page.getByTestId("support-access-control")).toHaveAttribute("data-active", "false");
    await expect(card.getByTestId("support-access-status")).toHaveText("Off");
    expect(db.calls.some((c) => c.method === "DELETE" && c.path === "/api/support/access")).toBe(true);
    await expect(log.getByTestId("support-access-entry")).toHaveCount(5);
  });

  test("both states fit at phone width", async ({ page }) => {
    for (const init of [{}, onState()]) {
      await page.unrouteAll({ behavior: "ignoreErrors" });
      await mockApi(page, { role: "owner", ...init });
      await open(page, 390);
      await noSideScroll(page);
      const action = page.getByTestId(Object.keys(init).length ? "support-access-revoke" : "support-access-grant");
      await expect(action).toBeVisible();
    }
  });
});
