import { expect, test } from "@playwright/test";
import { ago, openForYou, type Sent } from "./foryou-data";
import type { StuckSlice } from "../src/lib/foryou";

// For you paints from its own read; Navigator's stuck work and the plans
// and findings arrive after it, each into its own place, and a slow one
// never holds the page. Invented data: the bookstore's team.

const stuckRow = {
  key: "course:BOOK-131:no_activity", group: "fix" as const, kind: "no_activity", label: "Nothing started", where: "BOOK-131",
  title: "BOOK-131", why: "Assigned to you 9 days ago and nothing has started.", since: ago(9 * 24 * 60), who: null,
  action: { label: "Open", href: "https://acme.atlassian.net/browse/BOOK-131" }, href: "https://acme.atlassian.net/browse/BOOK-131", ticket: "BOOK-131",
};

const slice = (over: Partial<StuckSlice> = {}): StuckSlice => ({ state: "ok", detail: "", items: [stuckRow], later: [], as_of: ago(0), stale: false, ...over });

test("the page paints before Navigator's slice arrives, which then lands in the list", async ({ page }) => {
  const sent: Sent[] = [];
  const asked: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname.startsWith("/api/foryou")) asked.push(u.pathname + u.search);
  });
  await openForYou(page, "busy", undefined, sent, { stuck: slice(), stuckDelay: 4_000 });
  // The rows of the page itself are there while Navigator is still being read.
  await expect(page.getByText("Show gift card balance on the order page").first()).toBeVisible({ timeout: 3_000 });
  await expect(page.getByTestId("fy-more-loading")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Needs a fix/ })).toHaveCount(0);
  // Then the slice arrives, and the loading line goes.
  await expect(page.getByRole("heading", { name: /Needs a fix/ })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("BOOK-131").first()).toBeVisible();
  await expect(page.getByTestId("fy-more-loading")).toHaveCount(0);
  // Its own request: the page's read carries none of it.
  expect(asked.filter((a) => a.startsWith("/api/foryou/stuck"))).toEqual(["/api/foryou/stuck"]);
});

test("Navigator failing says so in a line and leaves the page whole", async ({ page }) => {
  await openForYou(page, "busy", undefined, [], { stuck: "fail" });
  await expect(page.getByText("Show gift card balance on the order page").first()).toBeVisible();
  await expect(page.getByTestId("fy-sources")).toBeVisible();
  await expect(page.getByTestId("fy-sources")).toContainText("Navigator");
  await expect(page.getByTestId("fy-more-loading")).toHaveCount(0);
});

test("a kept read of Navigator is shown with its age and asked for again", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.pathname === "/api/foryou/stuck") asked.push(u.search);
  });
  await openForYou(page, "busy", undefined, [], { stuck: slice({ stale: true, as_of: ago(7) }) });
  await expect(page.getByText("BOOK-131").first()).toBeVisible();
  // The kept slice came first; the page then asked Navigator again.
  await expect.poll(() => asked).toEqual(["", "?fresh=1"]);
});

test("a stuck item already on the page is not listed twice, and the others are", async ({ page }) => {
  const twin = { ...stuckRow, key: "course:BOOK-101:run_stalled", ticket: "BOOK-101", where: "BOOK-101", title: "BOOK-101", href: "https://acme.atlassian.net/browse/BOOK-101", why: "A stalled run of the stock sync." };
  await openForYou(page, "busy", undefined, [], { stuck: slice({ items: [stuckRow, twin] }) });
  // One row arrives (BOOK-131); the twin of a question already on the page does not.
  await expect(page.getByRole("heading", { name: /Needs a fix\s*1\b/ })).toBeVisible();
});
