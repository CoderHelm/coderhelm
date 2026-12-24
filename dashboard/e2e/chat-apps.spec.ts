import { expect, test, type Page, type Route } from "@playwright/test";
import path from "node:path";
import { bothThemes } from "./theme-shots";

// Settings, Slack and Teams, and the page a chat's private note links to.
// Every API call is answered here; Slack and Microsoft are never reached.

bothThemes();

const SHOTS = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const SECRET = "not-a-real-secret";

type Json = Record<string, unknown>;
interface Sent {
  method: string;
  path: string;
  body: Json;
}

const none = { status: null, source: null, app_id: null, workspace: null, connected_by: null, connected_at: null, you: { linked: false } };
const slack = (over: Json = {}) => ({
  ...none, link_url: "", shared_app: false, manifest: { display_information: { name: "CoderHelm" } },
  create_app_url: "https://api.slack.com/apps?new_app=1", install_url: "http://localhost/auth/chat/slack/install", ...over,
});
const teams = (over: Json = {}) => ({
  ...none, link_url: "", tenant_id: null, teams: [], messages_url: "https://api.fernway.example/webhooks/teams/messages",
  redirect_url: "https://api.fernway.example/auth/chat/teams/linked", ...over,
});
const CONNECTED = { status: "connected", source: "own", app_id: "A01FERNWAY", connected_by: "Mara Quill", connected_at: new Date(Date.now() - 3 * 86_400_000).toISOString() };
const SLACK_ON = slack({ ...CONNECTED, workspace: "Fernway", you: { linked: true } });
const TEAMS_ON = teams({ ...CONNECTED, app_id: "11111111-2222-3333-4444-555555555555", tenant_id: "t", teams: ["Shop", "Warehouse"] });
const CHANNELS = [
  { id: "C1", name: "storefront", private: false, external: false, on: true, repo: "fernway/web" },
  { id: "C2", name: "warehouse", private: true, external: false, on: true, repo: "" },
  { id: "C3", name: "with-our-courier", private: false, external: true, on: false, repo: "" },
];

async function open(page: Page, at: string, apps: { slack: Json; teams: Json }, role: "admin" | "member" = "admin", channels: Json[] = CHANNELS): Promise<Sent[]> {
  const sent: Sent[] = [];
  const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (r) => r.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (r) => {
    const p = decodeURIComponent(new URL(r.request().url()).pathname);
    const method = r.request().method();
    if (p === "/api/me") return json(r, { user_id: "u_1", team_id: "t_1", github_login: "dana", email: "dana@fernway.example", avatar_url: "", role, auth_provider: "email" });
    if (p === "/api/usage") return json(r, { month: "2026-12", tokens_in: 0, tokens_out: 0, total_runs: 0, total_tokens: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(r, { banners: [] });
    if (p === "/api/teams") return json(r, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
    if (p === "/api/repos") return json(r, { repos: ["web", "api"].map((n) => ({ name: `fernway/${n}`, enabled: true, ticket_source: "github" })) });
    if (p === "/api/chat-apps") return json(r, apps);
    if (p.startsWith("/api/chat-apps/")) {
      if (method === "GET") return json(r, { channels });
      const body = JSON.parse(r.request().postData() || "{}") as Json;
      sent.push({ method, path: p, body });
      if (p.endsWith("/app") && body.client_secret !== SECRET) return json(r, { error: "Microsoft didn't accept these.", code: "bad_request" }, 400);
      if (p === "/api/chat-apps/slack/app") Object.assign(apps.slack, { status: "setup", source: "own", app_id: body.app_id });
      if (p === "/api/chat-apps/teams/app") Object.assign(apps.teams, TEAMS_ON, { teams: [] });
      if (method === "DELETE" && p === "/api/chat-apps/slack") Object.assign(apps.slack, slack());
      return json(r, {});
    }
    return json(r, {});
  });
  await page.goto(at);
  return sent;
}

const begin = (page: Page, name: "Slack" | "Microsoft Teams") => page.getByRole("button", { name: `Connect ${name}` }).click();

const shoot = async (page: Page, name: string) => {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => document.fonts.ready);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide, `${name} at ${width} scrolls sideways`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOTS, `chat-${name}-${width}.png`), fullPage: true });
  }
};

test("nothing connected: an admin opens the steps for the chat they use", async ({ page }) => {
  await open(page, "/settings/chat/", { slack: slack(), teams: teams() });
  await expect(page.getByRole("heading", { level: 1, name: "Slack and Teams" })).toBeVisible();
  await expect(page.getByTestId("slack-setup")).toHaveCount(0);
  await expect(page.getByTestId("slack-status")).toBeVisible();
  await shoot(page, "none");
  await begin(page, "Slack");
  await expect(page.getByTestId("slack-setup").getByRole("link", { name: "Create it in Slack" })).toHaveAttribute("href", /api\.slack\.com/);
  await expect(page.getByTestId("teams-setup")).toHaveCount(0);
  await shoot(page, "setup-slack");
  // Opening one folds the other.
  await begin(page, "Microsoft Teams");
  await expect(page.getByTestId("slack-setup")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Connect Slack" })).toBeVisible();
  await expect(page.getByTestId("teams-setup")).toContainText("https://api.fernway.example/webhooks/teams/messages");
  await expect(page.getByTestId("teams-setup")).toContainText("https://api.fernway.example/auth/chat/teams/linked");
  await shoot(page, "setup-teams");
});

test("a member can't connect or change anything", async ({ page }) => {
  await open(page, "/settings/chat/", { slack: SLACK_ON, teams: teams() }, "member");
  await expect(page.getByTestId("slack-you")).toBeVisible();
  await expect(page.getByTestId("teams-status")).toContainText("Someone who manages integrations can connect it.");
  await expect(page.getByTestId("teams-setup")).toHaveCount(0);
  await expect(page.getByTestId("slack-channels")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Disconnect" })).toHaveCount(0);
});

test("Slack: the keys are saved, then the app is added", async ({ page }) => {
  const sent = await open(page, "/settings/chat/", { slack: slack(), teams: teams() });
  await begin(page, "Slack");
  const form = page.getByTestId("slack-keys");
  const save = form.getByRole("button", { name: "Save the keys" });
  await expect(save).toBeDisabled();
  await form.getByLabel("App ID").fill("A01FERNWAY");
  await form.getByLabel("Client ID").fill("12.34");
  await form.getByLabel("Client secret").fill(SECRET);
  await form.getByLabel("Signing secret").fill(SECRET);
  await save.click();
  await expect(page.getByTestId("slack-add")).toBeVisible();
  await expect(page.getByTestId("slack-status")).toContainText("Not finished");
  expect(sent[0]).toMatchObject({ method: "PUT", path: "/api/chat-apps/slack/app", body: { app_id: "A01FERNWAY", client_id: "12.34" } });
  await shoot(page, "slack-saved");
});

test("Slack with a shared app: one button, own app under it", async ({ page }) => {
  await open(page, "/settings/chat/", { slack: slack({ shared_app: true }), teams: teams() });
  await begin(page, "Slack");
  await expect(page.getByTestId("slack-setup").getByRole("link", { name: "Add to Slack" })).toBeVisible();
  await expect(page.getByTestId("slack-keys")).toBeHidden();
});

test("Teams: refused keys say why, good ones lead to the app's download", async ({ page }) => {
  await open(page, "/settings/chat/", { slack: slack(), teams: teams() });
  await begin(page, "Microsoft Teams");
  const form = page.getByTestId("teams-keys");
  await form.getByLabel("Application (client) ID").fill("11111111-2222-3333-4444-555555555555");
  await form.getByLabel("Directory (tenant) ID").fill("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
  await form.getByLabel("Client secret").fill("wrong");
  await form.getByRole("button", { name: "Connect" }).click();
  await expect(form.getByRole("alert")).toHaveText("Microsoft didn't accept these.");
  await form.getByLabel("Client secret").fill(SECRET);
  await form.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByTestId("teams-package").getByRole("link", { name: "Download the app" })).toHaveAttribute("href", /\/api\/chat-apps\/teams\/package$/);
});

test("connected: channels are turned on and given a repository, and disconnecting asks first", async ({ page }) => {
  const sent = await open(page, "/settings/chat/", { slack: { ...SLACK_ON }, teams: { ...TEAMS_ON } });
  const rows = page.getByTestId("slack-channels").getByTestId("chat-channel");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toContainText("Shared outside");
  await expect(rows.nth(2).getByRole("switch")).not.toBeChecked();
  await shoot(page, "connected");
  await page.setViewportSize({ width: 1440, height: 900 });
  await rows.nth(2).getByRole("switch").click();
  await expect.poll(() => sent[0]).toEqual({ method: "PUT", path: "/api/chat-apps/slack/channels/C3", body: { on: true, repo: "" } });
  await page.getByTestId("slack-status").getByRole("button", { name: "Disconnect" }).click();
  expect(sent).toHaveLength(1);
  await page.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByTestId("slack-status")).toContainText("Not connected");
  expect(sent[1]).toMatchObject({ method: "DELETE", path: "/api/chat-apps/slack" });
});

test("connected with no channel yet says how to add one", async ({ page }) => {
  await open(page, "/settings/chat/?chat=connected&app=slack", { slack: SLACK_ON, teams: teams() }, "admin", []);
  await expect(page.getByTestId("chat-outcome")).toContainText("Slack is connected");
  await expect(page.getByTestId("slack-no-channels")).toContainText("/invite @CoderHelm");
});

test("the link page starts the sign-in and says what it came to", async ({ page }) => {
  await open(page, "/link/chat/?app=teams", { slack: slack(), teams: teams() }, "member");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Link your Microsoft Teams account");
  await expect(page.getByTestId("link-chat")).toContainText("dana@fernway.example");
  await expect(page.getByTestId("link-chat-go")).toHaveAttribute("href", /\/auth\/chat\/teams\/link$/);
  await shoot(page, "link");
  await page.goto("/link/chat/?app=slack&chat=account_taken");
  await expect(page.getByTestId("link-chat-outcome")).toContainText("already linked");
  await expect(page.getByTestId("link-chat-go")).toBeVisible();
  await page.goto("/link/chat/?app=slack&chat=linked");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your Slack account is linked");
  await expect(page.getByTestId("link-chat-go")).toHaveCount(0);
  await shoot(page, "linked");
});
