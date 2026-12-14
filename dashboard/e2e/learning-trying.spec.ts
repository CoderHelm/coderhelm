import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { learningFixture, learningHealthFixture, outcomeLessonsFixture, strategyBoardFixture } from "./wide-data/learning";

// The Learning overview's "What it's trying now": per agent, what runs now
// with the model by name, its ways of working and its models apart, each
// against the standard way in two plain numbers, experiments still
// gathering as one compact row each with their progress and when a verdict
// is likely, and the admin's pin, stop and restore. Every API call is
// answered here with invented data. Nothing reaches a real backend.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");

interface Opts {
  kind?: "heavy" | "sparse" | "empty";
  legacy?: boolean;
  canManage?: boolean;
}

async function mockApi(page: Page, o: Opts = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  let board: Record<string, unknown> = strategyBoardFixture(o.kind ?? "heavy");
  if (o.legacy) delete board.trying;
  if (o.canManage === false) {
    board = JSON.parse(JSON.stringify(board));
    const t = board.trying as { agents: { standard: { actions: Record<string, boolean> }; ways: { actions: Record<string, boolean> }[]; models: { actions: Record<string, boolean> }[] }[] };
    for (const a of t.agents) {
      for (const k of Object.keys(a.standard.actions)) a.standard.actions[k] = false;
      for (const x of [...a.ways, ...a.models]) for (const k of Object.keys(x.actions)) x.actions[k] = false;
    }
    board.can_manage = false;
  }
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const method = req.method();
    const body = req.postData() ? JSON.parse(req.postData() as string) : null;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "a-person", email: "person@example.com", avatar_url: "", role: o.canManage === false ? "member" : "admin" });
    if (p === "/api/usage") return json(route, { month: "2026-01", tokens_in: 0, tokens_out: 0, total_runs: 0, total_tokens: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "acme", status: "active", current: true }] });
    if (p === "/api/learning") return json(route, learningFixture({ repo: "acme/web", repo2: "acme/api", text: "", file: "src/payments/client.ts", canManage: true }));
    if (p === "/api/learning/strategies") return json(route, board);
    if (p === "/api/learning/health") return json(route, learningHealthFixture({ repo: "acme/web", text: "", quiet: [] }));
    if (p === "/api/learning/lessons") return json(route, outcomeLessonsFixture({ repo: "acme/web", text: "", file: "apps/web/src" }));
    if ((p === "/api/learning/pin" || p.startsWith("/api/learning/strategies/")) && method === "POST") {
      calls.push({ method, path: p, body });
      return json(route, { ok: true, retired: true, restored: true });
    }
    return json(route, { error: "Not mocked" }, 404);
  });
  return calls;
}

async function noSideways(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "the page scrolls sideways").toBeLessThanOrEqual(0);
}

test("each agent says what runs now and names the model, ways and models apart", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning");
  const s = page.locator("#trying");
  await expect(page.getByTestId("trying-summary")).toContainText("13 experiments: 1 working better, 1 working worse, 1 with no clear difference, 9 still gathering results, 1 stopped. A verdict needs 8 results.");
  await expect(page.getByTestId("trying-now-reviewer")).toHaveText(/Now: Evidence first on Sonnet 5\.5/);
  await expect(page.getByTestId("trying-now-coder")).toContainText("The standard way on Sonnet 5.5 for small and medium tickets and Opus 5.5 for large tickets");
  const coder = page.getByTestId("trying-agent-coder");
  await expect(coder.getByTestId("trying-ways-coder")).toContainText("Read first");
  const models = coder.getByTestId("trying-models-coder");
  await expect(models).toContainText("Opus 5.5");
  await expect(models).toContainText("stronger model");
  await expect(models).toContainText("From your model settings: Sonnet 5.5 and Opus 5.5 allowed for this step.");
  await expect(models.getByRole("link", { name: "Model settings" })).toHaveAttribute("href", /\/settings\/models\/?$/);
  // The models are never "Lighter model" alone: the name comes first.
  await expect(page.getByTestId("trying-coder-model_lighter")).toContainText("Sonnet 5.5");
  await expect(page.getByTestId("trying-coder-model_lighter")).toContainText("Tried on large tickets only");
  // No dollars, no ratio, no internal key, no raw score.
  for (const leak of ["$", "per dollar", "value per", "smallest_change", "-18.79", "100% sure"]) {
    await expect(s).not.toContainText(leak);
  }
});

test("a decided experiment shows kept and tokens against the standard way, and how sure in words", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning");
  const better = page.getByTestId("trying-reviewer-evidence_first");
  await expect(better).toHaveAttribute("data-state", "better");
  await expect(better).toContainText("Working better");
  await expect(better).toContainText("Kept 74% of 46 settled results, against 61% of 142 for the standard way. 8% fewer tokens per result.");
  await expect(better).toContainText("Very likely better (97% sure).");
  await expect(better).toHaveAttribute("title", /49 results, 60 tries, 97% chance it beats the other ways/);
  const worse = page.getByTestId("trying-coder-model_stronger");
  await expect(worse).toContainText("Working worse");
  await expect(worse).toContainText("140% more tokens per result.");
  const stopped = page.getByTestId("trying-coder-smallest_change");
  await expect(stopped).toContainText("Stopped: Read first did more of the work that lasted for the tokens it used, over 12 results against 40. 97% sure it is worse.");
});

test("experiments still gathering are compact rows with progress and when a verdict is likely", async ({ page }) => {
  await mockApi(page);
  await page.goto("/learning");
  // Grouped by kind: two ways of working gathering, one model.
  await expect(page.getByTestId("trying-gathering-feedback-ways")).toContainText("Gathering results (2)");
  await expect(page.getByTestId("trying-gathering-feedback-models")).toContainText("Gathering results (1)");
  const row = page.getByTestId("trying-feedback-smallest_change");
  await expect(row).toContainText("3 of 8 results");
  await expect(row).toContainText("A verdict is likely in about 5 weeks at the current pace.");
  await expect(row.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
  await expect(page.getByTestId("trying-planner-name_every_file")).toContainText("A verdict is likely within a week at the current pace.");
  // No wall of identical badges: a gathering row has no state pill.
  await expect(page.locator("#trying").getByText("Gathering results", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("trying-reviewer-model_stronger")).toContainText("Second readings: better on 4 of 9 pull requests, worse on 1.");
  await expect(page.getByTestId("trying-second-reading")).toContainText("On: up to 200,000 tokens a day; 45,500 used today.");
});

test("an admin pins, stops and restores, each after asking", async ({ page }) => {
  const calls = await mockApi(page);
  await page.goto("/learning");
  await page.getByTestId("trying-pin-reviewer-evidence_first").click();
  await expect(page.getByRole("alertdialog")).toContainText("Pin Evidence first?");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  expect(calls).toHaveLength(0);
  await page.getByTestId("trying-pin-reviewer-evidence_first").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Pin" }).click();
  await expect.poll(() => calls.length).toBe(1);
  expect(calls[0]).toMatchObject({ path: "/api/learning/pin", body: { agent: "reviewer", arm: "evidence_first" } });
  await page.getByTestId("trying-stop-coder-model_stronger").click();
  await expect(page.getByRole("alertdialog")).toContainText("Stop Opus 5.5?");
  await page.getByRole("alertdialog").getByRole("button", { name: "Stop" }).click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls[1]).toMatchObject({ path: "/api/learning/strategies/retire", body: { agent: "coder", strategy: "model_stronger" } });
  await page.getByTestId("trying-restore-coder-smallest_change").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Restore" }).click();
  await expect.poll(() => calls.length).toBe(3);
  expect(calls[2]).toMatchObject({ path: "/api/learning/strategies/restore", body: { agent: "coder", strategy: "smallest_change" } });
  await page.getByTestId("trying-pin-coder-standard").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Pin" }).click();
  await expect.poll(() => calls.length).toBe(4);
  expect(calls[3]).toMatchObject({ path: "/api/learning/pin", body: { agent: "coder", arm: "standard" } });
});

test("a member sees the experiments without the controls", async ({ page }) => {
  await mockApi(page, { canManage: false });
  await page.goto("/learning");
  await expect(page.getByTestId("trying-list")).toBeVisible();
  await expect(page.locator("#trying").getByRole("button")).toHaveCount(0);
});

test("a new team: two experiments gathering, and no estimate without recent results", async ({ page }) => {
  await mockApi(page, { kind: "sparse" });
  await page.goto("/learning");
  await expect(page.getByTestId("trying-summary")).toContainText("2 experiments: 2 still gathering results.");
  await expect(page.getByTestId("trying-reviewer-model_stronger")).toContainText("No results in the last 4 weeks, so no estimate yet");
  await expect(page.getByTestId("trying-second-reading")).toContainText("Off. Experiments are judged on live results only.");
  await expect(page.getByTestId("trying-second-reading").getByRole("link", { name: "What they are" })).toHaveAttribute("href", /section=strategies#second-reading$/);
});

test("nothing tried yet, and an older gateway, each say so", async ({ page }) => {
  await mockApi(page, { kind: "empty" });
  await page.goto("/learning");
  await expect(page.getByTestId("trying-empty")).toContainText("Nothing is being tried yet.");
  await page.unrouteAll();
  await mockApi(page, { legacy: true });
  await page.goto("/learning");
  await expect(page.locator("#trying")).toContainText("Update CoderHelm to see what each agent is trying.");
});

for (const kind of ["heavy", "sparse"] as const) {
  for (const [width, height, name] of [
    [1280, 900, "desktop"],
    [390, 844, "phone"],
  ] as const) {
    test(`the section fits at ${name} width with ${kind} data`, async ({ page }) => {
      await mockApi(page, { kind });
      await page.setViewportSize({ width, height });
      await page.goto("/learning");
      const s = page.locator("#trying");
      await expect(page.getByTestId("trying-list")).toBeVisible();
      await page.waitForTimeout(300);
      await noSideways(page);
      fs.mkdirSync(SHOTS_DIR, { recursive: true });
      // The whole page from the section down: an element shot would catch
      // the sticky top bar part way down a long section.
      const top = (await s.boundingBox())?.y ?? 0;
      const full = await page.evaluate(() => document.documentElement.scrollHeight);
      await page.screenshot({ path: path.join(SHOTS_DIR, `trying-${kind}-${width}.png`), fullPage: true, clip: { x: 0, y: Math.max(0, top - 16), width, height: Math.max(200, full - top + 16) } });
    });
  }
}
