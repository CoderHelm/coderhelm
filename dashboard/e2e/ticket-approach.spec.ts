import { expect, test, type Page } from "@playwright/test";
import { ago, type Sent } from "./navigator-data";
import { APPROACH, details, openTicket, type Mock } from "./ticket-approach-data";
import type { ApproachView } from "../src/lib/tickets";

// A ticket's details and how CoderHelm would do it, in Navigator's drawer:
// the details always, the approach only when the button is pressed (never
// on opening), the making state, the made one with its footer, a ticket
// that changed since, a daily limit, a ticket with nothing but a title, and
// an older server. Invented data: team Acme, ACME tickets.

const open = (page: Page, m: Mock, width = 1440) => openTicket(page, m, width);
const posts = (sent: Sent[]) => sent.filter((s) => s.method === "POST" && s.path.endsWith("/approach")).map((s) => JSON.parse(s.body || "{}"));

test("the details show at once and the approach waits, collapsed, for the button", async ({ page }) => {
  const sent = await open(page, {});
  const d = page.getByTestId("navigator-ticket");
  const det = d.getByTestId("ticket-details");
  await expect(det.getByTestId("ticket-description")).toContainText("It should show the address the customer saved.");
  // The criteria are listed once, below the description, not in it too.
  await expect(det.getByTestId("ticket-description")).not.toContainText("Acceptance criteria");
  await expect(det.getByTestId("ticket-acceptance").getByRole("listitem")).toHaveCount(2);
  await expect(det.getByTestId("ticket-comment")).toHaveCount(2);
  await expect(det.getByTestId("ticket-comment").first()).toContainText("Marco Diaz");
  await expect(det.getByTestId("ticket-linked")).toContainText("Is blocked by ACME-246 Pick a saved address at checkout · In Review");
  const how = d.getByTestId("ticket-approach");
  await expect(how.getByRole("heading", { name: "How CoderHelm would do it" })).toBeVisible();
  await expect(how.getByTestId("approach-show")).toHaveText("Show how CoderHelm would do it");
  await expect(how.getByTestId("approach-on-request")).toHaveText("Made only when you ask: what to do, the steps, files and tests. It uses tokens.");
  // Opening the ticket asked for nothing to be made.
  expect(posts(sent)).toHaveLength(0);
  expect(sent.filter((s) => s.path === "/api/tickets/ACME-251/approach")).toHaveLength(0);
});

test("pressing the button makes it, shows progress, then the approach with its footer and the give", async ({ page }) => {
  const made: ApproachView = { state: "ready", approach: APPROACH, made_at: ago(0), changed: false };
  const sent = await open(page, {
    post: () => ({ status: 202, body: { state: "making", asked_at: ago(0) } }),
    polls: [{ state: "making" }, made],
  });
  const how = page.getByTestId("ticket-approach");
  await how.getByTestId("approach-show").click();
  await expect(how.getByTestId("approach-making")).toContainText("Working out how CoderHelm would do it");
  expect(posts(sent)).toEqual([{ refresh: false }]);
  // Asked for again every few seconds until it is there.
  await expect(how.getByTestId("approach-summary")).toHaveText(APPROACH.summary, { timeout: 20_000 });
  await expect(how.getByTestId("approach-steps").getByRole("listitem")).toHaveCount(3);
  await expect(how.getByTestId("approach-files")).toContainText("web/src/email/receipt.tsxthe receipt template · acme/web");
  await expect(how.getByTestId("approach-tests").getByRole("listitem")).toHaveCount(2);
  await expect(how.getByTestId("approach-risks")).toContainText("ACME-246");
  await expect(how.getByTestId("approach-questions")).toContainText("guest checkout");
  await expect(how.getByTestId("approach-footer")).toHaveText("Made just now.");
  await expect(how.getByTestId("approach-changed")).toHaveCount(0);
  // Made once: nothing was asked for twice.
  expect(posts(sent)).toHaveLength(1);
  // One give: the drawer's own, which uses the saved approach; the card says so.
  await expect(how.getByTestId("approach-uses")).toHaveText("Giving the ticket uses this approach.");
  await expect(page.getByRole("button", { name: /with this approach/ })).toHaveCount(0);
  await page.getByTestId("navigator-give").click();
  await expect(page.getByTestId("fy-give-sheet")).toBeVisible();
});

test("a saved approach is shown as saved, and a changed ticket says so and redoes on request", async ({ page }) => {
  const saved: ApproachView = { state: "ready", approach: APPROACH, made_at: ago(60 * 26), changed: true };
  const sent = await open(page, {
    details: details({ approach: saved }),
    post: (b) => ({ status: 202, body: b.refresh ? { ...saved, state: "making", changed: false } : saved }),
    polls: [{ ...saved, made_at: ago(0), changed: false }],
  });
  const how = page.getByTestId("ticket-approach");
  await expect(how.getByTestId("approach-on-request")).toHaveText("Made 1 day ago on request. Showing it uses no tokens.");
  await how.getByTestId("approach-show").click();
  await expect(how.getByTestId("approach-summary")).toHaveText(APPROACH.summary);
  // Showing the saved one made nothing.
  expect(posts(sent)).toHaveLength(0);
  await expect(how.getByTestId("approach-footer")).toContainText("Made 1 day ago. The ticket changed since. Redo");
  await how.getByTestId("approach-redo").click();
  expect(posts(sent)).toEqual([{ refresh: true }]);
  // The old one stays while the new one is made.
  await expect(how.getByTestId("approach-redoing")).toBeVisible();
  await expect(how.getByTestId("approach-summary")).toBeVisible();
  await expect(how.getByTestId("approach-changed")).toHaveCount(0, { timeout: 15_000 });
  await expect(how.getByTestId("approach-footer")).toHaveText("Made just now.");
});

test("a daily limit refuses in its own words", async ({ page }) => {
  const words = "Ticket approaches reached its daily limit ($5.00) and its automatic work is paused until 00:00 UTC, when it starts again by itself. An admin can resume it or change the limit on the Token limit page.";
  await open(page, { post: () => ({ status: 429, body: { error: words, code: "daily_limit" } }) });
  const how = page.getByTestId("ticket-approach");
  await how.getByTestId("approach-show").click();
  await expect(how.getByTestId("approach-limit")).toHaveText(words);
  await expect(how.getByTestId("approach-made")).toHaveCount(0);
});

test("a ticket with nothing but a title reads cleanly", async ({ page }) => {
  await open(page, { details: details({ description: "", acceptance: [], comments: [], linked: [], labels: [], points: null }) });
  const det = page.getByTestId("ticket-details");
  await expect(det.getByTestId("ticket-description-empty")).toHaveText("No description in Jira.");
  await expect(det.getByTestId("ticket-comments")).toContainText("No comments yet.");
  await expect(det.getByTestId("ticket-acceptance")).toHaveCount(0);
  await expect(det.getByTestId("ticket-linked")).toHaveCount(0);
  await expect(page.getByTestId("approach-show")).toBeVisible();
});

test("an older server without ticket details shows neither section", async ({ page }) => {
  await open(page, { detailsStatus: 404 });
  await expect(page.getByTestId("navigator-where")).toBeVisible();
  await expect(page.getByTestId("ticket-details-loading")).toHaveCount(0);
  await expect(page.getByTestId("ticket-details")).toHaveCount(0);
  await expect(page.getByTestId("ticket-approach")).toHaveCount(0);
});

test("on a phone the approach fits the width", async ({ page }) => {
  await open(page, { details: details({ approach: { state: "ready", approach: APPROACH, made_at: ago(30), changed: true } }) }, 390);
  const how = page.getByTestId("ticket-approach");
  await how.getByTestId("approach-show").click();
  await expect(how.getByTestId("approach-uses")).toBeVisible();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(0);
});
