import { expect, test, type Page } from "@playwright/test";
import { ACME, GLOBEX, INITECH, STAFF, acmeDetail, mock4c, type Backend4c } from "./billing-4c-mock";
import { ME } from "./billing-mock";

// The staff billing tools (spec 15.3, 16.15; PW-50 to PW-56): every action
// asks for a reason, money and plan actions ask for a fresh second factor,
// and each sends one request with an Idempotency-Key. Invented data only.

const TEAM_PAGE = `/admin/billing/teams/?id=${encodeURIComponent(ACME)}`;

const posts = (db: Backend4c, action: string) => db.calls.filter((c) => c.method === "POST" && c.path.endsWith(`/${action}`));

async function openTeam(page: Page, init: Parameters<typeof mock4c>[1] = {}) {
  const db = await mock4c(page, init);
  await page.goto(TEAM_PAGE);
  await expect(page.getByTestId("staff-team-billing")).toBeVisible();
  return db;
}

async function invoiceAction(page: Page, number: string, item: RegExp) {
  await page.getByRole("button", { name: `Actions for invoice ${number}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}

async function confirmWithReason(page: Page, reason = "Customer asked on a ticket.") {
  await page.getByLabel(/^(Reason|Note)$/).fill(reason);
  await page.getByTestId("staff-dialog-confirm").click();
}

test("the team page shows the billing row, Stripe links, invoices, installs, tax and events", async ({ page }) => {
  await openTeam(page);
  await expect(page.getByRole("heading", { name: "Acme", level: 1 })).toBeVisible();
  await expect(page.getByTestId("plan-chip").first()).toHaveAttribute("data-plan", "Team");
  const row = page.getByTestId("staff-row");
  await expect(row).toContainText("Active");
  await expect(row).toContainText("$99.00");
  await expect(row).toContainText("Visa ending 4242, expires 08/2028");
  await expect(row).toContainText("142 runs, 310 build minutes");
  await expect(page.getByRole("link", { name: /Customer in Stripe/ })).toHaveAttribute("href", "https://dashboard.stripe.com/test/customers/cus_TEST_ACME");
  await expect(page.getByRole("link", { name: /Subscription in Stripe/ })).toHaveAttribute("href", "https://dashboard.stripe.com/test/subscriptions/sub_TEST_ACME");
  await expect(page.getByTestId("staff-invoice")).toHaveCount(3);
  await expect(page.getByTestId("staff-invoice").nth(1)).toContainText("Partly refunded $40.00");
  await expect(page.getByTestId("staff-team-install")).toContainText("acme-prod.coderhelm.com");
  await expect(page.getByTestId("staff-team-install")).toContainText("Included with Team");
  await expect(page.getByTestId("staff-events").locator("li")).toHaveCount(3);
  await expect(page.getByTestId("staff-tax")).toContainText("US");
});

test("PW-50: cancel now, with a reason; nothing is sent without one", async ({ page }) => {
  const db = await openTeam(page);
  await page.getByTestId("staff-cancel-now").getByRole("button", { name: "Cancel now" }).click();
  const dialog = page.getByTestId("staff-dialog-cancel-now");
  await expect(dialog).toContainText("Team ends now, with no proration.");
  await dialog.getByTestId("staff-dialog-confirm").click();
  await expect(dialog.getByText("Say why.")).toBeVisible();
  expect(posts(db, "cancel-now")).toHaveLength(0);
  await confirmWithReason(page, "Duplicate team; the customer moved to another one.");
  await expect(page.getByText("Canceled. The team is on Free now.")).toBeVisible();
  const [call] = posts(db, "cancel-now");
  expect(call.body).toEqual({ reason: "Duplicate team; the customer moved to another one." });
  expect(call.key).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByTestId("plan-chip").first()).toHaveAttribute("data-plan", "Free");
});

test("PW-50: cancel now with a refund names the amount on the button", async ({ page }) => {
  const db = await openTeam(page);
  await page.getByTestId("staff-cancel-now").getByRole("button", { name: "Cancel now" }).click();
  const dialog = page.getByTestId("staff-dialog-cancel-now");
  await dialog.getByRole("combobox", { name: "Refund" }).click();
  await page.getByRole("option", { name: "CH-0042-0003: refund $107.79" }).click();
  await expect(dialog.getByTestId("staff-dialog-confirm")).toHaveText("Cancel now and refund $107.79");
  await confirmWithReason(page);
  await expect.poll(() => posts(db, "cancel-now")[0]?.body).toEqual({ reason: "Customer asked on a ticket.", refund_invoice_id: "in_TEST_0003" });
});

test("PW-51: re-issue a paid invoice with current details", async ({ page }) => {
  const db = await openTeam(page);
  await invoiceAction(page, "CH-0042-0003", /Re-issue/);
  await expect(page.getByTestId("staff-dialog-reissue")).toContainText("paid out of band so no money moves");
  await confirmWithReason(page, "VAT number added after payment.");
  await expect(page.getByText("Re-issued. The new invoice is in the list.")).toBeVisible();
  expect(posts(db, "reissue")[0].body).toEqual({ invoice_id: "in_TEST_0003", reason: "VAT number added after payment." });
});

test("PW-52: a full refund sends no amount and shows the whole sum", async ({ page }) => {
  const db = await openTeam(page);
  await invoiceAction(page, "CH-0042-0003", /Refund/);
  const dialog = page.getByTestId("staff-dialog-refund");
  await expect(dialog).toContainText("Up to $107.79 can be refunded.");
  await expect(dialog.getByTestId("staff-dialog-confirm")).toHaveText("Refund $107.79");
  await confirmWithReason(page, "Annual refund within 14 days.");
  await expect(page.getByText("Refunded $107.79. The customer is emailed.")).toBeVisible();
  expect(posts(db, "refund")[0].body).toEqual({ invoice_id: "in_TEST_0003", reason: "Annual refund within 14 days.", cancel_now: false });
  await expect(page.getByTestId("staff-invoice").first()).toContainText("Refunded");
});

test("PW-53: a partial refund is capped at what is left", async ({ page }) => {
  const db = await openTeam(page);
  await invoiceAction(page, "CH-0042-0002", /Refund/);
  const dialog = page.getByTestId("staff-dialog-refund");
  await expect(dialog).toContainText("$40.00 refunded before. Up to $67.79 can be refunded.");
  await dialog.getByLabel("Amount").fill("80");
  await confirmWithReason(page);
  await expect(dialog.getByTestId("staff-field-error")).toHaveText("At most $67.79 can be refunded on this invoice.");
  expect(posts(db, "refund")).toHaveLength(0);
  await dialog.getByLabel("Amount").fill("40");
  await expect(dialog.getByTestId("staff-dialog-confirm")).toHaveText("Refund $40.00");
  await dialog.getByTestId("staff-dialog-confirm").click();
  await expect.poll(() => posts(db, "refund")[0]?.body).toEqual({ invoice_id: "in_TEST_0002", amount: 4000, reason: "Customer asked on a ticket.", cancel_now: false });
  // A fully refunded invoice offers no refund.
  await page.getByRole("button", { name: "Actions for invoice CH-0042-0001" }).click();
  await expect(page.getByRole("menuitem", { name: /^Refund/ })).toBeDisabled();
});

test("PW-53: the gateway's own cap is said plainly", async ({ page }) => {
  await openTeam(page, { staff: [{ status: 422, body: { code: "refund_too_large", message: "x", refundable: 2500 } }] });
  await invoiceAction(page, "CH-0042-0003", /Refund/);
  await page.getByTestId("staff-dialog-refund").getByLabel("Amount").fill("30");
  await confirmWithReason(page);
  await expect(page.getByTestId("staff-dialog-problem")).toContainText("At most $25.00 of this invoice can still be refunded.");
});

test("PW-54: apply a coupon, then remove it", async ({ page }) => {
  const db = await openTeam(page);
  await page.getByTestId("staff-coupon").getByRole("button", { name: "Apply coupon" }).click();
  const dialog = page.getByTestId("staff-dialog-coupon");
  await dialog.getByTestId("staff-dialog-confirm").click();
  await expect(dialog.getByTestId("staff-field-error")).toHaveText("Paste the coupon's id.");
  await dialog.getByLabel("Coupon id").fill("NONPROFIT50");
  await confirmWithReason(page, "Registered non-profit.");
  await expect(page.getByText("Coupon applied.")).toBeVisible();
  expect(posts(db, "coupon")[0].body).toEqual({ coupon_id: "NONPROFIT50", reason: "Registered non-profit." });
  await expect(page.getByTestId("staff-row")).toContainText("Non-profit discount, 50%");
  await page.getByTestId("staff-coupon").getByRole("button", { name: "Remove discount" }).click();
  await confirmWithReason(page, "Ended.");
  await expect.poll(() => posts(db, "coupon")[1]?.body).toEqual({ remove: true, reason: "Ended." });
});

test("PW-55: mark a team internal", async ({ page }) => {
  const db = await openTeam(page);
  await page.getByTestId("staff-internal").getByRole("button", { name: "Mark internal" }).click();
  const dialog = page.getByTestId("staff-dialog-internal");
  await expect(dialog).toContainText("Its subscription is canceled now with no refund; refund separately if needed.");
  await confirmWithReason(page, "CoderHelm's own test team.");
  await expect(page.getByText("Acme is internal now.")).toBeVisible();
  expect(posts(db, "internal")[0].body).toEqual({ internal: true, reason: "CoderHelm's own test team." });
  await expect(page.getByTestId("plan-chip").first()).toHaveAttribute("data-plan", "Internal");
});

test("PW-56: unmark an internal team", async ({ page }) => {
  const db = await mock4c(page, { detail: acmeDetail({ team_id: INITECH, name: "Initech", plan: "team", state: "internal", internal: true, invoices: [], stripe: { customer_id: null, subscription_id: null } }) });
  await page.goto(`/admin/billing/teams/?id=${encodeURIComponent(INITECH)}`);
  await expect(page.getByTestId("plan-chip").first()).toHaveAttribute("data-plan", "Internal");
  await expect(page.getByTestId("staff-cancel-now")).toHaveCount(0);
  await page.getByTestId("staff-internal").getByRole("button", { name: "Make a customer team" }).click();
  await expect(page.getByTestId("staff-dialog-internal")).toContainText("The team moves to Free today.");
  await confirmWithReason(page, "Contract ended.");
  await expect(page.getByText("Initech is on Free now.")).toBeVisible();
  expect(posts(db, "internal")[0].body).toEqual({ internal: false, reason: "Contract ended." });
});

test("a money action asks for a fresh second factor, keeps the reason, and opens again after signing in", async ({ page }) => {
  const db = await openTeam(page, { staff: [{ status: 403, body: { code: "step_up_required", message: "Confirm it's you" } }] });
  await invoiceAction(page, "CH-0042-0003", /Refund/);
  await page.getByTestId("staff-dialog-refund").getByLabel("Amount").fill("20");
  await confirmWithReason(page, "Make-good for an outage.");
  await expect(page.getByTestId("staff-step-up")).toContainText("authenticator code in the last 15 minutes");
  await page.getByTestId("staff-step-up-sign-in").click();
  await expect.poll(() => db.billing.calls.some((c) => c.path === "/auth/logout")).toBe(true);
  await page.waitForURL((u) => u.pathname === "/");
  // Signed in again: the page opens the same dialog, filled in.
  await page.goto(TEAM_PAGE);
  const dialog = page.getByTestId("staff-dialog-refund");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Amount")).toHaveValue("20");
  await expect(dialog.getByLabel("Reason")).toHaveValue("Make-good for an outage.");
  await dialog.getByTestId("staff-dialog-confirm").click();
  await expect.poll(() => posts(db, "refund").at(-1)?.body).toEqual({ invoice_id: "in_TEST_0003", amount: 2000, reason: "Make-good for an outage.", cancel_now: false });
});

test("tax: an exemption certificate is uploaded with the request; a held country can be allowed", async ({ page }) => {
  const db = await openTeam(page, { detail: acmeDetail({ tax: { country: "MX", tax_ids: [], exempt: "none", certificate: null, hold_override: false, held_country: "MX" } }) });
  await page.getByTestId("staff-tax-exempt").getByRole("button", { name: "Upload certificate" }).click();
  const dialog = page.getByTestId("staff-dialog-tax-exempt");
  await dialog.getByLabel("Certificate").setInputFiles({ name: "st-120.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 invented") });
  await confirmWithReason(page, "ST-120 on the ticket.");
  await expect.poll(() => posts(db, "tax-exempt")[0]?.body).toMatchObject({ exempt: true, kind: "exempt", content_type: "application/pdf", reason: "ST-120 on the ticket." });
  expect(String(posts(db, "tax-exempt")[0].body?.certificate_base64)).toBe(Buffer.from("%PDF-1.4 invented").toString("base64"));
  await expect(page.getByTestId("staff-tax")).toContainText("MX: checkout refused until staff allow it");
  await page.getByTestId("staff-hold-override").getByRole("button", { name: "Allow checkout" }).click();
  await page.getByLabel("Note").fill("Buyer's VAT registration confirmed.");
  await page.getByTestId("staff-dialog-confirm").click();
  await expect.poll(() => posts(db, "tax-hold-override")[0]?.body).toEqual({ allow: true, note: "Buyer's VAT registration confirmed." });
});

test("a dispute block can be cleared with a note; reconcile asks for a reason too", async ({ page }) => {
  const db = await openTeam(page, { detail: acmeDetail({ dispute_block: true, state: "disputed" }) });
  await expect(page.getByTestId("plan-chip").first()).toHaveAttribute("data-plan", "Disputed");
  await page.getByTestId("staff-clear-dispute").getByRole("button", { name: "Clear block" }).click();
  await page.getByLabel("Note").fill("Dispute won.");
  await page.getByTestId("staff-dialog-confirm").click();
  await expect.poll(() => posts(db, "clear-dispute")[0]?.body).toEqual({ note: "Dispute won." });
  await page.getByTestId("staff-reconcile").click();
  await confirmWithReason(page, "Checking after a webhook delay.");
  await expect.poll(() => posts(db, "reconcile")[0]?.body).toEqual({ reason: "Checking after a webhook delay." });
});

test("an older gateway without the team read still shows the row and its plan actions", async ({ page }) => {
  await openTeam(page, { detail: null });
  await expect(page.getByTestId("staff-partial")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Acme", level: 1 })).toBeVisible();
  await expect(page.getByTestId("staff-cancel-now")).toBeVisible();
  await expect(page.getByTestId("staff-invoice")).toHaveCount(0);
});

test("only platform admins see staff billing", async ({ page }) => {
  await mock4c(page, { me: { ...ME } });
  await page.goto(TEAM_PAGE);
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  await page.goto("/admin/billing/installs/");
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
});

test("the admin team list shows each team's plan chip and filters by plan", async ({ page }) => {
  await mock4c(page);
  await page.goto("/admin");
  const team = (id: string) => page.locator(`[data-testid="admin-team"][data-team="${id}"]`);
  await expect(page.getByTestId("admin-org")).toHaveCount(3);
  await expect(page.getByTestId("admin-org").filter({ hasText: "Acme" }).getByTestId("plan-chip")).toHaveAttribute("data-plan", "Team");
  await expect(page.getByTestId("admin-org").filter({ hasText: "Initech" }).getByTestId("plan-chip")).toHaveAttribute("data-plan", "Internal");
  await page.getByTestId("admin-plan-filter").click();
  await page.getByRole("option", { name: "Free", exact: true }).click();
  await expect(page.getByTestId("admin-org")).toHaveCount(1);
  await expect(page.getByTestId("admin-org")).toContainText("Globex");
  await page.getByRole("button", { name: /teams of Globex/ }).click();
  await expect(team(GLOBEX).getByTestId("admin-team-billing")).toHaveAttribute("href", `/admin/billing/teams/?id=${encodeURIComponent(GLOBEX)}`);
});

test("the admin list has no chips where billing isn't set up", async ({ page }) => {
  await mock4c(page, { noBilling: true });
  await page.goto("/admin");
  await expect(page.getByTestId("admin-org")).toHaveCount(3);
  await expect(page.getByTestId("plan-chip")).toHaveCount(0);
  await expect(page.getByTestId("admin-plan-filter")).toHaveCount(0);
});

test("relay installs: filter the ones too old for relay billing, and stop one with a reason", async ({ page }) => {
  const db = await mock4c(page);
  await page.goto("/admin/billing/installs/");
  await expect(page.getByTestId("staff-install")).toHaveCount(4);
  await expect(page.getByText("Relay billing reaches installs on v1.6.0 or later")).toBeVisible();
  await page.getByRole("button", { name: /Too old for relay billing/ }).click();
  await expect(page.getByTestId("staff-install")).toHaveCount(1);
  await expect(page.getByTestId("staff-install")).toContainText("initech-ops.coderhelm.com");
  await page.getByRole("button", { name: /^All/ }).click();
  await page.getByRole("button", { name: "Change the relay for globex-stage.coderhelm.com" }).click();
  await page.getByRole("menuitem", { name: "Stop the relay" }).click();
  await expect(page.getByTestId("staff-dialog-install")).toContainText("Everything else on the install keeps working");
  await confirmWithReason(page, "Abuse report on the support ticket.");
  await expect.poll(() => db.calls.find((c) => c.method === "POST" && c.path.includes("/admin/billing/installs/"))?.body).toEqual({ state: "stopped", reason: "Abuse report on the support ticket." });
  expect(db.calls.find((c) => c.path === "/api/admin/billing/installs/ins_TEST_STAGE")).toBeTruthy();
  void STAFF;
});
