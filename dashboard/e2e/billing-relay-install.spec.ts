import { expect, test, type Page } from "@playwright/test";
import { mock4c } from "./billing-4c-mock";
import type { InstallRelayBilling } from "../src/lib/relay-billing";

// The install's side of relay billing (spec 8.5, 16.9; PW-60, PW-63, PW-64,
// PW-66): Settings, System, Hybrid, "Billing for CoderHelm's hosted parts".
// What CoderHelm last said, never more: nothing at all while it keeps no
// billing record for the install. Invented data only.

const OWNER = { user_id: "u_1", team_id: "t_1", github_login: null, email: "owner@example.org", name: "Dana Lee", avatar_url: "", role: "owner", capabilities: ["view", "own_account"], platform_admin: true };
const base: InstallRelayBilling = { hybrid: true, billed: true, manage_url: "https://app.example.com/relay/billing?install=ins_TEST_PROD", checked_at: "2026-12-12T14:58:00Z" };

async function open(page: Page, install: InstallRelayBilling | null) {
  await page.clock.setFixedTime(new Date("2026-12-12T15:00:00Z"));
  const db = await mock4c(page, { selfHosted: true, me: OWNER, install });
  await page.goto("/settings/system");
  await expect(page.getByTestId("hybrid-section")).toBeVisible();
  return db;
}

test("PW-60: an install in its free month sees the date and sets up billing with a code", async ({ page }) => {
  const db = await open(page, { ...base, billing_state: "free_month", free_until: "2027-01-10T15:00:00Z" });
  const card = page.getByTestId("relay-billing");
  await expect(card).toContainText("Free until Jan 10, 2027. After that, $19 a month for this install, or included if your hosted team is on Team.");
  const popup = page.waitForEvent("popup");
  await card.getByTestId("relay-set-up").click();
  await popup;
  const code = page.getByTestId("relay-link-code");
  await expect(code).toContainText("Confirmation code 482 913");
  await expect(code).toContainText("The code expires in 59 minutes.");
  await expect(code.getByTestId("relay-open-again")).toHaveAttribute("href", "https://app.example.com/relay/billing?l=TEST_TOKEN");
  expect(db.calls.filter((c) => c.method === "POST" && c.path === "/api/system/hybrid/billing/link")).toHaveLength(1);
});

test("PW-60: too many links, said plainly", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-12T15:00:00Z"));
  await mock4c(page, { selfHosted: true, me: OWNER, install: { ...base, billing_state: "free_month", free_until: "2027-01-10T15:00:00Z" }, linkStart: { status: 429, body: { code: "rate_limited", error: "x" } } });
  await page.goto("/settings/system");
  await page.getByTestId("relay-set-up").click();
  await expect(page.getByTestId("relay-link-problem")).toContainText("Too many links for this install. Try again in an hour.");
});

test("PW-61 / PW-62: linked, the card says who pays and links to manage it there", async ({ page }) => {
  await open(page, { ...base, billing_state: "included", billing_team_name: "Acme" });
  const card = page.getByTestId("relay-billing");
  await expect(card).toContainText("Paid by Acme on app.example.com. Included with Team.");
  await expect(card.getByTestId("relay-manage")).toHaveAttribute("href", base.manage_url!);
  await expect(card.getByTestId("relay-set-up")).toHaveCount(0);
});

test("PW-63: a stopped relay lists what stopped and each part's own alternative", async ({ page }) => {
  await open(page, { ...base, billing_state: "stopped", address_until: "2027-02-09T15:00:00Z" });
  await expect(page.getByTestId("relay-stopped")).toContainText("CoderHelm's relay is paused for this install: billing isn't set up");
  await expect(page.getByTestId("relay-stopped")).toContainText("Your CoderHelm address stops on Feb 9, 2027.");
  const alt = page.getByTestId("relay-alternatives");
  await expect(alt.getByRole("link", { name: "Use my own GitHub App" })).toHaveAttribute("href", /\/settings\/system\/?#hybrid-github/);
  await expect(alt.getByRole("link", { name: "Send through my Amazon SES" })).toHaveAttribute("href", /\/settings\/emails/);
  await expect(alt.getByRole("link", { name: "Use my own domain" })).toHaveAttribute("href", /\/settings\/system\/?#domain/);
  await expect(page.getByTestId("relay-set-up")).toBeVisible();
});

test("PW-64: the billing team's payment problem, then restored on the next check", async ({ page }) => {
  const db = await open(page, { ...base, billing_state: "past_due", billing_team_name: "Acme" });
  await expect(page.getByTestId("relay-billing")).toContainText("Acme's payment didn't go through");
  await expect(page.getByTestId("relay-billing")).toContainText("Everything keeps working while they sort it out.");
  db.install = { ...base, billing_state: "paid", billing_team_name: "Acme" };
  await page.getByTestId("relay-checked").getByRole("button", { name: "Check again" }).click();
  await expect(page.getByTestId("relay-billing")).toContainText("Paid by Acme on app.example.com. $19 a month.");
  expect(db.calls.some((c) => c.path === "/api/system/hybrid/billing?refresh=1")).toBe(true);
});

test("PW-66: a grandfathered install sees only the thank-you line", async ({ page }) => {
  await open(page, { ...base, billing_state: "grandfathered" });
  const card = page.getByTestId("relay-billing");
  await expect(card).toContainText("Free: this install used the relay before billing started. Thank you.");
  await expect(card.getByRole("button")).toHaveText(["Check again"]);
  await expect(page.getByTestId("relay-stopped")).toHaveCount(0);
});

test("while billing isn't live (no record for the install), nothing about paying shows", async ({ page }) => {
  await open(page, null);
  await expect(page.getByTestId("self-hosted-free")).toHaveText("Self-hosted: free. No plan, no limits.");
  await expect(page.getByTestId("relay-billing")).toHaveCount(0);
  await expect(page.getByText(/\$19/)).toHaveCount(0);
});

test("CoderHelm didn't answer: the last answer, said to be old", async ({ page }) => {
  await open(page, { ...base, billing_state: "included", billing_team_name: "Acme", stale: true });
  await expect(page.getByTestId("relay-checked")).toContainText("CoderHelm didn't answer just now. This is what it said");
});
