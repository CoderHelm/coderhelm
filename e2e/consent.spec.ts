import { expect, test, type BrowserContext } from "@playwright/test";

// The cookie choice on coderhelm.com (components/Consent.tsx, lib/consent.ts).
// The built site is served as https://coderhelm.com. Before a choice, and
// after Reject, Google's tag is never requested and no _ga cookie exists.
// After Accept the tag loads under Consent Mode v2, every storage denied by
// default and analytics alone granted. Google's real tag runs, so the cookies
// it sets are the real ones; its hits are answered here and never reach Google.

const SITE = "https://coderhelm.com";

async function serveAsSite(context: BrowserContext, baseURL: string) {
  const google: string[] = [];
  await context.route(`${SITE}/**`, async (route) => {
    const u = new URL(route.request().url());
    const response = await route.fetch({ url: `${baseURL}${u.pathname}${u.search}` });
    await route.fulfill({ response });
  });
  await context.route(/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/, async (route) => {
    const url = route.request().url();
    google.push(url);
    if (url.includes("/gtag/js")) return route.continue();
    return route.fulfill({ status: 204 });
  });
  return google;
}

const gaCookies = async (context: BrowserContext) => (await context.cookies()).filter((c) => c.name === "_ga" || c.name.startsWith("_ga_"));

test("nothing reaches Google before a choice; Accept all loads the tag with every storage denied by default", async ({ browser, baseURL, browserName }) => {
  const context = await browser.newContext();
  const google = await serveAsSite(context, baseURL!);
  const page = await context.newPage();
  await page.goto(`${SITE}/`);
  const card = page.getByTestId("cookie-banner");
  await expect(card).toBeVisible();
  await expect(card.getByRole("heading", { name: "Cookie settings" })).toBeVisible();
  // Plain words, not a question.
  await expect(card).toContainText("We use optional analytics cookies to understand how people use this site. Reject them and we won't set any.");
  await expect(card.getByRole("link", { name: "Cookies we use" })).toHaveAttribute("href", "/privacy/#cookies");
  // Focus starts on the card, then runs Cookies we use, Customize, Reject all, Accept all.
  // (Safari's Tab skips links and buttons unless the visitor turns that on.)
  await expect(card).toBeFocused();
  if (browserName === "chromium") {
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      order.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ""));
    }
    expect(order).toEqual(["Cookies we use", "Customize cookie settings", "Reject all cookies", "Accept all cookies"]);
  }
  const reject = card.getByRole("button", { name: "Reject all cookies" });
  const accept = card.getByRole("button", { name: "Accept all cookies" });
  // Equal: the same look and the same size, side by side.
  expect(await reject.getAttribute("class")).toBe(await accept.getAttribute("class"));
  const [r, a] = [await reject.boundingBox(), await accept.boundingBox()];
  expect(Math.round(r!.width)).toBe(Math.round(a!.width));
  expect(Math.round(r!.height)).toBe(Math.round(a!.height));
  expect(Math.round(r!.y)).toBe(Math.round(a!.y));
  await page.waitForTimeout(1500);
  expect(google).toEqual([]);
  expect(await gaCookies(context)).toEqual([]);

  await accept.click();
  await expect(card).toBeHidden();
  await expect.poll(() => google.some((u) => u.includes("/gtag/js?id=G-T14Q1LDRC0"))).toBe(true);
  const consent = await page.evaluate(() =>
    ((window as unknown as { dataLayer: IArguments[] }).dataLayer)
      .map((a) => Array.from(a))
      .filter((a) => a[0] === "consent")
      .map((a) => [a[1], a[2]]),
  );
  expect(consent[0]).toEqual([
    "default",
    { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied", functionality_storage: "denied", personalization_storage: "denied", security_storage: "denied" },
  ]);
  expect(consent[1]).toEqual(["update", { analytics_storage: "granted" }]);
  await expect.poll(async () => (await gaCookies(context)).map((c) => c.name).sort()).toEqual(["_ga", "_ga_T14Q1LDRC0"]);
  await context.close();
});

test("Reject all loads nothing, now or on the next visit; Cookie settings in the footer reopens the card at its settings", async ({ browser, baseURL, browserName }) => {
  const context = await browser.newContext();
  const google = await serveAsSite(context, baseURL!);
  const page = await context.newPage();
  await page.goto(`${SITE}/`);
  await page.getByTestId("cookie-banner").getByRole("button", { name: "Reject all cookies" }).click();
  await expect(page.getByTestId("cookie-banner")).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("coderhelm.cookie-consent") ?? "{}").analytics)).toBe("denied");
  await page.goto(`${SITE}/privacy/`);
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("cookie-banner")).toBeHidden();
  expect(google).toEqual([]);
  expect(await gaCookies(context)).toEqual([]);

  // Change of mind from the footer: the card opens at the two rows, analytics off.
  const footerLink = page.getByRole("contentinfo").getByRole("button", { name: "Cookie settings" });
  await footerLink.click();
  const card = page.getByTestId("cookie-banner");
  await expect(card).toHaveAttribute("data-view", "settings");
  await expect(card).toBeFocused();
  await expect(card).toContainText("Necessary");
  await expect(card).toContainText("Always on");
  const analytics = card.getByRole("switch", { name: "Analytics" });
  await expect(analytics).toHaveAttribute("aria-checked", "false");
  await analytics.click();
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card).toBeHidden();
  // Focus returns to the link that opened it (Safari does not focus a clicked button).
  if (browserName === "chromium") await expect(footerLink).toBeFocused();
  await expect.poll(async () => (await gaCookies(context)).length).toBeGreaterThan(0);

  // And back again: the switch shows the choice in force; off and Save clears the cookies.
  await footerLink.click();
  await expect(analytics).toHaveAttribute("aria-checked", "true");
  await analytics.press("Space");
  await expect(analytics).toHaveAttribute("aria-checked", "false");
  await card.getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await gaCookies(context)).length).toBe(0);
  expect(await page.evaluate(() => (window as unknown as Record<string, unknown>)["ga-disable-G-T14Q1LDRC0"])).toBe(true);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("coderhelm.cookie-consent") ?? "{}").analytics)).toBe("denied");
  await context.close();
});

test("Customize: analytics is off by default, Save with it off loads nothing, Back returns to the choice", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const google = await serveAsSite(context, baseURL!);
  const page = await context.newPage();
  await page.goto(`${SITE}/`);
  const card = page.getByTestId("cookie-banner");
  await card.getByRole("button", { name: "Customize cookie settings" }).click();
  await expect(card).toHaveAttribute("data-view", "settings");
  const analytics = card.getByRole("switch", { name: "Analytics" });
  await expect(analytics).toHaveAttribute("aria-checked", "false");
  // Back: the first view again, focus on Customize.
  await card.getByRole("button", { name: "Back" }).click();
  await expect(card).toHaveAttribute("data-view", "choice");
  await expect(card.getByRole("button", { name: "Customize cookie settings" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card).toHaveAttribute("data-view", "settings");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("coderhelm.cookie-consent") ?? "{}").analytics)).toBe("denied");
  await page.waitForTimeout(1500);
  expect(google).toEqual([]);
  expect(await gaCookies(context)).toEqual([]);
  await context.close();
});

test("Customize: analytics turned on and saved loads the tag under Consent Mode v2", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const google = await serveAsSite(context, baseURL!);
  const page = await context.newPage();
  await page.goto(`${SITE}/`);
  const card = page.getByTestId("cookie-banner");
  await card.getByRole("button", { name: "Customize cookie settings" }).click();
  await card.getByRole("switch", { name: "Analytics" }).click();
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("coderhelm.cookie-consent") ?? "{}").analytics)).toBe("granted");
  await expect.poll(() => google.some((u) => u.includes("/gtag/js?id=G-T14Q1LDRC0"))).toBe(true);
  await expect.poll(async () => (await gaCookies(context)).map((c) => c.name).sort()).toEqual(["_ga", "_ga_T14Q1LDRC0"]);
  await context.close();
});

test("on a phone the card spans the width inside safe margins; on a desktop it sits bottom left", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  await serveAsSite(context, baseURL!);
  const page = await context.newPage();
  await page.goto(`${SITE}/`);
  const card = page.getByTestId("cookie-banner");
  await expect(card).toBeVisible();
  for (const [viewport, phone] of [[{ width: 390, height: 844 }, true], [{ width: 1280, height: 800 }, false]] as const) {
    await page.setViewportSize(viewport);
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(12);
    expect(viewport.height - (box.y + box.height)).toBeGreaterThanOrEqual(12);
    if (phone) expect(Math.round(viewport.width - (box.x + box.width))).toBe(Math.round(box.x));
    else expect(box.width).toBeLessThanOrEqual(400);
  }
  await page.waitForLoadState("networkidle");
  await context.close();
});

test("localhost and copies of the site show no banner and load nothing", async ({ page }) => {
  const google: string[] = [];
  await page.route(/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/, (route) => {
    google.push(route.request().url());
    return route.abort();
  });
  await page.goto("/");
  await page.waitForTimeout(1000);
  await expect(page.getByTestId("cookie-banner")).toHaveCount(0);
  expect(google).toEqual([]);
});
