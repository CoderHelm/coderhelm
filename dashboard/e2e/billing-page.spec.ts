import { expect, test, type Page } from "@playwright/test";
import { CONFIG, callsTo, freeSummary, typeCard } from "./billing-mock";
import { groupCapabilities } from "../src/lib/permission-groups";
import {
  BILLING_ROLE,
  DANA,
  FINANCE,
  MEMBER,
  OPEN_INVOICE,
  VIEWER,
  freeUsage,
  invoiceRows,
  manyInvoices,
  mockBillingPage,
  pastDue,
  restricted,
  teamSummary,
  teamUsage,
} from "./billing-page-mock";

// Settings, Billing (spec 16.3 to 16.8): the plan card, usage, the card,
// details, invoices, the dialogs, and the banners that lead here. Every
// test runs on the mocked billing API (billing-page-mock.ts) with the
// Stripe.js stand-in; the times are pinned to Dec 12, 2026 in New York.

test.use({ timezoneId: "America/New_York" });

const NOW = new Date("2026-12-12T15:00:00Z");

async function openBilling(page: Page, init: Parameters<typeof mockBillingPage>[1] = {}, q = "") {
  await page.clock.setFixedTime(NOW);
  const db = await mockBillingPage(page, init);
  await page.goto(`/settings/billing/${q}`);
  await expect(page.getByRole("heading", { name: "Billing", level: 1 })).toBeVisible();
  return db;
}

const plan = (page: Page) => page.getByTestId("plan-card");

/** One run waiting with `pause`, answered for the run page and its parts. */
async function waitingRun(page: Page, id: string, pause: Record<string, unknown>) {
  const run = {
    run_id: id,
    status: "needs_input",
    ticket_source: "github",
    ticket_id: "acme/bookstore-web#26",
    title: "Add the shelf filter",
    repo: "acme/bookstore-web",
    current_pass: "triage",
    tokens_in: 0,
    tokens_out: 0,
    cost_usd: 0,
    duration_s: 0,
    created_at: "2026-12-12T14:00:00Z",
    updated_at: "2026-12-12T14:00:00Z",
    pass_history: [],
    progress_notes: [],
    questions: [],
    answers: [],
    waiting_on: { action: pause.line, detail: "", pause },
    pause,
  };
  await page.route(
    (url) => url.pathname.startsWith(`/api/runs/${id}`),
    (r) => {
      const action = new URL(r.request().url()).pathname.slice(`/api/runs/${id}`.length).replace(/^\//, "");
      const body = !action ? run : action === "traces" ? { traces: [] } : action === "agent-log" ? { passes: [], live_events: [] } : action === "asks" ? { asks: [] } : {};
      return r.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    },
  );
  await page.goto(`/runs/detail?id=${id}`);
}
const banner = (page: Page) => page.getByTestId("billing-banner");

test.describe("the plan card", () => {
  test("Team, monthly: the price, when it renews and what it costs next, with Switch to annual", async ({ page }) => {
    await openBilling(page);
    await expect(plan(page).getByTestId("plan-name")).toHaveText("Team");
    await expect(plan(page).getByTestId("plan-price")).toHaveText("$99 a month");
    await expect(plan(page).getByTestId("plan-status")).toHaveText("Renews Jan 12, 2027. Next charge $107.79 to Visa ending 4242.");
    await expect(plan(page)).toContainText("Unlimited repositories, runs and reviews. Priority support. Relay included for linked installs.");
    await expect(plan(page).getByTestId("plan-annual")).toBeVisible();
    await expect(plan(page)).toContainText("Save 20%");
    await expect(plan(page).getByTestId("plan-chip")).toHaveCount(0);
  });

  test("Team, annual: $948 a year, $79 a month billed yearly", async ({ page }) => {
    await openBilling(page, { summary: teamSummary({ interval: "year", current_period_end: "2027-12-12T15:00:00Z", next_charge: { amount: 103214, at: "2027-12-12T15:00:00Z" } }) });
    await expect(plan(page).getByTestId("plan-price")).toHaveText("$948 a year");
    await expect(plan(page)).toContainText("$79 a month, billed yearly");
    await expect(plan(page).getByTestId("plan-annual")).toHaveCount(0);
  });

  test("Free: $0, the limits in words, Upgrade to Team, and no card yet", async ({ page }) => {
    await openBilling(page, { summary: freeSummary(), usage: freeUsage() });
    await expect(plan(page).getByTestId("plan-name")).toHaveText("Free");
    await expect(plan(page).getByTestId("plan-price")).toHaveText("$0 a month");
    await expect(plan(page).getByTestId("plan-status")).toHaveText("2 repositories, 25 runs and 100 pull request reviews a month, with every feature.");
    await expect(plan(page).getByTestId("plan-upgrade")).toHaveAttribute("href", /\/settings\/billing\/upgrade\/?$/);
    await expect(page.getByTestId("payment-card")).toHaveText("No card on file. You'll add one when you upgrade.");
    await expect(page.getByTestId("invoices-empty")).toHaveText("No invoices yet. They'll appear here after your first payment.");
  });

  test("an error loading billing says the plan isn't affected, and tries again", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    const db = await mockBillingPage(page);
    let fail = true;
    await page.route("**/api/billing/summary", (r) => (fail ? r.fulfill({ status: 500, body: "{}" }) : r.fallback()));
    await page.goto("/settings/billing/");
    await expect(page.getByTestId("billing-error")).toContainText("We couldn't load billing.");
    await expect(page.getByTestId("billing-error")).toContainText("Your plan isn't affected.");
    await expect(page.getByTestId("payment-card")).toHaveCount(0);
    fail = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(plan(page)).toBeVisible();
    expect(db.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  test("Stripe slow: a quiet line, nothing else changes", async ({ page }) => {
    await openBilling(page, { stripe: "degraded" });
    await expect(page.getByTestId("billing-degraded")).toHaveText("Payments are slow right now. Your plan isn't affected.");
    await expect(plan(page)).toBeVisible();
  });
});

test.describe("usage meters", () => {
  test("Free: runs, reviews and repositories as meters with their values, and when they reset", async ({ page }) => {
    await openBilling(page, { summary: freeSummary(), usage: freeUsage({ used: { runs: 21, reviews: 40, repos: 2, build_minutes: 100 } }) });
    const runs = page.getByTestId("meter-runs");
    await expect(runs).toContainText("Runs");
    await expect(runs).toContainText("21 of 25");
    await expect(runs).toContainText("Resets Dec 31 at 7:00 PM EST");
    await expect(runs.getByRole("meter")).toHaveAttribute("aria-valuenow", "21");
    await expect(runs.getByRole("meter")).toHaveAttribute("aria-valuemax", "25");
    await expect(page.getByTestId("meter-reviews")).toContainText("40 of 100");
    await expect(page.getByTestId("meter-repos")).toContainText("2 of 2");
    // Build minutes aren't advertised: no meter below 80%.
    await expect(page.getByTestId("meter-build")).toHaveCount(0);
    await expect(page.getByTestId("usage-free")).toContainText("A review counts when it starts, even if it finds nothing to say.");
  });

  test("Team: one quiet line, no bars", async ({ page }) => {
    await openBilling(page, { usage: teamUsage() });
    await expect(page.getByTestId("usage-team")).toHaveText("This month: 142 runs, 388 reviews, 9 repositories.");
    await expect(page.getByRole("meter")).toHaveCount(0);
  });
});

test.describe("the card", () => {
  test("PW-13: removing the card is refused while Team is active, and says why", async ({ page }) => {
    const db = await openBilling(page);
    await expect(page.getByTestId("payment-card-name")).toHaveText("Visa ending 4242");
    await expect(page.getByTestId("payment-card-expiry")).toHaveText("Expires 08/2028");
    await page.getByRole("button", { name: "More card actions" }).click();
    const item = page.getByRole("menuitem", { name: /Remove card/ });
    await expect(item).toBeDisabled();
    await expect(page.getByRole("menu")).toContainText("Add another card before removing this one.");
    expect(callsTo(db, "DELETE", /\/api\/billing\/card$/)).toEqual([]);
  });

  test("the card can be removed when Team is ending and nothing is owed", async ({ page }) => {
    const db = await openBilling(page, { summary: teamSummary({ state: "canceling", cancel_at_period_end: true }) });
    await page.getByRole("button", { name: "More card actions" }).click();
    await page.getByRole("menuitem", { name: "Remove card" }).click();
    await page.getByTestId("confirm-dialog").getByRole("button", { name: "Remove card" }).click();
    await expect(page.getByTestId("payment-card")).toHaveText("No card on file. You'll add one when you upgrade.");
    expect(callsTo(db, "DELETE", /\/api\/billing\/card$/)).toHaveLength(1);
  });

  test("Replace card opens the card dialog; the saved card replaces the row", async ({ page }) => {
    await openBilling(page);
    await page.getByTestId("replace-card").click();
    const dialog = page.getByTestId("card-dialog");
    await expect(dialog.getByRole("heading", { name: "Replace card" })).toBeVisible();
    await expect(dialog.getByTestId("dialog-card-field")).toHaveAttribute("data-ready", "true");
    await typeCard(page, "5555 5555 5555 4444", dialog);
    await dialog.getByTestId("card-dialog-save").click();
    await expect(page.getByText("Card ending 4444 saved. We'll charge it from now on.")).toBeVisible();
    await expect(page.getByTestId("payment-card-name")).toHaveText("Mastercard ending 4444");
  });

  test("PW-25: a card running out this month: the banner on every page, amber expiry on the card", async ({ page }) => {
    const db = await openBilling(page, { summary: teamSummary({ default_pm: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2026 } }) });
    await expect(page.getByTestId("payment-card-expiry")).toHaveClass(/text-warn/);
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toContainText("Your card ending 4242 expires at the end of December");
    await expect(banner(page)).toContainText("Update it to keep Team running.");
    await expect(banner(page).getByTestId("billing-banner-update_card")).toHaveAttribute("href", /\/settings\/billing\/card\/?$/);
    // The Billing page itself doesn't repeat it as a banner.
    await page.goto("/settings/billing/");
    await expect(plan(page)).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    expect(db.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });

  test("an expired card: red, and the banner says the next charge will fail", async ({ page }) => {
    await openBilling(page, { summary: teamSummary({ default_pm: { brand: "visa", last4: "4242", exp_month: 11, exp_year: 2026 } }) });
    await expect(page.getByTestId("payment-card-expiry")).toHaveText("Expired 11/2026");
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toContainText("Your card ending 4242 has expired");
    await expect(banner(page)).toContainText("The next charge on Jan 12 will fail unless you update it.");
  });
});

test.describe("payments owed", () => {
  test("PW-17: past due: billing managers see the banner with Update card and Pay now; members see none", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: pastDue() });
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toContainText("Payment for Team didn't go through");
    await expect(banner(page)).toContainText("We'll try again on Dec 15. Update the card or pay now to keep Team. Team pauses on Dec 26 if it isn't paid.");
    await expect(banner(page).getByTestId("billing-banner-update_card")).toBeVisible();
    await expect(banner(page).getByTestId("billing-banner-pay")).toHaveAttribute("href", /pay=in_TEST_0007/);
  });

  test("PW-17: past due, a member: no banner", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: pastDue({ can_manage: false }), me: MEMBER });
    await page.goto("/settings/notifications/");
    await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(banner(page)).toHaveCount(0);
  });

  test("PW-18: Pay now pays the open invoice with the saved card; the banner leaves", async ({ page }) => {
    const db = await openBilling(page, { summary: pastDue() });
    await expect(plan(page).getByTestId("plan-chip")).toHaveText("Past due");
    await expect(plan(page).getByTestId("plan-status")).toHaveText("The $107.79 payment didn't go through. We'll try again on Dec 15. Team keeps running for now.");
    await plan(page).getByTestId("plan-pay").click();
    const dialog = page.getByTestId("pay-dialog");
    await expect(dialog.getByTestId("pay-card")).toContainText("We'll charge Visa ending 4242.");
    await dialog.getByTestId("pay-confirm").click();
    await expect(page.getByText("Paid. Thanks, you're all set.")).toBeVisible();
    await expect(plan(page).getByTestId("plan-chip")).toHaveCount(0);
    const pay = callsTo(db, "POST", /\/invoices\/in_TEST_0007\/pay$/);
    expect(pay).toHaveLength(1);
    expect(pay[0].key).toBeTruthy();
    expect(pay[0].ifMatch).toBe("7");
  });

  test("a declined Pay now says why in our words, and offers another card", async ({ page }) => {
    await openBilling(page, { summary: pastDue(), pay: [{ status: "failed", message_key: "insufficient_funds" }] });
    await plan(page).getByTestId("plan-pay").click();
    await page.getByTestId("pay-confirm").click();
    const alert = page.getByTestId("payment-alert");
    await expect(alert).toContainText("This card doesn't have enough available credit or funds right now.");
    await alert.getByRole("button", { name: "Use a different card" }).click();
    await expect(page.getByTestId("card-dialog").getByRole("heading", { name: "Update card and pay $107.79" })).toBeVisible();
  });

  test("PW-15: past due: Update card pays the invoice with the new card and the banner leaves", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: pastDue() });
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toBeVisible();
    await page.goto("/settings/billing/");
    await plan(page).getByTestId("plan-update-card").click();
    const dialog = page.getByTestId("card-dialog");
    await expect(dialog.getByRole("heading", { name: "Update card and pay $107.79" })).toBeVisible();
    await expect(dialog.getByTestId("dialog-card-field")).toHaveAttribute("data-ready", "true");
    await typeCard(page, "4242 4242 4242 4242", dialog);
    await dialog.getByTestId("card-dialog-save").click();
    await expect(page.getByText("Paid. Thanks, you're all set.")).toBeVisible();
    await expect(plan(page).getByTestId("plan-chip")).toHaveCount(0);
    await page.goto("/settings/notifications/");
    await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(banner(page)).toHaveCount(0);
  });

  test("PW-16: paused (restricted): restore pays the invoice and a new period today; Team is back", async ({ page }) => {
    const db = await openBilling(page, { summary: restricted(), usage: freeUsage({ used: { runs: 25, reviews: 30, repos: 2, build_minutes: 10 }, waiting: { runs: 3, reviews: 0 } }) });
    await expect(plan(page).getByTestId("plan-chip")).toHaveText("Paused");
    await expect(plan(page).getByTestId("plan-status")).toContainText("Team is paused until the $107.79 invoice is paid");
    await expect(page.getByTestId("usage-waiting")).toContainText("3 runs waiting");
    await plan(page).getByTestId("plan-restore").click();
    const dialog = page.getByTestId("pay-dialog");
    await expect(dialog.getByTestId("pay-lines")).toContainText("The unpaid invoice");
    await expect(dialog.getByTestId("pay-confirm")).toHaveText("Pay $206.78 and restore Team");
    await dialog.getByTestId("pay-confirm").click();
    await expect(page.getByText("Paid. Team is back on.")).toBeVisible();
    await expect(plan(page).getByTestId("plan-name")).toHaveText("Team");
    expect(callsTo(db, "POST", /\/restore\/preview$/)).toHaveLength(1);
  });

  test("PW-16: restricted: managers see what's paused and Pay; everyone else is told who can fix it", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: restricted() });
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toContainText("Team is paused: payment didn't go through");
    await expect(banner(page)).toContainText("Acme is on the Free plan's limits until the $107.79 invoice is paid. Nothing is lost. Pay by Jan 11 to keep the same plan.");
    await expect(banner(page).getByTestId("billing-banner-pay")).toHaveText("Pay $107.79");
  });

  test("restricted, a member: Team is paused, and who can fix it", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: restricted({ can_manage: false }), me: MEMBER });
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toContainText("Team is paused for a billing problem");
    await expect(banner(page)).toContainText("New work follows the Free plan's limits for now. Dana Lee or Sam Ortiz can fix it.");
    await expect(banner(page).getByRole("link")).toHaveCount(0);
  });

  test("PW-19: the bank wants to confirm a renewal: Confirm payment runs the bank's check, then it's paid", async ({ page }) => {
    const summary = pastDue({ open_invoice: { ...OPEN_INVOICE, last_error: { message_key: "authentication_required" } } });
    const db = await openBilling(page, { summary, pay: [{ status: "requires_action", client_secret: "pi_TEST_0003_secret_TEST" }] });
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toContainText("Your bank wants to confirm a payment");
    await banner(page).getByTestId("billing-banner-confirm_payment").click();
    const dialog = page.getByTestId("pay-dialog");
    await expect(dialog.getByRole("heading", { name: "Confirm the $107.79 payment" })).toBeVisible();
    await dialog.getByTestId("pay-confirm").click();
    await expect(page.getByText("Paid. Thanks, you're all set.")).toBeVisible();
    expect(callsTo(db, "POST", /\/invoices\/in_TEST_0007\/pay$/)).toHaveLength(1);
  });

  test("Stop paying for Team while past due: ends now, says the invoice is cancelled", async ({ page }) => {
    const db = await openBilling(page, { summary: pastDue() });
    await plan(page).getByRole("button", { name: "More plan actions" }).click();
    await page.getByRole("menuitem", { name: "Stop paying for Team" }).click();
    const dialog = page.getByTestId("stop-dialog");
    await expect(dialog.getByTestId("stop-words")).toHaveText("Team ends now and the unpaid $107.79 invoice is cancelled. Your team moves to the Free plan. Nothing is deleted.");
    await expect(dialog.getByTestId("stop-keep")).toBeFocused();
    await dialog.getByTestId("stop-confirm").click();
    await expect(plan(page).getByTestId("plan-name")).toHaveText("Free");
    expect(callsTo(db, "POST", /\/api\/billing\/stop$/)).toHaveLength(1);
  });

  test("PW-30: disputed: the banner says so, the plan card sends to support, and upgrading is refused", async ({ page }) => {
    await openBilling(page, { summary: teamSummary({ plan: "free", state: "disputed" }), usage: freeUsage() });
    await expect(plan(page).getByTestId("plan-chip")).toHaveText("Disputed");
    await expect(plan(page).getByTestId("plan-support")).toHaveAttribute("href", /\/support/);
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toContainText("A charge was disputed");
    await expect(banner(page)).toContainText("While it's open, Acme is on the Free plan. Talk to support to sort it out.");
    await page.goto("/settings/billing/upgrade/");
    await expect(page.getByTestId("checkout-disputed")).toBeVisible();
    await expect(page.getByTestId("card-field")).toHaveCount(0);
  });
});

test.describe("cancel, keep, switch", () => {
  test("PW-20: Cancel plan: what happens, the reasons with no default, Keep Team focused; then the ending chip", async ({ page }) => {
    const db = await openBilling(page, { repos: [{ name: "acme/web", enabled: true }, { name: "acme/api", enabled: true }] });
    await plan(page).getByRole("button", { name: "More plan actions" }).click();
    await page.getByRole("menuitem", { name: "Cancel plan" }).click();
    const dialog = page.getByTestId("cancel-dialog");
    await expect(dialog.getByRole("heading", { name: "Cancel Team?" })).toBeVisible();
    await expect(dialog.getByTestId("cancel-what")).toHaveText("Acme keeps Team until Jan 12, 2027. After that it moves to the Free plan: 2 repositories, 25 runs and 100 reviews a month. Nothing is deleted.");
    await expect(dialog.getByTestId("cancel-keep")).toBeFocused();
    await expect(dialog.getByRole("radio", { checked: true })).toHaveCount(0);
    await expect(dialog.getByTestId("cancel-repos")).toHaveCount(0);
    await dialog.getByRole("radio", { name: "Too expensive" }).check();
    await expect(dialog.getByTestId("cancel-winback")).toContainText("Annual is $79 a month.");
    await dialog.getByRole("radio", { name: "Switching to self-hosted" }).check();
    await expect(dialog.getByTestId("cancel-selfhost")).toContainText("Self-hosted is free.");
    await dialog.getByLabel(/Anything else/).fill("We moved our repositories in-house.");
    await dialog.getByTestId("cancel-confirm").click();
    await expect(plan(page).getByTestId("plan-chip")).toHaveText("Ends Jan 12, 2027");
    await expect(plan(page).getByTestId("plan-status")).toHaveText("Ends Jan 12, 2027. After that, the Free plan.");
    await expect(plan(page).getByTestId("plan-undo-line")).toBeVisible();
    const call = callsTo(db, "POST", /\/api\/billing\/cancel$/)[0];
    expect(call.body).toEqual({ reason: "self_hosted", comment: "We moved our repositories in-house." });
  });

  test("PW-21: Keep Team undoes the cancel before the period ends", async ({ page }) => {
    const db = await openBilling(page, { summary: teamSummary({ state: "canceling", cancel_at_period_end: true, next_charge: null }) });
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toContainText("Team ends on Jan 12, 2027");
    await banner(page).getByTestId("billing-banner-keep_team").click();
    await expect(page).toHaveURL(/\/settings\/billing\/?$/);
    await plan(page).getByTestId("plan-keep").click();
    await expect(page.getByText("Team will keep renewing on Jan 12, 2027.")).toBeVisible();
    await expect(plan(page).getByTestId("plan-chip")).toHaveCount(0);
    expect(callsTo(db, "POST", /\/api\/billing\/resume$/)).toHaveLength(1);
  });

  test("PW-22: cancel with three repositories: choose the two that stay on", async ({ page }) => {
    const db = await openBilling(page);
    await plan(page).getByRole("button", { name: "More plan actions" }).click();
    await page.getByRole("menuitem", { name: "Cancel plan" }).click();
    const dialog = page.getByTestId("cancel-dialog");
    const repos = dialog.getByTestId("cancel-repos");
    await expect(repos).toContainText("Choose the 2 repositories that stay on");
    await expect(repos.getByTestId("cancel-repos-count")).toHaveText("2 of 2 chosen");
    await expect(repos.getByRole("checkbox", { name: "acme/infra" })).toBeDisabled();
    await repos.getByRole("checkbox", { name: "acme/web" }).uncheck();
    await expect(repos.getByTestId("cancel-repos-count")).toHaveText("1 of 2 chosen");
    await dialog.getByTestId("cancel-confirm").click();
    await expect(dialog.getByTestId("cancel-error")).toContainText("Choose the 2 repositories that stay on.");
    await repos.getByRole("checkbox", { name: "acme/infra" }).check();
    await dialog.getByTestId("cancel-confirm").click();
    await expect(plan(page).getByTestId("plan-chip")).toHaveText("Ends Jan 12, 2027");
    expect(callsTo(db, "POST", /\/api\/billing\/cancel$/)[0].body).toEqual({ keep_repos: ["REPO#acme/api", "REPO#acme/infra"] });
  });

  test("cancel with relay installs: each unchecked by default, with when it stops; keeping one prices it", async ({ page }) => {
    const db = await openBilling(page, {
      summary: teamSummary({
        relay_installs: [
          { install_id: "inst_TEST_1", address: "acme-prod.coderhelm.com", state: "included", since: "2026-12-03T15:00:00Z" },
          { install_id: "inst_TEST_2", address: "acme-staging.coderhelm.com", state: "included", since: "2026-12-05T15:00:00Z" },
        ],
      }),
      repos: [{ name: "acme/web", enabled: true }],
    });
    await plan(page).getByRole("button", { name: "More plan actions" }).click();
    await page.getByRole("menuitem", { name: "Cancel plan" }).click();
    const relay = page.getByTestId("cancel-relay");
    await expect(relay.getByRole("checkbox", { checked: true })).toHaveCount(0);
    await expect(relay).toContainText("acme-prod stops using CoderHelm's relay on Feb 11.");
    await relay.getByRole("checkbox", { name: /acme-prod/ }).check();
    await relay.getByRole("checkbox", { name: /acme-staging/ }).check();
    await expect(page.getByTestId("cancel-confirm")).toHaveText("Cancel Team, keep relay ($38 a month)");
    await page.getByTestId("cancel-confirm").click();
    await expect(plan(page).getByTestId("plan-chip")).toHaveText("Ends Jan 12, 2027");
    expect(callsTo(db, "POST", /\/api\/billing\/cancel$/)[0].body).toEqual({ keep_relay_installs: ["inst_TEST_1", "inst_TEST_2"] });
    // The relay installs it pays for are listed on the page.
    await expect(page.getByTestId("relay-installs")).toContainText("acme-prod.coderhelm.com");
  });

  test("PW-41: monthly to annual now: the preview's amounts are what's charged", async ({ page }) => {
    const db = await openBilling(page);
    await plan(page).getByTestId("plan-annual").click();
    const dialog = page.getByTestId("interval-dialog");
    await expect(dialog.getByTestId("interval-words")).toHaveText("You'll pay $876.12 today ($948.00 for a year from today, minus $71.88 unused on your monthly plan). Then $948.00 plus tax every Dec 12.");
    await expect(dialog.getByTestId("interval-confirm")).toHaveText("Switch and pay $876.12");
    await dialog.getByTestId("interval-confirm").click();
    await expect(page.getByText("You're on Team, annual.")).toBeVisible();
    await expect(plan(page).getByTestId("plan-price")).toHaveText("$948 a year");
    expect(callsTo(db, "POST", /\/api\/billing\/interval$/)[0].body).toEqual({ interval: "year", expected_total: 87612 });
  });

  test("monthly to annual: the total changed: the new amount, nothing charged", async ({ page }) => {
    await openBilling(page, { once: { "POST /api/billing/interval": [{ status: 409, body: { code: "total_changed", message: "x", total: 88000 } }] } });
    await plan(page).getByTestId("plan-annual").click();
    await page.getByTestId("interval-confirm").click();
    await expect(page.getByTestId("payment-alert")).toContainText("The total changed to $880.00. Check it and pay again.");
  });

  test("monthly to annual: a 3DS check in the moment", async ({ page }) => {
    await openBilling(page, { once: { "POST /api/billing/interval": [{ ...teamSummary(), requires_action: true, client_secret: "pi_TEST_0005_secret_TEST" }] } });
    await plan(page).getByTestId("plan-annual").click();
    await page.getByTestId("interval-confirm").click();
    await expect(page.getByText("You're on Team, annual.")).toBeVisible();
  });

  test("PW-42 and PW-43: annual to monthly waits for the term's end, and can be undone", async ({ page }) => {
    const db = await openBilling(page, { summary: teamSummary({ interval: "year", current_period_end: "2027-12-12T15:00:00Z", next_charge: { amount: 103214, at: "2027-12-12T15:00:00Z" } }) });
    await plan(page).getByRole("button", { name: "More plan actions" }).click();
    await page.getByRole("menuitem", { name: "Switch to monthly" }).click();
    const dialog = page.getByTestId("interval-dialog");
    await expect(dialog.getByTestId("interval-words")).toHaveText("Your annual plan runs until Dec 12, 2027. Then Team is $99 a month plus tax, charged on the 12th. You can undo this any time before then.");
    await dialog.getByTestId("interval-confirm").click();
    await expect(plan(page).getByTestId("plan-chip")).toHaveText("Moves to monthly");
    await expect(plan(page).getByTestId("plan-status")).toHaveText("Moves to monthly ($99 a month) on Dec 12, 2027.");
    expect(callsTo(db, "POST", /\/api\/billing\/interval$/)[0].body).toEqual({ interval: "month" });
    await plan(page).getByTestId("plan-keep-annual").click();
    await expect(page.getByText("Team stays annual.")).toBeVisible();
    await expect(plan(page).getByTestId("plan-chip")).toHaveCount(0);
    expect(callsTo(db, "DELETE", /\/interval\/scheduled$/)).toHaveLength(1);
  });

  test("PW-14: billing changed under the page: says so, shows the latest, changes nothing twice", async ({ page }) => {
    const db = await openBilling(page, {
      once: { "POST /api/billing/cancel": [{ status: 409, body: { code: "stale", message: "Billing changed a moment ago. Here's the latest." } }] },
    });
    const reads = () => db.calls.length;
    await plan(page).getByRole("button", { name: "More plan actions" }).click();
    await page.getByRole("menuitem", { name: "Cancel plan" }).click();
    await page.getByTestId("cancel-dialog").getByRole("checkbox", { name: "acme/infra" }).waitFor();
    const before = reads();
    await page.getByTestId("cancel-dialog").getByTestId("cancel-confirm").click();
    await expect(page.getByText("Billing changed a moment ago. Here's the latest.")).toBeVisible();
    await expect(page.getByTestId("cancel-dialog")).toHaveCount(0);
    await expect(plan(page).getByTestId("plan-chip")).toHaveCount(0);
    expect(callsTo(db, "POST", /\/api\/billing\/cancel$/)).toHaveLength(1);
    expect(before).toBeGreaterThan(0);
  });
});

test.describe("billing details", () => {
  test("PW-26: change the billing email: saved, future invoices go there", async ({ page }) => {
    const db = await openBilling(page);
    await page.getByTestId("edit-email").click();
    const dialog = page.getByTestId("details-dialog");
    await dialog.getByLabel("Billing email").fill("billing@example.com");
    await dialog.getByTestId("details-save").click();
    await expect(page.getByText("Invoices go to billing@example.com from now on.")).toBeVisible();
    await expect(page.getByTestId("detail-email")).toContainText("billing@example.com");
    expect(callsTo(db, "PUT", /\/api\/billing\/details$/)[0].body).toEqual({ billing_email: "billing@example.com" });
  });

  test("PW-27: add a tax ID: shown with its verified chip, and removable", async ({ page }) => {
    await openBilling(page);
    await page.getByTestId("edit-tax").click();
    const dialog = page.getByTestId("details-dialog");
    await dialog.getByLabel("Number").fill("DE123456789");
    await dialog.getByTestId("details-save").click();
    await expect(page.getByTestId("detail-tax")).toContainText("DE•••789");
    await expect(page.getByTestId("tax-chip")).toHaveText("Verified");
    await page.getByTestId("remove-tax").click();
    await page.getByTestId("confirm-dialog").getByRole("button", { name: "Remove tax ID" }).click();
    await expect(page.getByTestId("detail-tax")).toContainText("None.");
  });

  test("PW-28: an invalid tax ID: the error under the field, nothing saved", async ({ page }) => {
    await openBilling(page);
    await page.getByTestId("edit-tax").click();
    const dialog = page.getByTestId("details-dialog");
    await dialog.getByLabel("Number").fill("12");
    await dialog.getByTestId("details-save").click();
    await expect(dialog.getByTestId("details-error")).toHaveText("That tax ID doesn't look right for this country. Check it and try again.");
    await expect(page.getByTestId("detail-tax")).toContainText("None.");
  });

  test("the address: edited with the same fields as checkout", async ({ page }) => {
    const db = await openBilling(page);
    await page.getByTestId("edit-address").click();
    const dialog = page.getByTestId("details-dialog");
    await dialog.getByLabel("Address", { exact: true }).fill("200 Example Avenue");
    await dialog.getByTestId("details-save").click();
    await expect(page.getByTestId("detail-address")).toContainText("200 Example Avenue");
    expect((callsTo(db, "PUT", /\/api\/billing\/details$/)[0].body as { address: { line1: string } }).address.line1).toBe("200 Example Avenue");
  });
});

test.describe("invoices", () => {
  test("the table: date, number, description, chip, amount and the PDF; the next invoice under it", async ({ page }) => {
    await openBilling(page);
    const rows = page.getByTestId("invoice-row");
    await expect(rows).toHaveCount(6);
    await expect(rows.first()).toContainText("Dec 12, 2026");
    await expect(rows.first()).toContainText("CH-0042-0006");
    await expect(rows.first()).toContainText("Team, monthly, Dec 12 to Jan 12");
    await expect(rows.first()).toContainText("$107.79");
    await expect(rows.first().getByRole("link", { name: "Download invoice CH-0042-0006 as PDF" })).toHaveAttribute("href", /CH-0042-0006\.pdf$/);
    await expect(page.getByTestId("invoice-chip")).toHaveText(["Paid", "Partly refunded $40.00", "Refunded", "Void", "Paid", "Paid"]);
    await expect(page.getByTestId("next-invoice")).toHaveText("Next invoice: Jan 12, 2027, $107.79 including tax");
  });

  test("ten at a time, with Load more", async ({ page }) => {
    await openBilling(page, { invoices: manyInvoices() });
    await expect(page.getByTestId("invoice-row")).toHaveCount(10);
    await page.getByTestId("invoices-more").click();
    await expect(page.getByTestId("invoice-row")).toHaveCount(12);
    await expect(page.getByTestId("invoices-more")).toHaveCount(0);
  });

  test("the drawer: the lines in words, tax, how it was paid; Send to billing email", async ({ page }) => {
    const db = await openBilling(page);
    await page.getByTestId("invoice-row").first().click();
    const drawer = page.getByTestId("invoice-drawer");
    await expect(drawer.getByRole("heading", { name: /Invoice CH-0042-0006/ })).toBeVisible();
    await expect(drawer.getByTestId("invoice-lines")).toContainText("Team, monthly, Dec 12 to Jan 12");
    await expect(drawer.getByTestId("invoice-lines")).toContainText("Sales tax (New York) 8.875%");
    await expect(drawer.getByTestId("invoice-paid")).toHaveText("Paid Dec 12, 2026 with Visa ending 4242.");
    await expect(drawer.getByTestId("drawer-pdf")).toHaveAttribute("href", /\.pdf$/);
    await drawer.getByTestId("drawer-send").click();
    const pop = page.getByTestId("send-popover");
    await expect(pop.getByRole("textbox")).toHaveValue("ap@example.com");
    await pop.getByRole("textbox").fill("books@example.com");
    await pop.getByTestId("send-submit").click();
    await expect(page.getByText("Sent to books@example.com.")).toBeVisible();
    expect(callsTo(db, "POST", /\/invoices\/in_TEST_0006\/send$/)[0].body).toEqual({ to: "books@example.com" });
  });

  test("PW-29: a refund the customer sees: the chip and the credit note in the drawer", async ({ page }) => {
    await openBilling(page);
    await page.getByTestId("invoice-row").nth(1).click();
    const drawer = page.getByTestId("invoice-drawer");
    await expect(drawer.getByTestId("invoice-credit-note")).toContainText("Credit note CN-0001, $40.00 refunded to Visa ending 4242 on Nov 20, 2026. It can take 5 to 10 days to show on your statement.");
    await expect(drawer.getByRole("link", { name: "Credit note PDF" })).toBeVisible();
  });

  test("a proration line in words; a failed invoice's tries", async ({ page }) => {
    const rows = invoiceRows();
    await openBilling(page, {
      details: {
        [rows[0].id]: {
          lines: [
            { description: "Unused time on Team (monthly) after 20 Dec 2026", amount: -7188, period: { start: "2026-12-20T15:00:00Z", end: "2027-01-12T15:00:00Z" }, proration: true },
            { description: "Remaining time on Team (annual) after 20 Dec 2026", amount: 94800, period: { start: "2026-12-20T15:00:00Z", end: "2027-12-20T15:00:00Z" }, proration: true },
          ],
          attempts: [
            { at: "2026-12-12T15:00:00Z", message_key: "generic" },
            { at: "2026-12-15T15:00:00Z", message_key: "generic" },
          ],
        },
      },
    });
    await page.getByTestId("invoice-row").first().click();
    const drawer = page.getByTestId("invoice-drawer");
    await expect(drawer.getByTestId("invoice-lines")).toContainText("Unused time on Team, monthly, from Dec 20 to Jan 12");
    await expect(drawer.getByTestId("invoice-lines")).toContainText("Team, annual, from Dec 20, 2026 to Dec 20, 2027");
    await expect(drawer.getByTestId("invoice-attempts")).toHaveText("Dec 12: Your bank declined this card. Dec 15: tried again, your bank declined this card.");
  });

  test("an open invoice: Pay now in the drawer", async ({ page }) => {
    const db = await openBilling(page, { summary: pastDue(), invoices: [{ ...invoiceRows()[0], id: "in_TEST_0007", number: "CH-0042-0007", status_chip: "open", amount_paid: 0 }, ...invoiceRows()] });
    await expect(page.getByTestId("invoice-chip").first()).toHaveText("Past due");
    await page.getByTestId("invoice-row").first().click();
    await page.getByTestId("invoice-drawer").getByTestId("drawer-pay").click();
    await page.getByTestId("pay-dialog").getByTestId("pay-confirm").click();
    await expect(page.getByText("Paid. Thanks, you're all set.")).toBeVisible();
    expect(callsTo(db, "POST", /\/invoices\/in_TEST_0007\/pay$/)).toHaveLength(1);
  });

  test("Request a refund opens a support ticket for that invoice", async ({ page }) => {
    const db = await openBilling(page, { summary: teamSummary({ interval: "year" }) });
    await page.getByTestId("invoice-row").first().click();
    await page.getByTestId("invoice-refund").click();
    await page.getByTestId("refund-dialog").getByRole("textbox").fill("We meant to stay monthly.");
    await page.getByTestId("refund-submit").click();
    await expect(page.getByText("Support has your request. They reply by email.")).toBeVisible();
    expect(callsTo(db, "POST", /refund-request$/)[0].body).toEqual({ invoice_id: "in_TEST_0006", message: "We meant to stay monthly." });
  });
});

test.describe("who sees what (PW-45, spec 14.2)", () => {
  test("a member on a paid team: plan and status, who manages billing, nothing about money", async ({ page }) => {
    const db = await openBilling(page, { summary: teamSummary({ can_manage: false, default_pm: undefined, billing_email: undefined }), me: MEMBER });
    await expect(plan(page).getByTestId("plan-name")).toHaveText("Team");
    await expect(plan(page).getByTestId("plan-price")).toHaveCount(0);
    await expect(page.getByTestId("billing-managers")).toContainText("Billing is managed by Dana Lee and Sam Ortiz.");
    await expect(page.getByTestId("payment-card")).toHaveCount(0);
    await expect(page.getByTestId("invoices")).toHaveCount(0);
    await expect(page.getByTestId("details-card")).toHaveCount(0);
    await expect(plan(page).getByRole("button")).toHaveCount(0);
    expect(callsTo(db, "GET", /\/api\/billing\/invoices/)).toEqual([]);
  });

  test("a viewer on Free: the plan and usage, and to ask an admin to upgrade", async ({ page }) => {
    await openBilling(page, { summary: freeSummary({ can_manage: false }), usage: freeUsage(), me: VIEWER });
    await expect(page.getByTestId("billing-managers")).toContainText("Ask one of them to upgrade to Team.");
    await expect(page.getByTestId("meter-runs")).toContainText("12 of 25");
    await expect(page.getByTestId("plan-upgrade")).toHaveCount(0);
  });

  test("the Billing role and a finance custom role manage billing like an owner", async ({ page }) => {
    for (const me of [BILLING_ROLE, FINANCE]) {
      await openBilling(page, { me });
      await expect(page.getByTestId("replace-card")).toBeVisible();
      await expect(page.getByTestId("details-card")).toBeVisible();
      await page.unrouteAll({ behavior: "ignoreErrors" });
    }
  });

  test("Settings lists Billing for those who can see the plan, in the Team group after Members and roles", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { me: MEMBER, summary: teamSummary({ can_manage: false }) });
    await page.goto("/settings/");
    const link = page.getByRole("main").getByRole("link", { name: /^Billing/ });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", /\/settings\/billing\/?$/);
  });

  test("PW-44: an internal team: not in Settings, the page says it isn't billed, no banners, no changes", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    const db = await mockBillingPage(page, { summary: freeSummary({ internal: true, state: "internal", plan: "team" }), usage: freeUsage({ used: { runs: 25, reviews: 100, repos: 2, build_minutes: 0 } }) });
    await page.goto("/settings/");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(page.getByRole("main").getByRole("link", { name: /^Billing/ })).toHaveCount(0);
    await expect(banner(page)).toHaveCount(0);
    await page.goto("/settings/billing/");
    await expect(page.getByTestId("billing-internal")).toContainText("This team is internal");
    await expect(page.getByTestId("billing-internal")).toContainText("It isn't billed and has no limits.");
    await expect(page.getByTestId("plan-card")).toHaveCount(0);
    expect(db.calls.filter((c) => c.method !== "GET")).toEqual([]);
  });
});

test.describe("the Free plan's limits (PW-46)", () => {
  test("at 24 of 25: everyone sees the amber banner; managers get Upgrade, others See usage; dismissible for the month", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: freeSummary(), usage: freeUsage({ used: { runs: 24, reviews: 10, repos: 1, build_minutes: 0 } }) });
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toContainText("You've used 24 of 25 runs this month on the Free plan");
    await expect(banner(page)).toContainText("Runs reset on Dec 31 at 7:00 PM EST, or upgrade to Team for unlimited.");
    await expect(banner(page).getByTestId("billing-banner-upgrade")).toHaveAttribute("href", /\/settings\/billing\/upgrade/);
    await banner(page).getByRole("button", { name: "Dismiss this message" }).click();
    await expect(banner(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
    await page.waitForTimeout(300);
    await expect(banner(page)).toHaveCount(0);
  });

  test("at 25 of 25: the red banner, not dismissible; a member sees See usage", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: freeSummary({ can_manage: false }), usage: freeUsage({ used: { runs: 25, reviews: 10, repos: 1, build_minutes: 0 } }), me: MEMBER });
    await page.goto("/settings/notifications/");
    await expect(banner(page)).toContainText("Free plan limit reached: 25 of 25 runs this month");
    await expect(banner(page)).toContainText("New runs wait until Dec 31 at 7:00 PM EST, or start now on Team.");
    await expect(banner(page).getByTestId("billing-banner-see_usage")).toHaveText("See usage");
    await expect(banner(page).getByRole("button", { name: "Dismiss this message" })).toHaveCount(0);
  });

  test("For you: one card in Needs you for a billing manager", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: freeSummary(), usage: freeUsage({ used: { runs: 25, reviews: 10, repos: 1, build_minutes: 0 } }) });
    await page.goto("/foryou/");
    const card = page.getByTestId("fy-billing");
    await expect(card).toContainText("Free plan limit reached: 25 of 25 runs this month");
    await expect(card.getByRole("link", { name: "Upgrade to Team" })).toHaveAttribute("href", /\/settings\/billing\/upgrade/);
  });

  test("For you: nothing for someone who doesn't manage billing", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: freeSummary({ can_manage: false }), usage: freeUsage({ used: { runs: 25, reviews: 10, repos: 1, build_minutes: 0 } }), me: MEMBER });
    await page.goto("/foryou/");
    await page.waitForTimeout(500);
    await expect(page.getByTestId("fy-billing")).toHaveCount(0);
  });

  test("a run waiting on the limit says so on its page, with Upgrade to Team for a manager", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: freeSummary(), usage: freeUsage({ used: { runs: 25, reviews: 10, repos: 1, build_minutes: 0 } }) });
    await waitingRun(page, "run_TEST_26", { kind: "plan_limit", limit: "runs", used: 25, max: 25, resumes_at: "2027-01-01T00:00:00Z", line: "Waiting: Free plan limit reached (25 of 25 runs this month). This run starts on Jan 1, or as soon as the team moves to Team.", settings_path: "/settings/billing" });
    await expect(page.getByTestId("run-pause-line")).toContainText("Free plan limit reached (25 of 25 runs this month)");
    await expect(page.getByTestId("run-pause-upgrade")).toHaveAttribute("href", /\/settings\/billing\/upgrade/);
  });
});

test.describe("no model key (PW-47)", () => {
  test("the banner asks for the key; saving one clears it", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    const db = await mockBillingPage(page, { summary: freeSummary(), modelKey: false, me: { ...DANA, capabilities: [...DANA.capabilities, "model_provider"] } });
    await page.goto("/settings/notifications/");
    const b = page.getByTestId("model-key-banner");
    await expect(b).toContainText("Connect your model provider to start");
    await expect(b.getByRole("link", { name: "Connect your model provider" })).toHaveAttribute("href", /\/settings\/models/);
    db.modelKey = true;
    await page.evaluate(() => window.dispatchEvent(new Event("coderhelm:billing-changed")));
    await expect(b).toHaveCount(0);
  });

  test("a run waiting for the key points at the model settings", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { summary: freeSummary(), modelKey: false, me: { ...DANA, capabilities: [...DANA.capabilities, "model_provider", "runs"] } });
    await waitingRun(page, "run_TEST_27", { kind: "no_model_key", limit: "", used: 0, max: 0, resumes_at: null, line: "Waiting: connect your model provider to start. CoderHelm runs on your own Anthropic API key; this run starts by itself within a minute of a key being saved.", settings_path: "/settings/models" });
    await expect(page.getByTestId("run-pause-line")).toContainText("connect your model provider");
    await expect(page.getByTestId("run-pause-model")).toHaveAttribute("href", /\/settings\/models/);
  });
});

test.describe("elsewhere in the app", () => {
  test("Notifications: a Billing emails switch for billing managers", async ({ page }) => {
    const db = await openBilling(page);
    await page.goto("/settings/notifications/");
    const sw = page.getByRole("switch", { name: "Billing emails" });
    await expect(sw).toBeChecked();
    await sw.click();
    await expect(sw).not.toBeChecked();
    const put = callsTo(db, "PUT", /\/api\/notifications$/);
    expect((put[0].body as { email_billing: boolean }).email_billing).toBe(false);
  });

  test("Notifications: no Billing emails switch for a member", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { me: MEMBER, summary: teamSummary({ can_manage: false }) });
    await page.goto("/settings/notifications/");
    await expect(page.getByRole("switch", { name: "Weekly summary" })).toBeVisible();
    await expect(page.getByRole("switch", { name: "Billing emails" })).toHaveCount(0);
  });

  test("the audit log: a Billing filter, and billing entries in words", async ({ page }) => {
    const db = await openBilling(page, {
      me: { ...DANA, flags: { plugins: true }, capabilities: [...DANA.capabilities, "plugins.view", "plugins.audit"] },
      audit: [
        { id: "a1", at: "2026-12-12T14:00:00Z", actor: "billing", actor_kind: "system", action: "billing.free_to_team", result: "ok" },
        { id: "a2", at: "2026-12-11T14:00:00Z", actor: "billing", actor_kind: "system", action: "billing.card_default_changed", result: "ok" },
      ],
    });
    await page.goto("/audit/?action=billing");
    await expect(page.getByTestId("audit-event")).toHaveCount(2);
    await expect(page.getByTestId("audit-event").first()).toContainText("Billing: moved from Free to Team");
    await expect(page.getByTestId("audit-event").nth(1)).toContainText("Billing: card changed");
    expect(db.calls.some((c) => c.path === "/api/audit")).toBe(true);
  });
});

test("the checkout's way back: already on Team goes to Billing with a note", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  await mockBillingPage(page);
  await page.goto("/settings/billing/upgrade/");
  await expect(page).toHaveURL(/\/settings\/billing\/?$/);
  await expect(page.getByText("Acme is already on Team.")).toBeVisible();
  await expect(plan(page)).toBeVisible();
});

test("a Pay link from an email opens the pay dialog for that invoice", async ({ page }) => {
  await openBilling(page, { summary: pastDue() }, "?pay=in_TEST_0007");
  await expect(page.getByTestId("pay-dialog")).toBeVisible();
  await expect(page).toHaveURL(/\/settings\/billing\/?$/);
});

test("PW-23: after a cancel ended, Free again: Upgrade to Team, and the invoices are kept", async ({ page }) => {
  await openBilling(page, { summary: freeSummary({ default_pm: { brand: "visa", last4: "4242", exp_month: 8, exp_year: 2028 }, billing_email: "ap@example.com" }), invoices: invoiceRows(), usage: freeUsage() });
  await expect(plan(page).getByTestId("plan-upgrade")).toBeVisible();
  await expect(page.getByTestId("invoice-row")).toHaveCount(6);
  await expect(page.getByTestId("payment-card-name")).toHaveText("Visa ending 4242");
});

test("PW-24: after day 44 the unpaid invoice is void, the history stays, and Upgrade is offered", async ({ page }) => {
  const rows = invoiceRows();
  rows[0] = { ...rows[0], status_chip: "void", amount_paid: 0 };
  await openBilling(page, { summary: freeSummary(), invoices: rows, usage: freeUsage() });
  await expect(page.getByTestId("invoice-chip").first()).toHaveText("Void");
  await expect(plan(page).getByTestId("plan-upgrade")).toBeVisible();
});

test("the role editor groups billing under Billing, and leaves it out while billing doesn't exist", () => {
  const caps = [
    { key: "view", label: "See runs", min_role: "viewer" },
    { key: "billing.view", label: "See the team's plan", min_role: "viewer" },
    { key: "billing.manage", label: "Manage billing", min_role: "billing" },
  ] as Parameters<typeof groupCapabilities>[0];
  const on = groupCapabilities(caps, { billing: true });
  expect(on.find((g) => g.id === "billing")?.items.map((c) => c.key)).toEqual(["billing.view", "billing.manage"]);
  expect(on.find((g) => g.id === "billing")?.label).toBe("Billing");
  const off = groupCapabilities(caps, { billing: false });
  expect(off.flatMap((g) => g.items.map((c) => c.key))).toEqual(["view"]);
});

test("amounts say whether tax is in them: the next charge includes it, prices before it say plus tax", async ({ page }) => {
  await openBilling(page);
  // $107.79 is the next charge with its tax: never "plus tax" again.
  await expect(plan(page).getByTestId("plan-status")).toHaveText("Renews Jan 12, 2027. Next charge $107.79 to Visa ending 4242.");
  await expect(page.getByTestId("next-invoice")).toHaveText("Next invoice: Jan 12, 2027, $107.79 including tax");
  await expect(page.getByText(/\$107\.79 plus tax/)).toHaveCount(0);
  // The yearly price is before tax.
  await plan(page).getByTestId("plan-annual").click();
  await expect(page.getByTestId("interval-words")).toContainText("Then $948.00 plus tax every Dec 12.");
});

test("a gateway with no billing is asked once per browser session, not on every page", async ({ page }) => {
  await page.clock.setFixedTime(NOW);
  const db = await mockBillingPage(page, { config: null });
  await page.goto("/settings/notifications/");
  await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
  await expect.poll(() => callsTo(db, "GET", /\/api\/billing\/config$/).length).toBe(1);
  await page.goto("/settings/");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await page.goto("/settings/team/");
  await page.waitForLoadState("networkidle");
  expect(callsTo(db, "GET", /\/api\/billing\/config$/)).toHaveLength(1);
});

test.describe("while billing isn't live (PW-72)", () => {
  test("a customer's admin sees nothing billing: no Settings entry, no banner, no page, no Stripe", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    const db = await mockBillingPage(page, { config: { ...CONFIG, enforced: false }, summary: pastDue(), usage: freeUsage({ used: { runs: 25, reviews: 0, repos: 1, build_minutes: 0 } }), modelKey: false });
    await page.goto("/settings/");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    await page.waitForTimeout(400);
    await expect(page.getByRole("main").getByRole("link", { name: /^Billing/ })).toHaveCount(0);
    await expect(banner(page)).toHaveCount(0);
    await expect(page.getByTestId("model-key-banner")).toHaveCount(0);
    await page.goto("/settings/billing/");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await page.goto("/settings/notifications/");
    await expect(page.getByRole("switch", { name: "Weekly summary" })).toBeVisible();
    await expect(page.getByRole("switch", { name: "Billing emails" })).toHaveCount(0);
    expect(db.stripeRequests).toEqual([]);
    expect(callsTo(db, "GET", /\/api\/billing\/(summary|usage|invoices)/)).toEqual([]);
  });

  test("a platform admin sees Billing to test it", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    await mockBillingPage(page, { config: { ...CONFIG, enforced: false }, me: { ...DANA, platform_admin: true } });
    await page.goto("/settings/");
    await expect(page.getByRole("main").getByRole("link", { name: /^Billing/ })).toBeVisible();
    await page.goto("/settings/billing/");
    await expect(plan(page)).toBeVisible();
  });

  test("no billing config at all (today): nothing, and the page isn't there", async ({ page }) => {
    await page.clock.setFixedTime(NOW);
    const db = await mockBillingPage(page, { config: null });
    await page.goto("/settings/billing/");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    expect(callsTo(db, "GET", /\/api\/billing\/(summary|usage)/)).toEqual([]);
  });

  test("self-hosted: Billing says there's nothing to bill and asks nothing of billing or Stripe", async ({ page }) => {
    const db = await mockBillingPage(page, { selfHosted: true });
    await page.goto("/settings/billing/");
    await expect(page.getByTestId("billing-self-hosted")).toContainText("Self-hosted is free");
    expect(callsTo(db, "GET", /\/api\/billing\//)).toEqual([]);
    expect(db.stripeRequests).toEqual([]);
  });
});

test("Stripe.js isn't loaded on the Billing page until a card form opens", async ({ page }) => {
  const db = await openBilling(page);
  await expect(plan(page)).toBeVisible();
  await page.waitForTimeout(300);
  expect(db.stripeRequests).toEqual([]);
  await page.getByTestId("replace-card").click();
  await expect(page.getByTestId("dialog-card-field")).toHaveAttribute("data-ready", "true");
  expect(db.stripeRequests.every((u) => u.startsWith("https://js.stripe.com/"))).toBe(true);
});
