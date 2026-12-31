import { expect, test, type Page } from "@playwright/test";
import { ACME, GLOBEX, globexSummary, linkView, mock4c, type Backend4c } from "./billing-4c-mock";
import { ME, fillAddress, freeSummary, stripeCalls, typeCard } from "./billing-mock";

// The hosted side of relay billing (spec 8.3, 16.9; PW-58, PW-61, PW-62,
// PW-65): the link page an install opens, the relay checkout with the
// checkout's own parts and the Stripe.js stand-in, and stopping a paid
// install. Invented data only.

const LINK = "/relay/billing/?l=TEST_TOKEN";
const relayCalls = (db: Backend4c, method: string, re: RegExp) => db.calls.filter((c) => c.method === method && re.test(c.path));

async function openLink(page: Page, init: Parameters<typeof mock4c>[1] = {}) {
  const db = await mock4c(page, init);
  await page.goto(LINK);
  await expect(page.getByRole("heading", { name: "Link a self-hosted install", level: 1 })).toBeVisible();
  return db;
}

const pickTeam = (page: Page, name: string) => page.getByTestId("relay-team").filter({ hasText: name }).getByRole("radio").check();

test("the link page shows the install plainly before anything else", async ({ page }) => {
  await openLink(page);
  const install = page.getByTestId("relay-install");
  await expect(install.getByRole("heading", { name: "acme-prod.coderhelm.com" })).toBeVisible();
  await expect(install).toContainText("d111example.cloudfront.net");
  await expect(install).toContainText("Nov 2, 2026");
  await expect(install).toContainText("v1.9.0");
  await expect(install.getByTestId("relay-install-orgs")).toContainText("acme-inc");
  // Teams: each says whether you can manage its billing and whether it shares an organization.
  await expect(page.getByTestId("relay-team")).toHaveCount(3);
  await expect(page.getByTestId("relay-team").filter({ hasText: "Hooli" }).getByRole("radio")).toBeDisabled();
  await expect(page.getByTestId("relay-team").filter({ hasText: "Acme" })).toContainText("Uses a GitHub organization linked to this install.");
  // The team you're on and can pay with is chosen first.
  await expect(page.getByTestId("relay-team").filter({ hasText: "Acme" }).getByRole("radio")).toBeChecked();
});

test("PW-61: a Team team links the install at no charge", async ({ page }) => {
  const db = await openLink(page);
  await expect(page.getByTestId("relay-link-what")).toContainText("Included with your Team plan.");
  await page.getByLabel("Code from the install").fill("482 913");
  await page.getByTestId("relay-link-submit").click();
  await expect(page.getByTestId("relay-included")).toContainText("acme-prod.coderhelm.com is included with Acme's Team plan.");
  expect(relayCalls(db, "POST", /\/api\/relay\/link\//)[0].body).toEqual({ team_id: ACME, code: "482913" });
  expect(await stripeCalls(page)).toEqual([]);
});

test("PW-62: a Free team switches the session, links, and pays $19 with a card", async ({ page }) => {
  const db = await openLink(page, { summary: globexSummary() });
  await pickTeam(page, "Globex");
  await expect(page.getByTestId("relay-link-what")).toContainText("$19 a month, or $190 a year");
  await page.getByLabel("The install's address").fill("acme-prod.coderhelm.com");
  await page.getByLabel("Code from the install").fill("482913");
  await page.getByTestId("relay-link-submit").click();
  // The gateway asked for the team first: the page switched and asked again.
  await expect(page).toHaveURL(/\/relay\/billing\/?\?install=ins_TEST_PROD/);
  expect(relayCalls(db, "POST", /\/api\/teams\/switch/)[0].body).toEqual({ team_id: GLOBEX });
  expect(relayCalls(db, "POST", /\/api\/relay\/link\//).map((c) => c.body)).toEqual([
    { team_id: GLOBEX, code: "482913", confirm_address: "acme-prod.coderhelm.com" },
    { team_id: GLOBEX, code: "482913", confirm_address: "acme-prod.coderhelm.com" },
  ]);

  await expect(page.getByRole("heading", { name: "Pay for the relay", level: 1 })).toBeVisible();
  // Another tab comes over to the same team: the checkout stays where it is.
  await page.evaluate(async (team) => {
    const other = new BroadcastChannel("coderhelm-team");
    other.postMessage({ team_id: team });
    window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    await new Promise((r) => setTimeout(r, 300));
    other.close();
  }, GLOBEX);
  await expect(page.getByTestId("opening-team")).toHaveCount(0);
  await expect(page.getByTestId("relay-summary")).toContainText("acme-prod.coderhelm.com, monthly");
  await expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
  await fillAddress(page);
  await typeCard(page);
  await page.getByTestId("relay-pay").locator("visible=true").click();
  await expect(page.getByTestId("relay-success")).toContainText("The relay is on");
  await expect(page.getByTestId("relay-success")).toContainText("Visa ending 4242");
  const sub = relayCalls(db, "POST", /\/api\/relay\/subscribe$/)[0];
  expect(sub.body).toMatchObject({ install_id: "ins_TEST_PROD", interval: "month", expected_total: 1900, billing_name: "Globex", billing_email: "billing@example.com" });
  expect(sub.key).toMatch(/^[0-9a-f-]{36}$/);
  expect(relayCalls(db, "POST", /\/api\/relay\/subscribe\/confirm$/)[0].body).toEqual({ install_id: "ins_TEST_PROD" });
  expect((await stripeCalls(page)).some((c) => c.fn === "confirmPayment")).toBe(true);
});

test("PW-62: annual, and a total that changed with the address is shown before it is paid", async ({ page }) => {
  const db = await mock4c(page, {
    summary: globexSummary(),
    sessionTeam: GLOBEX,
    relaySubscribe: [{ status: 409, body: { code: "total_changed", message: "x", total: 20686 } }],
  });
  await page.goto("/relay/billing/?install=ins_TEST_PROD");
  await expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
  await page.getByTestId("interval-year").click();
  await expect(page.getByTestId("interval-year")).toHaveText("Annual $190/yr");
  await fillAddress(page);
  await typeCard(page);
  const pay = page.getByTestId("relay-pay").locator("visible=true");
  await expect(pay).toHaveText("Start the relay");
  await pay.click();
  await expect(page.getByTestId("payment-alert").locator("visible=true")).toContainText("The total changed to $206.86 because of your address.");
  await expect(pay).toHaveText("Pay $206.86 and start the relay");
  await expect(page.getByTestId("relay-summary-total").locator("visible=true")).toContainText("$206.86");
  await pay.click();
  await expect(page.getByTestId("relay-success")).toBeVisible();
  const subs = relayCalls(db, "POST", /\/api\/relay\/subscribe$/);
  expect(subs.map((c) => (c.body as { expected_total: number }).expected_total)).toEqual([19000, 20686]);
  expect(subs[0].key).not.toBe(subs[1].key);
});

test("PW-62: a declined card says so in our words and the form keeps what was typed", async ({ page }) => {
  await mock4c(page, { summary: globexSummary(), sessionTeam: GLOBEX, stub: { confirm: [{ error: { type: "card_error", code: "card_declined", decline_code: "insufficient_funds" } }] } });
  await page.goto("/relay/billing/?install=ins_TEST_PROD");
  await expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
  await fillAddress(page);
  await typeCard(page);
  await page.getByTestId("relay-pay").locator("visible=true").click();
  const alert = page.getByTestId("payment-alert").locator("visible=true");
  await expect(alert).toHaveAttribute("data-key", "insufficient_funds");
  await expect(page.getByLabel("City")).toHaveValue("New York");
});

test("PW-58: a team where the person is only a member is refused", async ({ page }) => {
  const db = await openLink(page, { linkAnswers: [{ status: 403, body: { code: "billing_forbidden", error: "x" } }] });
  await page.getByLabel("Code from the install").fill("482913");
  await page.getByTestId("relay-link-submit").click();
  await expect(page.getByTestId("relay-link-problem")).toContainText("Only people who can manage billing can do this. Ask an owner or admin. You can't link it to Acme.");
  expect(db.sessionTeam).toBe(ACME);
});

test("PW-58: no GitHub organization in common needs the install's address typed", async ({ page }) => {
  const db = await openLink(page, { linkAnswers: [{ status: 422, body: { code: "confirm_address", error: "x" } }] });
  await pickTeam(page, "Globex");
  await expect(page.getByTestId("relay-no-shared-org")).toContainText("This install isn't connected to any GitHub organization your team uses");
  await page.getByLabel("Code from the install").fill("482913");
  await page.getByTestId("relay-link-submit").click();
  await expect(page.getByText("Type the install's address to continue.")).toBeVisible();
  expect(relayCalls(db, "POST", /\/api\/relay\/link\//)).toHaveLength(0);
  await page.getByLabel("The install's address").fill("someone-else.coderhelm.com");
  await page.getByTestId("relay-link-submit").click();
  await expect(page.getByText("That isn't this install's address.")).toBeVisible();
});

test("PW-58: five wrong codes use up the link", async ({ page }) => {
  const wrong = (left: number) => ({ status: 422, body: { code: "wrong_code", error: "x", tries_left: left } });
  const db = await openLink(page, { linkAnswers: [wrong(4), wrong(3), wrong(2), wrong(1), wrong(0)] });
  const code = page.getByLabel("Code from the install");
  for (const left of [4, 3, 2, 1]) {
    await code.fill("111111");
    await page.getByTestId("relay-link-submit").click();
    await expect(page.getByText(`That code doesn't match the one the install shows. ${left} ${left === 1 ? "try" : "tries"} left.`)).toBeVisible();
  }
  await code.fill("111111");
  await page.getByTestId("relay-link-submit").click();
  await expect(page.getByTestId("relay-link-gone")).toContainText("Start again from the install");
  expect(relayCalls(db, "POST", /\/api\/relay\/link\//)).toHaveLength(5);
});

test("a link that ran out, or an install another team pays for", async ({ page }) => {
  await mock4c(page, { link: null });
  await page.goto(LINK);
  await expect(page.getByTestId("relay-link-gone")).toBeVisible();

  const p2 = await page.context().newPage();
  await mock4c(p2, { linkAnswers: [{ status: 409, body: { code: "paid_by_another_team", error: "x" } }] });
  await p2.goto(LINK);
  await p2.getByLabel("Code from the install").fill("482913");
  await p2.getByTestId("relay-link-submit").click();
  await expect(p2.getByTestId("relay-link-problem")).toContainText("Another team already pays for this install.");
});

test("PW-65: stopping a paid install says until when it keeps working", async ({ page }) => {
  const db = await mock4c(page, {
    summary: globexSummary({
      current_period_end: "2027-01-12T15:00:00Z",
      relay_installs: [{ install_id: "ins_TEST_PROD", address: "acme-prod.coderhelm.com", state: "paid", since: "2026-12-12T15:00:00Z" }],
    }),
    sessionTeam: GLOBEX,
  });
  await page.goto("/relay/billing/?install=ins_TEST_PROD");
  const card = page.getByTestId("relay-manage-card");
  await expect(card).toContainText("$19 a month plus tax, billed to Globex. Renews Jan 12, 2027.");
  await page.getByTestId("relay-stop").click();
  const dialog = page.getByTestId("relay-stop-dialog");
  await expect(dialog).toContainText("until the end of the period already paid (Jan 12, 2027), then for 30 more days");
  await page.getByTestId("relay-stop-confirm").click();
  await expect(page.getByTestId("relay-stopped-result")).toContainText("keeps the relay until Jan 12, 2027, then 30 more days until Feb 11, 2027");
  const del = db.calls.find((c) => c.method === "DELETE" && c.path === "/api/relay/installs/ins_TEST_PROD");
  expect(del?.key).toMatch(/^[0-9a-f-]{36}$/);
});

test("a team already on Team has nothing to pay; someone without billing rights is told who has them", async ({ page }) => {
  await mock4c(page, { summary: freeSummary({ plan: "team", state: "active" }) });
  await page.goto("/relay/billing/?install=ins_TEST_PROD");
  await expect(page.getByTestId("relay-included-plan")).toContainText("included with Acme's plan");

  const p2 = await page.context().newPage();
  await mock4c(p2, { summary: freeSummary({ can_manage: false, managers: [{ name: "Dana Lee" }, { name: "Sam Ortiz" }] }) });
  await p2.goto("/relay/billing/?install=ins_TEST_PROD");
  await expect(p2.getByTestId("relay-no-permission")).toContainText("managed by Dana Lee and Sam Ortiz");
});

test("while billing isn't live, the relay pages are for platform admins only", async ({ page }) => {
  await mock4c(page, { me: { ...ME }, enforced: false });
  await page.goto(LINK);
  await expect(page.getByText("Page not found")).toBeVisible();
  expect(await stripeCalls(page)).toEqual([]);

  // Someone else in the same browser: its tabs share one session, so the first is closed.
  const p2 = await page.context().newPage();
  await page.close();
  await mock4c(p2, { enforced: false });
  await p2.goto(LINK);
  await expect(p2.getByTestId("relay-install")).toBeVisible();
  void linkView;
});

// ── The relay preview: the exact total before anyone pays ───────────────────

/** A gateway with the relay preview: NY sales tax on the relay's price. */
const withTax = (body: Record<string, unknown> | null) => {
  const year = body?.interval === "year";
  const sub = year ? 19000 : 1900;
  const tax = Math.round(sub * 0.08875);
  return {
    status: 200,
    body: {
      included: false,
      subtotal: sub,
      tax,
      total: sub + tax,
      tax_note: "sales_tax",
      lines: [{ description: "Relay", amount: sub }],
      today: sub + tax,
      then: { amount: sub, every: year ? "year" : "month" },
    },
  };
};

test("the relay checkout shows tax and the exact total on Pay before anything is charged", async ({ page }) => {
  const db = await mock4c(page, { summary: globexSummary(), sessionTeam: GLOBEX, relayPreview: withTax });
  await page.goto("/relay/billing/?install=ins_TEST_PROD");
  await expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
  await fillAddress(page);
  const summary = page.getByTestId("relay-summary");
  await expect(summary.getByTestId("relay-summary-tax")).toContainText("$1.69");
  await expect(summary.getByTestId("relay-summary-total")).toContainText("$20.69");
  await typeCard(page);
  const pay = page.getByTestId("relay-pay").locator("visible=true");
  await expect(pay).toHaveText("Pay $20.69 and start the relay");
  await expect(page.getByTestId("relay-charge-line")).toContainText("You'll be charged $20.69 today");
  // The preview is a read: no idempotency key, and the address it priced.
  const asked = relayCalls(db, "POST", /\/api\/relay\/preview$/);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked.at(-1)?.key).toBeNull();
  expect(asked.at(-1)?.body).toMatchObject({ install_id: "ins_TEST_PROD", interval: "month", address: { postal_code: "10001" } });
  expect(relayCalls(db, "POST", /\/api\/relay\/subscribe$/)).toHaveLength(0);
  // Annual: priced again before paying.
  await page.getByTestId("interval-year").click();
  await expect(summary.getByTestId("relay-summary-total")).toContainText("$206.86");
  await expect(pay).toHaveText("Pay $206.86 and start the relay");
  await pay.click();
  await expect(page.getByTestId("relay-success")).toContainText("We charged $206.86");
  // The charge checks the same total the person saw.
  const sub = relayCalls(db, "POST", /\/api\/relay\/subscribe$/);
  expect(sub).toHaveLength(1);
  expect(sub[0].body).toMatchObject({ interval: "year", expected_total: 20686 });
});

test("the relay preview says when the team's plan already includes the relay", async ({ page }) => {
  const db = await mock4c(page, {
    summary: globexSummary(),
    sessionTeam: GLOBEX,
    relayPreview: () => ({
      status: 200,
      body: { included: true, subtotal: 0, tax: 0, total: 0, lines: [], today: 0, then: { amount: 0, every: "month" } },
    }),
  });
  await page.goto("/relay/billing/?install=ins_TEST_PROD");
  await fillAddress(page);
  await expect(page.getByTestId("relay-included-plan")).toContainText("Included with your Team plan");
  expect(relayCalls(db, "POST", /\/api\/relay\/subscribe$/)).toHaveLength(0);
});

test("an older gateway with no preview still shows the right total before it is paid", async ({ page }) => {
  // No relay preview (404): the charge's own 409 total_changed check, as before.
  const db = await mock4c(page, {
    summary: globexSummary(),
    sessionTeam: GLOBEX,
    relaySubscribe: [{ status: 409, body: { code: "total_changed", message: "x", total: 2069 } }],
  });
  await page.goto("/relay/billing/?install=ins_TEST_PROD");
  await expect(page.getByTestId("card-field")).toHaveAttribute("data-ready", "true");
  await fillAddress(page);
  await typeCard(page);
  const pay = page.getByTestId("relay-pay").locator("visible=true");
  await expect(pay).toHaveText("Start the relay");
  await expect(page.getByTestId("relay-summary").getByTestId("relay-summary-total")).toContainText("$19.00 plus tax");
  await pay.click();
  await expect(pay).toHaveText("Pay $20.69 and start the relay");
  await pay.click();
  await expect(page.getByTestId("relay-success")).toBeVisible();
  expect(relayCalls(db, "POST", /\/api\/relay\/preview$/).length).toBeGreaterThan(0);
});
