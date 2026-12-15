import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// The 404 page (src/app/not-found.tsx, components/not-found-view.tsx): any
// address no page answers comes back with a 404 status and the 404 page.
// Signed in, it sits in the app's shell and offers For you, Runs, search and
// back, naming a run, pull request or ticket link when the address shows one.
// Signed out, it stands alone with Sign in and the website. A real page's deep
// link still loads the app. Under E2E_STATIC the server answers the way
// CloudFront does (scripts/serve-out.mjs). Every API call is answered here.

const STATIC = !!process.env.E2E_STATIC;
// The browser keeps its passwords to itself: no keychain prompt on a laptop.
test.use({ launchOptions: { args: ["--use-mock-keychain", "--password-store=basic"] } });
const SHOTS = process.env.E2E_SHOTS_DIR;

async function mockApi(page: Page, { signedIn = true } = {}) {
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/me") {
      if (!signedIn) return route.fulfill({ status: 401, body: "" });
      return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "sam@example.com", avatar_url: "", role: "admin" });
    }
    if (p === "/auth/methods") return json(route, { password: true, google: true, github: true });
    if (p === "/api/usage") return json(route, { month: "2026-12", tokens_in: 0, tokens_out: 0, total_runs: 0, total_tokens: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/runs") return json(route, { runs: [], next: null });
    // Everything else, a run included, is not there.
    return route.fulfill({ status: 404, body: "" });
  });
}

const notFound = (page: Page) => page.getByTestId("not-found");
const line = (page: Page) => page.getByTestId("not-found-line");

test("an unknown address answers 404 with the page in the app's shell", async ({ page }) => {
  await mockApi(page);
  const res = await page.goto("/some/old/page?tab=2");
  if (STATIC) expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(notFound(page)).toHaveAttribute("data-signed-in", "true");
  await expect(page).toHaveTitle("Page not found · CoderHelm");
  // The shell: the sidebar and the top bar's trail.
  await expect(page.getByRole("link", { name: "For you" }).first()).toBeVisible();
  await expect(page.getByTestId("topbar")).toContainText("Page not found");
  // One plain line, and the address that was asked for.
  await expect(line(page)).toHaveText("This page doesn't exist or you don't have access.");
  await expect(page.getByTestId("not-found-path")).toContainText("/some/old/page?tab=2");
  // Where to next.
  const next = page.getByRole("navigation", { name: "Where to next" });
  await expect(next.getByRole("link", { name: "For you" })).toHaveAttribute("href", /^\/foryou\/?$/);
  await expect(next.getByRole("link", { name: "Runs" })).toHaveAttribute("href", "/");
  // Search opens the app's search.
  await next.getByRole("button", { name: /^Search/ }).click();
  await expect(page.getByTestId("command-palette")).toBeVisible();
  await page.keyboard.press("Escape");
  await next.getByRole("link", { name: "Runs" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Runs" })).toBeVisible();
});

test("a run, pull request or ticket link says what it was", async ({ page }) => {
  await mockApi(page);
  const cases: [string, string, string | null][] = [
    ["/runs/01RUN00000000000000000777", "This run may have been removed, or it belongs to another team.", null],
    ["/prs/418", "This pull request may have been closed or removed, or it belongs to another team.", "Pull requests"],
    ["/tickets/WEB-12", "This ticket may have been removed, or it belongs to another team.", "Navigator"],
    ["/WEB-12", "This ticket may have been removed, or it belongs to another team.", "Navigator"],
    ["/plans/old-plan", "This plan may have been deleted, or it belongs to another team.", "Plans"],
  ];
  for (const [address, says, list] of cases) {
    const res = await page.goto(address);
    if (STATIC) expect(res?.status(), address).toBe(404);
    await expect(line(page), address).toHaveText(says);
    const next = page.getByRole("navigation", { name: "Where to next" });
    if (list) await expect(next.getByRole("link", { name: list }), address).toBeVisible();
    await expect(next.getByRole("link", { name: "For you" }), address).toBeVisible();
    await expect(next.getByRole("link", { name: "Runs" }), address).toBeVisible();
  }
});

test("Go back returns to the page the link was followed from", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Runs" })).toBeVisible();
  await page.goto("/runs/gone");
  await page.getByRole("button", { name: "Go back" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1, name: "Runs" })).toBeVisible();
});

test("signed out, the 404 stands alone with Sign in and the website", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  const res = await page.goto("/runs/01RUN00000000000000000777");
  if (STATIC) expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "Page not found" })).toBeVisible();
  await expect(notFound(page)).toHaveAttribute("data-signed-in", "false");
  await expect(page).toHaveTitle("Page not found · CoderHelm");
  // Nothing of the team's: no sign-in form, no menu, no search.
  await expect(line(page)).toHaveText("This page doesn't exist or you don't have access. Sign in to see your team's pages.");
  await expect(page.getByTestId("not-found-path")).toContainText("/runs/01RUN00000000000000000777");
  await expect(page.getByRole("textbox", { name: /email/i })).toHaveCount(0);
  await expect(page.getByTestId("topbar")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "coderhelm.com" })).toHaveAttribute("href", "https://coderhelm.com");
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Continue with Google" })).toBeVisible();
});

test("signed out, a real page still asks to sign in", async ({ page }) => {
  await mockApi(page, { signedIn: false });
  const res = await page.goto("/runs/detail?id=01RUN00000000000000000777");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("link", { name: "Continue with Google" })).toBeVisible();
  await expect(notFound(page)).toHaveCount(0);
});

test("deep links to real pages load the app; a missing script is never HTML", async ({ page, request }) => {
  await mockApi(page);
  for (const address of ["/runs/detail?id=01RUN00000000000000000777", "/runs/detail/?id=01RUN00000000000000000777"]) {
    const res = await page.goto(address);
    expect(res?.status(), address).toBe(200);
    // The run page itself, telling the person the run isn't there.
    await expect(page.getByText("Run not found"), address).toBeVisible();
    await expect(notFound(page), address).toHaveCount(0);
  }
  for (const address of ["/foryou", "/settings/team/", "/prs"]) {
    expect((await request.get(address)).status(), address).toBe(200);
  }
  test.skip(!STATIC, "the static server answers files the way CloudFront does");
  const script = await request.get("/_next/static/chunks/gone-123.js");
  expect(script.status()).toBe(404);
  expect(script.headers()["content-type"]).not.toContain("html");
  for (const address of ["/404/", "/_not-found/", "/errors/404.html/"]) {
    expect((await request.get(address)).status(), address).toBe(404);
  }
});

test("the pixel person holds still under reduced motion", async ({ page }) => {
  await mockApi(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/some/old/page");
  const person = page.getByTestId("pixel-person");
  await expect(person).toBeVisible();
  expect(await person.evaluate((svg) => svg.getAnimations({ subtree: true }).length)).toBe(0);
});

// Screenshots for the pull request, written only when E2E_SHOTS_DIR is set.
const VIEWS = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } };
for (const signedIn of [true, false]) {
  for (const [view, size] of Object.entries(VIEWS)) {
    test(`screenshot: ${signedIn ? "signed in" : "signed out"}, ${view}`, async ({ page }) => {
      test.skip(!SHOTS, "E2E_SHOTS_DIR is not set");
      fs.mkdirSync(SHOTS!, { recursive: true });
      await mockApi(page, { signedIn });
      await page.setViewportSize(size);
      for (const [name, address] of [["run", "/runs/01RUN00000000000000000777"], ["page", "/some/old/page"]]) {
        await page.goto(address);
        await expect(notFound(page)).toBeVisible();
        await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(SHOTS!, `${signedIn ? "signed-in" : "signed-out"}-${view}-${name}.png`) });
      }
    });
  }
}
