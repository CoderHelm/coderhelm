import { expect, test, type Page } from "@playwright/test";
import { mockOverview } from "./prs-overview-mock";
import { oldAnswer, overview, rows, SCENARIOS, type Scenario } from "./prs-overview-data";
import { countsAgree, durWords } from "../src/app/prs/overview/model";

// The Pull requests overview: one headline, the groups biggest lever first,
// the forgotten in one line, the insights (trends behind a click), the age chart and
// the details. Every count agrees with every other one and with the list.

const SIZES = { 1440: { width: 1440, height: 900 }, 1024: { width: 1024, height: 768 }, 390: { width: 390, height: 844 } } as const;

async function open(page: Page, s: Scenario, size: { width: number; height: number } = SIZES[1440]) {
  await page.setViewportSize(size);
  const db = await mockOverview(page, s);
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId(s === "empty" ? "overview-empty" : "overview-body")).toBeVisible();
  return db;
}

/** The trend cards are open under the insights, never behind a click. */
async function openTrends(page: Page) {
  await expect(page.getByTestId("overview-trends")).toBeVisible();
  await expect(page.getByTestId("trends-toggle")).toHaveCount(0);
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

test("what to do next is one list: each group's heading inline, its pull requests one line each", async ({ page }) => {
  const o = overview("normal");
  await open(page, "normal");
  const list = page.getByTestId("groups-list");
  // No grid of boxes: one list, the groups in the server's order.
  const mine = o.groups.filter((g) => !g.moving && g.code !== "draft" && g.code !== "unknown");
  await expect(list.locator("section h3")).toHaveText(mine.map((g) => new RegExp(`^${g.label}\\s*${g.count}$`)));
  const first = mine[0];
  expect(first.code).toBe("ready");
  const ready = page.getByTestId("group-ready");
  await expect(ready.getByTestId("group-why")).toHaveText(first.why);
  // The instruction isn't said twice: the group's "act" sentence is gone.
  if (first.act) await expect(ready).not.toContainText(first.act);
  // "Ready to merge" never reads as approved when nobody approved it.
  await expect(ready).toContainText("reviewed by nobody");
  const rows = ready.getByTestId("group-pr");
  await expect(rows).toHaveCount(first.prs.length);
  const p = first.prs[0];
  const row = rows.first();
  await expect(row).toContainText(p.title);
  // The org is shared, so the key drops it; the whole key is on hover.
  await expect(row.getByTestId("pr-key")).toHaveText(p.key.replace(/^acme\//, ""));
  await expect(row.getByTestId("pr-key")).toHaveAttribute("title", p.key);
  await expect(row.getByTestId("pr-note")).toHaveText(p.note!);
  await expect(row.getByTestId("pr-who")).toHaveText(`@${p.owner}`);
  // One button, opening GitHub in a new tab.
  const merge = row.getByRole("link", { name: `Merge ${p.key} on GitHub` });
  await expect(merge).toHaveText("Merge");
  await expect(merge).toHaveAttribute("href", p.url!);
  await expect(merge).toHaveAttribute("target", "_blank");
  // Each group's button says what to do there.
  await expect(page.getByTestId("group-review").getByTestId("pr-action").first()).toHaveText("Review");
  await expect(page.getByTestId("group-checks_failing").getByTestId("pr-action").first()).toHaveAttribute("href", /\/checks$/);
  // CoderHelm's own pull request with conflicts copies the comment that asks it to fix them.
  await expect(page.getByTestId("group-conflicts").getByTestId("copy-ask").first()).toHaveAttribute("aria-label", /@coderhelm fix conflicts/);
  // Every row is one line wide: as tall as a single row of text and its button.
  for (const h of await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeLessThan(56);
});

test("on a phone each row is two lines at most", async ({ page }) => {
  await open(page, "big", SIZES[390]);
  const rows = page.getByTestId("groups-list").getByTestId("group-pr");
  for (const h of await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeLessThan(100);
  // A status shows whole, or not at all: never cut, neither across nor down.
  const seen = await labels(page);
  expect(seen.filter((l) => l.state === "whole").length).toBeGreaterThan(10);
  expect(seen.filter((l) => l.state === "cut")).toEqual([]);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
});

/** Each status label on the page: whole, cut, or out of sight behind its line's edge. */
function labels(page: Page) {
  return page.getByTestId("pr-note").evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect();
      let [top, bottom, left, right] = [r.top, r.bottom, r.left, r.right];
      for (let p = e.parentElement; p && p.tagName !== "LI"; p = p.parentElement) {
        const b = p.getBoundingClientRect();
        if (getComputedStyle(p).overflow === "visible" || getComputedStyle(p).display === "contents") continue;
        [top, bottom, left, right] = [Math.max(top, b.top), Math.min(bottom, b.bottom), Math.max(left, b.left), Math.min(right, b.right)];
      }
      const none = bottom - top <= 0.5 || right - left <= 0.5;
      const whole = bottom - top > r.height - 0.5 && right - left > r.width - 0.5 && e.scrollWidth <= e.clientWidth;
      return { text: e.textContent, state: none ? "none" : whole ? "whole" : "cut" };
    }),
  );
}

test("on a phone a status too long for its line is left out whole", async ({ page }) => {
  const long = "integration-tests / checkout and payments on every supported browser fails";
  await mockOverview(page, () => {
    const o = overview("big");
    o.groups.find((g) => g.code === "checks_failing")!.prs[0].note = long;
    return o;
  });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("group-pr").first()).toBeVisible();
  const seen = await labels(page);
  expect(seen.find((l) => l.text === long)?.state).toBe("none");
  expect(seen.filter((l) => l.state === "cut")).toEqual([]);
});

test("titles lose their commit prefixes and keep the ticket key, muted", async ({ page }) => {
  await mockOverview(page, () => {
    const o = overview("normal");
    o.groups[0].prs[0].title = "SHOP-12: fix(cart): round the total per currency";
    o.groups[0].prs[1].title = "feat(search)!: Keep the query after a reload";
    return o;
  });
  await page.goto("/prs/overview?org=acme");
  const rows = page.getByTestId("group-ready").getByTestId("group-pr");
  await expect(rows.nth(0).getByRole("link").first()).toHaveText("SHOP-12Round the total per currency");
  await expect(rows.nth(0).getByRole("link").first().locator("span")).toHaveText("SHOP-12");
  await expect(rows.nth(1).getByRole("link").first()).toHaveText("Keep the query after a reload");
  // The full title stays on hover.
  await expect(rows.nth(1).locator("div").first()).toHaveAttribute("title", "feat(search)!: Keep the query after a reload");
});

test("N more opens the rest of a group in place, and the list stays one link away", async ({ page }) => {
  const o = overview("big");
  await open(page, "big");
  const g = o.groups.find((x) => x.more > 0 && !x.moving)!;
  const group = page.getByTestId(`group-${g.code}`);
  await expect(group.getByTestId("group-pr")).toHaveCount(g.prs.length);
  await expect(group.getByTestId("group-more")).toHaveText(`${g.more} more`);
  await group.getByTestId("group-more").click();
  await expect(group.getByTestId("group-pr")).toHaveCount(g.count);
  await expect(page).toHaveURL(/\/prs\/overview/);
  await expect(group.getByTestId("group-more")).toHaveText("Show fewer");
  await group.getByTestId("group-list").click();
  await expect(page).toHaveURL(new RegExp(`/prs/?\\?.*status=${g.code}`));
  await expect(page.getByTestId("prs-filter-chip")).toContainText(g.label);
});

test("the merge rate says what it leaves out, and each count opens its list", async ({ page }) => {
  const r = overview("normal").better.rate!;
  await open(page, "normal");
  await openTrends(page);
  await expect(page.getByTestId("rate-text")).toHaveText(r.text);
  await expect(page.getByTestId("rate-rest")).toContainText(`${r.now.dropped} were dropped (${r.before.dropped} before)`);
  await expect(page.getByTestId("rate-weekly")).toHaveCount(0);
  await page.getByTestId("overview-details").locator("summary").click();
  await expect(page.getByTestId("details-rate-rule")).toContainText(r.rule);
  await page.getByTestId("fate-dropped").click();
  await expect(page.getByTestId("fate-list-dropped").getByRole("listitem")).toHaveCount(r.closed.filter((c) => c.fate === "dropped").length);
  await page.getByTestId("fate-cleaned_up").click();
  await expect(page.getByTestId("fate-list-cleaned_up")).toContainText("stale clean-up");
  if (r.burst) await expect(page.getByTestId("rate-burst")).toContainText("one clean-up, not a trend");
  // The merged count opens the newest merged, each on GitHub.
  await page.getByTestId("fate-merged").click();
  const merged = page.getByTestId("merged-list").getByTestId("trend-pr");
  await expect(merged).toHaveCount(r.merged_prs!.length);
  await expect(merged.first()).toHaveAttribute("href", r.merged_prs![0].url);
  await expect(merged.first()).toHaveAttribute("target", "_blank");
});

/** How far a card runs past what is in it: a stretched card leaves empty space below its content. */
async function deadSpace(page: Page, testId: string): Promise<number> {
  return page.getByTestId(testId).evaluate((el) => {
    const box = el.getBoundingClientRect();
    const bottom = Math.max(...Array.from(el.querySelectorAll("*")).map((c) => c.getBoundingClientRect().bottom));
    return box.bottom - bottom;
  });
}

for (const w of [1440, 390] as const) {
  test(`the trend cards size to what is in them at ${w}, the three aligned at the top`, async ({ page }) => {
    await open(page, "normal", SIZES[w]);
    await openTrends(page);
    for (const t of ["better-rate", "better-speed", "better-open"]) expect(await deadSpace(page, t), t).toBeLessThanOrEqual(24);
    if (w === 1440) {
      const tops = await Promise.all(["better-rate", "better-speed", "better-open"].map(async (t) => (await page.getByTestId(t).boundingBox())!.y));
      expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
    }
  });
}

test("open pull requests: the count opens the list, each week says its count and who was open", async ({ page }) => {
  const p = overview("normal").better.open!;
  await open(page, "normal");
  await openTrends(page);
  const card = page.getByTestId("better-open");
  await expect(card.getByTestId("open-link")).toHaveText(`${p.open} are open`);
  await expect(card.getByTestId("open-link")).toHaveAttribute("href", /\/prs\/?\?org=acme$/);
  await expect(card.getByTestId("open-end")).toHaveCount(2);
  await expect(card.getByTestId("open-tick")).toHaveCount(3);
  const weeks = card.getByTestId("open-week");
  await expect(weeks).toHaveCount(p.series.length);
  const i = p.series.length - 4;
  const wk = p.series[i];
  const day = new Date(`${wk.day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  await weeks.nth(i).focus();
  await expect(page.getByTestId("open-tip")).toContainText(`Week of ${day}: ${wk.open} open`);
  await page.keyboard.press("Enter");
  const prs = page.getByTestId("open-week-prs").getByTestId("trend-pr");
  await expect(prs).toHaveCount(wk.prs!.length);
  await expect(prs.first()).toHaveAttribute("href", wk.prs![0].url);
  await expect(prs.first()).toHaveAttribute("target", "_blank");
  if (wk.more) await expect(page.getByTestId("open-week-prs")).toContainText(`${wk.more} more pull requests aren't listed here.`);
  await card.getByTestId("open-link").click();
  await expect(page).toHaveURL(/\/prs\/?\?org=acme$/);
});

test("how fast: each month opens its slowest pull requests, each on GitHub with how long it took", async ({ page }) => {
  const s = overview("normal").better.speed!;
  await open(page, "normal");
  await openTrends(page);
  const months = page.getByTestId("better-speed").getByTestId("speed-month");
  await expect(months).toHaveCount(s.series.length);
  const last = s.series[s.series.length - 1];
  await months.last().click();
  await expect(months.last()).toHaveAttribute("aria-expanded", "true");
  const prs = page.getByTestId("speed-prs").getByTestId("trend-pr");
  await expect(prs).toHaveCount(last.prs!.length);
  await expect(prs.first()).toHaveText(last.prs![0].title);
  await expect(prs.first()).toHaveAttribute("href", last.prs![0].url);
  await expect(prs.first()).toHaveAttribute("target", "_blank");
  await expect(page.getByTestId("speed-prs")).toContainText(last.prs![0].key);
});

test("merged and kept: the number, the change, CoderHelm's share, each week on hover and opened", async ({ page }) => {
  const k = overview("normal").kept!;
  await open(page, "normal");
  const sec = page.getByTestId("overview-kept");
  await expect(sec.getByTestId("kept-number")).toHaveText(String(k.avg! < 10 ? Math.round(k.avg! * 10) / 10 : Math.round(k.avg!)));
  await sec.getByTestId("kept-what").locator("summary").click();
  await expect(sec.getByTestId("kept-text")).toContainText(k.text);
  await expect(sec.getByTestId("kept-change")).toHaveText(k.change);
  await expect(sec.getByTestId("kept-ai")).toHaveText(k.ai!.text);
  await expect(sec.getByTestId("kept-tone")).toHaveText(k.tone === "better" ? "Better" : k.tone === "worse" ? "Worse" : "Steady");
  await expect(sec.getByTestId("kept-settling")).toBeVisible();
  await expect(sec.getByTestId("kept-measured")).toContainText("Not measured before");
  const weeks = sec.getByTestId("kept-week");
  await expect(weeks).toHaveCount(k.weeks.length);
  const i = k.weeks.findIndex((w) => w.undone > 0 && w.settled);
  const wk = k.weeks[i];
  await weeks.nth(i).hover();
  await expect(page.getByTestId("kept-tip")).toContainText(`${wk.people + wk.coderhelm} kept`);
  await expect(page.getByTestId("kept-tip")).toContainText(`${wk.people} by people, ${wk.coderhelm} by CoderHelm`);
  await weeks.nth(i).click();
  const prs = page.getByTestId("kept-week-prs").getByTestId("trend-pr");
  await expect(prs).toHaveCount(wk.prs.length);
  await expect(prs.first()).toHaveAttribute("href", wk.prs[0].url);
  await expect(prs.first()).toHaveAttribute("target", "_blank");
  // The undone come first, with what undid them.
  await expect(page.getByTestId("kept-week-prs").locator("li").first()).toContainText(wk.prs[0].undone!.key);
  // The rework counts open their pull requests.
  const r = k.rework!;
  await expect(page.getByTestId("rework-text")).toHaveText(r.text);
  await page.getByTestId("rework-people").click();
  await expect(page.getByTestId("rework-prs").getByTestId("trend-pr")).toHaveCount(r.people.prs.length);
  await expect(page.getByTestId("kept-detail").locator("p")).toHaveCount(2);
  await expect(page.getByTestId("kept-detail")).toContainText(k.detail.split(". ")[0]);
  await expect(page.getByTestId("speed-first").first()).toBeVisible();
  // Plain words under each bar, wrapping, never only in a tooltip.
  const sp = k.speed!.people!;
  const words = page.getByTestId("speed-people").getByTestId("speed-words");
  await expect(words).toContainText(`Usually merged within ${durWords(sp.half_secs)} (the middle pull request). Most (9 in 10) within ${durWords(sp.p90_secs)}.`);
  await expect(words).toContainText(`First review by a person: usually within ${durWords(sp.first_review_secs)}`);
  await expect(words).toContainText(`Out of ${sp.merged} merged in the last ${k.speed!.days} days.`);
  expect((await page.getByTestId("kept-speed").innerText()).toLowerCase()).not.toContain("half");
  const clipped = await words.evaluate((el) => Array.from(el.querySelectorAll("p")).some((p) => p.scrollWidth > p.clientWidth + 1));
  expect(clipped).toBe(false);
});

test("merged and kept, too little history: it says so and draws the weeks it has", async ({ page }) => {
  const k = overview("one").kept!;
  await open(page, "one");
  await expect(page.getByTestId("kept-empty")).toHaveText(k.text);
  await expect(page.getByTestId("kept-number")).toHaveCount(0);
  await expect(page.getByTestId("kept-tone")).toHaveCount(0);
  await expect(page.getByTestId("kept-week")).toHaveCount(k.weeks.length);
});

test("an older server without the new fields: no headline, plain months and weeks, nothing broken", async ({ page }) => {
  await mockOverview(page, () => {
    const o = overview("normal");
    delete o.kept;
    delete o.insights;
    delete o.better.rate!.merged_prs;
    for (const x of o.better.speed!.series) delete x.prs;
    for (const x of o.better.open!.series) {
      delete x.prs;
      delete x.more;
    }
    return o;
  });
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("overview-body")).toBeVisible();
  await expect(page.getByTestId("overview-kept")).toHaveCount(0);
  await expect(page.getByTestId("fate-merged")).toHaveCount(0);
  await expect(page.getByTestId("speed-month")).toHaveCount(0);
  await expect(page.getByTestId("open-link")).toBeVisible();
  await page.getByTestId("open-week").last().focus();
  await expect(page.getByTestId("open-tip")).toContainText("open");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("open-week-panel")).toHaveCount(0);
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

test("the age chart's legend matches its marks: the same shape in the same colour, for every group drawn", async ({ page }) => {
  await open(page, "normal");
  const card = page.getByTestId("ages-card");
  await expect(card.getByTestId("age-dot").first()).toBeAttached();
  // Each mark and each legend key as "<status> <shape> <colour>".
  const read = (loc: import("@playwright/test").Locator, attr: string) =>
    loc.evaluateAll(
      (els, a) =>
        els.map((el) => {
          const s = el.querySelector("[data-shape]")!;
          return [el.getAttribute(a)!, `${s.getAttribute("data-shape")} ${getComputedStyle(s).color}`] as const;
        }),
      attr,
    );
  const marks = await read(card.getByTestId("age-dot"), "data-status");
  const keys = new Map(await read(card.locator("[data-legend-status]"), "data-legend-status"));
  expect(marks.length).toBeGreaterThan(0);
  for (const [status, mark] of marks) expect(keys.get(status), `${status}'s legend`).toBe(mark);
  // The bar's key is the bar's own segment colour.
  const bar = page.getByTestId("overview-bar");
  const segs = await bar.locator("[aria-hidden=true] > div").evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  const swatches = await bar.locator("[data-swatch]").evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  expect(swatches).toEqual(segs);
});

for (const width of [1280, 390]) {
  test(`the age chart at ${width} wide: marks of the same age sit apart, not on top of each other`, async ({ page }) => {
    await open(page, "normal", { width, height: 1400 });
    const card = page.getByTestId("ages-card");
    await expect(card.getByTestId("age-dot").first()).toBeAttached();
    const at = await card.locator("[data-testid=age-dot] [data-shape]").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }),
    );
    let closest = Infinity;
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) closest = Math.min(closest, Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y));
    expect(closest).toBeGreaterThanOrEqual(8);
  });
}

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
  await expect(page.getByRole("heading", { name: "Insights" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Open pull requests by where they are" })).toBeVisible();
  await expect(page.getByRole("group", { name: /how long they have been open/i })).toBeVisible();
});

test("insights: a headline, its evidence and what would help, each opening its pull requests in place", async ({ page }) => {
  const ins = overview("normal").insights!;
  expect(ins.items.length).toBeGreaterThan(0);
  expect(ins.items.length).toBeLessThanOrEqual(5);
  await open(page, "normal");
  const items = page.getByTestId("insight");
  await expect(items).toHaveCount(ins.items.length);
  for (const [i, it] of ins.items.entries()) {
    await expect(items.nth(i).getByTestId("insight-headline")).toHaveText(it.headline);
    await expect(items.nth(i).getByTestId("insight-evidence")).toHaveText(it.evidence);
    await expect(items.nth(i).getByTestId("insight-help")).toContainText(it.help);
  }
  // No person is named as the cause of a change.
  await expect(page.getByTestId("overview-insights")).not.toContainText(" gave ");
  // No scorecards or verdict chips inside the insights.
  await expect(page.getByTestId("overview-insights").getByTestId("better-rate")).toHaveCount(0);
  await expect(page.getByTestId("overview-insights")).not.toContainText("Worse");
  const first = ins.items[0];
  const toggle = items.first().getByTestId("insight-toggle");
  await expect(toggle).toHaveText(`See the ${first.count} pull requests`);
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  const prs = items.first().getByTestId("insight-prs").getByTestId("trend-pr");
  await expect(prs).toHaveCount(first.prs.length);
  await expect(prs.first()).toHaveText(first.prs[0].title);
  await expect(prs.first()).toHaveAttribute("href", first.prs[0].url);
  await expect(prs.first()).toHaveAttribute("target", "_blank");
  await expect(items.first().getByTestId("insight-prs")).toContainText(first.prs[0].note);
  await toggle.click();
  await expect(items.first().getByTestId("insight-prs")).toHaveCount(0);
  // The trends are open below, never behind a click.
  await openTrends(page);
  await expect(page.getByTestId("better-rate")).toBeVisible();
  await expect(page.getByTestId("better-speed")).toBeVisible();
  await expect(page.getByTestId("better-open")).toBeVisible();
});

test("insights: nothing unusual is said in one line, with the trends still open", async ({ page }) => {
  await mockOverview(page, () => ({ ...overview("normal"), insights: { days: 30, items: [], empty: "Nothing unusual in the last 30 days." } }));
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("insights-empty")).toHaveText("Nothing unusual in the last 30 days.");
  await expect(page.getByTestId("insight")).toHaveCount(0);
  await openTrends(page);
});

test("insights: every one leads with its figure and draws its chart, with the week and value on hover", async ({ page }) => {
  const ins = overview("normal").insights!;
  await open(page, "normal");
  const items = page.getByTestId("insight");
  for (const [i, it] of ins.items.entries()) {
    const row = items.nth(i);
    const f = it.figure!;
    await expect(row.getByTestId("insight-figure")).toContainText(f.now_label);
    if (f.was != null) await expect(row.getByTestId("insight-figure")).toContainText("vs ");
    expect(it.chart, it.kind).toBeTruthy();
    await expect(row.getByTestId("insight-chart")).toHaveAttribute("data-kind", it.chart!.kind);
    await expect(row.getByTestId("insight-chart").locator("svg[role=img]")).toHaveAttribute("aria-label", new RegExp(it.chart!.series[0].points.length > 3 ? "Week of" : it.chart!.series[0].points[0].label));
    await expect(row.getByTestId("insight-last")).toBeVisible();
    if (it.chart!.series.length > 1) {
      for (const s of it.chart!.series) await expect(row.getByTestId("insight-legend")).toContainText(s.name);
    }
  }
  // Hovering a week names it and its value.
  const hit = items.first().getByTestId("insight-chart-hit");
  await hit.nth((await hit.count()) - 1).hover();
  await expect(page.getByTestId("insight-tip")).toContainText(/Week of|months|year/);
  // The figure reads first: bigger than the headline sentence.
  const big = await items.first().getByTestId("insight-figure").locator("span").first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  const head = await items.first().getByTestId("insight-headline").evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(big).toBeGreaterThan(head);
});

test("trends: each month of how fast pull requests merge names its value, and on hover says how many merged", async ({ page }) => {
  const s = overview("normal").better.speed!;
  await open(page, "normal");
  const rows = page.getByTestId("better-speed").getByTestId("speed-row");
  await expect(rows).toHaveCount(s.series.length);
  for (const [i, x] of s.series.entries()) await expect(rows.nth(i)).toContainText(x.label);
  await rows.first().hover();
  await expect(page.getByTestId("speed-tip")).toContainText(`${s.series[0].merged} merged`);
});

for (const w of [1440, 390] as const) {
  test(`insights fit the width at ${w}, nothing cut or overflowing`, async ({ page }) => {
    await open(page, "normal", SIZES[w]);
    const sec = page.getByTestId("overview-insights");
    await sec.scrollIntoViewIfNeeded();
    await sec.getByTestId("insight-toggle").first().click();
    const over = await sec.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return Array.from(el.querySelectorAll("*")).filter((c) => c.getBoundingClientRect().right > r.right + 1).length;
    });
    expect(over).toBe(0);
  });
}

test("a check that waits on something outside the code shows its cause on the row", async ({ page }) => {
  await open(page, "big");
  const o = overview("big");
  const g = o.groups.find((x) => x.code === "checks_failing")!;
  const shown = new Set(g.prs.map((p) => p.key));
  const all = rows("big");
  const rest = all.filter((r) => r.status === "checks_failing" && !shown.has(r.key));
  expect(rest.length).toBeGreaterThanOrEqual(3);
  const cause = "`E2E` waits on a change outside this repository: keep `panel` in the CDN cache key (in the acme-infra repository).";
  rest[0].next = { code: "checks_wait_outside", text: `${cause} Make that change there. No code change on this branch fixes it.`, from: ["person:mara"] };
  rest[1].next = { code: "checks_wait_outside", text: "", from: ["person:mara"] };
  rest[2].next = { ...rest[2].next, code: "checks_failing" };
  await page.route(/\/api\/prs\?/, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ prs: rest, total: rest.length, next: null }) }));
  const group = page.getByTestId("group-checks_failing");
  await group.getByTestId("group-more").click();
  const row = (key: string) => group.getByTestId("group-pr").filter({ has: page.locator(`[data-testid="pr-key"][title="${key}"]`) });
  const note = row(rest[0].key).getByTestId("pr-note");
  await expect(note).toHaveText("Cause outside the code");
  await expect(row(rest[0].key).getByTestId("pr-cause")).toHaveText(`${cause.replace(/`/g, "")} Make that change there. No code change on this branch fixes it.`);
  await expect(row(rest[1].key).getByTestId("pr-note")).toHaveText("Cause outside the code");
  await expect(row(rest[1].key).getByTestId("pr-cause")).toHaveCount(0);
  await expect(row(rest[2].key).getByTestId("pr-note")).toHaveText(/fails$/);
  await expect(row(rest[2].key).getByTestId("pr-cause")).toHaveCount(0);
  await expect(row(rest[0].key).getByTestId("copy-ask")).toHaveCount(0);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    if (width === 390) expect((await labels(page)).filter((l) => l.state === "cut").map((l) => l.text)).toEqual([]);
    await row(rest[0].key).getByTestId("pr-cause").scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    if (process.env.E2E_SHOTS_DIR) await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/prs-outside-${width}.png` });
  }
});
