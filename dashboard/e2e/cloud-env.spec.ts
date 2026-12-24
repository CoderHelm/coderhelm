import { expect, test, type Page, type Route } from "@playwright/test";
import path from "node:path";

// A repository's cloud environment (Settings, Repositories): read from the
// repository, tried, saved, and taken back. Every API call is answered here.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const now = Date.now();
const iso = (minsAgo: number) => new Date(now - minsAgo * 60_000).toISOString();

const ENV = {
  tools: { node: "22" },
  packages: ["libpq-dev"],
  services: [{ kind: "postgres", version: "16", user: "shop", password: "shop", database: "shop_test", host: "db", port: 0 }],
  steps: [
    { name: "Install packages", run: "npm ci", dir: "", secrets: ["PACKAGES_TOKEN"] },
    { name: "Fill the test database", run: "npm run db:migrate\nnpm run db:seed", dir: "apps/shop", secrets: [] },
  ],
  env: { DATABASE_URL: "postgres://shop:shop@db:5432/shop_test" },
  size: null,
  checks: ["npm test"],
};
const PROPOSAL = {
  env: { ...ENV, steps: ENV.steps.map((s) => ({ ...s, secrets: [] })) },
  reasons: [
    { what: "node 22", from: ".github/workflows/ci.yml" },
    { what: "Postgres 16", from: ".github/workflows/ci.yml" },
    { what: "Install packages", from: ".github/workflows/ci.yml" },
  ],
  left_out: [{ what: "elasticsearch", from: "docker-compose.yml" }],
  secrets_seen: ["PACKAGES_TOKEN"],
};
const build = (over: object) => ({ id: "01B", trial: false, stage: "ready", over: true, parts: [], why: "", commit: "4be1c02aa", by: "Sam", at: iso(12), ended_at: iso(8), ...over });
const OK_PARTS = [
  { name: "Install packages", check: false, ok: true, seconds: 74, last: [] },
  { name: "Fill the test database", check: false, ok: true, seconds: 9, last: [] },
  { name: "npm test", check: true, ok: true, seconds: 0, last: [] },
];
const FAILED = build({
  stage: "failed",
  parts: [
    { name: "Install packages", check: false, ok: true, seconds: 71, last: [] },
    { name: "Fill the test database", check: false, ok: false, seconds: 0, last: ["> shop@1.0.0 db:seed", "error: relation \"gift_notes\" does not exist", "npm error code 1"] },
  ],
});
const saved = (version: number, over: object = {}) => ({ env: ENV, version, off: false, by: "Sam", at: iso(12), note: "", ...over });
const EMPTY = { repo: "fernway/shop", saved: null, version: 0, secrets: [], default: null, in_use: null, builds: [] };
const SECRET = { name: "PACKAGES_TOKEN", by: "Sam", at: iso(60), team: false };
const SAVED = {
  ...EMPTY,
  saved: saved(3),
  version: 3,
  secrets: [SECRET],
  in_use: { env: { ...ENV, steps: ENV.steps.slice(0, 1) }, commit: "4be1c02aa", at: iso(300), bytes: 410_000_000 },
  builds: [FAILED],
};

async function mock(page: Page, first: object) {
  let view = structuredClone(first) as Record<string, unknown>;
  const sent: { what: string; body: Record<string, unknown> }[] = [];
  let looks = 0;
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route(
    (url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname),
    async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const p = url.pathname;
      const what = `${req.method()} ${p}`;
      const body = req.postData() ? JSON.parse(req.postData()!) : {};
      if (req.method() !== "GET") sent.push({ what, body });
      if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "sam", email: "sam@example.com", avatar_url: "", role: "admin" });
      if (p === "/api/usage") return json(route, { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
      if (p === "/api/banners") return json(route, { banners: [] });
      if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
      if (p === "/api/repos") return json(route, { repos: [{ name: "fernway/shop", enabled: true, onboard_status: "ready" }] });
      if (p === "/api/cloud-env/proposal") return json(route, { proposal: PROPOSAL, branch: "main" });
      if (p === "/api/cloud-env/history") return json(route, { versions: [saved(3), saved(2, { note: "Went back to version 1", at: iso(900) }), saved(1, { at: iso(2000) })] });
      if (p === "/api/cloud-env/try") return json(route, { build: build({ trial: true, stage: "waiting", over: false, commit: "" }) });
      if (p === "/api/cloud-env/build") {
        looks += 1;
        return json(route, { build: build({ trial: true, stage: "ready", parts: OK_PARTS }) });
      }
      if (p === "/api/cloud-env/restore") {
        view = { ...view, saved: saved(4, { note: `Went back to version ${body.to}` }), version: 4 };
        return json(route, view);
      }
      if (p === "/api/cloud-env/secrets") {
        view = { ...view, secrets: req.method() === "PUT" ? [{ ...SECRET, name: body.name }] : [] };
        return json(route, view);
      }
      if (p === "/api/cloud-env") {
        if (req.method() === "PUT") {
          if (body.env.tools.node === "x") return json(route, { error: "`x` isn't a version for node. Write it like 22 or 3.12." }, 400);
          view = { ...view, saved: saved(Number(body.version) + 1, { env: body.env }), version: Number(body.version) + 1, builds: [build({ stage: "running", over: false })] };
        }
        return json(route, view);
      }
      return json(route, {});
    },
  );
  return { sent, looks: () => looks };
}

const PAGE = "/settings/repos/environment?repo=fernway%2Fshop";

async function shots(page: Page, name: string) {
  for (const [width, height] of [[1440, 1000], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(150);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide, `${name} at ${width} scrolls sideways`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}

test("with nothing saved the page is a short summary that can be tried, edited and saved", async ({ page }) => {
  const api = await mock(page, EMPTY);
  await page.goto(PAGE);
  const box = page.getByTestId("cloud-env-summary");
  await expect(box).toContainText("Node 22, Postgres 16, 1 system package, 2 setup steps, 1 value, 1 check, medium machine");
  await expect(box).toContainText("Runs copy your CI job now. Services such as Postgres start only once an environment is saved.");
  await expect(box).toContainText("Postgres running");
  await expect(box).toContainText("elasticsearch");
  await expect(page.getByTestId("cloud-env-editor")).toHaveCount(0);
  await expect(page.locator("main input, main textarea")).toHaveCount(0);
  await shots(page, "cloud-env-proposed");
  await box.getByText("Read from .github/workflows/ci.yml").click();
  await expect(box.getByRole("listitem").first()).toContainText("Node 22 from .github/workflows/ci.yml");
  await box.getByText("Read from .github/workflows/ci.yml").click();

  await page.getByRole("button", { name: "Try it" }).click();
  const result = page.getByTestId("cloud-env-build");
  await expect(result).toHaveAttribute("data-stage", "ready", { timeout: 15_000 });
  await expect(page.getByText("Tried, not saved")).toBeVisible();
  await shots(page, "cloud-env-tried");
  expect(api.sent.map((s) => s.what)).toEqual(["POST /api/cloud-env/try"]);

  await page.getByRole("button", { name: "Edit" }).click();
  // The result stays above the form it belongs to.
  const [above, form] = [await result.boundingBox(), await page.getByTestId("cloud-env-editor").boundingBox()];
  expect(above!.y + above!.height).toBeLessThanOrEqual(form!.y);
  await shots(page, "cloud-env-edit");
  for (const row of await page.getByTestId("cloud-env-step").all()) {
    const [field, remove] = [await row.getByLabel("Folder").boundingBox(), await row.getByRole("button", { name: /^Remove/ }).boundingBox()];
    expect(Math.abs(field!.y + field!.height / 2 - (remove!.y + remove!.height / 2))).toBeLessThanOrEqual(1);
  }

  await page.getByLabel("node version").fill("x");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("cloud-env-error")).toContainText("isn't a version for node");
  await page.getByLabel("node version").fill("24");
  await expect(box).toContainText("Node 24");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(box).toContainText("until this is built");
  await expect(page.getByTestId("cloud-env-editor")).toHaveCount(0);
  const body = api.sent.at(-1)!.body as { env: typeof ENV; repo: string; version: number };
  expect(body.repo).toBe("fernway/shop");
  expect(body.env.tools.node).toBe("24");
  expect(body.env.steps[1]).toEqual(PROPOSAL.env.steps[1]);
});

test("the form holds only what is set, and Add brings in the rest", async ({ page }) => {
  const only = { tools: { node: "22" }, packages: [], services: [], steps: [], env: {}, size: null, checks: ["npm test"] };
  await mock(page, { ...EMPTY, saved: saved(1, { env: only }), version: 1 });
  await page.goto(PAGE);
  await page.getByRole("button", { name: "Edit" }).click();
  const form = page.getByTestId("cloud-env-editor");
  await expect(form.getByRole("heading")).toHaveText(["Language versions", "Checks"]);
  await expect(form.getByLabel("Machine size")).toBeHidden();
  await form.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("menuitem")).toHaveText(["Service", "System packages", "Setup step", "Value"]);
  await page.screenshot({ path: path.join(SHOTS_DIR, "cloud-env-add-1280.png") });
  await page.getByRole("menuitem", { name: "Setup step" }).click();
  await expect(form.getByTestId("cloud-env-step").getByLabel("Name")).toBeFocused();
  await form.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("menuitem", { name: "System packages" }).click();
  await expect(form.getByLabel("System packages")).toBeFocused();
  await form.getByText("Machine size: medium").click();
  await expect(form.getByLabel("Machine size")).toBeVisible();
  await shots(page, "cloud-env-edit-short");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(form).toHaveCount(0);
  await expect(page.getByTestId("cloud-env-summary")).toContainText("Node 22, 1 check, medium machine");
});

test("a failed build says runs keep the one that worked, with its last lines", async ({ page }) => {
  await mock(page, SAVED);
  await page.goto(PAGE);
  const box = page.getByTestId("cloud-env-summary");
  await expect(box).toContainText("runs keep the one that worked");
  await expect(box).toContainText("gift_notes");
  await expect(box).toContainText("Runs now use: Node 22, Postgres 16, 1 system package, 1 setup step");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCount(0);
  await shots(page, "cloud-env-failed");
});

test("an earlier version comes back with one click", async ({ page }) => {
  const api = await mock(page, SAVED);
  await page.goto(PAGE);
  await expect(page.getByTestId("cloud-env-version")).toHaveCount(3);
  await page.getByRole("button", { name: "Go back to version 1" }).click();
  await expect(page.getByText("Went back to version 1").first()).toBeVisible();
  expect(api.sent.at(-1)).toEqual({ what: "POST /api/cloud-env/restore", body: { repo: "fernway/shop", to: 1, version: 3 } });
});

test("a secret goes in and is only ever a name after that", async ({ page }) => {
  const api = await mock(page, EMPTY);
  await page.goto(PAGE);
  const box = page.getByTestId("cloud-env-secrets");
  await expect(box).toContainText("Your CI uses PACKAGES_TOKEN");
  await box.getByRole("button", { name: "Add PACKAGES_TOKEN" }).click();
  await expect(box.getByLabel("Name")).toHaveValue("PACKAGES_TOKEN");
  await shots(page, "cloud-env-secret");
  await box.getByLabel("Value", { exact: true }).fill("fixture-not-a-real-value");
  await box.getByRole("button", { name: "Save secret" }).click();
  await expect(box.getByLabel("Value", { exact: true })).toHaveCount(0);
  await expect(box.getByRole("button", { name: "Remove PACKAGES_TOKEN" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("fixture-not-a-real-value");
  await page.getByRole("button", { name: "Edit" }).click();
  await expect(page.getByTestId("cloud-env-step").first().getByRole("checkbox")).not.toBeChecked();
  expect(api.sent[0].body).toEqual({ repo: "fernway/shop", name: "PACKAGES_TOKEN", value: "fixture-not-a-real-value" });
});

test("the team's default has no builds of its own, and a repository links to its page", async ({ page }) => {
  await mock(page, { repo: "", saved: null, version: 0, secrets: [] });
  await page.goto("/settings/repos/environment");
  await expect(page.getByRole("heading", { name: "Default cloud environment" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Try it" })).toHaveCount(0);
  await expect(page.getByTestId("cloud-env-summary")).toContainText("No default is set");
  await shots(page, "cloud-env-default");
  await page.goto("/settings/repos?repo=fernway%2Fshop");
  await expect(page.getByTestId("repo-cloud-env").getByRole("link", { name: "Open the cloud environment of fernway/shop" })).toHaveAttribute("href", /environment\/?\?repo=fernway%2Fshop/);
});
