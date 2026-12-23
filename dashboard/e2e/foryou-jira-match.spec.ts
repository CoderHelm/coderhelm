import { expect, test } from "@playwright/test";
import { openAccounts, openForYou, type Sent } from "./foryou-data";
import type { ForYou } from "../src/lib/foryou";

// A Jira account matched automatically: one plain status ("Matched as Dana
// Ortiz by email"), Change (search the site's Jira users, or a code), and Not
// me. The API is mocked; invented people only.

const DESKTOP = { width: 1440, height: 900 };

const matchedBy = (method: "email" | "name") => (b: ForYou) => {
  b.accounts.jira = { state: "linked", name: "Dana Ortiz", account_id: "557058:dana0001", method, suggestion: null };
};

test("an email match shows who and how, with Change and Not me", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { mutate: matchedBy("email") });
  await openAccounts(page);
  await expect(page.getByTestId("fy-acct-jira-status")).toHaveText("Matched as Dana Ortiz by email");
  await expect(page.getByTestId("fy-change-jira")).toBeVisible();
  await expect(page.getByTestId("fy-match-not-me")).toBeVisible();
  // It counts as linked: the sprint shows and there is no prompt to connect Jira.
  await expect(page.getByTestId("jira-link-card")).toHaveCount(0);
  await expect(page.getByTestId("fy-unlink")).toHaveCount(0);
});

test("a name match says by name", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { mutate: matchedBy("name") });
  await openAccounts(page);
  await expect(page.getByTestId("fy-acct-jira-status")).toHaveText("Matched as Dana Ortiz by name");
});

test("a link you made yourself is Linked as, with Change and Unlink", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { mutate: (b) => { b.accounts.jira = { state: "linked", name: "Dana Ortiz", account_id: "557058:dana0001", method: "code", suggestion: null }; } });
  await openAccounts(page);
  await expect(page.getByTestId("fy-acct-jira-status")).toHaveText("Linked as Dana Ortiz");
  await expect(page.getByTestId("fy-change-jira")).toBeVisible();
  await expect(page.getByTestId("fy-unlink")).toBeVisible();
  await expect(page.getByTestId("fy-match-not-me")).toHaveCount(0);
});

test("Change searches the site's Jira users and a pick links that person", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent, { mutate: matchedBy("name") });
  await openAccounts(page);
  const asked: string[] = [];
  await page.route(/\/api\/foryou\/link\/jira\/search/, async (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("q") ?? "");
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ users: [{ account_id: "557058:dana0002", name: "Dana Ortiz-Reyes", email_hint: "d***@acme.example", current: false }] }),
    });
  });
  let picked = "";
  await page.route(/\/api\/foryou\/link\/jira\/pick/, async (route) => {
    picked = route.request().postData() ?? "";
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ linked: true, identity: "linked", confirm: null }) });
  });
  await page.getByTestId("fy-change-jira").click();
  const sheet = page.getByTestId("fy-change-sheet");
  await expect(sheet.getByTestId("fy-change-code")).toBeVisible();
  await sheet.getByTestId("fy-change-search").fill("ortiz");
  await expect(sheet.getByTestId("fy-change-results")).toContainText("Dana Ortiz-Reyes");
  await expect(sheet.getByTestId("fy-change-results")).toContainText("d***@acme.example");
  await expect.poll(() => asked.at(-1)).toBe("ortiz");
  await sheet.getByTestId("fy-change-pick").click();
  expect(JSON.parse(picked)).toEqual({ account_id: "557058:dana0002" });
  await expect(page.getByTestId("toast")).toContainText("Jira linked as Dana Ortiz-Reyes");
  await expect(page.getByTestId("fy-change-sheet")).toHaveCount(0);
});

test("Change offers the one-time code beside the search", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent, { mutate: matchedBy("email") });
  await openAccounts(page);
  await page.getByTestId("fy-change-jira").click();
  await page.getByTestId("fy-change-code").click();
  await expect(page.getByTestId("fy-code")).toBeVisible();
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira" && s.method === "POST")).toHaveLength(1);
});

test("a search with nothing found says so", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { mutate: matchedBy("email") });
  await openAccounts(page);
  await page.route(/\/api\/foryou\/link\/jira\/search/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ users: [] }) }));
  await page.getByTestId("fy-change-jira").click();
  await page.getByTestId("fy-change-search").fill("nobody");
  await expect(page.getByTestId("fy-change-none")).toBeVisible();
});

test("Not me removes the match and says it won't come back", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent, { mutate: matchedBy("email") });
  await openAccounts(page);
  await page.getByTestId("fy-match-not-me").click();
  await expect
    .poll(() => sent.filter((s) => s.path === "/api/foryou/link/jira/not-me").map((s) => JSON.parse(s.body ?? "{}")))
    .toEqual([{ account_id: "557058:dana0001" }]);
  await expect(page.getByTestId("toast")).toContainText("won't match you to that Jira user again");
});

test("two people fit one Jira user: no match, both asked Is this you", async ({ page }) => {
  await openForYou(page, "partial", DESKTOP);
  await expect(page.getByTestId("jira-link-question")).toContainText("Are you Dana Ortiz in Jira?");
  await openAccounts(page);
  await expect(page.getByTestId("fy-acct-jira-status")).toHaveText("Not linked");
});

test("phone: the matched card fits at 375", async ({ page }) => {
  await openForYou(page, "busy", { width: 375, height: 800 }, [], { mutate: matchedBy("email") });
  await openAccounts(page);
  await expect(page.getByTestId("fy-acct-jira-status")).toBeVisible();
  const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sideways).toBe(0);
});

test("Linked as shows only when the server's identity says it is enough to give", async ({ page }) => {
  // The person's own pick, uncontested and with their name: Linked.
  await openForYou(page, "busy", DESKTOP, [], { mutate: (b) => { b.accounts.jira = { state: "linked", name: "Dana Ortiz", account_id: "557058:dana0001", method: "manual", identity: "linked", suggestion: null }; } });
  await openAccounts(page);
  await expect(page.getByTestId("fy-acct-jira-status")).toHaveText("Linked as Dana Ortiz");
  await expect(page.getByTestId("fy-confirm-jira")).toHaveCount(0);
});

test("a contested pick or one with another name is never Linked as: it says why, with Confirm", async ({ page }) => {
  for (const [identity, why] of [
    ["contested", "another member also fits this Jira person"],
    ["name_mismatch", "the Jira name isn't yours"],
  ] as const) {
    await openForYou(page, "busy", DESKTOP, [], { mutate: (b) => { b.accounts.jira = { state: "linked", name: "Dana Ortiz", account_id: "557058:dana0001", method: "manual", identity, suggestion: null }; } });
    await openAccounts(page);
    await expect(page.getByTestId("fy-acct-jira-status")).toHaveText(`Not confirmed as Dana Ortiz: ${why}`);
    await expect(page.getByTestId("fy-confirm-jira")).toBeVisible();
    await expect(page.getByText("Linked as Dana Ortiz")).toHaveCount(0);
  }
});

test("a pick the server says isn't enough is never toasted as Linked: it says why", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { mutate: matchedBy("email") });
  await openAccounts(page);
  await page.route(/\/api\/foryou\/link\/jira\/search/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ users: [{ account_id: "557058:dana0002", name: "Dana Ortiz-Reyes", email_hint: "d***@acme.example", current: false }] }) }));
  const why = "Another member of your team also fits Dana Ortiz-Reyes in Jira, so your pick alone can't say it's you. Confirm it with a code from Jira and the ticket is given.";
  await page.route(/\/api\/foryou\/link\/jira\/pick/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ linked: true, identity: "contested", confirm: why }) }));
  await page.getByTestId("fy-change-jira").click();
  const sheet = page.getByTestId("fy-change-sheet");
  await sheet.getByTestId("fy-change-search").fill("ortiz");
  await sheet.getByTestId("fy-change-pick").click();
  await expect(page.getByTestId("toast")).toContainText("Another member of your team also fits");
  await expect(page.getByTestId("toast")).not.toContainText("linked as");
});
