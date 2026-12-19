import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import path from "node:path";
import type { Voyage } from "../src/lib/voyages";
import { breakdownVoyage } from "./voyages-data";
import { voyage as runningVoyage } from "./voyages-page-data";
import { bothThemes } from "./theme-shots";

bothThemes();

// A plan becomes a voyage: the plan page's action (it says what happens,
// turns it, then opens the breakdown), the plan once it is a voyage, the
// quiet suggestion on a big plan for each signal, and "Made from plan" on the
// voyage page and the breakdown. Invented team fernway, Dana Ortiz and Sam Lee.

const ID = "PLAN_ADDR";
const NOW = "2026-12-15T14:00:00Z";
const SHOTS = process.env.FROMPLAN_SHOTS_DIR;
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const FROM = { plan_id: ID, title: "Saved addresses at checkout", chat_id: "chat_addr" };

const SUGGESTIONS = {
  tasks: { reason: "Its 9 tasks are more than one run handles well.", signals: ["tasks"] },
  repos: { reason: "It touches 3 repositories: fernway/checkout-web, fernway/stock-reservations-api and fernway/docs.", signals: ["repos"] },
  estimate: { reason: "Its estimate is 6 to 9 runs and about 3.1M tokens, more than one pull request should carry.", signals: ["estimate"] },
} as const;

const TITLES = [
  "Add the saved_addresses table and model",
  "Addresses API: list, add, edit, remove",
  "Address picker on the shipping step",
  "Save a new address from checkout",
  "Preselect the default address",
  "Quote shipping and tax again when the address changes",
  "Addresses page in account settings",
  "Edit and remove an address, with undo",
  "Help article for saved addresses",
];

function plan(extra: Record<string, unknown> = {}) {
  return {
    plan_id: ID,
    title: "Saved addresses at checkout",
    description: "Signed-in shoppers keep addresses and pick one at checkout.",
    repo: "fernway/checkout-web",
    destination: "jira",
    status: "draft",
    state: "drafting",
    task_count: TITLES.length,
    summary: `${TITLES.length} tasks to review`,
    counts: { draft: TITLES.length, queued: 0, working: 0, needs_you: 0, failed: 0, in_review: 0, merged: 0, dropped: 0 },
    created_at: NOW,
    updated_at: NOW,
    chat_id: "chat_addr",
    tasks: TITLES.map((title, i) => ({
      task_id: `T${i + 1}`, plan_id: ID, title, description: `Do: ${title.toLowerCase()}.`, acceptance_criteria: "- It works for a signed-in shopper",
      status: "draft", order: i, repo: i === 0 || i === 1 ? "fernway/stock-reservations-api" : i === 8 ? "fernway/docs" : "fernway/checkout-web", created_at: NOW,
    })),
    criteria: [],
    needs: [],
    estimate: { runs_low: 6, runs_high: 9, tokens_low: 2_100_000, tokens_high: 3_100_000, sample: 40 },
    ...extra,
  };
}

interface Db {
  plan: ReturnType<typeof plan>;
  voyage: Voyage;
  turn: number;
  calls: { method: string; path: string; body: unknown }[];
}

async function mock(page: Page, init: { plan?: Record<string, unknown>; turn?: number; voyage?: Voyage } = {}): Promise<Db> {
  const db: Db = {
    plan: plan(init.plan),
    voyage: init.voyage ?? breakdownVoyage({ id: ID, made_from_plan: FROM }),
    turn: init.turn ?? 200,
    calls: [],
  };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const method = req.method();
    let body: unknown = null;
    try { body = req.postDataJSON(); } catch { body = null; }
    db.calls.push({ method, path: p, body });
    if (p === "/api/me") return json(route, { user_id: "u_dana", team_id: "t_fernway", github_login: "dana-ortiz", name: "Dana Ortiz", email: "dana@fernway.dev", avatar_url: "", role: "admin" });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_fernway", org: "fernway", status: "active", current: true }] });
    if (p === `/api/plans/${ID}` && method === "GET") return json(route, db.plan);
    if (p === `/api/plans/${ID}/voyage` && method === "POST") {
      if (db.turn === 409) return json(route, { error: "This plan is already a voyage." }, 409);
      db.plan = { ...db.plan, voyage_id: ID } as Db["plan"];
      return json(route, db.voyage);
    }
    if (p === `/api/voyages/${ID}`) return json(route, db.voyage);
    return json(route, { error: "not found" }, 404);
  });
  return db;
}

/** Axe on `include`: on the plan page, the header this change adds to (the rest of that page has its own specs). */
async function axe(page: Page, include = "main") {
  const r = await new AxeBuilder({ page }).include(include).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function shot(page: Page, name: string, full = false) {
  if (!SHOTS) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: full });
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const PLAN_PAGE = `/plans/detail?id=${ID}`;

for (const [size, tag] of [[DESKTOP, "desktop"], [PHONE, "phone"]] as const) {
  test.describe(`at ${size.width} wide`, () => {
    test.use({ viewport: size });

    test("turn the plan into a voyage: it says what happens, then opens the breakdown", async ({ page }) => {
      const db = await mock(page, { plan: { voyage_suggestion: SUGGESTIONS.tasks } });
      await page.goto(PLAN_PAGE);
      await expect(page.getByTestId("voyage-suggestion")).toBeVisible();
      await shot(page, `plan-suggestion-${tag}`, true);
      await axe(page, '[data-testid="plan-header"]');
      await page.getByTestId("turn-into-voyage-action").click();
      const dialog = page.getByTestId("turn-into-voyage");
      await expect(dialog).toContainText("Its 9 tasks become items in one milestone, in the same order, with their files, tickets and keys, checks, decisions and chat.");
      await expect(dialog).toContainText("Work already running keeps going.");
      await expect(dialog).toContainText("Nothing is made in Jira or GitHub.");
      await shot(page, `plan-confirm-${tag}`);
      await axe(page, '[data-testid="turn-into-voyage"]');
      // Nothing happens until the yes.
      expect(db.calls.filter((c) => c.method === "POST")).toHaveLength(0);
      await dialog.getByTestId("turn-confirm").click();
      await expect(page).toHaveURL(new RegExp(`/voyages/new/?\\?id=${ID}$`));
      expect(db.calls.filter((c) => c.method === "POST").map((c) => [c.path, c.body])).toEqual([[`/api/plans/${ID}/voyage`, {}]]);
      // The breakdown says where it came from, and links back.
      const from = page.getByTestId("made-from-plan");
      await expect(from).toHaveText("Made from plan Saved addresses at checkout");
      await expect(from.getByRole("link")).toHaveAttribute("href", new RegExp(`/plans/detail/?\\?id=${ID}$`));
      await shot(page, `breakdown-made-from-plan-${tag}`);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });

    test("once it is a voyage, the plan page says so and links to it in place of the action", async ({ page }) => {
      await mock(page, { plan: { voyage_id: ID, voyage_suggestion: SUGGESTIONS.tasks } });
      await page.goto(PLAN_PAGE);
      const note = page.getByTestId("now-a-voyage");
      await expect(note).toContainText("This plan is now a voyage");
      // Still in its breakdown: the link opens the review.
      await expect(note.getByTestId("open-voyage")).toHaveAttribute("href", new RegExp(`/voyages/new/?\\?id=${ID}$`));
      await expect(page.getByTestId("turn-into-voyage-action")).toHaveCount(0);
      await expect(page.getByTestId("voyage-suggestion")).toHaveCount(0);
      await shot(page, `plan-now-a-voyage-${tag}`);
      await axe(page, '[data-testid="plan-header"]');
      expect(await sideways(page)).toBeLessThanOrEqual(0);
    });
  });
}

test("409: already a voyage, so the page just links to it", async ({ page }) => {
  const db = await mock(page, { turn: 409, voyage: runningVoyage({ id: ID, made_from_plan: FROM }) });
  await page.goto(PLAN_PAGE);
  await page.getByTestId("turn-into-voyage-action").click();
  await page.getByTestId("turn-confirm").click();
  await expect(page.getByText("This plan is already a voyage.")).toBeVisible();
  await expect(page).toHaveURL(/\/plans\/detail/);
  const note = page.getByTestId("now-a-voyage");
  await expect(note.getByTestId("open-voyage")).toHaveAttribute("href", new RegExp(`/voyages/detail/?\\?id=${ID}$`));
  expect(db.calls.filter((c) => c.method === "POST")).toHaveLength(1);
});

test("the suggestion shows the signal that fired, for each signal", async ({ page }) => {
  for (const [signal, s] of Object.entries(SUGGESTIONS)) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await mock(page, { plan: { voyage_suggestion: s } });
    await page.goto(PLAN_PAGE);
    const card = page.getByTestId("voyage-suggestion");
    await expect(card).toHaveAttribute("data-signals", signal);
    await expect(card).toContainText("This is big for one pull request. Make it a voyage?");
    await expect(card.getByTestId("voyage-suggestion-reason")).toHaveText(s.reason);
  }
});

test("no suggestion, no card", async ({ page }) => {
  await mock(page);
  await page.goto(PLAN_PAGE);
  await expect(page.getByTestId("plan-header")).toBeVisible();
  await expect(page.getByTestId("voyage-suggestion")).toHaveCount(0);
  // The action is there for any plan.
  await expect(page.getByTestId("turn-into-voyage-action")).toBeVisible();
});

test("Not now hides the suggestion for the session; Make it a voyage opens the same yes", async ({ page }) => {
  await mock(page, { plan: { voyage_suggestion: SUGGESTIONS.repos } });
  await page.goto(PLAN_PAGE);
  await page.getByTestId("suggestion-turn").click();
  await expect(page.getByTestId("turn-into-voyage")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByTestId("suggestion-dismiss").click();
  await expect(page.getByTestId("voyage-suggestion")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("plan-header")).toBeVisible();
  await expect(page.getByTestId("voyage-suggestion")).toHaveCount(0);
});

test("the voyage page says Made from plan, on a desktop and a phone", async ({ page }) => {
  await mock(page, { voyage: runningVoyage({ id: ID, made_from_plan: FROM }) });
  for (const [size, tag] of [[DESKTOP, "desktop"], [PHONE, "phone"]] as const) {
    await page.setViewportSize(size);
    await page.goto(`/voyages/detail?id=${ID}`);
    const from = page.getByTestId("made-from-plan");
    await expect(from).toBeVisible();
    await expect(from).toHaveText("Made from plan Saved addresses at checkout");
    await expect(from.getByRole("link")).toHaveAttribute("href", new RegExp(`/plans/detail/?\\?id=${ID}$`));
    await shot(page, `voyage-made-from-plan-${tag}`);
    await axe(page);
  }
});
