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

test("nothing reaches Google before a choice; Accept loads the tag with every storage denied by default", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const google = await serveAsSite(context, baseURL!);
  const page = await context.newPage();
  await page.goto(`${SITE}/`);
  const banner = page.getByTestId("cookie-banner");
  await expect(banner).toBeVisible();
  // Plain words, not a question.
  await expect(banner).toContainText("We use optional analytics cookies to understand how people use this site. Reject them and we won't set any.");
  await expect(banner.getByRole("link", { name: "Cookies we use" })).toHaveAttribute("href", "/privacy/#cookies");
  const reject = banner.getByRole("button", { name: "Reject" });
  const accept = banner.getByRole("button", { name: "Accept" });
  // Equal: the same look, side by side.
  expect(await reject.getAttribute("class")).toBe(await accept.getAttribute("class"));
  await page.waitForTimeout(1500);
  expect(google).toEqual([]);
  expect(await gaCookies(context)).toEqual([]);

  await accept.click();
  await expect(banner).toBeHidden();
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

test("Reject loads nothing, now or on the next visit; Cookie settings in the footer reopens the choice and a later Reject clears the cookies", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const google = await serveAsSite(context, baseURL!);
  const page = await context.newPage();
  await page.goto(`${SITE}/`);
  await page.getByTestId("cookie-banner").getByRole("button", { name: "Reject" }).click();
  await expect(page.getByTestId("cookie-banner")).toBeHidden();
  await page.goto(`${SITE}/privacy/`);
  await page.waitForTimeout(1500);
  await expect(page.getByTestId("cookie-banner")).toBeHidden();
  expect(google).toEqual([]);
  expect(await gaCookies(context)).toEqual([]);

  // Change of mind, and back again.
  await page.getByRole("contentinfo").getByRole("button", { name: "Cookie settings" }).click();
  await expect(page.getByTestId("cookie-banner")).toBeVisible();
  await page.getByTestId("cookie-banner").getByRole("button", { name: "Accept" }).click();
  await expect.poll(async () => (await gaCookies(context)).length).toBeGreaterThan(0);
  await page.getByRole("contentinfo").getByRole("button", { name: "Cookie settings" }).click();
  await page.getByTestId("cookie-banner").getByRole("button", { name: "Reject" }).click();
  await expect.poll(async () => (await gaCookies(context)).length).toBe(0);
  expect(await page.evaluate(() => (window as unknown as Record<string, unknown>)["ga-disable-G-T14Q1LDRC0"])).toBe(true);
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
