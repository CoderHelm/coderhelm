import { expect, test, type BrowserContext, type Route } from "@playwright/test";

// Google Analytics on app.coderhelm.com (components/google-analytics.tsx),
// only after the person accepts in the cookie banner (lib/consent.ts): a page
// view on the first load and on every client-side route change, with the
// address cut to origin and path. Before a choice and after Reject nothing
// loads. A self-hosted install, and any other host, loads nothing and shows
// no banner. The built dashboard is served as app.coderhelm.com;
// Google's tag is answered here with an empty script, so the page views are
// read from the dataLayer it would have sent.

const APP = "https://app.coderhelm.com";

type Sent = { tag: string[] };

async function serveAsApp(context: BrowserContext, baseURL: string, runtimeConfig: string | null): Promise<Sent> {
  const sent: Sent = { tag: [] };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  const api = async (route: Route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "an-admin", email: "admin@coderhelm.com", avatar_url: "", role: "owner" });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    return json(route, { error: "Not mocked" }, 404);
  };
  await context.route((u) => /^\/(api|auth)\//.test(u.pathname), api);
  await context.route(`${APP}/**`, async (route) => {
    const u = new URL(route.request().url());
    if (/^\/(api|auth)\//.test(u.pathname)) return api(route);
    if (u.pathname === "/runtime-config.js" && runtimeConfig !== null) {
      return route.fulfill({ contentType: "text/javascript", body: runtimeConfig });
    }
    const response = await route.fetch({ url: `${baseURL}${u.pathname}${u.search}` });
    await route.fulfill({ response });
  });
  await context.route("https://www.googletagmanager.com/**", (route) => {
    sent.tag.push(route.request().url());
    return route.fulfill({ contentType: "text/javascript", body: "" });
  });
  await context.route(/google-analytics\.com|analytics\.google\.com/, (route) => {
    sent.tag.push(route.request().url());
    return route.fulfill({ status: 204 });
  });
  return sent;
}

/** The page_view events gtag was given, as page_location values. */
const pageViews = () =>
  ((window as unknown as { dataLayer?: IArguments[] }).dataLayer ?? [])
    .map((a) => Array.from(a))
    .filter((a) => a[0] === "event" && a[1] === "page_view")
    .map((a) => (a[2] as { page_location: string }).page_location);

/** The Consent Mode commands gtag was given, in order. */
const consentCalls = () =>
  ((window as unknown as { dataLayer?: IArguments[] }).dataLayer ?? [])
    .map((a) => Array.from(a))
    .filter((a) => a[0] === "consent")
    .map((a) => [a[1], a[2]]);

test("app.coderhelm.com: nothing loads before a choice; after Accept, page views on the first load and on client-side route changes, origin and path only", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const sent = await serveAsApp(context, baseURL!, null);
  const page = await context.newPage();
  await page.goto(`${APP}/?tab=secret&id=abc#frag`);
  const banner = page.getByTestId("cookie-banner");
  await expect(banner).toBeVisible();
  await expect(banner.getByRole("heading", { name: "Cookie settings" })).toBeVisible();
  await expect(banner).toContainText("We use optional analytics cookies to understand how people use CoderHelm. Reject them and we won't set any.");
  // Focus starts on the card; Tab then runs link, Customize, Reject all, Accept all.
  await expect(banner).toBeFocused();
  const order: string[] = [];
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    order.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? ""));
  }
  expect(order).toEqual(["Cookies we use", "Customize cookie settings", "Reject all cookies", "Accept all cookies"]);
  // Reject all and Accept all: the same button, the same size, side by side.
  const reject = banner.getByRole("button", { name: "Reject all cookies" });
  const accept = banner.getByRole("button", { name: "Accept all cookies" });
  expect(await reject.getAttribute("class")).toBe(await accept.getAttribute("class"));
  const [r, a] = [await reject.boundingBox(), await accept.boundingBox()];
  expect([Math.round(r!.width), Math.round(r!.height), Math.round(r!.y)]).toEqual([Math.round(a!.width), Math.round(a!.height), Math.round(a!.y)]);
  await page.waitForTimeout(1500);
  expect(sent.tag).toEqual([]);
  expect((await context.cookies()).filter((c) => c.name.startsWith("_ga"))).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { dataLayer?: unknown[] }).dataLayer ?? [])).toEqual([]);

  await accept.click();
  await expect(banner).toBeHidden();
  // Consent Mode v2: every storage denied by default, then analytics (only) granted.
  expect(await page.evaluate(consentCalls)).toEqual([
    ["default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "denied", functionality_storage: "denied", personalization_storage: "denied", security_storage: "denied" }],
    ["update", { analytics_storage: "granted" }],
  ]);
  await expect.poll(() => page.evaluate(pageViews)).toEqual([`${APP}/`]);
  expect(sent.tag).toEqual(["https://www.googletagmanager.com/gtag/js?id=G-6C41CN6BC6"]);
  const config = await page.evaluate(() =>
    ((window as unknown as { dataLayer: IArguments[] }).dataLayer).map((a) => Array.from(a)).filter((a) => a[0] === "config").at(-1)?.[2],
  );
  expect(config).toMatchObject({ send_page_view: false, page_location: `${APP}/`, allow_google_signals: false, allow_ad_personalization_signals: false });

  // A client-side route change is a page view of its own, on the same document.
  await page.getByRole("link", { name: /^Settings(\s|$)/ }).first().click();
  await expect(page).toHaveURL(/\/settings\/?/);
  await expect.poll(() => page.evaluate(pageViews)).toEqual([`${APP}/`, expect.stringMatching(/^https:\/\/app\.coderhelm\.com\/settings\/?$/)]);
  expect(sent.tag).toHaveLength(1);

  // The choice is kept: the next visit loads the tag with no banner.
  await page.reload();
  await expect.poll(() => page.evaluate(pageViews)).toEqual([expect.stringMatching(/^https:\/\/app\.coderhelm\.com\/settings\/?$/)]);
  await expect(page.getByTestId("cookie-banner")).toBeHidden();
  await context.close();
});

test("app.coderhelm.com: Reject all loads nothing; Cookie settings in the account menu reopens the card at its settings, and Save there grants or withdraws", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const sent = await serveAsApp(context, baseURL!, null);
  const page = await context.newPage();
  await page.goto(`${APP}/`);
  await page.getByTestId("cookie-banner").getByRole("button", { name: "Reject all cookies" }).click();
  await expect(page.getByTestId("cookie-banner")).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("coderhelm.cookie-consent") ?? "{}").analytics)).toBe("denied");
  await page.getByRole("link", { name: /^Settings(\s|$)/ }).first().click();
  await page.reload();
  await page.waitForTimeout(1500);
  expect(sent.tag).toEqual([]);
  expect(await page.evaluate(pageViews)).toEqual([]);
  expect((await context.cookies()).filter((c) => c.name.startsWith("_ga"))).toEqual([]);
  await expect(page.getByTestId("cookie-banner")).toBeHidden();

  await page.getByTestId("account-button").click();
  await page.getByRole("menuitem", { name: "Cookie settings" }).click();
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
  await expect.poll(() => page.evaluate(pageViews)).toHaveLength(1);
  expect(sent.tag).toEqual(["https://www.googletagmanager.com/gtag/js?id=G-6C41CN6BC6"]);

  // Withdrawn the same way: the switch shows the choice in force.
  await page.getByTestId("account-button").click();
  await page.getByRole("menuitem", { name: "Cookie settings" }).click();
  await expect(analytics).toHaveAttribute("aria-checked", "true");
  await analytics.press("Space");
  await card.getByRole("button", { name: "Save" }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("coderhelm.cookie-consent") ?? "{}").analytics)).toBe("denied");
  expect(await page.evaluate(() => (window as unknown as Record<string, unknown>)["ga-disable-G-6C41CN6BC6"])).toBe(true);
  await context.close();
});

test("app.coderhelm.com: Customize, analytics off by default; Back returns to Customize; Save with it off loads nothing", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const sent = await serveAsApp(context, baseURL!, null);
  const page = await context.newPage();
  await page.goto(`${APP}/`);
  const card = page.getByTestId("cookie-banner");
  await card.getByRole("button", { name: "Customize cookie settings" }).click();
  await expect(card).toHaveAttribute("data-view", "settings");
  await expect(card.getByRole("switch", { name: "Analytics" })).toHaveAttribute("aria-checked", "false");
  await card.getByRole("button", { name: "Back" }).click();
  await expect(card.getByRole("button", { name: "Customize cookie settings" })).toBeFocused();
  await page.keyboard.press("Enter");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card).toBeHidden();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("coderhelm.cookie-consent") ?? "{}").analytics)).toBe("denied");
  await page.waitForTimeout(1500);
  expect(sent.tag).toEqual([]);
  expect(await page.evaluate(pageViews)).toEqual([]);
  expect((await context.cookies()).filter((c) => c.name.startsWith("_ga"))).toEqual([]);
  await context.close();
});

test("app.coderhelm.com: the card follows the system setting, light or dark", async ({ browser, baseURL }) => {
  for (const colorScheme of ["light", "dark"] as const) {
    const context = await browser.newContext({ colorScheme });
    await serveAsApp(context, baseURL!, null);
    const page = await context.newPage();
    await page.goto(`${APP}/`);
    await expect(page.getByTestId("cookie-banner")).toHaveAttribute("data-theme", colorScheme);
    const bg = await page.getByTestId("cookie-banner").evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe(colorScheme === "light" ? "rgb(255, 255, 255)" : "rgb(24, 24, 27)");
    await context.close();
  }
});

test("a self-hosted install never loads Google's tag, even on app.coderhelm.com", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const sent = await serveAsApp(context, baseURL!, 'window.__CODERHELM_CONFIG__ = { apiUrl: "", streamUrl: "", selfHosted: true };');
  const page = await context.newPage();
  await page.goto(`${APP}/`);
  await expect(page.locator("body")).toBeVisible();
  await page.waitForTimeout(1500);
  expect(sent.tag).toEqual([]);
  expect(await page.evaluate(pageViews)).toEqual([]);
  await context.close();
});

test("localhost and previews never load Google's tag", async ({ page }) => {
  const tag: string[] = [];
  await page.route(/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/, (route) => {
    tag.push(route.request().url());
    return route.abort();
  });
  await page.route((u) => /^\/(api|auth)\//.test(u.pathname), (route) => route.fulfill({ status: 401, contentType: "application/json", body: "{}" }));
  await page.goto("/");
  await page.waitForTimeout(1500);
  expect(tag).toEqual([]);
});

test("on a phone the cookie card spans the width and sits above the bottom tab bar, never over it", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await serveAsApp(context, baseURL!, null);
  const page = await context.newPage();
  await page.goto(`${APP}/`);
  const banner = page.getByTestId("cookie-banner");
  const bar = page.getByTestId("phone-bar");
  await expect(banner).toBeVisible();
  await expect(bar).toBeVisible();
  await expect.poll(async () => {
    const b = await banner.boundingBox();
    const t = await bar.boundingBox();
    return b && t ? Math.round(t.y - (b.y + b.height)) : -1;
  }).toBeGreaterThanOrEqual(0);
  const b = (await banner.boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(12);
  expect(Math.round(390 - (b.x + b.width))).toBe(Math.round(b.x));
  // Its settings too.
  await banner.getByRole("button", { name: "Customize cookie settings" }).click();
  await expect.poll(async () => {
    const c = await banner.boundingBox();
    const t = await bar.boundingBox();
    return c && t ? Math.round(t.y - (c.y + c.height)) : -1;
  }).toBeGreaterThanOrEqual(0);
  await context.close();
});
