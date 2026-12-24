import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { skipLanding } from "./needs-data";
import { mockWideApi } from "./wide-data";
import type { RunPlace } from "../src/lib/run-place";
import { openPage } from "./open-page";
import { openForYou } from "./foryou-data";
import { openCourse } from "./navigator-data";
import { VOYAGE_ID, mockVoyage, voyage } from "./voyages-page-data";
import { bothThemes } from "./theme-shots";

// Where each run runs, on the first page after sign-in: the chip on every
// row, the line that says what runs now, and the place filter in the address.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
bothThemes();

const now = Date.now();
const iso = (mins: number) => new Date(now - mins * 60_000).toISOString();

const MINE: RunPlace = { place: "local", step: "coding", mine: true, person_name: "Dana Ortiz", machine_name: "Dana's MacBook", machine_os: "macos", waits: false };
const SAMS: RunPlace = { place: "local", step: "coding", mine: false, person_name: "Sam Lee", machine_os: "macos", waits: false };
const CLOUD: RunPlace = { place: "cloud", step: "coding", mine: false, waits: false };

interface Row {
  run_id: string;
  status: string;
  title: string;
  place: RunPlace | null;
  [k: string]: unknown;
}

let n = 0;
function run(status: string, title: string, place: Row["place"], over: Record<string, unknown> = {}): Row {
  n += 1;
  const ticket = `FWY-${200 + n}`;
  return { run_id: `01RUNWHERE${String(n).padStart(4, "0")}`, status, ticket_source: "jira", ticket_id: ticket, title, repo: n % 3 ? "fernway/checkout-web" : "fernway/orders-api", created_at: iso(4 + n * 17), current_pass: "implement", duration_s: status === "running" ? null : 300 + n * 61, trigger: { kind: "jira", label: "Jira", ref: ticket }, place, ...over };
}

const HEAVY: Row[] = [
  run("running", "Add gift cards to the cart", MINE),
  run("running", "Save an address during checkout", { ...MINE, step: "planning" }),
  run("running", "Show delivery windows on the order page", SAMS),
  run("running", "Rate limit the coupon endpoint", CLOUD),
  run("running", "Email a receipt after a refund", { ...MINE, waits: true }),
  run("running", "Choose the repository for a stock alert", null, { current_pass: "triage" }),
  run("awaiting_ci", "Sort the cart by the date an item was added", { ...MINE, step: "done" }),
  run("running", "Send the packing slip to the printer", { ...SAMS, place: "cloud", step: "checking" }),
  run("merged", "Retry a failed payment once", { ...MINE, place: "cloud", step: "done", moved_from: "local" }),
  run("merged", "Keep the filter when a shopper goes back", { ...SAMS, step: "done", person_name: "Alexandria Montgomery", machine_os: "linux" }),
  run("failed", "Import the winter catalog", { ...CLOUD, step: "done" }),
  run("merged", "Round prices the same way on every page", { ...SAMS, step: "done", person_name: "Kim Park", machine_os: "wsl" }),
];
const HEAVY_NOW = { mine: 2, local: 3, cloud: 2, waiting: 1, waiting_mine: 1, macs: false, my_macs: true };
const SPARSE: Row[] = [run("running", "Add a size guide to the product page", MINE, { created_at: iso(6) })];
const SPARSE_NOW = { mine: 1, local: 1, cloud: 0, waiting: 0, waiting_mine: 0, macs: true, my_macs: true };

const ACTIVE = ["pending", "queued", "running"];

/** The runs list as the server answers it: filtered by status and place. */
async function mock(page: Page, rows: Row[], running: unknown): Promise<string[]> {
  const asked: string[] = [];
  await mockWideApi(page);
  // On a phone the first visit opens For you; these are about the runs.
  await skipLanding(page);
  // A quiet shell, so the pictures are of the runs: no notice, limits far off.
  const quiet: Record<string, unknown> = {
    "/api/me": { user_id: "u_self", team_id: "t_1", github_login: "dana-ortiz", name: "Dana Ortiz", email: "dana@fernway.example", avatar_url: "", role: "owner", mfa_enabled: true, flags: { plugins: true } },
    "/api/usage": { month: "2026-01", total_tokens: 0, tokens_in: 0, tokens_out: 0, cache_read_tokens: 0, cache_write_tokens: 0, new_tokens: 0, total_runs: 12, max_tokens: 0, limits_legacy: false, limits: [] },
    "/api/banners": { banners: [] },
    "/api/teams": { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] },
  };
  await page.route((url) => url.pathname in quiet, (route) => route.fulfill({ json: quiet[new URL(route.request().url()).pathname] }));
  await page.route(
    (url) => url.pathname === "/api/runs",
    (route) => {
      const q = new URL(route.request().url()).searchParams;
      asked.push(q.toString());
      const status = (q.get("status") ?? "").split(",").filter(Boolean);
      const runs = rows.filter((r) => (!status.length || status.includes(r.status)) && (!q.get("where") || r.place?.place === q.get("where")));
      return route.fulfill({ json: { runs, next: null, scanned: rows.length, running } });
    },
  );
  return asked;
}

const row = (page: Page, title: string) => page.getByTestId("run-row").filter({ hasText: title });
const chip = (page: Page, title: string) => row(page, title).getByTestId("run-place");

test("every row says where its run runs, in the viewer's own terms", async ({ page }) => {
  await mock(page, HEAVY, HEAVY_NOW);
  await openPage(page, "/");
  await expect(page.getByTestId("run-row")).toHaveCount(HEAVY.length);

  await expect(chip(page, "Add gift cards")).toContainText("Your Mac");
  await expect(chip(page, "Add gift cards")).toHaveAttribute("title", "Runs on your Mac (Dana's MacBook)");
  await expect(chip(page, "Show delivery windows")).toContainText("Sam's Mac");
  await expect(chip(page, "Rate limit the coupon")).toContainText("Cloud");
  await expect(chip(page, "Email a receipt")).toContainText("Waiting for your Mac");
  await expect(row(page, "Email a receipt")).not.toContainText("Running");
  await expect(chip(page, "Keep the filter")).toContainText("Alexandria's Linux machine");
  // The step that runs now is in the cloud; the hover says who wrote the code.
  await expect(chip(page, "Send the packing slip")).toHaveAttribute("title", "Written on Sam's Mac, now being checked in CoderHelm's cloud");
  await expect(chip(page, "Retry a failed payment")).toHaveAttribute("title", "Started on your Mac (Dana's MacBook), then moved to CoderHelm's cloud");
  // Not decided: nothing, never "Cloud" as a guess.
  await expect(row(page, "Choose the repository")).toBeVisible();
  await expect(chip(page, "Choose the repository")).toHaveCount(0);
  // A screen reader gets the sentence, once.
  await expect(chip(page, "Add gift cards").locator(".sr-only")).toHaveText("Runs on your Mac (Dana's MacBook)");
  await expect(chip(page, "Add gift cards").locator("[aria-hidden=true]").last()).toHaveText("Your Mac");
});

test("the running line filters the list from the keyboard, and the place stays in the address", async ({ page }) => {
  const asked = await mock(page, HEAVY, HEAVY_NOW);
  await openPage(page, "/");
  const line = page.getByTestId("running-now");
  await expect(line).toHaveText("Right now: 3 on machines (2 on yours), 2 in the cloud, 1 waiting for your Mac");

  await line.getByRole("button", { name: "2 in the cloud" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/status=active/);
  await expect(page).toHaveURL(/where=cloud/);
  await expect(page.getByTestId("run-row")).toHaveCount(2);
  expect(asked.at(-1)).toContain("where=cloud");
  expect(asked.at(-1)).toContain(`status=${encodeURIComponent(ACTIVE.join(","))}`);

  // Kept through a reload, and Back undoes it.
  await page.reload();
  await expect(page.getByTestId("run-row")).toHaveCount(2);
  await expect(page.getByTestId("where-filter")).toContainText("In the cloud");
  await page.goBack();
  await expect(page.getByTestId("run-row")).toHaveCount(HEAVY.length);

  await page.getByTestId("where-filter").click();
  await page.getByRole("option", { name: "On machines" }).click();
  await expect(page).toHaveURL(/where=local/);
  await expect(chip(page, "Rate limit the coupon")).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page).not.toHaveURL(/where=/);
});

test("a server that sends no place shows no place and no line", async ({ page }) => {
  await mock(page, SPARSE.map(({ place: _place, ...r }) => r as Row), undefined);
  await openPage(page, "/");
  await expect(page.getByTestId("run-row")).toHaveCount(1);
  await expect(page.getByTestId("run-place")).toHaveCount(0);
  await expect(page.getByTestId("running-now")).toHaveCount(0);
});

for (const [name, rows, running] of [["heavy", HEAVY, HEAVY_NOW], ["sparse", SPARSE, SPARSE_NOW]] as const) {
  for (const width of [1440, 390]) {
    test(`pictures: ${name} at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await mock(page, rows, running);
      await openPage(page, "/");
      await expect(page.getByTestId("run-place").first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await page.screenshot({ path: path.join(SHOTS_DIR, `runs-where-${name}-${width}.png`), fullPage: true });
    });
  }
}

test("the docs picture of the runs list", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await mock(page, HEAVY, HEAVY_NOW);
  await openPage(page, "/");
  await expect(page.getByTestId("run-place").first()).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS_DIR, "runs-by-place.png") });
});

// The same chip on every other list of runs.

test("For you's work with CoderHelm says where it runs", async ({ page }) => {
  await openForYou(page, "busy", { width: 1440, height: 900 }, [], {
    mutate: (b) => {
      b.working[0].place = MINE;
      if (b.working[1]) b.working[1].place = CLOUD;
    },
  });
  await expect(page.getByTestId("fy-work").first().getByTestId("run-place")).toContainText("Your Mac");
  await page.screenshot({ path: path.join(SHOTS_DIR, "foryou-where-1440.png"), fullPage: true });
});

test("Navigator's cards and Who runs what name a teammate's Mac by the person, not the machine", async ({ page }) => {
  await openCourse(page, "scrum", { width: 1440, height: 900 }, [], {
    mutate: (d) => {
      d.items.slice(0, 3).forEach((it, i) => {
        it.runs_on = { executor: i === 2 ? "cloud" : "local", person_name: i ? "Sam Lee" : "Dana Ortiz", task: 2, of: 5 };
        it.place = [MINE, SAMS, CLOUD][i];
      });
    },
  });
  const where = page.getByTestId("navigator-where");
  await expect(where).toContainText("Your Mac");
  await expect(where).toContainText("Sam's Mac");
  await expect(where).not.toContainText("machine name");
  await page.screenshot({ path: path.join(SHOTS_DIR, "navigator-where-1440.png"), fullPage: true });
});

test("a voyage item with a run says where that run is", async ({ page }) => {
  await mockVoyage(page);
  const v = voyage();
  await page.route(
    (url) => url.pathname === `/api/voyages/${VOYAGE_ID}`,
    (route) => (route.request().method() === "GET" ? route.fulfill({ json: { ...v, run_places: { run_517: { ...MINE, step: "checking", place: "cloud" }, run_518: SAMS } } }) : route.fallback()),
  );
  await openPage(page, `/voyages/detail?id=${VOYAGE_ID}&tab=items`);
  await expect(page.locator('[data-testid="run-place"][data-place="cloud"]').first()).toHaveAttribute("title", /^Written on your Mac/);
  await expect(page.locator('[data-testid="run-place"][data-place="local"]').first()).toContainText("Sam's Mac");
});
