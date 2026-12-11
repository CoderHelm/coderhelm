import { expect, test, type Page } from "@playwright/test";
import { mockOverview } from "./prs-overview-mock";
import { oldAnswer, overview, rows, SCENARIOS, type Scenario } from "./prs-overview-data";
import { countsAgree } from "../src/app/prs/overview/model";

// The Pull requests overview: one headline, the groups biggest lever first,
// the forgotten in one line, whether it is getting better, the age chart and
// the details. Every count agrees with every other one and with the list.

const SIZES = { 1440: { width: 1440, height: 900 }, 1024: { width: 1024, height: 768 }, 390: { width: 390, height: 844 } } as const;

async function open(page: Page, s: Scenario, size: { width: number; height: number } = SIZES[1440]) {
  await page.setViewportSize(size);
  const db = await mockOverview(page, s);
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId(s === "empty" ? "overview-empty" : "overview-body")).toBeVisible();
  return db;
}

test("the fixtures, written by the server, agree with themselves and with the list", () => {
  for (const s of SCENARIOS) {
    const o = overview(s);
    expect(countsAgree(o), s).toBe(true);
    const r = rows(s).filter((x) => x.status);
    expect(r.length, s).toBe(o.total);
    for (const g of o.groups) expect(r.filter((x) => x.status === g.code).length, `${s} ${g.code}`).toBe(g.count);
    expect(r.filter((x) => x.status === "forgotten").length, s).toBe(o.forgotten?.count ?? 0);
    expect(o.ages.dots.length, s).toBe(Math.min(o.total, 400));
  }
});

test("the headline, the bar, the groups and the age chart say the same counts", async ({ page }) => {
  const o = overview("normal");
  await open(page, "normal");
  await expect(page.getByTestId("headline-text")).toHaveText(o.headline.text);
  await expect(page.getByTestId("headline-detail")).toHaveText(o.headline.detail);
  for (const g of o.groups) {
    await expect(page.getByTestId(`bar-${g.code}`)).toContainText(String(g.count));
    await expect(page.getByTestId(`group-${g.code}`).getByTestId("group-count").first()).toHaveText(String(g.count));
  }
  await expect(page.getByTestId("overview-forgotten")).toContainText(o.forgotten!.text);
  await expect(page.getByTestId("age-dot")).toHaveCount(o.total);
  for (const g of o.groups) await expect(page.locator(`[data-testid="age-dot"][data-status="${g.code}"]`)).toHaveCount(g.count);
});

test("each group names its pull requests, who has to act and how long they waited", async ({ page }) => {
  const o = overview("normal");
  await open(page, "normal");
  const first = o.groups[0];
  expect(first.code).toBe("ready");
  const card = page.getByTestId("group-ready");
  await expect(card).toContainText(first.why);
  await expect(card.getByTestId("group-pr")).toHaveCount(first.prs.length);
  await expect(card).toContainText(first.prs[0].title);
  await expect(card.getByRole("link", { name: /^Merge .* on GitHub$/ }).first()).toHaveAttribute("href", first.prs[0].url!);
  // "Ready to merge" never reads as approved when nobody approved it.
  await expect(card).toContainText("reviewed by nobody");
  // CoderHelm's own pull request with conflicts says the comment that asks it to fix them.
  await expect(page.getByTestId("group-conflicts")).toContainText("@coderhelm fix conflicts");
});

test("a group's count opens the list at the same pull requests", async ({ page }) => {
  const o = overview("big");
  await open(page, "big");
  const g = o.groups.find((x) => x.more > 0)!;
  await page.getByTestId(`group-${g.code}`).getByTestId("group-more").click();
  await expect(page).toHaveURL(new RegExp(`/prs/?\\?.*status=${g.code}`));
  await expect(page.getByTestId("prs-filter-chip")).toContainText(g.label);
});

test("the merge rate says what it leaves out, and each count opens its list", async ({ page }) => {
  const r = overview("normal").better.rate!;
  await open(page, "normal");
  await expect(page.getByTestId("rate-text")).toHaveText(r.text);
  await expect(page.getByTestId("rate-rest")).toHaveText(r.rest);
  await page.getByTestId("overview-details").locator("summary").click();
  await expect(page.getByTestId("details-rate-rule")).toContainText(r.rule);
  await page.getByTestId("fate-dropped").click();
  await expect(page.getByTestId("fate-list-dropped").getByRole("listitem")).toHaveCount(r.closed.filter((c) => c.fate === "dropped").length);
  await page.getByTestId("fate-cleaned_up").click();
  await expect(page.getByTestId("fate-list-cleaned_up")).toContainText("stale clean-up");
  if (r.burst) await expect(page.getByTestId("rate-burst")).toContainText("one clean-up, not a trend");
  // The three cards stay one height whatever is opened.
  const hs = await Promise.all(["better-rate", "better-speed", "better-open"].map(async (t) => (await page.getByTestId(t).boundingBox())!.height));
  expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(1);
});

test("nothing a person reads says p85, cycle time, stage or scope", async ({ page }) => {
  for (const s of ["normal", "big"] as Scenario[]) {
    await open(page, s);
    await page.getByTestId("overview-details").locator("summary").click();
    const text = (await page.getByTestId("prs-overview").innerText()).toLowerCase();
    for (const w of ["p50", "p85", "p95", "cycle time", "stage", "scope", "log scale", "percentile"]) expect(text, `${s}: ${w}`).not.toContain(w);
  }
});

test("sparse: nothing open, one open, all ready", async ({ page }) => {
  await open(page, "empty");
  await expect(page.getByTestId("overview-empty")).toBeVisible();
  await open(page, "one");
  await expect(page.getByTestId("headline-text")).toHaveText(overview("one").headline.text);
  await expect(page.getByTestId("age-dot")).toHaveCount(1);
  await open(page, "ready");
  await expect(page.getByTestId("headline-text")).toHaveText("All 3 open pull requests can be merged right now.");
  await expect(page.getByTestId("overview-forgotten")).toHaveCount(0);
});

test("old links still open the page: a window, an old stage on the list", async ({ page }) => {
  await mockOverview(page, "normal");
  await page.goto("/prs/overview?org=acme&window=28d");
  await expect(page.getByTestId("headline-text")).toBeVisible();
  await page.goto("/prs?org=acme&stage=first_review");
  await expect(page.getByTestId("prs-filter-chip")).toContainText("Waiting for first review");
});

test("an older backend's answer reads as not served yet, never a broken page", async ({ page }) => {
  await mockOverview(page, () => oldAnswer() as never);
  await page.goto("/prs/overview");
  await expect(page.getByTestId("overview-not-served")).toBeVisible();
});

test("the age chart: every dot names its pull request and opens it, by keyboard too", async ({ page }) => {
  const o = overview("normal");
  await open(page, "normal");
  const d = o.ages.dots[0];
  const dot = page.getByTestId("age-dot").filter({ has: page.locator("circle") }).and(page.getByLabel(`${d.title}, ${d.key}`, { exact: false })).first();
  await dot.focus();
  await expect(page.getByTestId("age-tip")).toContainText(d.title);
  await expect(page.getByTestId("age-tip")).toContainText(d.label);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/prs\/?\?.*pr=/);
});

for (const [w, size] of Object.entries(SIZES)) {
  for (const s of ["one", "normal", "big"] as Scenario[]) {
    test(`${s} fits ${w} wide with no sideways scroll`, async ({ page }) => {
      await open(page, s, size);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over).toBeLessThanOrEqual(1);
      const body = await page.getByTestId("overview-body").boundingBox();
      expect(body!.width).toBeLessThanOrEqual(size.width);
    });
  }
}

test("a phone opens on the headline, never scrolled down", async ({ page }) => {
  await open(page, "normal", SIZES[390]);
  await page.waitForTimeout(500);
  const scrolled = await page.evaluate(() => Math.max(window.scrollY, ...Array.from(document.querySelectorAll("main, main *")).map((e) => e.scrollTop)));
  expect(scrolled).toBe(0);
  await expect(page.getByTestId("headline-text")).toBeInViewport();
});

test("landmarks and names for a screen reader", async ({ page }) => {
  await open(page, "normal");
  await expect(page.getByRole("heading", { level: 2, name: overview("normal").headline.text })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What to do next" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Is it getting better" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Open pull requests by where they are" })).toBeVisible();
  await expect(page.getByRole("group", { name: /how long they have been open/i })).toBeVisible();
});
