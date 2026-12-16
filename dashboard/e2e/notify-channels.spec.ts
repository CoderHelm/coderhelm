import { test, expect, type Page } from "@playwright/test";
import { mockLocal, type LocalDb } from "./local-runs-mock";

// Settings, Your account, Notifications: where notifications reach you.
// The browser is asked for permission only when the person clicks "Turn on
// in this browser", never when the page opens. Every name and address here
// is invented.

const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
test.use({ userAgent: MAC_CHROME, locale: "en-US", timezoneId: "America/New_York" });

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

const NO_MACHINE = { channel: "desktop", target: "No machine connected", state: "none" };
const MACHINE = { channel: "desktop", target: "Dana's MacBook", state: "delivered", last_ok_what: "Test", last_ok_at: ago(20) };
const NO_PUSH = { channel: "push", target: "", state: "none" };
const PHONE_PUSH = { channel: "push", target: "iPhone, Safari", state: "delivered", last_ok_what: "Plan ready", last_ok_at: ago(90) };
const MAC_PUSH = { channel: "push", target: "Mac, Chrome", state: "delivered", last_ok_what: "Test", last_ok_at: ago(5) };
const EMAIL = { channel: "email", target: "dana@acme.dev", state: "none" };
const EMAIL_FAILED = { channel: "email", target: "dana@acme.dev", state: "failed", last_fail_reason: "The address bounced.", last_fail_at: ago(60 * 3) };

/**
 * Stands in for the browser's notification and push pieces, and counts
 * every permission request and subscribe. `subscribed` is whether this
 * browser already has CoderHelm's notifications on.
 */
async function fakeBrowserPush(page: Page, { subscribed = false, answer = "granted" }: { subscribed?: boolean; answer?: NotificationPermission } = {}) {
  await page.addInitScript(
    ({ subscribed, answer }) => {
      const w = window as unknown as Record<string, unknown>;
      w.__asks = 0;
      w.__subscribes = 0;
      let permission: NotificationPermission = subscribed ? "granted" : "default";
      const sub = { endpoint: "https://push.example.invalid/sub/1", getKey: () => new Uint8Array([1, 2, 3, 4]).buffer };
      let current: typeof sub | null = subscribed ? sub : null;
      const pushManager = {
        getSubscription: async () => current,
        subscribe: async () => {
          w.__subscribes = (w.__subscribes as number) + 1;
          current = sub;
          return sub;
        },
      };
      const reg = { pushManager };
      Object.defineProperty(Notification, "permission", { configurable: true, get: () => permission });
      Notification.requestPermission = (async () => {
        w.__asks = (w.__asks as number) + 1;
        permission = answer;
        return answer;
      }) as typeof Notification.requestPermission;
      const sw = navigator.serviceWorker;
      sw.getRegistration = (async () => (subscribed || current ? reg : undefined)) as typeof sw.getRegistration;
      sw.register = (async () => reg) as unknown as typeof sw.register;
      Object.defineProperty(sw, "ready", { configurable: true, get: () => Promise.resolve(reg) });
    },
    { subscribed, answer },
  );
}

async function open(page: Page, health: Record<string, unknown>[], init: Partial<LocalDb> = {}) {
  const db = await mockLocal(page, { push: true, health, ...init });
  await page.goto("/settings/notifications");
  await expect(page.getByTestId("local-notify")).toBeVisible();
  return db;
}

const asks = (page: Page) => page.evaluate(() => (window as unknown as { __asks: number }).__asks);

test("opening the page never asks the browser for permission or subscribes", async ({ page }) => {
  await fakeBrowserPush(page);
  await open(page, [NO_MACHINE, NO_PUSH, EMAIL]);
  await expect(page.getByTestId("notify-health-push")).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  expect(await asks(page)).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __subscribes: number }).__subscribes)).toBe(0);
});

test("opening the page with the real browser API never calls requestPermission", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __asks: number };
    w.__asks = 0;
    const real = Notification.requestPermission.bind(Notification);
    Notification.requestPermission = ((...a: Parameters<typeof Notification.requestPermission>) => {
      w.__asks++;
      return real(...a);
    }) as typeof Notification.requestPermission;
  });
  await open(page, [NO_MACHINE, NO_PUSH, EMAIL]);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  expect(await asks(page)).toBe(0);
});

test("no machine: one line that links to Your machine, and no test to send", async ({ page }) => {
  await fakeBrowserPush(page);
  await open(page, [NO_MACHINE, NO_PUSH, EMAIL]);
  const desktop = page.getByTestId("notify-health-desktop");
  await expect(desktop).toContainText("Desktop app");
  await expect(desktop).toContainText("No machine connected");
  await expect(desktop.getByRole("button", { name: "Send a test" })).toHaveCount(0);
  await expect(desktop.getByRole("link", { name: "Set up your machine" })).toHaveAttribute("href", /\/machine\/?$/);
  // One status per channel, never "Nothing yet" beside "Nothing sent yet".
  await expect(page.getByText("Nothing yet")).toHaveCount(0);
  await expect(page.getByText("Nothing sent yet")).toHaveCount(0);
  await expect(page.getByTestId("notify-health-email").getByTestId("channel-status")).toHaveText("Never sent");
  // Not "Phone" on a laptop's browser.
  await expect(page.getByText("Phone", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("table").getByRole("columnheader", { name: "Desktop app" })).toBeVisible();
  await expect(page.getByRole("table").getByRole("columnheader", { name: "Browser and phone" })).toBeVisible();
});

test("a machine connected: its name, the last delivery and Send a test", async ({ page }) => {
  await fakeBrowserPush(page);
  const db = await open(page, [MACHINE, NO_PUSH, EMAIL]);
  const desktop = page.getByTestId("notify-health-desktop");
  await expect(desktop).toContainText("Dana's MacBook");
  await expect(desktop.getByTestId("channel-status")).toHaveText(/^Last sent \d{1,2}:\d{2}\s?[AP]M · delivered$/);
  await expect(desktop.getByRole("link", { name: "Set up your machine" })).toHaveCount(0);
  await desktop.getByRole("button", { name: "Send a test" }).click();
  await expect(page.getByText("Sent to your machines.")).toBeVisible();
  expect(db.calls.some((c) => c.method === "POST" && c.path === "/api/local-runs/notifications/test" && (c.body as { channel?: string }).channel === "desktop")).toBe(true);
});

test("browser push off: the explanation first, then the browser asks only on the click", async ({ page }) => {
  await fakeBrowserPush(page);
  const db = await open(page, [MACHINE, PHONE_PUSH, EMAIL]);
  const push = page.getByTestId("notify-health-push");
  await expect(push).toContainText("Browser and phone");
  await expect(push).toContainText("On for iPhone, Safari");
  await expect(push).toContainText("Your browser will ask to allow notifications");
  await expect(push).toContainText("On a phone, open this page there");
  expect(await asks(page)).toBe(0);
  db.health = [MACHINE, { ...PHONE_PUSH, target: "iPhone, Safari, Mac, Chrome" }, EMAIL];
  await push.getByRole("button", { name: "Turn on in this browser" }).click();
  await expect(page.getByText("Notifications are on for this browser")).toBeVisible();
  expect(await asks(page)).toBe(1);
  const sub = db.calls.find((c) => c.method === "POST" && c.path === "/api/local-runs/push/subscriptions");
  expect((sub?.body as { label?: string }).label).toBe("Mac, Chrome");
  await expect(push).toContainText("On in this browser (Mac, Chrome)");
  await expect(push.getByRole("button", { name: "Send a test" })).toBeVisible();
});

test("browser push on: this browser named, Send a test, no prompt", async ({ page }) => {
  await fakeBrowserPush(page, { subscribed: true });
  const db = await open(page, [MACHINE, MAC_PUSH, EMAIL]);
  const push = page.getByTestId("notify-health-push");
  await expect(push).toContainText("On in this browser (Mac, Chrome)");
  await expect(push.getByRole("button", { name: "Turn on in this browser" })).toHaveCount(0);
  await expect(push.getByTestId("channel-status")).toContainText("delivered");
  await push.getByRole("button", { name: "Send a test" }).click();
  await expect.poll(() => db.calls.some((c) => c.method === "POST" && c.path === "/api/local-runs/notifications/test" && (c.body as { channel?: string }).channel === "push")).toBe(true);
  expect(await asks(page)).toBe(0);
});

test("browser push blocked: says where to change it, no button that can't work", async ({ page }) => {
  await fakeBrowserPush(page, { answer: "denied" });
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { configurable: true, get: () => "denied" }));
  await open(page, [MACHINE, NO_PUSH, EMAIL]);
  const push = page.getByTestId("notify-health-push");
  await expect(push).toContainText("blocked for CoderHelm in this browser");
  await expect(push.getByRole("button")).toHaveCount(0);
});

test("email failed: the reason and the time, in one status", async ({ page }) => {
  await fakeBrowserPush(page);
  await open(page, [MACHINE, NO_PUSH, EMAIL_FAILED]);
  const email = page.getByTestId("notify-health-email");
  await expect(email).toContainText("dana@acme.dev");
  await expect(email).toContainText("The address bounced.");
  await expect(email.getByTestId("channel-status")).toHaveText(/^Last try \d{1,2}:\d{2}\s?[AP]M · failed$/);
  await expect(email.getByRole("button", { name: "Send a test" })).toBeVisible();
});

test("the moments, quiet hours and digest still save", async ({ page }) => {
  await fakeBrowserPush(page);
  const db = await open(page, [MACHINE, PHONE_PUSH, EMAIL]);
  await page.getByRole("checkbox", { name: "Pull request ready: Email" }).check();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/notifications").length).toBe(1);
  await page.getByRole("checkbox", { name: "Plan ready for you: Browser and phone" }).uncheck();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/notifications").length).toBe(2);
  await page.getByRole("switch", { name: "Daily digest" }).click();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/notifications").length).toBe(3);
});

test("narrow screens: long names and reasons stay inside the screen, and words aren't squeezed apart", async ({ page }) => {
  const long = "a-very-long-machine-name-without-any-spaces-in-it-at-all.example.internal";
  await fakeBrowserPush(page, { answer: "denied" });
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { configurable: true, get: () => "denied" }));
  await open(page, [{ ...MACHINE, target: long }, { ...PHONE_PUSH, target: long }, { ...EMAIL_FAILED, target: `${long}@acme.dev`, last_fail_reason: long }]);
  for (const width of [280, 320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.getByTestId("notify-health-push")).toContainText("blocked");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `wider than ${width}px`).toBe(true);
    // The left column keeps room for whole words: "Notifications" stays on one line.
    const p = page.getByTestId("notify-health-push").getByText("Notifications are blocked", { exact: false });
    const first = await p.evaluate((el) => {
      const r = document.createRange();
      const t = el.firstChild as Text;
      r.setStart(t, 0);
      r.setEnd(t, "Notifications".length);
      return r.getClientRects().length;
    });
    expect(first, `"Notifications" split at ${width}px`).toBe(1);
  }
});

// Pictures, only with NOTIFY_SHOTS_DIR set: the owner's case (no machine,
// nothing on yet) and everything set up, at 1440 and on a phone.
const DIR = process.env.NOTIFY_SHOTS_DIR;
test.describe("shots", () => {
  test.skip(!DIR, "NOTIFY_SHOTS_DIR not set");
  for (const [size, vp] of [["1440", { width: 1440, height: 1000 }], ["390", { width: 390, height: 844 }]] as const) {
    test(`shots ${size}`, async ({ page, baseURL }) => {
      await page.setViewportSize(vp);
      for (const [name, health, subscribed] of [
        ["no-machine", [NO_MACHINE, NO_PUSH, EMAIL], false],
        ["set-up", [MACHINE, MAC_PUSH, EMAIL_FAILED], true],
      ] as const) {
        const ctx = await page.context().browser()!.newContext({ viewport: vp, userAgent: MAC_CHROME, locale: "en-US", timezoneId: "America/New_York", deviceScaleFactor: size === "390" ? 2 : 1, reducedMotion: "reduce" });
        const p = await ctx.newPage();
        await fakeBrowserPush(p, { subscribed });
        // The bell with two unread, as on a day with runs (invented).
        const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
        await mockLocal(p, {
          push: true,
          health: [...health],
          inbox: {
            on: true,
            items: [
              { id: "02", kind: "needs_answer", ticket_key: "ACME-431", title: "ACME-431 needs your answer", body: "CoderHelm asked a question.", link: "/foryou/answer?run=run_431", at: at(4), read: false },
              { id: "01", kind: "pr_ready", ticket_key: "ACME-412", title: "ACME-412: pull request open", body: "Written on your machine, checked by CoderHelm.", link: "/runs/detail?id=run_412", at: at(60), read: false },
            ],
          },
        });
        await p.goto(`${baseURL}/settings/notifications`);
        await expect(p.getByText("Quiet hours").first()).toBeVisible();
        await expect(p.getByTestId("notify-health-push")).toBeVisible();
        await p.waitForLoadState("networkidle").catch(() => {});
        await p.waitForTimeout(600);
        if (size === "390") {
          // Grow the screen to the page, so the fixed tab bar sits at the bottom.
          const h = await p.evaluate(() => document.documentElement.scrollHeight);
          await p.setViewportSize({ width: vp.width, height: Math.max(vp.height, h) });
          await p.waitForTimeout(300);
          await p.screenshot({ path: `${DIR}/notifications-${name}-${size}.png` });
        } else await p.screenshot({ path: `${DIR}/notifications-${name}-${size}.png`, fullPage: true });
        await ctx.close();
      }
    });
  }
});
