import { expect, test, type Page } from "@playwright/test";
import { openAccounts, openForYou, type Sent } from "./foryou-data";

// Linking your own Jira account with one click: "Link with Atlassian" leads
// the dialog, starts this install's own Atlassian sign-in with the page you
// are on, and the way back lands on that page and says what happened. The
// code stays one small link away, and is the whole dialog when this install
// has no Atlassian sign-in. The API is mocked; Atlassian is a stub page.

const DESKTOP = { width: 1440, height: 900 };

/** `/auth/atlassian-link` answers with Atlassian's authorize address, as the gateway does. */
async function stubAtlassian(page: Page, seen: string[]) {
  await page.route(/\/auth\/atlassian-link\?/, async (route) => {
    seen.push(route.request().url());
    await route.fulfill({ status: 302, headers: { location: "https://auth.atlassian.com/authorize?client_id=c1&scope=read%3Ame&state=st1" } });
  });
  await page.route(/^https:\/\/auth\.atlassian\.com\//, (route) => route.abort());
}

test("the dialog leads with one button, says it links only you, and the code is a small link", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "partial", DESKTOP, sent, { atlassian: true });
  await openAccounts(page);
  await page.getByTestId("fy-connect-jira-rail").click();
  const dialog = page.getByTestId("fy-link-code");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("fy-link-atlassian-button")).toHaveText("Link with Atlassian");
  await expect(dialog.getByTestId("fy-link-atlassian-scope")).toContainText("This links only you. Your team’s Jira connection doesn’t change.");
  // The code and its steps are not the first thing a person meets.
  await expect(dialog.getByTestId("fy-code")).toHaveCount(0);
  await dialog.getByTestId("fy-link-use-code").click();
  await expect(dialog.getByTestId("fy-code")).toHaveText("K7QF-2MXA-9RTB-HC4D");
  await expect(dialog.getByTestId("fy-link-atlassian-button")).toHaveCount(0);
  await expect(dialog.getByTestId("fy-link-wait")).toContainText("Waiting for Jira");
});

test("the button starts Atlassian's sign-in carrying the page and query you are on", async ({ page }) => {
  const seen: string[] = [];
  await openForYou(page, "partial", DESKTOP, [], { atlassian: true });
  await stubAtlassian(page, seen);
  await page.goto("/foryou/?tab=sprint");
  await openAccounts(page);
  await page.getByTestId("fy-connect-jira-rail").click();
  const to = page.waitForRequest((r) => r.url().startsWith("https://auth.atlassian.com/authorize"));
  await page.getByTestId("fy-link-atlassian-button").click();
  expect((await to).url()).toContain("scope=read%3Ame");
  expect(seen).toHaveLength(1);
  const u = new URL(seen[0]);
  expect(u.searchParams.get("return_to")).toBe("/foryou/?tab=sprint");
});

test("an install with no Atlassian sign-in shows the code flow alone, no dead button", async ({ page }) => {
  await openForYou(page, "partial", DESKTOP, [], { atlassian: false });
  await openAccounts(page);
  await page.getByTestId("fy-connect-jira-rail").click();
  const dialog = page.getByTestId("fy-link-code");
  await expect(dialog.getByTestId("fy-code")).toBeVisible();
  await expect(dialog.getByTestId("fy-link-atlassian-button")).toHaveCount(0);
  await expect(dialog.getByTestId("fy-link-use-code")).toHaveCount(0);
});

test("coming back linked: the same page and query, who you are linked as, and the word leaves the address", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], {
    atlassian: true,
    mutate: (b) => {
      b.accounts.jira = { state: "linked", name: "Dana Ortiz", method: "atlassian", account_id: "557058:dana0001", suggestion: null };
    },
  });
  await page.goto("/foryou/?tab=sprint&atlassian_link=linked");
  await expect(page.getByTestId("fy-link-note")).toContainText("Linked as Dana Ortiz (Atlassian)");
  await expect(page.getByTestId("fy-link-note")).toHaveAttribute("data-ok", "1");
  await expect.poll(() => new URL(page.url()).search).toBe("?tab=sprint");
  await openAccounts(page);
  await expect(page.getByTestId("fy-acct-jira-status")).toHaveText("Linked as Dana Ortiz (Atlassian)");
});

for (const [word, text] of [
  ["wrong_site", "can't reach your team's Jira site"],
  ["cancelled", "cancelled on Atlassian"],
  ["taken", "already linked to another CoderHelm user"],
  ["no_site", "Your team's Jira isn't connected yet"],
  ["server", "Atlassian or CoderHelm couldn't finish"],
] as const) {
  test(`a failed link (${word}) comes back to the page with a plain reason and the code still works`, async ({ page }) => {
    await openForYou(page, "partial", DESKTOP, [], { atlassian: true });
    await page.goto(`/foryou/?tab=sprint&atlassian_link=${word}`);
    await expect(page.getByTestId("fy-link-note")).toContainText(text);
    await expect(page.getByTestId("fy-link-note")).toHaveAttribute("data-ok", "0");
    await expect.poll(() => new URL(page.url()).search).toBe("?tab=sprint");
    await openAccounts(page);
    await page.getByTestId("fy-connect-jira-rail").click();
    await page.getByTestId("fy-link-use-code").click();
    await expect(page.getByTestId("fy-code")).toBeVisible();
  });
}
