import { expect, test, type Route } from "@playwright/test";
import { bottomOf, captureArea, capturePhone, prepare, SHOTS_DIR, topOf } from "./landing-shots-kit";

// The consent page an editor's Claude opens when it connects to the team's
// MCP server, for coderhelm.com: it may start runs and ask for reviews, not
// only read. Made up data only (team acme-labs, ann@example.com). Only runs
// with LANDING_SHOTS_DIR set (see landing-shots-kit.ts); saved light and dark.

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");
test.use({ deviceScaleFactor: 2, viewport: { width: 1280, height: 900 }, timezoneId: "America/New_York", locale: "en-US" });
test.beforeEach(async ({ page }) => prepare(page));

const REQUEST = "eyJhbGciOiJIUzI1NiJ9.eyJjbGllbnRfaWQiOiJtY3BjXzEifQ.c2lnbmF0dXJlLW9mLXRoZS1yZXF1ZXN0";

test("mcp-consent: Claude Code asks to act for you, with what it may do ticked", async ({ page }) => {
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const p = new URL(route.request().url()).pathname;
    if (p === "/api/me") return json(route, { user_id: "u1", team_id: "t_1", github_login: null, email: "ann@example.com", avatar_url: "", role: "member" });
    if (p === "/api/usage") return json(route, { month: "2026-12", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme-labs", status: "active", current: true }] });
    if (p === "/auth/methods") return json(route, { password: true, google: false, github: false });
    if (p === "/api/mcp/authorize/describe")
      return json(route, {
        client_id: "mcpc_1",
        client_name: "Claude Code",
        client_uri: null,
        redirect_host: "localhost",
        registered_at: new Date(Date.now() - 60_000).toISOString(),
        email: "ann@example.com",
        team_id: "t_1",
        can_act: true,
        mcp_url: "https://api.example.org/mcp",
        reader: false,
        scopes: [
          { key: "runs:read", label: "See your team's runs and reviews", requested: true, always: true, plain: "Runs", opens: [] },
          { key: "runs:write", label: "Start and retry runs, and ask for reviews", requested: true, always: false, plain: "Act", opens: [] },
          { key: "knowledge:read", label: "Search the knowledge bases you can read in Chat", requested: true, always: false, plain: "Knowledge", opens: ["Knowledge"] },
        ],
        lookup_scopes: [
          { key: "code:read", label: "Read and search your team's code, as Chat does", requested: true, default: true, allowed: true, plain: "Code", opens: ["Code"] },
          { key: "work:read", label: "Find tickets, pull requests, runs, reviews and plans you can see", requested: true, default: true, allowed: true, plain: "Work", opens: ["Work"] },
        ],
      });
    return json(route, { error: `Not mocked: ${p}` }, 404);
  });
  await page.goto(`/authorize/?request=${REQUEST}`);
  await expect(page.getByRole("checkbox", { name: /Start and retry runs/ })).toBeChecked();
  // With LANDING_PHONE set, the same page as a phone draws it, for narrow screens.
  if (process.env.LANDING_PHONE) return capturePhone(page, "narrow-mcp-consent", 980);
  // From the question down to Allow, with the page's own padding around it.
  // The note under the buttons would be cut by the padding, so it is hidden.
  await page.getByText("A tick never gives the app more than your role", { exact: false }).evaluate((el) => ((el as HTMLElement).style.visibility = "hidden"));
  const box = page.locator("[data-page]").first();
  await captureArea(page, "mcp-consent", box, await topOf(page.getByRole("heading", { level: 1 })), await bottomOf(page.getByRole("button", { name: "Allow", exact: true })), 28);
});
