import { expect, test } from "@playwright/test";
import { openAccounts, openForYou, type Sent } from "./foryou-data";
import type { ForYou } from "../src/lib/foryou";

// Linking your own GitHub account from For you. Link starts GitHub's real
// authorization (this install's /auth/github with purpose=user_link and the
// page you are on), and the way back lands on that same page and says what
// happened. The API is mocked; GitHub is a stub page.

const DESKTOP = { width: 1440, height: 900 };

/** `/auth/github` answers with GitHub's authorize address, as the gateway does. */
async function stubGithub(page: import("@playwright/test").Page, seen: string[]) {
  await page.route(/\/auth\/github\?/, async (route) => {
    seen.push(route.request().url());
    await route.fulfill({ status: 302, headers: { location: "https://github.com/login/oauth/authorize?client_id=Iv1.test&state=st1" } });
  });
  // Nothing reaches the real GitHub.
  await page.route(/^https:\/\/github\.com\//, (route) => route.abort());
}

/** The browser's request to GitHub's authorize address (the redirect the gateway answers). */
const authorizeRequest = (page: import("@playwright/test").Page) => page.waitForRequest((r) => r.url().startsWith("https://github.com/login/oauth/authorize"));

const noGithub = (b: ForYou) => {
  b.accounts.github = { state: "not_linked", login: null };
  b.viewer.github = null;
};

test("Link on the accounts card starts GitHub's authorization and carries the page you are on", async ({ page }) => {
  const seen: string[] = [];
  await openForYou(page, "busy", DESKTOP, [], { mutate: noGithub });
  await stubGithub(page, seen);
  await page.goto("/foryou/?tab=sprint");
  await openAccounts(page);
  const card = page.getByTestId("fy-accounts");
  await expect(card.getByTestId("fy-acct-github-status")).toHaveText("Not linked");
  await expect(card.getByTestId("fy-accounts-scope")).toHaveText("Only links you. Your team’s GitHub and Jira connections don’t change.");
  const to = authorizeRequest(page);
  await card.getByTestId("fy-link-github").click();
  expect((await to).url()).toContain("state=st1");
  expect(seen).toHaveLength(1);
  const u = new URL(seen[0]);
  expect(u.searchParams.get("purpose")).toBe("user_link");
  expect(u.searchParams.get("return_to")).toBe("/foryou/?tab=sprint");
});

test("GitHub missing: For you leads with linking it and what that shows, and one click starts the flow", async ({ page }) => {
  const seen: string[] = [];
  await openForYou(page, "busy", DESKTOP, [], { mutate: noGithub });
  await stubGithub(page, seen);
  const ask = page.getByTestId("fy-ask-github");
  await expect(ask).toBeVisible();
  await expect(ask).toContainText("Link your GitHub account");
  await expect(ask).toContainText("Then this page shows the reviews asked of you");
  await expect(page.getByTestId("jira-link-card")).toHaveCount(0);
  // It is the first thing on the page, above every list.
  const askTop = (await ask.boundingBox())!.y;
  const firstList = (await page.getByTestId("fy-section-needs").boundingBox())!.y;
  expect(askTop).toBeLessThan(firstList);
  const to = authorizeRequest(page);
  await ask.getByTestId("fy-connect-github").click();
  await to;
  expect(new URL(seen[0]).searchParams.get("return_to")).toMatch(/^\/foryou\/?$/);
});

test("only Jira missing: the sprint asks about Jira alone, and a code is one click away", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "partial", DESKTOP, sent);
  const ask = page.getByTestId("fy-section-sprint");
  await expect(ask.getByTestId("jira-link-card")).toBeVisible();
  await expect(page.getByTestId("fy-ask-github")).toHaveCount(0);
  await ask.getByTestId("jira-link-code").click();
  await expect(page.getByTestId("fy-code")).toBeVisible();
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira" && s.method === "POST")).toHaveLength(1);
});

test("both linked: no prompt", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP);
  await expect(page.getByTestId("fy-accounts-line")).toContainText("GitHub: @dana-ortiz");
  await expect(page.getByTestId("fy-accounts-line")).toContainText("Jira: Dana Ortiz");
  await expect(page.getByTestId("fy-ask-github")).toHaveCount(0);
  await expect(page.getByTestId("jira-link-card")).toHaveCount(0);
  await openAccounts(page);
  await expect(page.getByTestId("fy-acct-github-status")).toHaveText("Linked as @dana-ortiz");
  await expect(page.getByTestId("fy-link-github")).toHaveCount(0);
});

test("coming back linked: the same page and query, one plain line, and the word leaves the address", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP);
  await page.goto("/foryou/?tab=sprint&github_link=linked");
  await expect(page.getByTestId("fy-link-note")).toHaveText("GitHub linked.");
  await expect(page.getByTestId("fy-link-note")).toHaveAttribute("data-ok", "1");
  await expect.poll(() => new URL(page.url()).search).toBe("?tab=sprint");
  await openAccounts(page);
  await expect(page.getByTestId("fy-acct-github-status")).toHaveText("Linked as @dana-ortiz");
});

test("an install that can't sign people in with GitHub says exactly what an admin adds, not a dead link", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { mutate: noGithub });
  await page.goto("/foryou/?github_link=not_set_up");
  const note = page.getByTestId("fy-link-note");
  await expect(note).toContainText("/auth/github/callback");
  await expect(note).toContainText("client id and secret");
  await expect(note).toHaveAttribute("data-ok", "0");
  await expect(page).toHaveURL(/\/foryou\/$/);
});

for (const [word, text] of [
  ["cancelled", "cancelled on GitHub"],
  ["expired", "Sign in again and press Link once more"],
  ["server", "GitHub or CoderHelm couldn't finish"],
  ["okta_team_only", "your team signs in with Okta"],
] as const) {
  test(`a failed link (${word}) comes back to the page with the reason`, async ({ page }) => {
    await openForYou(page, "busy", DESKTOP, [], { mutate: noGithub });
    await page.goto(`/foryou/?tab=sprint&github_link=${word}`);
    await expect(page.getByTestId("fy-link-note")).toContainText(text);
    await openAccounts(page);
    await expect(page.getByTestId("fy-link-github")).toBeVisible();
  });
}

test("every link button does something: Jira from the sheet and from the sprint, GitHub from the sheet", async ({ page }) => {
  const sent: Sent[] = [];
  const seen: string[] = [];
  await openForYou(page, "nc", DESKTOP, sent);
  await stubGithub(page, seen);
  // Jira, from the accounts sheet and from the sprint: both open the code.
  await openAccounts(page);
  await page.getByTestId("fy-connect-jira-rail").click();
  await expect(page.getByTestId("fy-link-code")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("jira-link-code").click();
  await expect(page.getByTestId("fy-code")).toBeVisible();
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira" && s.method === "POST").length).toBeGreaterThanOrEqual(2);
  await page.keyboard.press("Escape");
  // GitHub, from the accounts sheet.
  await openAccounts(page);
  const to = authorizeRequest(page);
  await page.getByTestId("fy-link-github").click();
  await to;
  expect(seen).toHaveLength(1);
});

test("a link pressed with no standing session carries on after sign-in, to the same page, once", async ({ page }) => {
  const seen: string[] = [];
  await openForYou(page, "busy", DESKTOP, [], { mutate: noGithub });
  await stubGithub(page, seen);
  // The API sent the person back with `signin`: after sign-in the link starts by itself.
  const to = authorizeRequest(page);
  await page.goto("/foryou/?tab=sprint&github_link=signin");
  await to;
  expect(seen).toHaveLength(1);
  expect(decodeURIComponent(seen[0])).toContain("purpose=user_link&return_to=/foryou/?tab=sprint");
  expect(seen[0]).not.toContain("github_link");
  // Coming back with `signin` again (the session still can't be read) does not loop: it says so.
  await page.goto("/foryou/?tab=sprint&github_link=signin");
  await expect(page.getByTestId("fy-link-note")).toContainText("Sign in, then press Link again");
  expect(seen).toHaveLength(1);
});
