import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { ACME, GLOBEX, acmeDetail, globexSummary, mock4c, type Backend4c, type Init4c } from "./billing-4c-mock";
import { SHOTS_DIR, fillAddress, freeSummary, typeCard } from "./billing-mock";
import type { InstallRelayBilling } from "../src/lib/relay-billing";

// The design gate's pictures (spec 16.16) for the staff, support, relay and
// self-hosted screens: every state at 1440x900, 1280x800 and 390x844, dark,
// with the Stripe.js stand-in and invented data. Each settled state is also
// checked with axe and its accessibility tree compared with the one committed
// next to this file. A state missing from the table fails the count below.
//
//   BILLING_SHOTS_DIR=/some/dir npx playwright test e2e/billing-shots-4c.spec.ts
//   (add --update-snapshots after a deliberate change to the words or structure)

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

interface State {
  name: string;
  path: string;
  init?: Init4c;
  go: (page: Page, db: Backend4c) => Promise<void>;
  /** Mid-action: no tree or axe comparison. */
  transient?: boolean;
  /** Axe rules a shared part of the page breaks before this change, with the reason beside the state. */
  axeSkip?: string[];
  /** The part whose accessibility tree is compared, when not the whole page. */
  ariaTestId?: string;
}

const OWNER = { user_id: "u_1", team_id: "t_1", github_login: null, email: "owner@example.org", name: "Dana Lee", avatar_url: "", role: "owner", capabilities: ["view", "own_account"], platform_admin: true };
const INSTALL: InstallRelayBilling = { hybrid: true, billed: true, manage_url: "https://app.example.com/relay/billing?install=ins_TEST_PROD", checked_at: "2026-12-12T14:58:00Z" };
const TEAM = `/admin/billing/teams/?id=${encodeURIComponent(ACME)}`;
const LINK = "/relay/billing/?l=TEST_TOKEN";
const PAY = "/relay/billing/?install=ins_TEST_PROD";

const visible = (page: Page, id: string) => expect(page.getByTestId(id)).toBeVisible();
const team = (page: Page) => visible(page, "staff-team-billing");
const install = (state: Partial<InstallRelayBilling>): Init4c => ({ selfHosted: true, me: OWNER, install: { ...INSTALL, ...state } });
const cardReady = (page: Page) => expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
const filled = async (page: Page) => {
  await cardReady(page);
  await fillAddress(page);
  await typeCard(page);
};
const pay = (page: Page) => page.getByTestId("relay-pay").locator("visible=true").click();
/** A gateway with the relay preview: NY sales tax on the monthly relay. */
const previewWithTax = {
  status: 200,
  body: { included: false, subtotal: 1900, tax: 169, total: 2069, tax_note: "sales_tax", lines: [{ description: "Relay", amount: 1900 }], today: 2069, then: { amount: 1900, every: "month" } },
};
const menu = async (page: Page, invoice: string, item: RegExp) => {
  await page.getByRole("button", { name: `Actions for invoice ${invoice}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
};

/** Every state the gate looks at. */
export const STATES: State[] = [
  // ── Staff ──
  // The list's "N teams" disclosure (components/list) names itself "Show teams of X": older than this page, shared by every list.
  { name: "staff-admin-list", path: "/admin", go: async (page) => expect(page.getByTestId("plan-chip").first()).toBeVisible(), axeSkip: ["label-content-name-mismatch"] },
  { name: "staff-team", path: TEAM, go: team },
  { name: "staff-team-loading", path: TEAM, init: { detail: acmeDetail() }, go: (page) => visible(page, "staff-team-loading"), transient: true },
  {
    name: "staff-team-disputed-held",
    path: TEAM,
    init: { detail: acmeDetail({ dispute_block: true, state: "disputed", discount: { coupon_id: "NONPROFIT50", label: "Non-profit discount, 50%" }, tax: { country: "MX", tax_ids: [{ type: "mx_rfc", value_masked: "ABC•••123", verification: "verified" }], exempt: "exempt", certificate: { kind: "exempt", received_at: "2026-12-02T15:00:00Z", staff: "staff@example.com" }, hold_override: false, held_country: "MX" } }) },
    go: team,
  },
  { name: "staff-team-partial", path: TEAM, init: { detail: null }, go: (page) => visible(page, "staff-partial") },
  { name: "staff-team-empty", path: TEAM, init: { detail: acmeDetail({ plan: "free", state: "free", interval: null, monthly_amount: 0, invoices: [], events: [], relay_installs: [], default_pm: null, stripe: { customer_id: null, subscription_id: null } }) }, go: team },
  {
    name: "staff-dialog-refund",
    path: TEAM,
    go: async (page) => {
      await team(page);
      await menu(page, "CH-0042-0002", /Refund/);
      await page.getByTestId("staff-dialog-refund").getByLabel("Amount").fill("40");
      await page.getByLabel("Reason").fill("Make-good for an outage.");
    },
  },
  {
    name: "staff-dialog-refund-errors",
    path: TEAM,
    go: async (page) => {
      await team(page);
      await menu(page, "CH-0042-0002", /Refund/);
      await page.getByTestId("staff-dialog-refund").getByLabel("Amount").fill("90");
      await page.getByTestId("staff-dialog-confirm").click();
      await visible(page, "staff-field-error");
    },
  },
  {
    name: "staff-dialog-cancel-now",
    path: TEAM,
    go: async (page) => {
      await team(page);
      await page.getByTestId("staff-cancel-now").getByRole("button", { name: "Cancel now" }).click();
      await visible(page, "staff-dialog-cancel-now");
    },
  },
  {
    name: "staff-dialog-internal",
    path: TEAM,
    go: async (page) => {
      await team(page);
      await page.getByTestId("staff-internal").getByRole("button", { name: "Mark internal" }).click();
      await visible(page, "staff-dialog-internal");
    },
  },
  {
    name: "staff-dialog-coupon",
    path: TEAM,
    go: async (page) => {
      await team(page);
      await page.getByTestId("staff-coupon").getByRole("button", { name: "Apply coupon" }).click();
      await page.getByLabel("Coupon id").fill("NONPROFIT50");
    },
  },
  {
    name: "staff-dialog-step-up",
    path: TEAM,
    init: { staff: [{ status: 403, body: { code: "step_up_required", message: "x" } }] },
    go: async (page) => {
      await team(page);
      await menu(page, "CH-0042-0003", /Re-issue/);
      await page.getByLabel("Reason").fill("VAT number added after payment.");
      await page.getByTestId("staff-dialog-confirm").click();
      await visible(page, "staff-step-up");
    },
  },
  {
    name: "staff-dialog-tax-exempt",
    path: TEAM,
    go: async (page) => {
      await team(page);
      await page.getByTestId("staff-tax-exempt").getByRole("button", { name: "Upload certificate" }).click();
      await visible(page, "staff-dialog-tax-exempt");
    },
  },
  { name: "staff-installs", path: "/admin/billing/installs/", go: async (page) => expect(page.getByTestId("staff-install")).toHaveCount(4) },
  { name: "staff-installs-too-old", path: "/admin/billing/installs/?show=old", go: async (page) => expect(page.getByTestId("staff-install")).toHaveCount(1) },
  { name: "staff-installs-empty", path: "/admin/billing/installs/", init: { installs: [] }, go: async (page) => expect(page.getByText("No install uses the relay yet")).toBeVisible() },
  {
    name: "staff-dialog-install-stop",
    path: "/admin/billing/installs/",
    go: async (page) => {
      await page.getByRole("button", { name: "Change the relay for globex-stage.coderhelm.com" }).click();
      await page.getByRole("menuitem", { name: "Stop the relay" }).click();
      await visible(page, "staff-dialog-install");
    },
  },
  { name: "staff-denied", path: TEAM, init: { me: { user_id: "u_x", team_id: "t_acme", email: "lee@example.com", name: "Lee Park", role: "member", capabilities: ["view"], platform_admin: false } }, go: async (page) => expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible() },

  // ── Support ──
  { name: "support-queue", path: "/admin/tickets", go: async (page) => expect(page.getByTestId("queue-row")).toHaveCount(6) },
  { name: "support-queue-paid-only", path: "/admin/tickets?paid=1", go: async (page) => expect(page.getByTestId("queue-row")).toHaveCount(3) },
  // The ticket's About panel (components/support) draws its labels below AA contrast: older than this change, shared with the customer's ticket page.
  { name: "support-ticket", path: "/admin/tickets?id=tk_team", go: async (page) => expect(page.getByTestId("ticket-header").getByTestId("plan-chip")).toBeVisible(), axeSkip: ["color-contrast"], ariaTestId: "ticket-header" },
  {
    name: "support-view-banner",
    path: "/admin/tickets",
    init: { supportView: { team_id: ACME, team_name: "Acme" }, me: { user_id: "u_staff", team_id: ACME, email: "staff@example.com", name: "Riley Staff", role: "admin", capabilities: ["view"], platform_admin: true, support_view: { team_id: ACME } } },
    go: (page) => visible(page, "support-view-plan"),
  },

  // ── Relay, hosted ──
  { name: "relay-link", path: LINK, go: (page) => visible(page, "relay-install") },
  { name: "relay-link-loading", path: LINK, go: (page) => visible(page, "relay-loading"), transient: true },
  {
    name: "relay-link-no-shared-org",
    path: LINK,
    go: async (page) => {
      await page.getByTestId("relay-team").filter({ hasText: "Globex" }).getByRole("radio").check();
      await visible(page, "relay-no-shared-org");
    },
  },
  {
    name: "relay-link-wrong-code",
    path: LINK,
    init: { linkAnswers: [{ status: 422, body: { code: "wrong_code", error: "x", tries_left: 3 } }] },
    go: async (page) => {
      await page.getByLabel("Code from the install").fill("111111");
      await page.getByTestId("relay-link-submit").click();
      await expect(page.getByText("3 tries left.")).toBeVisible();
    },
  },
  {
    name: "relay-link-forbidden",
    path: LINK,
    init: { linkAnswers: [{ status: 403, body: { code: "billing_forbidden", error: "x" } }] },
    go: async (page) => {
      await page.getByLabel("Code from the install").fill("482913");
      await page.getByTestId("relay-link-submit").click();
      await visible(page, "relay-link-problem");
    },
  },
  { name: "relay-link-gone", path: LINK, init: { link: null }, go: (page) => visible(page, "relay-link-gone") },
  {
    name: "relay-included",
    path: LINK,
    go: async (page) => {
      await page.getByLabel("Code from the install").fill("482913");
      await page.getByTestId("relay-link-submit").click();
      await visible(page, "relay-included");
    },
  },
  { name: "relay-no-link", path: "/relay/billing/", go: (page) => visible(page, "relay-no-link") },
  { name: "relay-checkout", path: PAY, init: { summary: globexSummary(), sessionTeam: GLOBEX }, go: cardReady },
  { name: "relay-checkout-filled", path: PAY, init: { summary: globexSummary(), sessionTeam: GLOBEX }, go: filled },
  {
    name: "relay-checkout-preview",
    path: PAY,
    init: { summary: globexSummary(), sessionTeam: GLOBEX, relayPreview: previewWithTax },
    go: async (page) => {
      await filled(page);
      await expect(page.getByTestId("relay-pay").locator("visible=true")).toHaveText("Pay $20.69 and start the relay");
    },
  },
  {
    name: "relay-checkout-preview-included",
    path: PAY,
    init: {
      summary: globexSummary(),
      sessionTeam: GLOBEX,
      relayPreview: { status: 200, body: { included: true, subtotal: 0, tax: 0, total: 0, lines: [], today: 0, then: { amount: 0, every: "month" } } },
    },
    go: async (page) => {
      await cardReady(page);
      await fillAddress(page);
      await visible(page, "relay-included-plan");
    },
  },
  {
    name: "relay-checkout-annual",
    path: PAY,
    init: { summary: globexSummary(), sessionTeam: GLOBEX },
    go: async (page) => {
      await cardReady(page);
      await page.getByTestId("interval-year").click();
    },
  },
  {
    name: "relay-checkout-errors",
    path: PAY,
    init: { summary: globexSummary(), sessionTeam: GLOBEX },
    go: async (page) => {
      await cardReady(page);
      await page.getByLabel("Billing email").fill("dana@");
      await page.getByTestId("relay-pay").locator("visible=true").click({ force: true });
      await expect(page.getByText("Enter the street address")).toBeVisible();
    },
  },
  {
    name: "relay-checkout-total-changed",
    path: PAY,
    init: { summary: globexSummary(), sessionTeam: GLOBEX, relaySubscribe: [{ status: 409, body: { code: "total_changed", message: "x", total: 2069 } }] },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await expect(page.getByTestId("relay-pay").locator("visible=true")).toHaveText("Pay $20.69 and start the relay");
    },
  },
  {
    name: "relay-checkout-declined",
    path: PAY,
    init: { summary: globexSummary(), sessionTeam: GLOBEX, stub: { confirm: [{ error: { type: "card_error", code: "card_declined", decline_code: "generic_decline" } }] } },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await expect(page.getByTestId("payment-alert").locator("visible=true")).toBeVisible();
    },
  },
  {
    name: "relay-checkout-3ds",
    path: PAY,
    init: { summary: globexSummary(), sessionTeam: GLOBEX, stub: { confirm: ["3ds"] } },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await visible(page, "stub-3ds");
    },
    transient: true,
  },
  {
    name: "relay-checkout-paying",
    path: PAY,
    init: { summary: globexSummary(), sessionTeam: GLOBEX, stub: { delayMs: 60_000 } },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await expect(page.getByTestId("relay-pay").locator("visible=true")).toContainText(/Paying|Waiting for your bank/);
    },
    transient: true,
  },
  {
    name: "relay-success",
    path: PAY,
    init: { summary: globexSummary(), sessionTeam: GLOBEX },
    go: async (page) => {
      await filled(page);
      await pay(page);
      await visible(page, "relay-success");
    },
  },
  {
    name: "relay-manage",
    path: PAY,
    init: { summary: globexSummary({ current_period_end: "2027-01-12T15:00:00Z", relay_installs: [{ install_id: "ins_TEST_PROD", address: "acme-prod.coderhelm.com", state: "paid", since: "2026-12-12T15:00:00Z" }] }), sessionTeam: GLOBEX },
    go: (page) => visible(page, "relay-manage-card"),
  },
  {
    name: "relay-stop-dialog",
    path: PAY,
    init: { summary: globexSummary({ current_period_end: "2027-01-12T15:00:00Z", relay_installs: [{ install_id: "ins_TEST_PROD", address: "acme-prod.coderhelm.com", state: "paid", since: "2026-12-12T15:00:00Z" }] }), sessionTeam: GLOBEX },
    go: async (page) => {
      await page.getByTestId("relay-stop").click();
      await visible(page, "relay-stop-dialog");
    },
  },
  {
    name: "relay-stopped",
    path: PAY,
    init: { summary: globexSummary({ current_period_end: "2027-01-12T15:00:00Z", relay_installs: [{ install_id: "ins_TEST_PROD", address: "acme-prod.coderhelm.com", state: "paid", since: "2026-12-12T15:00:00Z" }] }), sessionTeam: GLOBEX },
    go: async (page) => {
      await page.getByTestId("relay-stop").click();
      await page.getByTestId("relay-stop-confirm").click();
      await visible(page, "relay-stopped-result");
    },
  },
  { name: "relay-no-permission", path: PAY, init: { summary: freeSummary({ can_manage: false, managers: [{ name: "Dana Lee" }, { name: "Sam Ortiz" }] }) }, go: (page) => visible(page, "relay-no-permission") },
  { name: "relay-included-plan", path: PAY, init: { summary: freeSummary({ plan: "team", state: "active" }) }, go: (page) => visible(page, "relay-included-plan") },

  // ── The install (self-hosted) ──
  { name: "install-no-billing", path: "/settings/system", init: { selfHosted: true, me: OWNER }, go: (page) => visible(page, "self-hosted-free") },
  { name: "install-free-month", path: "/settings/system#hybrid", init: install({ billing_state: "free_month", free_until: "2027-01-10T15:00:00Z" }), go: (page) => visible(page, "relay-billing") },
  {
    name: "install-link-code",
    path: "/settings/system#hybrid",
    init: install({ billing_state: "free_month", free_until: "2027-01-10T15:00:00Z" }),
    go: async (page) => {
      const popup = page.waitForEvent("popup");
      await page.getByTestId("relay-set-up").click();
      await (await popup).close();
      await visible(page, "relay-link-code");
    },
  },
  { name: "install-paid", path: "/settings/system#hybrid", init: install({ billing_state: "paid", billing_team_name: "Acme" }), go: (page) => visible(page, "relay-billing") },
  { name: "install-included", path: "/settings/system#hybrid", init: install({ billing_state: "included", billing_team_name: "Acme" }), go: (page) => visible(page, "relay-billing") },
  { name: "install-grandfathered", path: "/settings/system#hybrid", init: install({ billing_state: "grandfathered" }), go: (page) => visible(page, "relay-billing") },
  { name: "install-past-due", path: "/settings/system#hybrid", init: install({ billing_state: "past_due", billing_team_name: "Acme" }), go: (page) => visible(page, "relay-billing") },
  { name: "install-grace", path: "/settings/system#hybrid", init: install({ billing_state: "grace" }), go: (page) => visible(page, "relay-billing") },
  { name: "install-stopped", path: "/settings/system#hybrid", init: install({ billing_state: "stopped", address_until: "2027-02-09T15:00:00Z" }), go: (page) => visible(page, "relay-alternatives") },
  { name: "install-stale", path: "/settings/system#hybrid", init: install({ billing_state: "included", billing_team_name: "Acme", stale: true }), go: (page) => visible(page, "relay-checked") },
];

test("every state of the staff, support, relay and self-hosted screens has a picture", () => {
  const need = [
    "staff-admin-list", "staff-team", "staff-team-partial", "staff-dialog-refund", "staff-dialog-step-up", "staff-installs", "staff-installs-too-old",
    "support-queue", "support-ticket", "support-view-banner",
    "relay-link", "relay-link-no-shared-org", "relay-link-wrong-code", "relay-link-gone", "relay-included", "relay-checkout", "relay-checkout-preview", "relay-checkout-preview-included", "relay-checkout-declined", "relay-success", "relay-manage", "relay-stopped",
    "install-no-billing", "install-free-month", "install-link-code", "install-paid", "install-grandfathered", "install-past-due", "install-stopped",
  ];
  const names = STATES.map((s) => s.name);
  for (const n of need) expect(names, n).toContain(n);
  expect(new Set(names).size).toBe(names.length);
  expect(STATES.length).toBe(56);
});

for (const state of STATES) {
  test(`shot: ${state.name}`, async ({ browser }) => {
    test.setTimeout(240_000);
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    for (const vp of WIDTHS) {
      // New York time, as the reply targets are: every machine draws the same dates.
      const ctx = await browser.newContext({ viewport: vp, reducedMotion: "reduce", hasTouch: vp.width < 500, timezoneId: "America/New_York" });
      const page = await ctx.newPage();
      await page.clock.setFixedTime(new Date("2026-12-12T15:00:00Z"));
      const db = await mock4c(page, structuredClone(state.init ?? {}));
      if (state.name === "staff-team-loading") await page.route("**/api/admin/billing/teams/**", () => new Promise(() => {}));
      if (state.name === "relay-link-loading") await page.route("**/api/relay/link/**", () => new Promise(() => {}));
      await page.goto(state.path);
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      await state.go(page, db);
      if (!state.name.startsWith("install-") || state.name === "install-no-billing") {
        await page.evaluate(() => {
          window.scrollTo(0, 0);
          document.querySelectorAll("main, [data-scroll-root]").forEach((el) => el.scrollTo?.(0, 0));
        });
      }
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${state.name} scrolls sideways at ${vp.width}px`).toBeLessThanOrEqual(0);
      const dialog = page.locator("[data-modal]");
      const isDialog = (await dialog.count()) > 0;
      await page.screenshot({ path: path.join(SHOTS_DIR, `${state.name}-${vp.width}.png`), fullPage: !state.transient && !isDialog && !state.name.startsWith("install-") });
      if (vp.width === 1280 && !state.transient) {
        const scope = isDialog ? "[data-modal]" : "main";
        const r = await new AxeBuilder({ page }).include(scope).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).disableRules(state.axeSkip ?? []).analyze();
        expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
        const target = state.ariaTestId ? page.getByTestId(state.ariaTestId) : state.name.startsWith("install-") && state.name !== "install-no-billing" ? page.getByTestId("relay-billing") : page.locator(scope).first();
        await expect(target).toMatchAriaSnapshot({ name: `${state.name}.aria.yml` });
      }
      await ctx.close();
    }
  });
}
