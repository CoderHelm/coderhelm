import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import path from "node:path";
import type { EpicDiscovery, Item, Voyage, VoyageList, VoyageSummary } from "../src/lib/voyages";
import { MILESTONES, breakdownVoyage, iso, mockVoyages } from "./voyages-data";
import { bothThemes } from "./theme-shots";

bothThemes();

// The team's open Jira epics in Voyages: while CoderHelm reads them the
// page says so (never "Start your first voyage"), then each epic is a row
// with its key, status, issues, progress and last read, marked "Synced
// with Jira"; one opens to its issues with Start. Invented team fernway,
// project FWY. With VOYAGE_SHOTS_DIR set it also takes the shots.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const DIR = process.env.VOYAGE_SHOTS_DIR;
/** A time this many minutes before now (the page counts "synced 3 min ago" from the real clock). */
const before = (mins: number) => new Date(Date.now() - mins * 60_000).toISOString();
const zero = { merged: 0, running: 0, stuck: 0, needs_answer: 0, waiting: 0, not_started: 0, dropped: 0 };

const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

function epicRow(id: string, key: string, title: string, status: string, children: number, merged: number, minsAgo: number): VoyageSummary {
  return {
    id, priority: 0, title, state: "breakdown", health: "none", owner: "", owner_name: "", repos: ["fernway/checkout-web"], tracker_text: `Jira ${key}`,
    total: children, merged, done_outside: merged, started: false, counts: { ...zero, merged, waiting: children - merged }, needs: [], waits_on: [], forecast_text: "No forecast yet", forecast_sub: "Forecast once it starts",
    epic: { key, url: `https://fernway.atlassian.net/browse/${key}`, status, children, last_synced_at: before(minsAgo), sync: "in_sync", from_jira: true },
  };
}

const ROWS: VoyageSummary[] = [
  epicRow("v_e511", "FWY-511", "Saved addresses at checkout", "In Progress", 4, 1, 3),
  epicRow("v_e540", "FWY-540", "Gift card balance on the account page", "To Do", 2, 0, 3),
  epicRow("v_e562", "FWY-562", "Refund status emails", "To Do", 0, 0, 3),
];

const READY: EpicDiscovery = { state: "ready", found: 3, read_at: before(3), projects: ["FWY"] };
const READING: EpicDiscovery = { state: "reading", text: "Reading your Jira epics. Each open epic becomes a voyage with its issues as items; nothing runs until you start it.", projects: ["FWY"] };

function list(voyages: VoyageSummary[], epics: EpicDiscovery, planning = voyages.length): VoyageList {
  return { can_reorder: true, capacity: [], counts: { active: 0, planning, done: 0, archived: 0 }, done_recently: [], voyages, jira_epics: epics };
}

function epicItem(n: number, key: string, title: string, state: Item["state"]): Item {
  return {
    id: `t${n}`, n: `1.${n}`, key, title, repo: "fernway/checkout-web", size: "medium", milestone_id: "m1", order: n, state, readiness: state === "merged" ? undefined : "ready",
    depends_on: [], done_when: [], touches: [], covers: [], origin: "jira", assignee: n === 2 ? "Sam Lee" : undefined,
    ticket: { tracker: "jira", key, url: `https://fernway.atlassian.net/browse/${key}`, linked: true },
    status_line: state === "merged" ? "Done in Jira: no pull request from CoderHelm" : undefined,
  };
}

function epicVoyage(state: Voyage["state"] = "breakdown"): Voyage {
  return breakdownVoyage({
    id: "v_e511", title: "Saved addresses at checkout", state, owner: "", owner_name: "", repos: ["fernway/checkout-web"], from_jira_epic: "FWY-511",
    settings: { ...breakdownVoyage().settings, tracker: { jira: true, github: false, jira_project: "FWY", jira_epic: "FWY-511" } },
    milestones: [{ ...MILESTONES[0], title: "Saved addresses at checkout" }],
    items: [
      epicItem(1, "FWY-512", "Addresses API: list, add, edit, remove", "merged"),
      epicItem(2, "FWY-513", "Address picker on the shipping step", "waiting"),
      epicItem(3, "FWY-514", "Preselect the default address", "waiting"),
      epicItem(4, "FWY-515", "Save a new address from checkout", "waiting"),
    ],
    questions: [], requirements: [], sources: [], risks: [], waves: [], shape: undefined,
    sync: { status: "in_sync", mode: "two_way", parent_key: "FWY-511", parent_url: "https://fernway.atlassian.net/browse/FWY-511", children: 4, last_synced_at: before(3), epic_title: "Saved addresses at checkout", epic_status: "In Progress", last_change: "" },
  });
}

/** The list answers from `state.list`; Start moves the voyage to running. */
async function mock(page: Page, first: VoyageList) {
  const db = await mockVoyages(page, { voyages: { v_e511: epicVoyage() } });
  const state = { list: first, asked: 0, started: 0 };
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/voyages", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    state.asked += 1;
    const tab = new URL(route.request().url()).searchParams.get("tab") ?? "active";
    const l = state.list;
    return json(route, tab === "planning" ? l : { ...l, done_recently: [], voyages: l.voyages.filter((v) => v.state !== "breakdown") });
  });
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/voyages/v_e511/start", async (route) => {
    state.started += 1;
    db.voyages.v_e511 = { ...epicVoyage("running"), started_at: iso(0) };
    return json(route, db.voyages.v_e511);
  });
  return state;
}

async function axe(page: Page, include: string) {
  const r = await new AxeBuilder({ page }).include(include).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

async function shot(page: Page, name: string) {
  if (!DIR) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(DIR, `${name}.png`), fullPage: true });
}

test("while the first read runs the page says so, then the epics are there", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  const state = await mock(page, list([], READING, 0));
  await page.goto("/voyages");
  const reading = page.getByTestId("reading-epics");
  await expect(reading).toContainText("Reading your Jira epics");
  await expect(page.getByTestId("first-voyage")).toHaveCount(0);
  await expect(page.getByText("Start your first voyage")).toHaveCount(0);
  await axe(page, '[data-testid="reading-epics"]');
  await shot(page, "jira-epics-reading-1440");
  // The read finishes: the page looks again by itself and opens on Planning.
  state.list = list(ROWS, READY);
  await expect(page).toHaveURL(/tab=planning/, { timeout: 10_000 });
  await expect(page.getByTestId("voyage-row")).toHaveCount(3);
  await expect(page.getByTestId("reading-epics")).toHaveCount(0);
});

test("each epic is a row: key, status, issues, progress, last read and the Jira mark", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mock(page, list(ROWS, READY));
  await page.goto("/voyages");
  await expect(page).toHaveURL(/tab=planning/);
  const rows = page.getByTestId("voyage-row");
  await expect(rows).toHaveCount(3);
  const first = rows.nth(0);
  await expect(first.getByRole("link", { name: "Saved addresses at checkout" })).toHaveAttribute("href", /^\/voyages\/detail\/?\?id=v_e511$/);
  // In step with Jira is the normal case: only a clash or a failing sync gets a mark.
  await expect(first.getByTestId("voyage-epic-mark")).toHaveCount(0);
  await expect(first.getByTestId("voyage-epic")).toContainText("Jira FWY-511");
  await expect(first).toContainText("In Progress");
  await expect(first).toContainText("4 issues");
  await expect(first).toContainText(/synced \d+ min ago|synced just now/);
  await expect(first.getByRole("link", { name: /FWY-511/ })).toHaveAttribute("href", "https://fernway.atlassian.net/browse/FWY-511");
  // One status, and done is done: never "Not started" beside "1 of 4 merged".
  await expect(first.getByTestId("voyage-health")).toHaveText("Not started");
  await expect(first.getByTestId("voyage-progress")).toHaveText("1 of 4 done");
  await expect(first.getByTestId("voyage-forecast")).toHaveText("No forecast yet · Forecast once it starts");
  await expect(first).not.toContainText("merged");
  await expect(rows.nth(2)).toContainText("0 issues");
  await expect(page.getByTestId("epics-note")).toHaveCount(0);
  await expect(page.getByTestId("first-voyage")).toHaveCount(0);
  await axe(page, '[data-testid="voyage-rows"]');
  await shot(page, "jira-epics-list-1440");
  await page.setViewportSize(PHONE);
  await expect(rows.nth(0).getByTestId("voyage-epic")).toBeVisible();
  await shot(page, "jira-epics-list-390");
});

test("a failed read is said above the list; no Jira and no voyage is the first voyage", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  const state = await mock(page, list(ROWS, { state: "failing", text: "Jira asked CoderHelm to slow down. Nothing was changed; the next read is after 14:20 UTC.", found: 3 }));
  await page.goto("/voyages?tab=planning");
  await expect(page.getByTestId("epics-note")).toContainText("Your Jira epics couldn’t be read");
  await expect(page.getByTestId("epics-note")).toContainText("Nothing was changed");
  state.list = list([], { state: "none" }, 0);
  await page.goto("/voyages");
  await expect(page.getByTestId("first-voyage")).toContainText("Start your first voyage");
});

test("a voyage from an epic opens on its own page, with its issues in steps, and Start runs it", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  const state = await mock(page, list(ROWS, READY));
  // An old link to the review page lands on the voyage's page.
  await page.goto("/voyages/new?id=v_e511");
  await expect(page).toHaveURL(/\/voyages\/detail\/?\?id=v_e511/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Saved addresses at checkout");
  await expect(page.getByTestId("voyage-health")).toHaveText("Not started");
  await expect(page.getByTestId("voyage-steps")).toHaveCount(0);
  await expect(page.getByTestId("go-create")).toHaveCount(0);
  await expect(page.locator("#plan").getByText("Address picker on the shipping step")).toBeVisible();
  await expect(page.getByTestId("rail-sync").first()).toContainText("FWY-511");
  await axe(page, "main");
  await shot(page, "jira-epic-voyage-1440");
  await page.setViewportSize(PHONE);
  await expect(page.getByTestId("start-voyage")).toBeVisible();
  await shot(page, "jira-epic-voyage-390");
  await page.setViewportSize(DESKTOP);
  await page.getByTestId("start-voyage").click();
  await page.getByTestId("confirm-dialog").getByRole("button", { name: "Start", exact: true }).click();
  await expect.poll(() => state.started).toBe(1);
});

test("Start says why when the voyage can't start", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await mock(page, list(ROWS, READY));
  await page.route((url) => url.hostname === "localhost" && url.pathname === "/api/voyages/v_e511/start", (route) => json(route, { error: "Nothing to run: the voyage has no open items." }, 409));
  await page.goto("/voyages/detail?id=v_e511");
  await page.getByTestId("start-voyage").click();
  await page.getByTestId("confirm-dialog").getByRole("button", { name: "Start", exact: true }).click();
  await expect(page.getByText("Nothing to run: the voyage has no open items.")).toBeVisible();
  await expect(page.getByTestId("start-voyage")).toBeVisible();
});

