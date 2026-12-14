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
  await expect(banner).toContainText("We use optional analytics cookies to understand how people use CoderHelm. Reject them and we won't set any.");
  // Accept and Reject are the same kind of button, side by side.
  const reject = banner.getByRole("button", { name: "Reject" });
  const accept = banner.getByRole("button", { name: "Accept" });
  expect(await reject.getAttribute("class")).toBe(await accept.getAttribute("class"));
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

test("app.coderhelm.com: Reject loads nothing, and Cookie settings in the account menu reopens the choice", async ({ browser, baseURL }) => {
  const context = await browser.newContext();
  const sent = await serveAsApp(context, baseURL!, null);
  const page = await context.newPage();
  await page.goto(`${APP}/`);
  await page.getByTestId("cookie-banner").getByRole("button", { name: "Reject" }).click();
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
  await expect(page.getByTestId("cookie-banner")).toBeVisible();
  await context.close();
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

test("on a phone the cookie banner sits above the bottom tab bar, never over it", async ({ browser, baseURL }) => {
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
  await context.close();
});
