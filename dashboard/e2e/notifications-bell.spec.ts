import { test, expect, type Page } from "@playwright/test";
import { mockLocal } from "./local-runs-mock";
import { setPictureFont } from "./picture-font";
import { bothThemes } from "./theme-shots";

bothThemes();

// The bell in the top bar: every notification CoderHelm sent about your
// runs, with the unread count, whatever reached your computer.
// Every ticket, name and time here is invented.

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

type Line = { id: string; kind: string; ticket_key: string; run_id: string; title: string; body: string; link: string; at: string; read: boolean };

const line = (id: string, kind: string, key: string, title: string, body: string, min: number, read = false): Line => ({
  id,
  kind,
  ticket_key: key,
  run_id: `run_${id}`,
  title,
  body,
  link: kind === "needs_answer" ? `/foryou/answer?run=run_${id}` : `/runs/detail?id=run_${id}`,
  at: ago(min),
  read,
});

const FEW: Line[] = [
  line("03", "needs_answer", "ACME-431", "ACME-431 needs your answer", "CoderHelm asked a question.", 4),
  line("02", "failed", "ACME-428", "ACME-428 stopped", "Open the run in CoderHelm.", 38),
  line("01", "pr_ready_cloud", "ACME-412", "ACME-412: pull request ready", "CoderHelm finished its work on it.", 60 * 5, true),
];

const KINDS: [string, string, string][] = [
  ["needs_approval", "ACME-4% needs your approval", "CoderHelm goes on once you say yes. Open the run to answer."],
  ["plan_ready", "Plan ready: ACME-4%", "Read it on the run page. It waits for your machine."],
  ["pr_ready", "ACME-4%: pull request open", "Written on your machine, checked by CoderHelm."],
  ["fixed", "ACME-4%: fix pushed", "CoderHelm checked the fix and pushed it to the pull request."],
  ["review_findings_local", "Review findings on ACME-4%", "Fixing them on your machine."],
  ["machine_off", "ACME-4% is waiting for your machine", "It goes to the cloud unless your machine wakes."],
  ["moved_to_cloud", "ACME-4% moved to the cloud", "CoderHelm's cloud is finishing it."],
];
const MANY: Line[] = Array.from({ length: 24 }, (_, i) => {
  const [kind, t, b] = KINDS[i % KINDS.length];
  const key = String(400 + 30 - i);
  return line(String(100 - i), kind, `ACME-${key}`, t.replace("4%", key), b, 3 + i * 47, i >= 14);
});

async function open(page: Page, items: Line[] | null, on = true, path = "/settings/notifications") {
  const db = await mockLocal(page, items ? { inbox: { items: items.map((i) => ({ ...i })), on } } : {});
  await page.goto(path);
  await expect(page.getByTestId("topbar")).toBeVisible();
  return db;
}

test("the bell shows the unread count and opens the notifications", async ({ page }) => {
  await open(page, FEW);
  const bell = page.getByTestId("notifications-bell");
  await expect(bell).toHaveAccessibleName("Notifications, 2 unread");
  await expect(page.getByTestId("notifications-count")).toHaveText("2");
  await bell.click();
  const panel = page.getByTestId("notifications-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("notification-line")).toHaveCount(3);
  await expect(panel.getByTestId("notification-line").first()).toContainText("ACME-431 needs your answer");
  // Two ways to the settings: the gear in the header and the link at the foot.
  await expect(panel.getByRole("link", { name: "Notification settings" })).toHaveCount(2);
  await expect(panel.getByTestId("notifications-settings-gear")).toHaveAttribute("href", /\/settings\/notifications\/?$/);
  await expect(panel.getByRole("link", { name: "Notification settings" }).last()).toHaveAttribute("href", /\/settings\/notifications\/?$/);
});

test("a line opens its page and is marked read", async ({ page }) => {
  const db = await open(page, FEW);
  await page.getByTestId("notifications-bell").click();
  await page.getByTestId("notification-line").first().click();
  await expect(page).toHaveURL(/\/foryou\/answer\/?\?run=run_03/);
  await expect(page.getByTestId("notifications-count")).toHaveText("1");
  expect(db.calls.some((c) => c.path === "/api/local-runs/inbox/read" && JSON.stringify(c.body) === JSON.stringify({ ids: ["03"] }))).toBe(true);
});

test("mark all read clears the count", async ({ page }) => {
  await open(page, FEW);
  await page.getByTestId("notifications-bell").click();
  await page.getByRole("button", { name: "Mark all read" }).click();
  await expect(page.getByTestId("notifications-count")).toHaveCount(0);
  await expect(page.getByTestId("notifications-bell")).toHaveAccessibleName("Notifications");
  await expect(page.getByRole("button", { name: "Mark all read" })).toHaveCount(0);
});

test("many unread: the bell says 9+ and the list scrolls inside the panel", async ({ page }) => {
  await open(page, MANY);
  await expect(page.getByTestId("notifications-count")).toHaveText("9+");
  await page.getByTestId("notifications-bell").click();
  const list = page.getByTestId("notifications-list");
  await expect(list.getByTestId("notification-line")).toHaveCount(24);
  const box = (await page.getByTestId("notifications-panel").boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(800);
});

test("nothing yet: the bell is there with no count, and says where they show", async ({ page }) => {
  await open(page, []);
  await expect(page.getByTestId("notifications-count")).toHaveCount(0);
  await page.getByTestId("notifications-bell").click();
  await expect(page.getByTestId("notifications-empty")).toContainText("No notifications yet");
});

test("no bell without the inbox, or with local runs off and nothing kept", async ({ page }) => {
  await open(page, null);
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("notifications-bell")).toHaveCount(0);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await open(page, [], false);
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("notifications-bell")).toHaveCount(0);
});

test("on a phone the bell sits beside search, 44px, and the panel fits the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, FEW, true, "/foryou");
  const bell = page.getByTestId("notifications-bell");
  await expect(bell).toBeVisible();
  const b = (await bell.boundingBox())!;
  expect(Math.round(b.width)).toBe(44);
  await bell.click();
  const panel = (await page.getByTestId("notifications-panel").boundingBox())!;
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(390);
});

test("the run page says the person is looking, at most every 15 seconds", async ({ page }) => {
  await mockLocal(page, { inbox: { items: [], on: true } });
  const reads: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === "/api/runs/r05-running") reads.push(u.search);
  });
  await page.goto("/runs/detail?id=r05-running");
  // The page refreshes every 3 seconds while the run works.
  await expect.poll(() => reads.length).toBeGreaterThan(2);
  expect(reads[0]).toBe("?watching=true");
  expect(reads.filter((s) => s === "?watching=true")).toHaveLength(1);
});

test("a tab left open stops saying someone is there, until they come back", async ({ page }) => {
  await page.clock.install();
  await mockLocal(page, { inbox: { items: FEW.map((i) => ({ ...i })), on: true } });
  const reads: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === "/api/local-runs/inbox") reads.push(u.search);
  });
  await page.goto("/settings/notifications");
  await expect(page.getByTestId("notifications-bell")).toBeVisible();
  expect(reads[0]).toBe("?active=true");
  await page.clock.runFor(5 * 60_000);
  await expect.poll(() => reads.at(-1)).toBe("");
  await page.mouse.move(200, 300);
  await page.clock.runFor(61_000);
  await expect.poll(() => reads.at(-1)).toBe("?active=true");
});

// Screenshots for the docs and the review: NOTIFY_SHOTS_DIR=<dir>.
const DIR = process.env.NOTIFY_SHOTS_DIR;
test.describe("shots", () => {
  test.skip(!DIR, "NOTIFY_SHOTS_DIR not set");
  for (const [size, vp] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
    for (const [name, items] of [["none", []], ["few", FEW], ["many", MANY]] as const) {
      test(`bell ${name} ${size}`, async ({ browser, baseURL }) => {
        const ctx = await browser.newContext({ viewport: vp, locale: "en-US", timezoneId: "America/New_York", deviceScaleFactor: 2, reducedMotion: "reduce" });
        const p = await ctx.newPage();
        await setPictureFont(p);
        await mockLocal(p, { inbox: { items: items.map((i) => ({ ...i })), on: true } });
        await p.goto(`${baseURL}/settings/notifications`);
        await expect(p.getByTestId("notifications-bell")).toBeVisible();
        await p.waitForLoadState("networkidle").catch(() => {});
        await p.screenshot({ path: `${DIR}/bell-${name}-closed-${size}.png` });
        await p.getByTestId("notifications-bell").click();
        await expect(p.getByTestId("notifications-panel")).toBeVisible();
        await p.waitForTimeout(300);
        await p.screenshot({ path: `${DIR}/bell-${name}-open-${size}.png` });
        await ctx.close();
      });
    }
  }

  // The docs' picture: the top right of a page with the panel open.
  test("bell docs", async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "en-US", timezoneId: "America/New_York", deviceScaleFactor: 2, reducedMotion: "reduce" });
    const p = await ctx.newPage();
    await setPictureFont(p);
    await mockLocal(p, { inbox: { items: FEW.map((i) => ({ ...i })), on: true } });
    await p.goto(`${baseURL}/foryou`);
    await p.getByTestId("notifications-bell").click();
    await expect(p.getByTestId("notifications-panel")).toBeVisible();
    await p.waitForTimeout(300);
    await p.screenshot({ path: `${DIR}/notifications-bell.png`, clip: { x: 860, y: 0, width: 580, height: 400 } });
    await ctx.close();
  });
});
