import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// The notices above every page: the most urgent shows, and "2 more notices"
// is a real button that opens the rest in place, each with its own actions
// and X. Dismissing one brings up the next and the count follows. A limit
// notice says in plain words which tokens it counts ("cached reads", with a
// line on what they are) and what the reader can do. On a phone the text
// wraps and the buttons stay on screen. Every API call is answered here.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

test.use({ timezoneId: "America/New_York", locale: "en-US", colorScheme: "dark" });

const MONTH = "2026-12";
type Limit = { kind: string; max: number; used: number; warn_level?: number; projected_at?: string | null };
const CACHED_80: Limit = { kind: "cache_read", max: 2_400_000_000, used: 1_950_000_000, warn_level: 80, projected_at: "2026-12-20T18:41:00Z" };
const CACHED_REACHED: Limit = { kind: "cache_read", max: 2_400_000_000, used: 2_410_000_000, warn_level: 100 };

function usage(limits: Limit[]) {
  const used = limits[0]?.used ?? 0;
  return { month: MONTH, total_tokens: used, tokens_in: 0, tokens_out: 0, cache_read_tokens: used, cache_write_tokens: 0, total_runs: 4, max_tokens: 0, limits };
}

const SITE = [
  {
    id: "checks-permission",
    type: "warning",
    message: "The GitHub App asks for one more permission, to read check results. Accept it on GitHub so reviews can see which checks failed on a pull request.",
    dismissible: true,
    link_text: "Accept on GitHub",
    link_url: "https://github.com/settings/installations",
  },
  { id: "upkeep-sunday", type: "info", message: "Upkeep on Sunday from 02:00 to 03:00 UTC: runs started then wait and start right after.", dismissible: true },
];

async function mockApi(page: Page, { role = "admin", limits = [CACHED_80], site = 0 }: { role?: string; limits?: Limit[]; site?: number } = {}) {
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "sam", email: "sam@example.com", avatar_url: "", role });
    if (p === "/api/usage") return json(route, usage(limits));
    if (p === "/api/banners") return json(route, { banners: SITE.slice(0, site) });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/repos") return json(route, { repos: [{ name: "acme/bookstore-web", enabled: true, ticket_source: "github" }] });
    if (p === "/api/plugins/catalog") return json(route, { plugins: [] });
    if (p === "/api/runs") return json(route, { runs: [], next: null });
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
}

const stack = (page: Page) => page.getByTestId("notice-stack");
const toggle = (page: Page) => page.getByTestId("notice-stack-toggle");

test("one notice: plain words for the tokens, what they are, and what an admin can do", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  const warn = page.getByTestId("token-limit-warn-banner");
  await expect(warn).toContainText("80% of this month's limit on cached reads is used: 1.95B of 2.4B");
  await expect(warn).toContainText("Raise the limit to keep runs going.");
  await expect(warn.getByRole("link", { name: "Raise the limit" })).toHaveAttribute("href", /\/settings\/budget\/?$/);
  // Nothing waits, so there is no "more" button.
  await expect(toggle(page)).toHaveCount(0);
  await expect(stack(page)).toHaveAttribute("aria-label", "1 notice");
  // "cached reads" is a button with one line on what they are.
  const term = warn.getByTestId("token-limit-term");
  await expect(term).toHaveText("cached reads");
  await term.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("token-limit-term-text")).toContainText("The cheapest kind of token.");
});

test("three notices: the button says how many wait, opens them in place, and folds them again", async ({ page }) => {
  await mockApi(page, { site: 2 });
  await page.goto("/");
  await expect(page.getByTestId("token-limit-warn-banner")).toBeVisible();
  const more = toggle(page);
  await expect(more).toHaveText("2 more notices");
  await expect(more).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "2 more notices" })).toBeVisible();
  await expect(page.getByTestId("site-banner")).toHaveCount(0);
  // From the keyboard.
  await more.focus();
  await page.keyboard.press("Enter");
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(more).toHaveText("Show fewer");
  const site = page.getByTestId("site-banner");
  await expect(site).toHaveCount(2);
  await expect(site.first()).toContainText("The GitHub App asks for one more permission");
  await expect(site.first().getByRole("link", { name: "Accept on GitHub" })).toBeVisible();
  await expect(site.nth(1)).toContainText("Upkeep on Sunday");
  // Each has its own X.
  await expect(stack(page).getByRole("button", { name: "Dismiss this message" })).toHaveCount(3);
  await more.click();
  await expect(more).toHaveText("2 more notices");
  await expect(page.getByTestId("site-banner")).toHaveCount(0);
});

test("dismissing one shows the next and the count follows, down to none", async ({ page }) => {
  await mockApi(page, { site: 2 });
  await page.goto("/");
  await expect(toggle(page)).toHaveText("2 more notices");
  await page.getByTestId("token-limit-warn-banner").getByRole("button", { name: "Dismiss this message" }).click();
  const site = page.getByTestId("site-banner");
  await expect(site).toHaveCount(1);
  await expect(site).toContainText("The GitHub App asks for one more permission");
  await expect(toggle(page)).toHaveText("1 more notice");
  await expect(stack(page)).toHaveAttribute("aria-label", "2 notices");
  // Opened, dismissing from the list keeps the rest open.
  await toggle(page).click();
  await expect(site).toHaveCount(2);
  await site.first().getByRole("button", { name: "Dismiss this message" }).click();
  await expect(site).toHaveCount(1);
  await expect(site).toContainText("Upkeep on Sunday");
  await expect(toggle(page)).toHaveCount(0);
  await site.getByRole("button", { name: "Dismiss this message" }).click();
  await expect(stack(page)).toHaveCount(0);
  // Gone after a reload too.
  await page.reload();
  await expect(page.getByTestId("main-nav")).toBeVisible();
  await expect(stack(page)).toHaveCount(0);
});

test("a member at a reached limit is told to ask an admin", async ({ page }) => {
  await mockApi(page, { role: "member", limits: [CACHED_REACHED] });
  await page.goto("/");
  const reached = page.getByTestId("token-limit-banner");
  await expect(reached).toContainText("This month's limit on cached reads is used up, so new runs are paused");
  await expect(reached).toContainText("Ask an admin to raise it.");
  await expect(reached.getByRole("link", { name: "Raise the limit" })).toHaveCount(0);
  await expect(reached.getByRole("link", { name: "See usage" })).toBeVisible();
});

test("on a phone the text wraps, Show details opens it, and no button leaves the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockApi(page, { site: 2 });
  await page.goto("/");
  const warn = page.getByTestId("token-limit-warn-banner");
  await expect(warn).toBeVisible();
  for (const name of ["Raise the limit", "2 more notices", "Dismiss this message"]) {
    const box = await warn.getByRole(name === "Raise the limit" ? "link" : "button", { name }).boundingBox();
    expect(box, name).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // The folded text is cut to two lines, so Show details is offered and opens all of it.
  const details = warn.getByTestId("notice-details");
  await expect(details).toHaveText("Show details");
  await details.click();
  await expect(details).toHaveText("Hide details");
  await expect(details).toHaveAttribute("aria-expanded", "true");
  await expect(warn.getByText(/Runs that reach it pause/)).toBeVisible();
});

// The pictures for review: 1, 2 and 3 notices at desktop and phone widths,
// and three opened.
test.describe("screens", () => {
  for (const width of [1440, 390]) {
    for (const n of [1, 2, 3]) {
      test(`${n} notice${n > 1 ? "s" : ""} at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: width > 600 ? 900 : 844 });
        await mockApi(page, { site: n - 1 });
        await page.goto("/");
        await expect(page.getByTestId("token-limit-warn-banner")).toBeVisible();
        await page.waitForTimeout(400);
        fs.mkdirSync(SHOTS_DIR, { recursive: true });
        const clip = { x: 0, y: 0, width, height: width > 600 ? 360 : 640 };
        await page.screenshot({ path: path.join(SHOTS_DIR, `notices-${n}-${width}.png`), clip });
        if (n === 3) {
          await toggle(page).click();
          await expect(page.getByTestId("site-banner")).toHaveCount(2);
          await page.waitForTimeout(200);
          await page.screenshot({ path: path.join(SHOTS_DIR, `notices-${n}-open-${width}.png`), clip: { ...clip, height: width > 600 ? 420 : 844 } });
        }
      });
    }
  }
});
