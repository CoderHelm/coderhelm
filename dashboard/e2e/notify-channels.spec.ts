import { test, expect, type Page } from "@playwright/test";
import { mockLocal, type LocalDb } from "./local-runs-mock";
import { setPictureFont } from "./picture-font";
import { bothThemes } from "./theme-shots";

bothThemes();

// Settings, Your account, Notifications: where notifications reach you.
// The browser is asked for permission only when the person clicks "Turn on
// in this browser", never when the page opens. Every name and address here
// is invented.

const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
test.use({ userAgent: MAC_CHROME, locale: "en-US", timezoneId: "America/New_York" });

// The page's clock starts at noon in New York and runs on from there, so "20
// minutes ago" is earlier today whenever the tests run. With the real clock
// it is "yesterday" just after midnight, on the page or on the test machine.
const NOON = new Date("2026-12-16T12:00:00-05:00");
const ago = (min: number) => new Date(NOON.getTime() - min * 60_000).toISOString();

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
  await page.clock.install({ time: NOON });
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

const SENT_AT = /^Last sent \d{1,2}:\d{2}\s?[AP]M · delivered$/;

test("a machine connected: Send a test follows the machine's answer to delivered", async ({ page }) => {
  await fakeBrowserPush(page);
  const db = await open(page, [MACHINE, NO_PUSH, EMAIL], {
    desktopTest: {
      statuses: [
        { id: "test:01JTEST", done: false, machines: [{ name: "Dana's MacBook", state: "taken" }] },
        { id: "test:01JTEST", done: true, machines: [{ name: "Dana's MacBook", state: "delivered", via: "helper" }] },
      ],
    },
  });
  const desktop = page.getByTestId("notify-health-desktop");
  await expect(desktop).toContainText("Dana's MacBook");
  await expect(desktop.getByTestId("channel-status")).toHaveText(SENT_AT);
  await expect(desktop.getByRole("link", { name: "Set up your machine" })).toHaveCount(0);
  await desktop.getByRole("button", { name: "Send a test" }).click();
  await expect(desktop.getByTestId("channel-status")).toHaveText("Sending a test to Dana's MacBook...");
  await expect(desktop.getByTestId("channel-status")).toHaveText(SENT_AT);
  await expect(desktop.getByTestId("desktop-test-line")).toHaveCount(0);
  expect(db.calls.some((c) => c.method === "POST" && c.path === "/api/local-runs/notifications/test" && (c.body as { channel?: string }).channel === "desktop")).toBe(true);
  expect(db.calls.filter((c) => c.method === "GET" && c.path.startsWith("/api/local-runs/notifications/test/")).length).toBeGreaterThanOrEqual(2);
});

test("Send a test with the machine offline: never sent, and says what to do", async ({ page }) => {
  await fakeBrowserPush(page);
  const line = "Machine offline: Dana's MacBook last checked in 3 hours ago. Wake it, or run coderhelm status on it to see why CoderHelm isn't running, then send another test.";
  const db = await open(page, [MACHINE, NO_PUSH, EMAIL], { desktopTest: { answer: { sent: false, line } } });
  const desktop = page.getByTestId("notify-health-desktop");
  await desktop.getByRole("button", { name: "Send a test" }).click();
  await expect(desktop.getByTestId("channel-status")).toHaveText(/^Last try \d{1,2}:\d{2}\s?[AP]M · not sent$/);
  await expect(desktop.getByTestId("desktop-test-line")).toHaveText(line);
  expect(db.calls.some((c) => c.path.startsWith("/api/local-runs/notifications/test/"))).toBe(false);
});

test("Send a test on a Mac with notifications off for CoderHelm: not shown, and where to turn them on", async ({ page }) => {
  await fakeBrowserPush(page);
  const line = "Notifications are off for CoderHelm on this Mac: open System Settings > Notifications > CoderHelm and turn on Allow notifications.";
  await open(page, [MACHINE, NO_PUSH, EMAIL], {
    desktopTest: { statuses: [{ id: "test:01JTEST", done: true, machines: [{ name: "Dana's MacBook", state: "failed", line }] }] },
  });
  const desktop = page.getByTestId("notify-health-desktop");
  await desktop.getByRole("button", { name: "Send a test" }).click();
  await expect(desktop.getByTestId("channel-status")).toHaveText(/^Last try \d{1,2}:\d{2}\s?[AP]M · not shown$/);
  await expect(desktop.getByTestId("desktop-test-line")).toHaveText(line);
});

test("Send a test on an out-of-date app: not confirmed, never 'delivered', and says to update", async ({ page }) => {
  await fakeBrowserPush(page);
  const line = "Runner is out of date (0.1.1): run coderhelm update on Dana's MacBook for CoderHelm's own notifications. Until then macOS shows them as Script Editor, and hides them when Script Editor isn't allowed in System Settings > Notifications.";
  await open(page, [MACHINE, NO_PUSH, EMAIL], {
    desktopTest: { statuses: [{ id: "test:01JTEST", done: true, machines: [{ name: "Dana's MacBook", state: "handed", via: "osascript", line }] }] },
  });
  const desktop = page.getByTestId("notify-health-desktop");
  await desktop.getByRole("button", { name: "Send a test" }).click();
  await expect(desktop.getByTestId("channel-status")).toHaveText(/^Last sent \d{1,2}:\d{2}\s?[AP]M · not confirmed$/);
  await expect(desktop.getByTestId("desktop-test-line")).toHaveText(line);
});

test("an unconfirmed last delivery on load: not confirmed, with the fix", async ({ page }) => {
  await fakeBrowserPush(page);
  const fix = "Runner is out of date (0.1.1): run coderhelm update on Dana's MacBook for CoderHelm's own notifications.";
  await open(page, [{ ...MACHINE, last_ok_via: "osascript", last_ok_confirmed: false, fix }, NO_PUSH, EMAIL]);
  const desktop = page.getByTestId("notify-health-desktop");
  await expect(desktop.getByTestId("channel-status")).toHaveText(/^Last sent \d{1,2}:\d{2}\s?[AP]M · not confirmed$/);
  await expect(desktop).toContainText(fix);
});

test("Send a test that no machine answers: not shown, with the machine's line", async ({ page }) => {
  await fakeBrowserPush(page);
  const line = "Dana's MacBook didn't pick it up within 15 seconds. Check it's awake, and run coderhelm status there.";
  await open(page, [MACHINE, NO_PUSH, EMAIL], {
    desktopTest: { statuses: [{ id: "test:01JTEST", done: true, machines: [{ name: "Dana's MacBook", state: "missed", line }] }] },
  });
  const desktop = page.getByTestId("notify-health-desktop");
  await desktop.getByRole("button", { name: "Send a test" }).click();
  await expect(desktop.getByTestId("channel-status")).toHaveText(/· not shown$/);
  await expect(desktop.getByTestId("desktop-test-line")).toHaveText(line);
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
  await expect(push.getByTestId("push-unblock")).toContainText("chrome://settings/content/notifications");
  await expect(push.getByRole("button")).toHaveCount(0);
});

// Each answer the browser can give to the click, with a stand-in
// PushManager, and what the row then says.
test("turn on, the person allows: on in this browser, subscribed once", async ({ page }) => {
  await fakeBrowserPush(page, { answer: "granted" });
  const db = await open(page, [MACHINE, NO_PUSH, EMAIL]);
  const push = page.getByTestId("notify-health-push");
  const button = push.getByRole("button", { name: "Turn on in this browser" });
  await expect(button).toBeEnabled();
  await button.click();
  await expect(push).toContainText("On in this browser (Mac, Chrome)");
  await expect(push).toContainText("allow Google Chrome in System Settings > Notifications");
  expect(await asks(page)).toBe(1);
  expect(db.calls.filter((c) => c.method === "POST" && c.path === "/api/local-runs/push/subscriptions").length).toBe(1);
});

test("turn on, the person blocks: the steps to allow it, never silently off", async ({ page }) => {
  await fakeBrowserPush(page, { answer: "denied" });
  const db = await open(page, [MACHINE, NO_PUSH, EMAIL]);
  const push = page.getByTestId("notify-health-push");
  await push.getByRole("button", { name: "Turn on in this browser" }).click();
  await expect(push.getByTestId("push-unblock")).toContainText("Notifications are blocked for CoderHelm in this browser. Click the icon at the left of the address bar");
  await expect(push.getByRole("button")).toHaveCount(0);
  expect(db.calls.some((c) => c.path === "/api/local-runs/push/subscriptions")).toBe(false);
});

test("turn on, the browser's question goes away unanswered (Chrome's quiet chip): says how to answer it, and can try again", async ({ page }) => {
  await fakeBrowserPush(page, { answer: "default" });
  const db = await open(page, [MACHINE, NO_PUSH, EMAIL]);
  const push = page.getByTestId("notify-health-push");
  await push.getByRole("button", { name: "Turn on in this browser" }).click();
  await expect(push.getByTestId("push-note")).toHaveText(/^Chrome hid its question: .*bell with a line through it.*choose Allow, then click Turn on again\.$/);
  await expect(push).toContainText("Not on in this browser (Mac, Chrome) yet");
  const again = push.getByRole("button", { name: "Turn on again" });
  await expect(again).toBeEnabled();
  await again.click();
  await expect.poll(() => asks(page)).toBe(2);
  expect(db.calls.some((c) => c.path === "/api/local-runs/push/subscriptions")).toBe(false);
});

test("turn on, a browser without Web Push: the page says it can't", async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as unknown as Record<string, unknown>).PushManager;
  });
  await open(page, [MACHINE, NO_PUSH, EMAIL]);
  const push = page.getByTestId("notify-health-push");
  await expect(push).toContainText("This browser can’t show notifications.");
  await expect(push.getByRole("button", { name: "Turn on in this browser" })).toHaveCount(0);
});

test("turn on, the push service fails: the reason stays on the row", async ({ page }) => {
  await fakeBrowserPush(page, { answer: "granted" });
  await page.addInitScript(() => {
    const sw = navigator.serviceWorker;
    const reg = {
      pushManager: {
        getSubscription: async () => null,
        subscribe: async () => {
          throw new DOMException("Registration failed - push service error", "AbortError");
        },
      },
    };
    sw.register = (async () => reg) as unknown as typeof sw.register;
    Object.defineProperty(sw, "ready", { configurable: true, get: () => Promise.resolve(reg) });
  });
  await open(page, [MACHINE, NO_PUSH, EMAIL]);
  const push = page.getByTestId("notify-health-push");
  await push.getByRole("button", { name: "Turn on in this browser" }).click();
  await expect(push.getByTestId("push-note")).toHaveText("Chrome couldn't reach its push service. Check your connection, then click Turn on again.");
  await expect(push.getByRole("button", { name: "Turn on again" })).toBeVisible();
});

test("email failed: the reason and the time, in one status", async ({ page }) => {
  await fakeBrowserPush(page);
  await open(page, [MACHINE, NO_PUSH, EMAIL_FAILED]);
  const email = page.getByTestId("notify-health-email");
  await expect(email).toContainText("dana@acme.dev");
  await expect(email).toContainText("The address bounced.");
  // Three hours ago is "yesterday" between midnight and 3 AM in the page's time zone.
  await expect(email.getByTestId("channel-status")).toHaveText(/^Last try (yesterday )?\d{1,2}:\d{2}\s?[AP]M · failed$/);
  await expect(email.getByRole("button", { name: "Send a test" })).toBeVisible();
});

test("the moments, quiet hours and digest still save", async ({ page }) => {
  await fakeBrowserPush(page);
  const db = await open(page, [MACHINE, PHONE_PUSH, EMAIL]);
  const puts = () => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/notifications");
  await page.getByRole("checkbox", { name: "Needs your answer: Email" }).uncheck();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/notifications").length).toBe(1);
  // The defaults they were made from go back as they came.
  expect((puts()[0].body as { defaults?: number }).defaults).toBe(2);
  await page.getByRole("checkbox", { name: "Plan ready: Browser and phone" }).check();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/notifications").length).toBe(2);
  // The digest is off until you turn it on; its column shows then.
  const digest = page.getByRole("switch", { name: "Daily digest" });
  await expect(digest).not.toBeChecked();
  await expect(page.getByRole("columnheader", { name: "Digest" })).toHaveCount(0);
  await digest.click();
  await expect.poll(() => puts().length).toBe(3);
  await expect(page.getByRole("columnheader", { name: "Digest" })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Pull request ready: Digest" })).toBeChecked();
});

test("email is offered only for what needs you, and the row says when it comes", async ({ page }) => {
  await fakeBrowserPush(page);
  await open(page, [MACHINE, PHONE_PUSH, EMAIL]);
  await expect(page.getByTestId("notify-health-email")).toContainText("Only when a run still needs you after 30 minutes");
  const offered = await page.getByRole("checkbox", { name: /: Email$/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  expect(offered).toEqual(["Needs your answer: Email", "Stopped or refused: Email"]);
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
        const ctx = await page.context().browser()!.newContext({ viewport: vp, userAgent: MAC_CHROME, locale: "en-US", timezoneId: "America/New_York", deviceScaleFactor: 2, reducedMotion: "reduce" });
        const p = await ctx.newPage();
        await setPictureFont(p);
        await p.clock.install({ time: NOON });
        await fakeBrowserPush(p, { subscribed });
        // The bell with two unread, as on a day with runs (invented).
        const at = ago;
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

// Safari and Firefox on a Mac name their own settings when they block.
for (const [name, ua, says, dismissed] of [
  ["Safari", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15", "Safari > Settings > Websites > Notifications", "Safari closed its question without an answer. Click Turn on again and choose Allow."],
  ["Firefox", "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.7; rv:133.0) Gecko/20100101 Firefox/133.0", "clear Blocked next to Send notifications", "Firefox closed its question. Click the notification icon at the left of the address bar and choose Allow, or click Turn on again."],
] as const) {
  test.describe(`${name} on a Mac`, () => {
    test.use({ userAgent: ua });
    test(`${name}: blocked says where in ${name} to allow it`, async ({ page }) => {
      await fakeBrowserPush(page, { answer: "denied" });
      await open(page, [MACHINE, NO_PUSH, EMAIL]);
      const push = page.getByTestId("notify-health-push");
      await expect(push).toContainText(`Not on in this browser (Mac, ${name}) yet`);
      await push.getByRole("button", { name: "Turn on in this browser" }).click();
      await expect(push.getByTestId("push-unblock")).toContainText(says);
    });
    test(`${name}: a question closed without an answer says so`, async ({ page }) => {
      await fakeBrowserPush(page, { answer: "default" });
      await open(page, [MACHINE, NO_PUSH, EMAIL]);
      const push = page.getByTestId("notify-health-push");
      await push.getByRole("button", { name: "Turn on in this browser" }).click();
      await expect(push.getByTestId("push-note")).toHaveText(dismissed);
    });
  });
}

// macOS keeps CoderHelm's notifications off on the Mac (its heartbeat says
// so): the row says it plainly, offers to open the Mac's settings, and
// "Send a test" waits until they are on.
const OFF_MAC = { device_id: "dev_mac", name: "Dana's MacBook", permission: "denied", can_open: true, online: true };
const MACHINE_OFF = { ...MACHINE, off_in_macos: [OFF_MAC] };

test("off in macOS: the row says so, Send a test waits, and Open settings asks the Mac", async ({ page }) => {
  await fakeBrowserPush(page);
  const db = await open(page, [MACHINE_OFF, NO_PUSH, EMAIL], {
    openSettings: {
      statuses: [
        { id: "settings:01JOPEN", done: false, machines: [{ name: "Dana's MacBook", state: "taken" }] },
        { id: "settings:01JOPEN", done: true, machines: [{ name: "Dana's MacBook", state: "delivered", via: "settings" }] },
      ],
      healthAfter: [MACHINE, NO_PUSH, EMAIL],
    },
  });
  const desktop = page.getByTestId("notify-health-desktop");
  await expect(desktop.getByTestId("channel-status")).toHaveText("Off in macOS");
  await expect(desktop.getByTestId("desktop-off")).toHaveText(
    "Off in macOS on Dana's MacBook: open settings on your Mac and turn on Allow notifications for CoderHelm. Or, in a terminal on that Mac, run coderhelm notifications fix.",
  );
  const send = desktop.getByRole("button", { name: "Send a test" });
  await expect(send).toBeDisabled();
  await expect(send).toHaveAttribute("title", "Turn notifications on in macOS first");
  await expect(send).toHaveAccessibleDescription("Send a test waits until notifications are on in macOS.");
  await desktop.getByRole("button", { name: "Open settings on my Mac" }).click();
  await expect(desktop.getByTestId("open-settings-line")).toHaveText(
    "System Settings is open on Dana's MacBook: turn on Allow notifications for CoderHelm and choose Banners.",
  );
  expect(db.calls.some((c) => c.method === "POST" && c.path === "/api/local-runs/notifications/open-settings" && (c.body as { device_id?: string }).device_id === "dev_mac")).toBe(true);
  // The Mac's next heartbeat says allowed: the row clears and the test is back.
  await expect(page.getByText("Notifications are on for CoderHelm on Dana's MacBook")).toBeVisible({ timeout: 10_000 });
  await expect(desktop.getByTestId("desktop-off")).toHaveCount(0);
  await expect(desktop.getByTestId("channel-status")).toHaveText(SENT_AT);
  await expect(send).toBeEnabled();
});

test("off in macOS on a Mac whose CoderHelm is too old: no button that can't work, the update and the command instead", async ({ page }) => {
  await fakeBrowserPush(page);
  await open(page, [{ ...MACHINE, off_in_macos: [{ ...OFF_MAC, can_open: false }] }, NO_PUSH, EMAIL]);
  const desktop = page.getByTestId("notify-health-desktop");
  await expect(desktop.getByTestId("open-settings")).toHaveCount(0);
  await expect(desktop.getByTestId("desktop-off")).toContainText("run coderhelm update there");
  await expect(desktop.getByTestId("desktop-off")).toContainText("coderhelm notifications fix");
});

test("not asked yet in macOS: the command that asks, no settings button", async ({ page }) => {
  await fakeBrowserPush(page);
  await open(page, [{ ...MACHINE, off_in_macos: [{ ...OFF_MAC, permission: "not_asked" }] }, NO_PUSH, EMAIL]);
  const desktop = page.getByTestId("notify-health-desktop");
  await expect(desktop.getByTestId("channel-status")).toHaveText("Off in macOS");
  await expect(desktop.getByTestId("desktop-off")).toHaveText("Not allowed in macOS yet on Dana's MacBook: in a terminal there, run coderhelm notifications fix and choose Allow.");
  await expect(desktop.getByTestId("open-settings")).toHaveCount(0);
  await expect(desktop.getByRole("button", { name: "Send a test" })).toBeDisabled();
});

test("Open settings on a Mac that doesn't answer: a clear line, never a button that spins", async ({ page }) => {
  await fakeBrowserPush(page);
  await open(page, [MACHINE_OFF, NO_PUSH, EMAIL], {
    openSettings: { statuses: [{ id: "settings:01JOPEN", done: true, machines: [{ name: "Dana's MacBook", state: "missed", line: "Dana's MacBook didn't pick it up within 15 seconds. Check it's awake, and run coderhelm status there." }] }] },
  });
  const desktop = page.getByTestId("notify-health-desktop");
  await desktop.getByRole("button", { name: "Open settings on my Mac" }).click();
  await expect(desktop.getByTestId("open-settings-line")).toHaveText("Dana's MacBook didn't pick it up within 15 seconds. Check it's awake, and run coderhelm status there.");
  await expect(desktop.getByRole("button", { name: "Open settings on my Mac" })).toBeEnabled();
});

test("Send a test the server never finishes: the row stops saying Sending within 20 seconds and says why", async ({ page }) => {
  await fakeBrowserPush(page);
  await open(page, [MACHINE, NO_PUSH, EMAIL], {
    desktopTest: { statuses: [{ id: "test:01JTEST", done: false, machines: [{ name: "Dana's MacBook", state: "taken" }] }] },
  });
  const desktop = page.getByTestId("notify-health-desktop");
  const started = Date.now();
  await desktop.getByRole("button", { name: "Send a test" }).click();
  await expect(desktop.getByTestId("channel-status")).toHaveText("Sending a test to Dana's MacBook...");
  await expect(desktop.getByTestId("channel-status")).toHaveText(/^Last try \d{1,2}:\d{2}\s?[AP]M · not shown$/, { timeout: 25_000 });
  expect(Date.now() - started).toBeLessThan(23_000);
  await expect(desktop.getByTestId("desktop-test-line")).toHaveText("Dana's MacBook didn't answer within 15 seconds. Check it's awake, and run coderhelm status there.");
});

test("Send a test whose status reads all fail: still a clear result, not Sending forever", async ({ page }) => {
  await fakeBrowserPush(page);
  await open(page, [MACHINE, NO_PUSH, EMAIL]);
  await page.route("**/api/local-runs/notifications/test/**", (route) => route.fulfill({ status: 502, body: "bad gateway" }));
  const desktop = page.getByTestId("notify-health-desktop");
  await desktop.getByRole("button", { name: "Send a test" }).click();
  await expect(desktop.getByTestId("channel-status")).toHaveText(/· not shown$/, { timeout: 25_000 });
  await expect(desktop.getByTestId("desktop-test-line")).toContainText("didn't answer within 15 seconds");
});
