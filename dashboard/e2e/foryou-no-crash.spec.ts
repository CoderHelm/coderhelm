import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import { openForYou } from "./foryou-data";
import type { ForYou } from "../src/lib/foryou";

// For you never shows the framework's full error screen. Every shape that
// once crashed the render (a part missing from the page, a kept page from an
// older version, a Jira guess with no name, a poll answered "unchanged") now
// renders what it has, and a part that still fails says so in a line with
// Retry while the rest stays. Invented data: the bookstore's team.

const DIR = process.env.E2E_SHOTS_DIR;
type Cut = (b: ForYou) => void;
const loose = (b: ForYou) => b as unknown as Record<string, unknown>;

async function shot(page: Page, name: string) {
  if (DIR) await page.screenshot({ path: path.join(DIR, `foryou-no-crash-${name}.png`), fullPage: true });
}

async function open(page: Page, mutate: Cut, extra: { stuck?: "fail" } = {}) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openForYou(page, "busy", undefined, [], { mutate, ...extra });
  await expect(page.locator("[data-testid^=fy-section-], [data-testid=section-failed], [data-testid=fy-ask-github], [data-testid=fy-quiet]").first()).toBeVisible();
  return errors;
}

async function notFramework(page: Page) {
  await expect(page.getByText(/Application error|client-side exception/i)).toHaveCount(0);
  await expect(page.getByTestId("route-error")).toHaveCount(0);
}

const parts: [string, Cut][] = [
  ["no sources", (b) => delete loose(b).sources],
  ["no later", (b) => delete loose(b).later],
  ["no waiting", (b) => delete loose(b).waiting],
  ["no working", (b) => delete loose(b).working],
  ["no stats", (b) => delete loose(b).stats],
  ["no header", (b) => delete loose(b).header],
  ["no sprint", (b) => delete loose(b).sprint],
  // Without its accounts the page cannot tell what is linked: it asks to connect.
  ["no accounts", (b) => delete loose(b).accounts],
  ["no needs lists", (b) => { b.needs = {} as ForYou["needs"]; }],
  ["no layout order", (b) => { delete (b.prefs.layout as unknown as Record<string, unknown>).order; delete (b.prefs.layout as unknown as Record<string, unknown>).hidden; }],
  ["no prefs", (b) => delete loose(b).prefs],
];

for (const [name, cut] of parts) {
  test(`a page with ${name} still draws`, async ({ page }) => {
    const errors = await open(page, cut);
    await notFramework(page);
    expect(errors).toEqual([]);
  });
}

test("a Jira guess with no name is the plain link line, not a crash", async ({ page }) => {
  const errors = await open(page, (b) => {
    b.accounts.jira = { state: "not_linked", name: null, suggestion: { account_id: "557058:x", why: "Seen on BOOK-101" } } as unknown as ForYou["accounts"]["jira"];
    b.sprint = { state: "not_linked", detail: "", meta: null, tickets: [] };
  });
  await notFramework(page);
  await expect(page.getByTestId("fy-link-jira")).toBeVisible();
  await expect(page.getByTestId("jira-link-lead")).toBeVisible();
  expect(errors).toEqual([]);
  await shot(page, "guess-without-name");
});

test("a kept page from before the signals, with its pending flag, draws and looks again", async ({ page }) => {
  let reads = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/foryou") reads += 1;
  });
  const errors = await open(page, (b) => {
    const l = loose(b);
    delete l.later;
    delete l.waiting_summary;
    delete l.suggestion_summary;
    b.kept = { as_of: null, stale: true, signals_pending: true };
  });
  await notFramework(page);
  await expect.poll(() => reads, { timeout: 15_000 }).toBeGreaterThan(1);
  await expect(page.getByRole("heading", { name: /^Also waiting on you/ })).toBeVisible();
  expect(errors).toEqual([]);
  await shot(page, "kept-signals-pending");
});

test("the GitHub broker down: the part says it is slow and retrying, the rest stays", async ({ page }) => {
  const errors = await open(page, (b) => {
    b.sources = [{ name: "Pull requests", read: "failed", detail: "GitHub didn't answer in time" }];
    b.needs = { reviews: [], suggested_reviews: [], returned: [], asks: [] } as ForYou["needs"];
    b.waiting = [];
    b.working = b.working.filter((w) => !w.waiting_on_you);
    b.header = { needs: 0, working: b.working.length, waiting: 0 };
    b.stats.waiting_on_you = { count: 0, oldest: null };
  });
  await notFramework(page);
  await expect(page.getByTestId("fy-sources")).toContainText("Pull requests couldn’t be read just now, so something may be missing. This page looks again by itself.");
  await expect(page.getByTestId("fy-sources")).not.toContainText("didn't answer in time");
  await expect(page.getByTestId("fy-quiet")).toContainText("couldn\u2019t be checked");
  await expect(page.getByTestId("fy-quiet")).not.toContainText("You’re clear");
  await expect(page.getByRole("heading", { name: /^Your sprint/ })).toBeVisible();
  expect(errors).toEqual([]);
  await shot(page, "broker-down");
});

test("a poll answered 'unchanged' keeps the page, and so does an empty answer", async ({ page }) => {
  await page.clock.install();
  const errors = await open(page, (b) => {
    b.version = "v1";
  });
  const first = await page.getByTestId("fy-section-needs").textContent();
  // Next read: nothing moved (304). Then an answer that is not a page at all.
  let n = 0;
  await page.route((u) => u.pathname === "/api/foryou", (route) => {
    n += 1;
    return n === 1 ? route.fulfill({ status: 304 }) : route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  for (let i = 0; i < 3; i++) await page.clock.fastForward(61_000);
  await expect.poll(() => n).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId("fy-section-needs")).toHaveText(first ?? "");
  await notFramework(page);
  expect(errors).toEqual([]);
});

test("a row that cannot draw fails alone, says so, and is reported without personal data", async ({ page }) => {
  const reports: Record<string, unknown>[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/client-errors") reports.push(JSON.parse(r.postData() || "{}"));
  });
  // An object where the row's title belongs: React cannot draw it.
  await open(page, (b) => {
    (b.needs.reviews[0] as unknown as Record<string, unknown>).title = { oops: "dana@example.com" };
  });
  await notFramework(page);
  const failed = page.getByTestId("section-failed").first();
  await expect(failed).toContainText("load this part");
  await expect(failed.getByTestId("section-retry")).toBeVisible();
  // The other sections are still there.
  await expect(page.getByTestId("fy-section-sprint")).toBeVisible();
  await expect.poll(() => reports.length).toBeGreaterThan(0);
  const r = reports[0];
  expect(Object.keys(r).sort()).toEqual(["build", "component", "kind", "message", "route"]);
  expect(r.kind).toBe("render");
  expect(String(r.component)).toMatch(/^foryou:/);
  // One route whether the site is served with its trailing slash or without.
  expect(r.route).toBe("/foryou");
  expect(JSON.stringify(r)).not.toContain("dana@example.com");
  await shot(page, "section-failed");
  // Retry tries to draw it again (it still cannot: the line stays).
  await failed.getByTestId("section-retry").click();
  await expect(page.getByTestId("section-failed").first()).toBeVisible();
});

test("an unhandled rejection is reported", async ({ page }) => {
  const reports: Record<string, unknown>[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/client-errors") reports.push(JSON.parse(r.postData() || "{}"));
  });
  await open(page, () => undefined);
  await page.evaluate(() => { setTimeout(() => { void Promise.reject(new Error("The stock sync broke for dana@example.com")); }, 0); });
  await expect.poll(() => reports.length).toBe(1);
  expect(reports[0].kind).toBe("rejection");
  expect(String(reports[0].message)).not.toContain("dana@example.com");
});
