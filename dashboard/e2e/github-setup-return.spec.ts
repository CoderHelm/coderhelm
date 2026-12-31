import { expect, test, type Page, type Route } from "@playwright/test";

// GitHub coming back to the GitHub settings page: a repository change made
// on GitHub (no state), an owner-approval request (no installation), a new
// installation (the repository count comes from the list), and what
// "Connect GitHub to link" did. Every API call is answered here.

const REPOS = [
  { name: "acme/api", enabled: true, ticket_source: "github" },
  { name: "acme/web", enabled: false, ticket_source: "github" },
  { name: "acme/docs", enabled: false, ticket_source: "github" },
];

type Seen = { links: number[]; syncs: number; signIns: string[] };

/** `connected`: the team has an installation. Without one, Refresh from
 * GitHub answers 404 and a new installation needs GitHub's own word, as on
 * the gateway. `listed`: the repositories the team starts with. */
async function mockApi(page: Page, { connected = true, listed = REPOS, linkAnswer }: { connected?: boolean; listed?: typeof REPOS; linkAnswer?: "sign_in" } = {}): Promise<Seen> {
  const seen: Seen = { links: [], syncs: 0, signIns: [] };
  let repos = listed;
  const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (r) => {
    const p = new URL(r.request().url()).pathname;
    if (p === "/api/me") return json(r, { user_id: "u_1", team_id: "t_1", github_login: "ada", email: "ada@example.com", avatar_url: "", role: "admin", auth_provider: "email" });
    if (p === "/api/usage") return json(r, { month: "2026-01", tokens_in: 0, tokens_out: 0, total_runs: 0, total_tokens: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(r, { banners: [] });
    if (p === "/api/teams") return json(r, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/auth/github") {
      seen.signIns.push(new URL(r.request().url()).search);
      return r.fulfill({ status: 200, contentType: "text/html", body: "<p>GitHub</p>" });
    }
    if (p === "/api/repos/sync") {
      seen.syncs += 1;
      if (!connected) return json(r, { error: "not found" }, 404);
      repos = REPOS;
      return json(r, { total: 3, added: 3 });
    }
    if (p === "/api/repos") return json(r, { repos });
    if (p === "/api/github/installation-status") return json(r, connected ? { status: "connected", github_org: "acme", installation_id: 7 } : { status: "not_connected" });
    if (p === "/api/github/link-installation") {
      seen.links.push(JSON.parse(r.request().postData() ?? "{}").installation_id);
      if (linkAnswer === "sign_in") {
        const auth_url = `${new URL(r.request().url()).origin}/auth/github?purpose=team_link&installation_id=7`;
        return json(r, { error: "One more step", code: "github_auth_required", auth_url, github_org: "acme", installation_id: 7 });
      }
      // As the gateway answers: no repository count.
      return json(r, { status: "connected", github_org: "acme", installation_id: 7 });
    }
    if (p === "/api/integrations") return json(r, { can_edit: true, items: [], migrated: 0 });
    return json(r, {});
  });
  return seen;
}

test("a repository change made on GitHub is not reported as a failure", async ({ page }) => {
  const seen = await mockApi(page);
  await page.goto("/settings/integrations/github/?installation_id=7&setup_action=update");
  await expect(page.getByText("Repository access updated on GitHub.")).toBeVisible();
  await expect(page.getByText("GitHub wasn't connected")).toHaveCount(0);
  expect(seen.links).toEqual([]);
  await expect(page).toHaveURL(/\/settings\/integrations\/github\/$/);
});

test("a request for an owner's approval says it was sent", async ({ page }) => {
  await mockApi(page);
  await page.goto("/settings/integrations/github/?setup_action=request&state=s1");
  await expect(page.getByText(/Request sent\./)).toBeVisible();
});

test("a new installation counts the repositories the list has", async ({ page }) => {
  const seen = await mockApi(page);
  await page.goto("/settings/integrations/github/?installation_id=7&setup_action=install&state=s1");
  await expect(page.getByText(/Connected to acme\. 3 repositories found\./)).toBeVisible();
  await expect(page.getByText(/0 repositories/)).toHaveCount(0);
  expect(seen.links).toEqual([7]);
});

// The app can be installed from the Repositories page, from GitHub's own page
// or from a link a colleague sent. GitHub then sends no state back, and it
// must finish all the same.
for (const action of ["install", "update"]) {
  test(`an app installed from anywhere is connected (${action})`, async ({ page }) => {
    const seen = await mockApi(page, { connected: false, listed: [], linkAnswer: "sign_in" });
    await page.goto(`/settings/integrations/github/?installation_id=7&setup_action=${action}`);
    await expect.poll(() => seen.signIns).toEqual(["?purpose=team_link&installation_id=7"]);
    expect(seen.links).toEqual([]);
  });
}

test("a return for another account asks for that one, not the one the team has", async ({ page }) => {
  const seen = await mockApi(page, { linkAnswer: "sign_in" });
  await page.goto("/settings/integrations/github/?installation_id=9&setup_action=update");
  await expect.poll(() => seen.signIns).toEqual(["?purpose=team_link&installation_id=9"]);
});

test("connecting GitHub lists its repositories, reading them when none are there yet", async ({ page }) => {
  const seen = await mockApi(page, { listed: [] });
  await page.goto("/settings/integrations/github/?github_link=linked");
  await expect(page.getByText(/Connected to acme\. 3 repositories found\./)).toBeVisible();
  expect(seen.syncs).toBe(1);
});

test("an installed app that isn't connected yet can be connected", async ({ page }) => {
  const seen = await mockApi(page, { connected: false, listed: [] });
  await page.goto("/settings/integrations/github/");
  const app = page.getByTestId("github-app");
  await expect(app).toContainText("Not connected");
  await expect(app.getByRole("link", { name: "Install on GitHub" })).toHaveAttribute("href", /\/auth\/github\/app$/);
  await app.getByRole("link", { name: "Connect", exact: true }).click();
  await expect.poll(() => seen.signIns).toEqual(["?purpose=team_link"]);
});

test("Refresh from GitHub connects an app that isn't connected, never nothing", async ({ page }) => {
  const seen = await mockApi(page, { connected: false, listed: [] });
  await page.goto("/settings/repos/");
  await page.getByRole("button", { name: "Refresh from GitHub" }).click();
  await expect.poll(() => seen.signIns).toEqual(["?purpose=team_link"]);
});

test("Refresh from GitHub says when it couldn't read them", async ({ page }) => {
  await mockApi(page, { listed: [] });
  await page.route("**/api/repos/sync", (r) => r.fulfill({ status: 502, contentType: "application/json", body: "{}" }));
  await page.goto("/settings/repos/");
  await page.getByRole("button", { name: "Refresh from GitHub" }).click();
  await expect(page.getByText(/Couldn't read your repositories from GitHub/).first()).toBeVisible();
});

test("connecting GitHub says why when it didn't work", async ({ page }) => {
  await mockApi(page, { connected: false, listed: [] });
  for (const [word, says] of [
    ["not_admin", /only a team owner or admin can connect/],
    ["owned_elsewhere", /already belongs to another CoderHelm team/],
    ["other_account", /already works with another GitHub account/],
    ["own_sign_in", /has its own sign-in or its own CoderHelm/],
    ["not_yours", /takes a member who is an admin of every repository/],
    ["none_visible", /shows no CoderHelm app/],
    ["expired", /Press Connect again/],
    ["server", /nothing changed/],
  ] as const) {
    await page.goto(`/settings/integrations/github/?github_link=${word}`);
    await expect(page.getByText("GitHub wasn't connected")).toBeVisible();
    await expect(page.getByText(says)).toBeVisible();
  }
});
