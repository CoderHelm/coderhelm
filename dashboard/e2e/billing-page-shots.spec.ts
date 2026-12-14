import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { SHOTS_DIR, freeSummary } from "./billing-mock";
import { DANA, MEMBER, OPEN_INVOICE, VIEWER, freeUsage, invoiceRows, mockBillingPage, pastDue, restricted, teamSummary, type PageBackend } from "./billing-page-mock";

// The design gate's pictures for the Billing page, its dialogs, invoices,
// banners and the other places billing shows (spec 16.16): every state at
// 1440x900, 1280x800 and 390x844, dark, with the Stripe.js stand-in and
// invented data (team Acme, Dana Lee and Sam Ortiz, cards ending 4242).
// Each state is checked with axe and its accessibility tree compared with
// the one committed next to this file. The checkout's and the card form's
// states are in billing-shots.spec.ts.
//
//   BILLING_SHOTS_DIR=/some/dir npx playwright test e2e/billing-page-shots.spec.ts
//   (add --update-snapshots after a deliberate change to the words or structure)

test.use({ timezoneId: "America/New_York" });

const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
];

interface State {
  name: string;
  path?: string;
  init?: Parameters<typeof mockBillingPage>[1];
  go: (page: Page, db: PageBackend) => Promise<void>;
  /** What the accessibility tree is compared on (default: the page's main). */
  scope?: (page: Page) => Locator;
  /** Mid-action: no tree or axe comparison. */
  transient?: boolean;
}

const plan = (page: Page) => page.getByTestId("plan-card");
const shown = async (page: Page) => {
  await expect(plan(page)).toBeVisible();
  await expect(page.getByTestId("invoices").or(page.getByTestId("invoices-empty")).or(page.getByTestId("billing-managers"))).toBeVisible();
};
const visibleOne = (l: Locator) => l.locator("visible=true").first();
const menu = async (page: Page, item: string) => {
  const more = plan(page).getByRole("button", { name: "More plan actions" });
  if (await more.isVisible()) {
    await more.click();
    await page.getByRole("menuitem", { name: item }).click();
  } else await visibleOne(plan(page).getByRole("button", { name: item })).click();
};
const banner = (page: Page) => page.getByTestId("billing-banner");
const onBanner = (page: Page) => page.goto("/settings/notifications/");
const dialogScope = (id: string) => (page: Page) => page.getByTestId(id);
const RELAY = [
  { install_id: "inst_TEST_1", address: "acme-prod.coderhelm.com", state: "included", since: "2026-12-03T15:00:00Z" },
  { install_id: "inst_TEST_2", address: "acme-staging.coderhelm.com", state: "paid", since: "2026-12-05T15:00:00Z" },
];

/** Every state the gate looks at. A state missing here fails the count below. */
export const STATES: State[] = [
  { name: "billing-loading", init: { summaryDelayMs: 60_000 } as never, go: async (page) => expect(page.getByTestId("billing-loading")).toBeVisible(), transient: true },
  {
    name: "billing-error",
    go: async (page) => expect(page.getByTestId("billing-error")).toBeVisible(),
  },
  { name: "billing-free", init: { summary: freeSummary(), usage: freeUsage() }, go: shown },
  { name: "billing-free-near-limit", init: { summary: freeSummary(), usage: freeUsage({ used: { runs: 21, reviews: 84, repos: 2, build_minutes: 300 } }) }, go: shown },
  { name: "billing-free-at-limit", init: { summary: freeSummary(), usage: freeUsage({ used: { runs: 25, reviews: 100, repos: 2, build_minutes: 920 }, waiting: { runs: 3, reviews: 2 } }) }, go: shown },
  { name: "billing-team-monthly", go: shown },
  { name: "billing-team-annual", init: { summary: teamSummary({ interval: "year", current_period_end: "2027-12-12T15:00:00Z", next_charge: { amount: 103214, at: "2027-12-12T15:00:00Z" } }) }, go: shown },
  { name: "billing-team-moves-to-monthly", init: { summary: teamSummary({ interval: "year", scheduled_interval: "month", current_period_end: "2027-12-12T15:00:00Z" }) }, go: shown },
  { name: "billing-canceling", init: { summary: teamSummary({ state: "canceling", cancel_at_period_end: true, next_charge: null }) }, go: shown },
  { name: "billing-past-due", init: { summary: pastDue(), invoices: [{ ...invoiceRows()[0], id: "in_TEST_0007", number: "CH-0042-0007", status_chip: "open", amount_paid: 0 }, ...invoiceRows().slice(1)] }, go: shown },
  { name: "billing-action-required", init: { summary: pastDue({ open_invoice: { ...OPEN_INVOICE, last_error: { message_key: "authentication_required" } } }) }, go: shown },
  { name: "billing-restricted", init: { summary: restricted(), usage: freeUsage({ used: { runs: 25, reviews: 61, repos: 2, build_minutes: 200 }, waiting: { runs: 3, reviews: 0 } }) }, go: shown },
  { name: "billing-disputed", init: { summary: teamSummary({ plan: "free", state: "disputed" }), usage: freeUsage() }, go: shown },
  { name: "billing-checkout-pending", init: { summary: freeSummary({ state: "checkout_pending", checkout_pending: { invoice_id: "in_TEST_0001" } }), usage: freeUsage() }, go: async (page) => expect(plan(page)).toBeVisible() },
  { name: "billing-card-expiring", init: { summary: teamSummary({ default_pm: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2026 } }) }, go: shown },
  { name: "billing-with-tax-id-and-relay", init: { summary: teamSummary({ tax_ids: [{ id: "txi_TEST_0001", type: "eu_vat", value_masked: "DE•••789", verification: "verified" }], relay_installs: RELAY }) }, go: shown },
  { name: "billing-stripe-slow", init: { stripe: "degraded" }, go: shown },
  { name: "billing-no-invoices", init: { invoices: [] }, go: async (page) => expect(page.getByTestId("invoices-empty")).toBeVisible() },
  { name: "billing-member-team", init: { summary: teamSummary({ can_manage: false, default_pm: undefined, billing_email: undefined }), me: MEMBER }, go: async (page) => expect(page.getByTestId("billing-managers")).toBeVisible() },
  { name: "billing-viewer-free", init: { summary: freeSummary({ can_manage: false }), usage: freeUsage(), me: VIEWER }, go: async (page) => expect(page.getByTestId("billing-managers")).toBeVisible() },
  { name: "billing-internal", init: { summary: freeSummary({ internal: true, state: "internal", plan: "team" }) }, go: async (page) => expect(page.getByTestId("billing-internal")).toBeVisible() },
  { name: "billing-self-hosted", init: { selfHosted: true }, go: async (page) => expect(page.getByTestId("billing-self-hosted")).toBeVisible() },
  {
    name: "invoice-drawer-paid",
    go: async (page) => {
      await shown(page);
      await visibleOne(page.getByTestId("invoice-row").or(page.getByTestId("invoice-item"))).click();
      await expect(page.getByTestId("invoice-body")).toBeVisible();
    },
    scope: dialogScope("invoice-drawer"),
  },
  {
    name: "invoice-drawer-refunded",
    go: async (page) => {
      await shown(page);
      await page.getByTestId("invoice-row").or(page.getByTestId("invoice-item")).locator("visible=true").nth(1).click();
      await expect(page.getByTestId("invoice-credit-note")).toBeVisible();
    },
    scope: dialogScope("invoice-drawer"),
  },
  {
    name: "invoice-drawer-open",
    init: { summary: pastDue(), invoices: [{ ...invoiceRows()[0], id: "in_TEST_0007", number: "CH-0042-0007", status_chip: "open", amount_paid: 0 }], details: { in_TEST_0007: { attempts: [{ at: "2026-12-12T15:00:00Z", message_key: "generic" }, { at: "2026-12-15T15:00:00Z", message_key: "insufficient_funds" }], payment: null } } },
    go: async (page) => {
      await shown(page);
      await visibleOne(page.getByTestId("invoice-row").or(page.getByTestId("invoice-item"))).click();
      await expect(page.getByTestId("drawer-pay")).toBeVisible();
    },
    scope: dialogScope("invoice-drawer"),
  },
  {
    name: "invoice-send",
    go: async (page) => {
      await shown(page);
      await visibleOne(page.getByTestId("invoice-row").or(page.getByTestId("invoice-item"))).click();
      await page.getByTestId("drawer-send").click();
      await expect(page.getByTestId("send-popover")).toBeVisible();
    },
    scope: dialogScope("send-popover"),
  },
  {
    name: "dialog-cancel",
    init: { repos: [{ name: "acme/web", enabled: true }, { name: "acme/api", enabled: true }] },
    go: async (page) => {
      await shown(page);
      await menu(page, "Cancel plan");
      await expect(page.getByTestId("cancel-dialog")).toBeVisible();
      await page.getByTestId("cancel-dialog").getByRole("radio", { name: "Too expensive" }).check();
      await expect(page.getByTestId("cancel-winback")).toBeVisible();
    },
    scope: dialogScope("cancel-dialog"),
  },
  {
    name: "dialog-cancel-repos-and-relay",
    init: { summary: teamSummary({ relay_installs: RELAY }) },
    go: async (page) => {
      await shown(page);
      await menu(page, "Cancel plan");
      await expect(page.getByTestId("cancel-repos")).toBeVisible();
      await page.getByTestId("cancel-relay").getByRole("checkbox").first().check();
    },
    scope: dialogScope("cancel-dialog"),
  },
  {
    name: "dialog-switch-to-annual",
    go: async (page) => {
      await shown(page);
      await visibleOne(page.getByTestId("plan-annual")).click();
      await expect(page.getByTestId("interval-words")).toBeVisible();
    },
    scope: dialogScope("interval-dialog"),
  },
  {
    name: "dialog-switch-to-monthly",
    init: { summary: teamSummary({ interval: "year", current_period_end: "2027-12-12T15:00:00Z" }) },
    go: async (page) => {
      await shown(page);
      await menu(page, "Switch to monthly");
      await expect(page.getByTestId("interval-words")).toBeVisible();
    },
    scope: dialogScope("interval-dialog"),
  },
  {
    name: "dialog-stop",
    init: { summary: pastDue() },
    go: async (page) => {
      await shown(page);
      await menu(page, "Stop paying for Team");
      await expect(page.getByTestId("stop-dialog")).toBeVisible();
    },
    scope: dialogScope("stop-dialog"),
  },
  {
    name: "dialog-pay",
    init: { summary: pastDue() },
    go: async (page) => {
      await shown(page);
      await visibleOne(page.getByTestId("plan-pay")).click();
      await expect(page.getByTestId("pay-card")).toBeVisible();
    },
    scope: dialogScope("pay-dialog"),
  },
  {
    name: "dialog-pay-declined",
    init: { summary: pastDue(), pay: [{ status: "failed", message_key: "insufficient_funds" }] },
    go: async (page) => {
      await shown(page);
      await visibleOne(page.getByTestId("plan-pay")).click();
      await page.getByTestId("pay-confirm").click();
      await expect(page.getByTestId("payment-alert")).toBeVisible();
    },
    scope: dialogScope("pay-dialog"),
  },
  {
    name: "dialog-restore",
    init: { summary: restricted() },
    go: async (page) => {
      await shown(page);
      await visibleOne(page.getByTestId("plan-restore")).click();
      await expect(page.getByTestId("pay-lines")).toBeVisible();
    },
    scope: dialogScope("pay-dialog"),
  },
  {
    name: "dialog-billing-email",
    go: async (page) => {
      await shown(page);
      await page.getByTestId("edit-email").click();
      await expect(page.getByTestId("details-dialog")).toBeVisible();
    },
    scope: dialogScope("details-dialog"),
  },
  {
    name: "dialog-tax-id-invalid",
    go: async (page) => {
      await shown(page);
      await page.getByTestId("edit-tax").click();
      await page.getByTestId("details-dialog").getByLabel("Number").fill("12");
      await page.getByTestId("details-save").click();
      await expect(page.getByTestId("details-error")).toBeVisible();
    },
    scope: dialogScope("details-dialog"),
  },
  {
    name: "dialog-address",
    go: async (page) => {
      await shown(page);
      await page.getByTestId("edit-address").click();
      await expect(page.getByTestId("details-dialog").getByLabel("Address", { exact: true })).toBeVisible();
    },
    scope: dialogScope("details-dialog"),
  },
  // The banners, on another page (Billing itself never repeats them).
  ...(
    [
      ["banner-past-due", { summary: pastDue() }],
      ["banner-action-required", { summary: pastDue({ open_invoice: { ...OPEN_INVOICE, last_error: { message_key: "authentication_required" } } }) }],
      ["banner-restricted-manager", { summary: restricted() }],
      ["banner-restricted-member", { summary: restricted({ can_manage: false }), me: MEMBER }],
      ["banner-disputed", { summary: teamSummary({ plan: "free", state: "disputed" }) }],
      ["banner-card-expiring", { summary: teamSummary({ default_pm: { brand: "visa", last4: "4242", exp_month: 12, exp_year: 2026 } }) }],
      ["banner-card-expired", { summary: teamSummary({ default_pm: { brand: "visa", last4: "4242", exp_month: 11, exp_year: 2026 } }) }],
      ["banner-canceling", { summary: teamSummary({ state: "canceling", cancel_at_period_end: true }) }],
      ["banner-free-near", { summary: freeSummary(), usage: freeUsage({ used: { runs: 20, reviews: 10, repos: 1, build_minutes: 0 } }) }],
      ["banner-free-reached", { summary: freeSummary(), usage: freeUsage({ used: { runs: 25, reviews: 10, repos: 1, build_minutes: 0 } }) }],
      ["banner-free-reached-member", { summary: freeSummary({ can_manage: false }), usage: freeUsage({ used: { runs: 25, reviews: 10, repos: 1, build_minutes: 0 } }), me: MEMBER }],
    ] as [string, Parameters<typeof mockBillingPage>[1]][]
  ).map(
    ([name, init]): State => ({
      name,
      path: "/settings/notifications/",
      init,
      go: async (page) => {
        await expect(banner(page)).toBeVisible();
        await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
      },
      scope: (page) => banner(page),
    }),
  ),
  {
    name: "banner-model-key",
    path: "/settings/notifications/",
    init: { summary: freeSummary(), modelKey: false },
    go: async (page) => expect(page.getByTestId("model-key-banner")).toBeVisible(),
    scope: (page) => page.getByTestId("model-key-banner"),
  },
  {
    name: "notifications-billing-emails",
    path: "/settings/notifications/",
    go: async (page) => expect(page.getByRole("switch", { name: "Billing emails" })).toBeVisible(),
  },
  {
    name: "audit-billing-filter",
    path: "/audit/?action=billing",
    init: {
      me: { ...DANA, flags: { plugins: true }, capabilities: [...DANA.capabilities, "plugins.view", "plugins.audit"] },
      audit: [
        { id: "a1", at: "2026-12-12T14:00:00Z", actor: "billing", actor_kind: "system", action: "billing.free_to_team", result: "ok" },
        { id: "a2", at: "2026-12-11T14:00:00Z", actor: "billing", actor_kind: "system", action: "billing.card_default_changed", result: "ok" },
        { id: "a3", at: "2026-12-10T14:00:00Z", actor: "billing", actor_kind: "system", action: "billing.cancel_scheduled", result: "ok" },
      ],
    },
    go: async (page) => expect(page.getByTestId("audit-event")).toHaveCount(3),
  },
];

test("every state of the Billing page, its dialogs and its banners has a picture", () => {
  const need = [
    "billing-loading",
    "billing-error",
    "billing-free",
    "billing-free-at-limit",
    "billing-team-monthly",
    "billing-team-annual",
    "billing-canceling",
    "billing-past-due",
    "billing-restricted",
    "billing-disputed",
    "billing-member-team",
    "billing-internal",
    "billing-self-hosted",
    "invoice-drawer-paid",
    "invoice-drawer-refunded",
    "invoice-drawer-open",
    "dialog-cancel",
    "dialog-cancel-repos-and-relay",
    "dialog-switch-to-annual",
    "dialog-switch-to-monthly",
    "dialog-stop",
    "dialog-pay",
    "dialog-restore",
    "banner-past-due",
    "banner-restricted-manager",
    "banner-restricted-member",
    "banner-card-expiring",
    "banner-free-near",
    "banner-free-reached",
  ];
  const names = STATES.map((s) => s.name);
  for (const n of need) expect(names, n).toContain(n);
  expect(new Set(names).size).toBe(names.length);
  expect(STATES.length).toBe(51);
});

for (const state of STATES) {
  test(`shot: ${state.name}`, async ({ browser }) => {
    test.setTimeout(240_000);
    fs.mkdirSync(SHOTS_DIR, { recursive: true });
    for (const vp of WIDTHS) {
      const ctx = await browser.newContext({ viewport: vp, reducedMotion: "reduce", hasTouch: vp.width < 500, timezoneId: "America/New_York" });
      const page = await ctx.newPage();
      await page.clock.setFixedTime(new Date("2026-12-12T15:00:00Z"));
      const db = await mockBillingPage(page, structuredClone({ ...(state.init ?? {}) }) as Parameters<typeof mockBillingPage>[1]);
      if ((state.init as { summaryDelayMs?: number } | undefined)?.summaryDelayMs) await page.route("**/api/billing/summary", () => new Promise(() => {}));
      if (state.name === "billing-error") await page.route("**/api/billing/summary", (r) => r.fulfill({ status: 500, body: "{}" }));
      await page.goto(state.path ?? "/settings/billing/");
      await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
      await state.go(page, db);
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        document.querySelectorAll("main, [data-scroll-root]").forEach((el) => el.scrollTo?.(0, 0));
      });
      await page.waitForTimeout(250);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${state.name} scrolls sideways at ${vp.width}px`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(SHOTS_DIR, `${state.name}-${vp.width}.png`), fullPage: !state.transient && !state.scope });
      if (vp.width === 1280 && !state.transient) {
        const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).exclude("nextjs-portal").analyze();
        expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
        await expect(state.scope ? state.scope(page) : page.locator("main")).toMatchAriaSnapshot({ name: `${state.name}.aria.yml` });
      }
      await ctx.close();
    }
  });
}
