import { expect, test } from "@playwright/test";
import { ACME, mock4c, tickets } from "./billing-4c-mock";

// PW-57: support sees each team's plan (spec 18). The queue, the ticket page
// and the support view's banner carry the plan chip and a Paid badge; paid
// teams' open tickets come first; "Paid only" narrows the queue. (The staff
// email's subject carrying the plan is the gateway's, tested there.)

test("PW-57: the queue shows plan chips and Paid badges, paid tickets first", async ({ page }) => {
  await mock4c(page);
  await page.goto("/admin/tickets");
  const rows = page.getByTestId("queue-row");
  await expect(rows).toHaveCount(6);
  const order = await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-plan")));
  // Paid (Team, Team annual, Internal) before the rest; each group newest activity first.
  expect(order).toEqual(["Team", "Team, annual", "Internal", "Paused", "Free", "Self-hosted"]);
  const acme = rows.filter({ hasText: "Can't link Jira" });
  await expect(acme.getByText("Paid", { exact: true })).toBeVisible();
  await expect(acme.getByTestId("plan-chip")).toHaveAttribute("data-plan", "Team");
  const globex = rows.filter({ hasText: "Reviews stopped on one repo" });
  await expect(globex.getByText("Paid", { exact: true })).toHaveCount(0);
  await expect(globex.getByTestId("plan-chip")).toHaveAttribute("data-plan", "Free");
});

test("PW-57: Paid only keeps Team, Team annual and Internal teams", async ({ page }) => {
  await mock4c(page);
  await page.goto("/admin/tickets");
  await page.getByTestId("queue-paid-filter").click();
  await page.getByRole("option", { name: "Paid only" }).click();
  await expect(page.getByTestId("queue-row")).toHaveCount(3);
  await expect(page).toHaveURL(/paid=1/);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByTestId("queue-row")).toHaveCount(6);
});

test("PW-57: a ticket past its reply target says so", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-16T15:00:00Z"));
  await mock4c(page);
  await page.goto("/admin/tickets");
  await expect(page.getByTestId("queue-row").filter({ hasText: "Can't link Jira" }).getByText("Reply overdue")).toBeVisible();
});

test("PW-57: the ticket page shows the plan and when a reply is due, in Eastern time", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-12T15:00:00Z"));
  await mock4c(page);
  await page.goto("/admin/tickets?id=tk_team");
  const header = page.getByTestId("ticket-header");
  await expect(header.getByTestId("plan-chip")).toHaveAttribute("data-plan", "Team");
  await expect(header.getByText("Paid", { exact: true })).toBeVisible();
  // Opened 13:00 UTC, due a day later: 8:00 AM in New York.
  await expect(header).toContainText("Reply due by Dec 13, 8:00 AM ET");
});

test("PW-57: tickets without a plan (no billing) show no chips and no filter", async ({ page }) => {
  await mock4c(page, { tickets: tickets().map(({ plan: _p, ...t }) => t) });
  await page.goto("/admin/tickets");
  await expect(page.getByTestId("queue-row")).toHaveCount(6);
  await expect(page.getByTestId("plan-chip")).toHaveCount(0);
  await expect(page.getByTestId("queue-paid-filter")).toHaveCount(0);
});

test("PW-57: the support view banner carries the team's plan", async ({ page }) => {
  const db = await mock4c(page, { supportView: { team_id: ACME, team_name: "Acme" } });
  db.billing.me = { ...db.billing.me, support_view: { team_id: ACME } };
  await page.goto("/");
  const banner = page.getByTestId("support-view-banner");
  await expect(banner).toBeVisible();
  await expect(banner.getByTestId("support-view-plan").getByTestId("plan-chip")).toHaveAttribute("data-plan", "Team");
  await expect(banner.getByTestId("support-view-plan")).toContainText("Paid");
});
