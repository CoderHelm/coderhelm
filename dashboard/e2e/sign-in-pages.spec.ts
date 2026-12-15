import { expect, test, type Page } from "@playwright/test";
import { MIXED, OWNER, READY, mockSignIn, noSidewaysScroll } from "./sign-in-pages-mock";

// Settings, Sign-in rules as four pages: the overview (the rules and each
// way in at a glance), Members (how each person signs in), and one page per
// provider. Every link from the overview lands on the part that does the
// step, the member lists never show an empty row, and requiring single
// sign-on says what happens if the provider is down where it's decided.

const OKTA_OFF = { provider: "okta" as const, name: "Okta", set_up: false, enabled: false, domains_verified: false, session_from_provider: false, is_owner: true };
const MS_OFF = { provider: "microsoft" as const, name: "Microsoft Entra", set_up: false, enabled: false, domains_verified: false, session_from_provider: false, is_owner: true };

/** Every member line has words in it, and none is cut off at the right edge. */
async function noEmptyRows(page: Page, testId: string) {
  const names = await page.getByTestId(testId).getByTestId("member-name").allInnerTexts();
  expect(names.length).toBeGreaterThan(0);
  for (const n of names) expect(n.trim().length).toBeGreaterThan(2);
}

async function notClipped(page: Page, testId: string) {
  const box = await page.getByTestId(testId).evaluate((el) => ({ right: el.getBoundingClientRect().right, over: el.scrollWidth - el.clientWidth, w: window.innerWidth }));
  expect(box.over).toBeLessThanOrEqual(1);
  expect(box.right).toBeLessThanOrEqual(box.w);
}

test.describe("pages", () => {
  test("the overview links to Members and each provider, and the tabs move between them", async ({ page }) => {
    await mockSignIn(page);
    await page.goto("/settings/sign-in");
    const tabs = page.getByRole("navigation", { name: "Sign-in rules pages" });
    await expect(tabs.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("provider-state-okta")).toHaveText("Not set up");
    await expect(page.getByTestId("provider-state-microsoft")).toHaveText("On");
    await expect(page.getByTestId("provider-microsoft")).toContainText("1 of 8 linked");

    await tabs.getByRole("link", { name: "Members" }).click();
    await expect(page).toHaveURL(/\/settings\/sign-in\/members\/?$/);
    await expect(page.getByRole("heading", { name: "Members", level: 1 })).toBeVisible();
    await expect(tabs.getByRole("link", { name: "Members" })).toHaveAttribute("aria-current", "page");

    await tabs.getByRole("link", { name: "Okta" }).click();
    await expect(page).toHaveURL(/\/settings\/sign-in\/okta\/?$/);
    await expect(page.getByTestId("okta-settings")).toBeVisible();

    await tabs.getByRole("link", { name: "Microsoft Entra" }).click();
    await expect(page).toHaveURL(/\/settings\/sign-in\/microsoft\/?$/);
    await expect(page.getByTestId("microsoft-tenant")).toBeVisible();

    await tabs.getByRole("link", { name: "Overview" }).click();
    await page.getByTestId("provider-open-okta").click();
    await expect(page).toHaveURL(/\/settings\/sign-in\/okta\/?#setup$/);
    await expect(page.getByLabel("Okta domain or issuer")).toBeFocused();
  });

  test("an old #okta or #microsoft link still lands on that provider's setup", async ({ page }) => {
    await mockSignIn(page);
    await page.goto("/settings/sign-in#okta");
    await expect(page).toHaveURL(/\/settings\/sign-in\/okta\/?#setup$/);
    await expect(page.getByLabel("Okta domain or issuer")).toBeFocused();
    await page.goto("/settings/sign-in#microsoft");
    await expect(page).toHaveURL(/\/settings\/sign-in\/microsoft\/?#setup$/);
  });
});

// A short window, so the setup is well below the fold and has to be scrolled to.
for (const mode of ["hosted", "selfhosted"] as const) {
  test.describe(`setup links, ${mode}`, () => {
    test.use({ viewport: { width: 390, height: 600 } });
    const selfHosted = mode === "selfhosted";

    test("Set up Okta lands on the Okta form, in view, with its first field focused", async ({ page }) => {
      await mockSignIn(page, { selfHosted, options: [OKTA_OFF, { provider: "microsoft", name: "Microsoft Entra", ...READY }] });
      await page.goto("/settings/sign-in");
      await page.getByTestId("sso-choose-okta").click();
      await page.getByTestId("go-setup-okta").click();
      await expect(page).toHaveURL(/\/settings\/sign-in\/okta\/?#setup$/);
      await expect(page.locator("#setup")).toBeInViewport();
      await expect(page.getByLabel("Okta domain or issuer")).toBeFocused();
      await noSidewaysScroll(page);
    });

    test("Set up Microsoft Entra lands on what it needs, in view", async ({ page }) => {
      // Self-hosted here has no Microsoft app: the page says what it needs instead of nothing.
      await mockSignIn(page, { selfHosted, microsoftAvailable: !selfHosted, microsoftSetUp: false, options: [OKTA_OFF, MS_OFF] });
      await page.goto("/settings/sign-in");
      await page.getByTestId("sso-choose-microsoft").click();
      const go = page.getByTestId("go-setup-microsoft");
      await expect(go).toHaveText(selfHosted ? "Add the app" : "Set up Microsoft Entra");
      await go.click();
      await expect(page).toHaveURL(selfHosted ? /\/settings\/sign-in\/microsoft\/?#app-setup$/ : /\/settings\/sign-in\/microsoft\/?#setup$/);
      await expect(page.locator(selfHosted ? "#app-setup" : "#setup")).toBeInViewport();
      if (selfHosted) {
        // Without an app, the first step is the app's own form.
        await expect(page.getByTestId("microsoft-unavailable")).toContainText("Add your Microsoft Entra app first");
        await expect(page.getByLabel("Directory (tenant) ID")).toBeFocused();
      } else {
        await expect(page.getByLabel("Tenant ID")).toBeFocused();
      }
      await noSidewaysScroll(page);
    });

    test("a provider that is set up but off links to its switch", async ({ page }) => {
      await mockSignIn(page, { selfHosted, options: [OKTA_OFF, { ...MS_OFF, set_up: true, domains_verified: true }] });
      await page.goto("/settings/sign-in");
      await page.getByTestId("sso-choose-microsoft").click();
      await expect(page.getByTestId("go-setup-microsoft")).toHaveText("Turn on Microsoft Entra sign-in");
      await page.getByTestId("go-setup-microsoft").click();
      await expect(page).toHaveURL(/#turn-on$/);
      await expect(page.locator("#turn-on")).toBeInViewport();
      await expect(page.getByTestId("microsoft-tenant-enabled")).toBeFocused();
    });

    test("the link lands even when the page scrolls inside its own container", async ({ page }) => {
      await mockSignIn(page, { selfHosted, options: [OKTA_OFF, { provider: "microsoft", name: "Microsoft Entra", ...READY }] });
      // Make <main> the thing that scrolls, as an embedding shell might.
      await page.addInitScript(() => {
        const style = () => {
          const s = document.createElement("style");
          s.textContent = "html,body{height:100%;overflow:hidden} main{height:100vh;overflow-y:auto}";
          document.head.appendChild(s);
        };
        if (document.head) style();
        else document.addEventListener("DOMContentLoaded", style);
      });
      await page.goto("/settings/sign-in");
      await page.getByTestId("sso-choose-okta").click();
      await page.getByTestId("go-setup-okta").click();
      await expect(page).toHaveURL(/\/settings\/sign-in\/okta\/?#setup$/);
      await expect(page.locator("#setup")).toBeInViewport();
      await expect(page.getByLabel("Okta domain or issuer")).toBeFocused();
    });
  });
}

test.describe("who isn't linked", () => {
  for (const width of [390, 768, 1440, 1920]) {
    test(`at ${width}px: one line on the overview, every member a row with words in Members`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await mockSignIn(page);
      await page.goto("/settings/sign-in");
      // No list of people on the overview: one line and the way to them.
      await expect(page.getByTestId("member-line")).toHaveCount(0);
      const line = page.getByTestId("sso-impact-microsoft");
      await expect(line).toContainText("7 people haven't linked Microsoft Entra yet.");
      await notClipped(page, "sso-impact-microsoft");
      await notClipped(page, "sso-recovery-microsoft");
      await noSidewaysScroll(page);

      await line.getByTestId("unlinked-see-all").click();
      await expect(page).toHaveURL(/\/settings\/sign-in\/members\/?\?provider=microsoft$/);
      await expect(page.getByTestId("sign-in-member")).toHaveCount(7);
      await noEmptyRows(page, "sign-in-member");
      await noSidewaysScroll(page);
    });
  }
});

test.describe("one state for each provider", () => {
  test("ready: the provider row says On, and the checks fold to one line", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockSignIn(page);
    await page.goto("/settings/sign-in");
    await expect(page.getByTestId("provider-state-microsoft")).toHaveText("On");
    await expect(page.getByTestId("sso-choose-microsoft")).toContainText("Ready");
    await expect(page.getByTestId("sso-checks-summary-microsoft")).toHaveText("Ready: 4 of 4 checks");
    await expect(page.getByTestId("need-on-microsoft")).toBeHidden();
    await expect(page.getByTestId("need-on-microsoft")).toHaveAttribute("data-ok", "yes");
    await expect(page.getByTestId("require-sso-microsoft")).toBeEnabled();
    // The overview is a summary: the Require button is on the first screen.
    const box = await page.getByTestId("require-sso-microsoft").boundingBox();
    expect((box?.y ?? 9999) + (box?.height ?? 0)).toBeLessThanOrEqual(1000);
  });

  test("no Microsoft app on the install: the row and the Require card both say it isn't there", async ({ page }) => {
    await mockSignIn(page, { selfHosted: true, microsoftAvailable: false });
    await page.goto("/settings/sign-in");
    await expect(page.getByTestId("provider-state-microsoft")).toHaveText("Not available on this install yet");
    await expect(page.getByTestId("provider-microsoft")).not.toContainText("linked");
    await expect(page.getByTestId("provider-open-microsoft")).toHaveText("See what it needs");
    await page.getByTestId("sso-choose-microsoft").click();
    await expect(page.getByTestId("sso-choose-microsoft")).not.toContainText("Ready");
    await expect(page.getByTestId("need-on-microsoft")).toHaveAttribute("data-ok", "no");
    await expect(page.getByTestId("go-setup-microsoft")).toHaveText("Add the app");
    await expect(page.getByTestId("require-sso-microsoft")).toBeDisabled();
  });

  test("the row and the card agree even if the server calls a provider ready that the install can't offer", async ({ page }) => {
    // Microsoft's app removed after a tenant was set up: the server still reports the old setup.
    await mockSignIn(page, { microsoftAvailable: true });
    await page.route((url) => url.pathname === "/api/sign-in/microsoft", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ available: false, redirect_uri: "http://localhost:3111/auth/microsoft/callback", setup: null, self_hosted: false, domains: [] }) }),
    );
    await page.goto("/settings/sign-in");
    await expect(page.getByTestId("provider-state-microsoft")).toHaveText("Not available on this install yet");
    await page.getByTestId("sso-choose-microsoft").click();
    await expect(page.getByTestId("need-on-microsoft")).toHaveAttribute("data-ok", "no");
    await expect(page.getByTestId("require-sso-microsoft")).toBeDisabled();
  });
});

test.describe("Members", () => {
  test("filters and search narrow the list; a member with no name or email still has a row with words", async ({ page }) => {
    await mockSignIn(page);
    await page.goto("/settings/sign-in/members");
    const rows = page.getByTestId("sign-in-member");
    await expect(rows).toHaveCount(MIXED.length);
    await noEmptyRows(page, "sign-in-member");
    await expect(rows.filter({ hasText: "A member without an email" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "@octo-example" })).toContainText("Signs in with GitHub");
    await expect(rows.filter({ hasText: OWNER.name })).toContainText("(you)");

    await page.getByRole("group", { name: "Show members" }).getByRole("button", { name: /No two-factor/ }).click();
    await expect(rows).toHaveCount(MIXED.filter((p) => !p.two_factor).length);
    await page.getByRole("group", { name: "Show members" }).getByRole("button", { name: /Not linked to Microsoft Entra/ }).click();
    await expect(rows).toHaveCount(7);
    await page.getByRole("group", { name: "Show members" }).getByRole("button", { name: /Everyone/ }).click();
    await page.getByRole("searchbox", { name: "Search by name or email" }).fill("kai");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Kai Acme");
  });

  test("a member's second factor is reset from their row, with the reason", async ({ page }) => {
    const state = await mockSignIn(page);
    await page.goto("/settings/sign-in/members");
    await page.getByRole("button", { name: "Actions for Ann Lee" }).click();
    await page.getByRole("menuitem", { name: "Reset two-factor sign-in…" }).click();
    const dialog = page.getByTestId("reset-2fa-dialog");
    await expect(dialog).toContainText("Reset two-factor sign-in for Ann Lee?");
    await dialog.getByLabel("How did you check it's them?").fill("Video call, saw their badge");
    await dialog.getByRole("button", { name: "Reset" }).click();
    await expect.poll(() => state.resets).toEqual(["/api/users/ann/2fa/reset"]);
    // Nobody resets their own.
    await expect(page.getByRole("button", { name: `Actions for ${OWNER.name}` })).toHaveCount(0);
  });

  test("while it's required, a member without a name or email gets a one-time link that names them", async ({ page }) => {
    const state = await mockSignIn(page, { required: "microsoft" });
    await page.goto("/settings/sign-in");
    await expect(page.getByTestId("require-sso-state")).toContainText("Required: Microsoft Entra");
    await expect(page.getByTestId("sso-recovery")).toContainText("If Microsoft Entra is down, nobody can sign in until it's back.");
    await page.getByTestId("unlinked-see-all").click();
    await expect(page.getByTestId("claim-intro")).toContainText("never links anyone by email");
    const bare = page.getByTestId("sign-in-member").filter({ hasText: "A member without an email" });
    await bare.getByTestId("make-claim").click();
    await expect.poll(() => state.issued).toEqual(["bare"]);
    await expect(page.getByTestId("claim-link-dialog")).toContainText("One-time link for A member without an email");
    await page.getByRole("button", { name: "Done" }).click();
    await bare.getByTestId("revoke-claim").click();
    await expect.poll(() => state.revoked).toEqual(["bare"]);
    // The owner is never locked out, so has no link to make.
    await expect(page.getByTestId("sign-in-member").filter({ hasText: OWNER.name }).getByTestId("make-claim")).toHaveCount(0);
  });
});

test.describe("requiring it", () => {
  test("the down-provider line sits beside the button; the confirm names everyone and sends only on yes", async ({ page }) => {
    const state = await mockSignIn(page);
    await page.goto("/settings/sign-in");
    // No catch-all "other details" toggle.
    await expect(page.getByText(/and other details/)).toHaveCount(0);
    await expect(page.getByTestId("sso-recovery-microsoft")).toContainText("If Microsoft Entra is down, nobody can sign in until it's back.");
    await expect(page.getByTestId("sso-recovery-microsoft").getByRole("link", { name: /Learn more/ })).toHaveAttribute("href", /docs\.coderhelm\.com\/concepts\/sign-in/);
    await expect(page.getByTestId("api-keys-summary")).toContainText("works only while its maker is linked");

    await page.getByTestId("require-sso-microsoft").click();
    const dialog = page.getByTestId("require-sso-confirm");
    await expect(dialog.getByTestId("consequence-recovery")).toContainText("If Microsoft Entra is down");
    await expect(dialog.getByTestId("consequence-unlinked")).toContainText(
      "Ann Lee, dev@example.org, Sam Example, @octo-example, A member without an email and 2 others haven't linked Microsoft Entra",
    );
    await expect(dialog).not.toContainText(", ,");
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect(state.puts).toEqual([]);

    await page.getByTestId("require-sso-microsoft").click();
    await page.getByTestId("require-sso-confirm-yes").click();
    await expect.poll(() => state.puts.at(-1)).toEqual({ require_sso: "microsoft", acknowledge_unlinked: true });
    await expect(page.getByTestId("require-sso-state")).toContainText("Required: Microsoft Entra");
  });
});
