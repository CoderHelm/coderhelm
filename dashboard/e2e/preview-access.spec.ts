import { expect, test, type Page, type Route } from "@playwright/test";

// A repository's preview access (its address template and the secret a
// protected preview takes), from Settings > Repositories.
// Every API call is answered here; nothing reaches a real backend.

interface Backend {
  role: string;
  saved: Record<string, unknown> | null;
  calls: { method: string; path: string; body: Record<string, unknown> | null }[];
}

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = { role: "admin", saved: null, calls: [], ...init };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route(
    (url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname),
    async (route) => {
      const req = route.request();
      const p = new URL(req.url()).pathname;
      const method = req.method();
      const body = req.postData() ? (JSON.parse(req.postData() as string) as Record<string, unknown>) : null;
      db.calls.push({ method, path: p, body });
      if (p === "/api/me")
        return json(route, { user_id: "u_1", team_id: "t_1", github_login: null, email: "person@example.com", avatar_url: "", role: db.role, auth_provider: "email", mfa_enabled: false });
      if (p === "/api/banners") return json(route, { banners: [] });
      if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
      if (p === "/api/repos")
        return json(route, { repos: [{ name: "your-team/web", enabled: true, ticket_source: "github", onboard_status: "ready" }, { name: "your-team/api", enabled: false, ticket_source: "github" }] });
      if (p === "/api/github/installation-status") return json(route, { status: "connected", github_org: "your-team", installation_id: 7 });
      if (p === "/api/repos/your-team/web/preview-access") {
        if (method === "GET") return json(route, db.saved ?? { configured: false, repo: "your-team/web" });
        if (method === "PUT") {
          db.saved = { configured: true, repo: "your-team/web", kind: body?.kind, address: body?.address, secret_set: body?.kind !== "none", ui_proof_required: !!body?.ui_proof_required, ui_proof: body?.ui_proof ?? "off", sign_in: body?.sign_in ?? null, account_set: !!body?.account };
          return json(route, db.saved);
        }
        if (method === "DELETE") {
          db.saved = null;
          return json(route, { configured: false, repo: "your-team/web" });
        }
      }
      return json(route, { error: `not mocked: ${method} ${p}` }, 404);
    },
  );
  return db;
}

test("an admin saves a preview address and a header secret that is never shown again", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/settings/repos/");
  await page.getByRole("button", { name: /^your-team\/web:/ }).click();
  await page.getByRole("button", { name: "Set up preview access for your-team/web" }).click();
  const dialog = page.getByTestId("preview-access-dialog");
  await expect(dialog).toBeVisible();
  // A fixed address is a shared environment, never a pull request's own.
  await dialog.getByLabel(/Preview address/).fill("https://staging.your-domain.example");
  await expect(dialog.getByText(/needs \{pr\}/)).toBeVisible();
  await expect(page.getByTestId("repo-panel").getByRole("button", { name: "Save" })).toBeDisabled();
  await dialog.getByLabel(/Preview address/).fill("https://pr-{pr}.preview.your-domain.example");
  await dialog.getByLabel("How the preview is protected").click();
  await page.getByRole("option", { name: /A header/ }).click();
  await dialog.getByLabel("Header name", { exact: true }).fill("X-Preview-Bypass");
  await dialog.getByLabel("Value").first().fill("s3cr3t-value");
  await page.getByTestId("repo-panel").getByRole("button", { name: "Save" }).click();
  // Saved: the panel is back on the repository's settings.
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId("repo-panel")).toBeVisible();
  const put = db.calls.find((c) => c.method === "PUT");
  expect(put?.body).toMatchObject({ kind: "header", address: "https://pr-{pr}.preview.your-domain.example", secret: "X-Preview-Bypass: s3cr3t-value" });
  await page.getByRole("button", { name: "Change preview access for your-team/web" }).click();
  await expect(dialog.getByLabel("Value").first()).toHaveValue("");
  await expect(page.getByTestId("repo-panel").getByRole("button", { name: "Remove" })).toBeVisible();
});

test("a member sees no preview access button", async ({ page }) => {
  await mockApi(page, { role: "member" });
  await page.goto("/settings/repos/");
  await expect(page.getByRole("list", { name: "Repositories" }).getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: /^your-team\/web:/ }).click();
  await expect(page.getByTestId("repo-panel")).toBeVisible();
  await expect(page.getByRole("button", { name: /preview access for/i })).toHaveCount(0);
});

for (const width of [375, 1440]) {
  test(`the preview access dialog has no horizontal scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await mockApi(page);
    await page.goto("/settings/repos/");
    await page.getByRole("button", { name: /^your-team\/web:/ }).click();
    await page.getByRole("button", { name: "Set up preview access for your-team/web" }).click();
    await expect(page.getByTestId("preview-access-dialog")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("UI proof is off until an admin picks a level, says what each level uses, and keeps the test account out of sight", async ({ page }) => {
  const db = await mockApi(page);
  const shot = async (name: string) => {
    const dir = process.env.E2E_FINAL_SHOTS;
    if (!dir) return;
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${dir}/${name}-${width}.png` });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
  };
  await page.goto("/settings/repos/");
  await page.getByRole("button", { name: /^your-team\/web:/ }).click();
  await page.getByRole("button", { name: "Set up preview access for your-team/web" }).click();
  const dialog = page.getByTestId("preview-access-dialog");
  await expect(dialog.getByRole("radio", { name: /^Off/ })).toBeChecked();
  await expect(dialog.getByTestId("preview-access-ui-proof-required")).toHaveCount(0);
  // What it uses is said in tokens and minutes; money is only on the Budget page.
  await expect(dialog.getByRole("group", { name: "UI proof" })).toContainText(/minutes/);
  await expect(dialog.getByRole("group", { name: "UI proof" })).toContainText(/tokens/);
  await expect(dialog.getByRole("group", { name: "UI proof" })).toContainText("It runs in the cloud and uses cloud time");
  await expect(dialog).not.toContainText("$");
  await dialog.getByRole("radio", { name: /^Off/ }).scrollIntoViewIfNeeded();
  await shot("settings-off");
  await dialog.getByRole("radio", { name: /^Screenshots and video/ }).check();
  await dialog.getByTestId("preview-access-sign-in").click();
  await dialog.getByLabel("Sign-in page").fill("/login");
  await dialog.getByLabel("Label of the user field").fill("Email");
  await dialog.getByLabel("Label of the password field").fill("Password");
  await dialog.getByLabel("Words on the button").fill("Sign in");
  await dialog.getByLabel("Words that show once signed in").fill("Your orders");
  await dialog.getByLabel("Test account").fill("ui-tests@example.com");
  await dialog.getByLabel("Its password").fill("made-up-pass-1");
  await shot("settings-video");
  await page.getByTestId("repo-panel").getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  const put = db.calls.find((c) => c.method === "PUT")?.body;
  expect(put).toMatchObject({ ui_proof: "video", ui_proof_required: false, sign_in: { page: "/login", button: "Sign in" }, account: { user: "ui-tests@example.com" } });
  await page.getByRole("button", { name: "Change preview access for your-team/web" }).click();
  await expect(dialog.getByRole("radio", { name: /^Screenshots and video/ })).toBeChecked();
  await expect(dialog.getByLabel("Its password")).toHaveValue("");
});

test("a server on an earlier release offers no level, and keeps what was required", async ({ page }) => {
  const old = { configured: true, repo: "your-team/web", kind: "none", address: "", secret_set: false, ui_proof_required: true };
  const db = await mockApi(page, { saved: old });
  await page.goto("/settings/repos/");
  await page.getByRole("button", { name: /^your-team\/web:/ }).click();
  await page.getByRole("button", { name: "Change preview access for your-team/web" }).click();
  const dialog = page.getByTestId("preview-access-dialog");
  const required = dialog.getByTestId("preview-access-ui-proof-required");
  await expect(required).toBeChecked();
  await expect(dialog.getByRole("radio")).toHaveCount(0);
  await dialog.getByLabel(/Preview address/).fill("https://pr-{pr}.preview.your-domain.example");
  await page.getByTestId("repo-panel").getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  expect(db.calls.find((c) => c.method === "PUT")?.body).toMatchObject({ ui_proof_required: true });
});

test("a level the server didn't keep is said, and the rest is saved", async ({ page }) => {
  await mockApi(page);
  await page.route("**/api/repos/your-team/web/preview-access", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ configured: true, repo: "your-team/web", kind: "none", address: "", secret_set: false, ui_proof_required: false }) })
      : route.fallback(),
  );
  await page.goto("/settings/repos/");
  await page.getByRole("button", { name: /^your-team\/web:/ }).click();
  await page.getByRole("button", { name: "Set up preview access for your-team/web" }).click();
  const dialog = page.getByTestId("preview-access-dialog");
  await dialog.getByRole("radio", { name: /^Screenshots and video/ }).check();
  await page.getByTestId("repo-panel").getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("UI proof wasn't turned on: this CoderHelm needs an update first. The rest is saved.");
});

test("a repository proved on a simulator is offered required with the browser's proof off, and a save keeps it", async ({ page }) => {
  const saved = { configured: true, repo: "your-team/web", kind: "none", address: "", secret_set: false, ui_proof: "off", ui_proof_required: true, simulator: true };
  const db = await mockApi(page, { saved });
  await page.goto("/settings/repos/");
  await page.getByRole("button", { name: /^your-team\/web:/ }).click();
  await expect(page.getByTestId("repo-panel")).toContainText("UI proof on a simulator, required");
  await page.getByRole("button", { name: "Change preview access for your-team/web" }).click();
  const dialog = page.getByTestId("preview-access-dialog");
  const required = dialog.getByTestId("preview-access-ui-proof-required");
  await expect(required).toBeChecked();
  await expect(dialog).toContainText("This app's proof runs on a simulator.");
  const dir = process.env.E2E_FINAL_SHOTS;
  if (dir)
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await required.scrollIntoViewIfNeeded();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${dir}/settings-simulator-${width}.png` });
    }
  await dialog.getByLabel(/Preview address/).fill("https://pr-{pr}.preview.your-domain.example");
  await page.getByTestId("repo-panel").getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  expect(db.calls.find((c) => c.method === "PUT")?.body).toMatchObject({ ui_proof: "off", ui_proof_required: true });
});
