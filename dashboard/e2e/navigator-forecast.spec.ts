import { expect, test, type Page } from "@playwright/test";
import { openCourse, type CourseOpts } from "./navigator-data";
import { fromHere } from "./navigator-week";

// The count in the headline is an average anyone can check from what the page
// shows: what is done, plus what past sprints went on to finish from this
// point, no more than what is open now. These tests do it from the words on
// the page, the way a reader would.

const text = (page: Page, id: string) => page.getByTestId(id).innerText();
const num = (s: string, re: RegExp) => {
  const m = s.match(re);
  expect(m, `${re} in "${s}"`).not.toBeNull();
  return Number(m![1]);
};

async function checkTheForecast(page: Page, whose: RegExp) {
  const card = page.getByTestId("navigator-forecast");
  const basis = await text(page, "navigator-basis");
  const all = await card.innerText();
  const done = num(all, /(\d+) of \d+ done/);
  const total = num(all, /\d+ of (\d+) done/);
  // The line under the headline uses the same numbers as the bars, in words
  // and whole tickets.
  expect(num(basis, /^(\d+) done/)).toBe(done);
  expect(num(basis, /(\d+) still open/)).toBe(total - done);
  expect(basis).toMatch(whose);
  expect(basis).not.toMatch(/a day|\d\.\d/);
  await card.getByText("Sprint by sprint").click();
  const each = (await page.getByTestId("navigator-past").locator("li").allInnerTexts()).map((s) => num(s, /(\d+) more$/));
  expect(num(basis, /last (\d+) sprints/)).toBe(each.length);
  expect([Math.min(...each), Math.max(...each)]).toEqual([num(basis, /finish (\d+)/), num(basis, /(\d+) more/)]);
  const counted = each.map((n) => Math.min(n, total - done));
  const reached = done + Math.round(counted.reduce((a, b) => a + b, 0) / counted.length);
  const late = page.locator('[data-fact="late"]');
  expect(num(await late.innerText(), /(\d+)/), "what is likely late is the rest").toBe(total - reached);
  const headline = await text(page, "navigator-headline");
  if (reached === total) {
    expect(headline).toMatch(new RegExp(`^All ${total}\\b`));
    await expect(page.getByTestId("navigator-badge")).toHaveText("On track");
  } else {
    expect(num(headline, /^About (\d+) of/)).toBe(reached);
    expect(num(headline, /(\d+) probably won/)).toBe(total - reached);
    await expect(page.getByTestId("navigator-badge")).toHaveText("At risk");
    // The list of late tickets holds as many as the headline says.
    await late.click();
    const main = page.getByTestId("navigator-main");
    // A long column folds: open every one.
    while (await main.getByTestId("navigator-show-more").count()) await main.getByTestId("navigator-show-more").first().click();
    await expect(main.getByTestId("navigator-card")).toHaveCount(total - reached);
  }
  const range = page.getByTestId("navigator-range");
  if (Math.min(...counted) < Math.max(...counted)) {
    await expect(range).toHaveText(`Most likely between ${done + Math.min(...counted)} and ${done + Math.max(...counted)}.`);
  } else {
    await expect(range).toHaveCount(0);
  }
}

const CASES: [string, CourseOpts, string, RegExp][] = [
  ["everyone's sprint at risk", {}, "/navigator?view=everyone", /in its last \d+ sprints the team went on to finish/],
  ["the viewer's own tickets", {}, "/navigator?view=mine", /in your last \d+ sprints you went on to finish/],
  ["a sprint on track, with more finished before than is open now", { week: { forecast: "ok" } }, "/navigator?view=everyone", /the team went on/],
  ["the viewer's own, some sprints past what is open", { tweak: (d) => Object.assign(d.forecast, fromHere(2, 6, [9, 11, 4, 1, 7, 8], true), { at_risk: d.forecast.at_risk.slice(0, 1) }) }, "/navigator?view=mine", /you went on to finish 1 to 11 more/],
];

for (const [name, opts, path, whose] of CASES) {
  for (const width of [1440, 390]) {
    test(`the headline, the words, the bar and the late list agree: ${name}, ${width} wide`, async ({ page }) => {
      await openCourse(page, "week", { width, height: 900 }, [], opts, path);
      await checkTheForecast(page, whose);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "nothing runs off the side").toBeLessThanOrEqual(0);
    });
  }
}

test("without each ticket's date there is no list of sprints, only the words", async ({ page }) => {
  await openCourse(page, "week", undefined, [], {
    tweak: (d) => {
      d.forecast.pace = { state: "ok", sprints: 3, past: null };
      d.forecast.basis = "6 done and 42 still open. The team finished 28 to 41 tickets in each of its last 3 sprints. Spread evenly over a sprint, that is 9 to 14 more from here.";
    },
  }, "/navigator?view=everyone");
  await expect(page.getByTestId("navigator-basis")).toContainText("Spread evenly over a sprint");
  await expect(page.getByTestId("navigator-past")).toHaveCount(0);
});

test("until the finished tickets are read there is no done count and no forecast, never a zero", async ({ page }) => {
  await openCourse(page, "week", undefined, [], { week: { forecast: "undone" } }, "/navigator?view=everyone");
  const card = page.getByTestId("navigator-forecast");
  await expect(page.getByTestId("navigator-badge")).toHaveText("No forecast yet");
  await expect(page.getByTestId("navigator-headline")).toHaveText("42 tickets are still open, with 3 of 9 working days left.");
  await expect(page.getByTestId("navigator-basis")).toHaveText("Done tickets aren't counted yet, so there is no forecast.");
  await expect(card).toContainText("42 open");
  await expect(card).not.toContainText(/\b0\b/);
  const done = page.locator('[data-testid="navigator-column"][data-stage="done"]');
  await expect(done).toContainText("Done tickets aren\u2019t counted yet.");
  await expect(done.locator("h3")).toHaveText(/\?$/);
});

test("an answer from a server that never read the finished tickets says so, never 0 of them", async ({ page }) => {
  await openCourse(page, "week", { width: 1440, height: 900 }, [], {
    tweak: (d) => {
      d.items = d.items.filter((i) => ["to_plan", "ready", "building", "in_review"].includes(i.stage));
      const total = d.items.length;
      d.forecast = { total, done: 0, likely_done: 0, at_risk: [], by_stage: { building: total }, basis: "Building takes about unknown." } as never;
    },
  }, "/navigator?view=everyone");
  await expect(page.getByTestId("navigator-badge")).toHaveText("No forecast yet");
  await expect(page.getByTestId("navigator-headline")).toContainText(/^\d+ tickets are still open/);
  const card = page.getByTestId("navigator-forecast");
  await expect(card).not.toContainText(/\b0 of\b|probably won|unknown/);
  await expect(page.locator('[data-fact="late"]')).toContainText("?");
});

test("real words: code in a title, one length for a wait, short repository names, and no own name on Mine", async ({ page }) => {
  const tweak: CourseOpts["tweak"] = (d) => {
    const i = d.items.find((x) => x.assignee.kind === "person")!;
    i.title = "Add a check to `shop doctor`";
    i.stage = "in_review";
    i.waits_on = [];
    i.status_line = "acme/web#482 has waited 130 working days for a review since it was opened (reviews here usually start within 4 working days (for this team, 85% within 3.8 days)). No one has been asked to review it.";
    d.stuck = [{ key: i.key, kind: "review_waiting", since: "2026-01-05T09:00:00Z", reason: i.status_line } as never];
    d.suggestions = [];
  };
  await openCourse(page, "week", { width: 1440, height: 900 }, [], { tweak }, "/navigator?view=everyone");
  const row = page.getByTestId("navigator-stuck");
  await expect(row.locator("h3 code")).toHaveText("shop doctor");
  await expect(row).toContainText("web#482 has waited 130 working days");
  await expect(row).not.toContainText(/acme\/web#482|for \d+d/);
  const key = await row.getAttribute("data-key");
  const card = page.locator(`[data-testid="navigator-card"][data-key="${key}"]`);
  await page.locator('[data-testid="navigator-filter"][data-filter="stuck"]').click();
  await expect(card).toContainText("web#482 has waited 130 working days for a review since it was opened.");
  await expect(card).not.toContainText("No one has been asked");
  await openCourse(page, "week", { width: 1440, height: 900 }, [], {}, "/navigator?view=mine");
  const mine = page.getByTestId("navigator-card").filter({ hasNotText: "CoderHelm" }).first();
  await expect(mine).toBeVisible();
  await expect(page.getByTestId("navigator-main")).not.toContainText("Dana Ortiz");
});

test("Mine counts plans from your tickets everywhere, even when the answer holds the team's list", async ({ page }) => {
  let mine: string[] = [];
  await openCourse(page, "week", { width: 1440, height: 900 }, [], {
    tweak: (d) => {
      const waiting = d.items.filter((i) => i.stage === "to_plan" || i.stage === "ready").slice(0, 2);
      mine = waiting.map((i) => i.key);
      for (const i of waiting) Object.assign(i, { stage: "to_plan", waits_on: [] });
      d.items = [...waiting, ...d.items.filter((i) => i.stage === "building").slice(0, 1)];
      d.unplanned = [...mine, ...Array.from({ length: 26 }, (_, n) => `ACME-${900 + n}`)];
      d.unplanned_count = d.unplanned.length;
      d.stuck = [];
      d.suggestions = [];
    },
  }, "/navigator?view=mine");
  await expect(page.locator('[data-fact="noplan"]')).toContainText("2");
  expect(mine).toHaveLength(2);
  await expect(page.getByTestId("navigator-unplanned").locator("h3")).toHaveText("2 of 3 tickets have no plan yet");
  await expect(page.locator("main")).not.toContainText("28");
  await expect(page.getByText("Needs a plan first.")).toHaveCount(2);
});

test("a ticket better for a person says so as For you does, and Plan them leaves it out", async ({ page }) => {
  let keys: string[] = [];
  await openCourse(page, "week", { width: 1440, height: 900 }, [], {
    tweak: (d) => {
      const three = d.items.filter((i) => i.stage === "to_plan" || i.stage === "ready").slice(0, 3);
      // The give sheet reads everyone's tickets too: the page's own read decides the keys.
      if (!keys.length) keys = three.map((i) => i.key);
      for (const i of three) Object.assign(i, { stage: "to_plan", waits_on: [] });
      three[0].for_person = "Security work is a judgment call.";
      Object.assign(d, { items: three, unplanned: keys.slice(1), unplanned_count: 2, stuck: [], suggestions: [], waves: [] });
    },
  }, "/navigator?view=mine");
  await expect(page.locator('[data-fact="noplan"]')).toContainText("2");
  const row = page.getByTestId("navigator-unplanned");
  await expect(row.locator("h3")).toHaveText("2 of 3 tickets have no plan yet");
  await expect(row).toContainText("1 more is better for you, so it is left out.");
  const card = page.locator(`[data-testid=navigator-card][data-key="${keys[0]}"]`);
  await expect(card.getByTestId("navigator-for-person")).toHaveText("Better for you");
  await expect(card.getByTestId("navigator-noplan")).toHaveCount(0);
  await expect(page.getByText("Better for you.", { exact: true })).toBeVisible();
  await expect(page.getByText("Needs a plan first.")).toHaveCount(2);
  await page.getByTestId("navigator-unplanned-plan").click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText(keys[1]);
  await expect(sheet).not.toContainText(keys[0]);
  await page.keyboard.press("Escape");
  await card.click();
  await expect(page.getByTestId("navigator-plan")).toContainText("Better for a person. Security work is a judgment call.");
});

test("a conflict's title is the two tickets and which goes first; the files are under Why, each once", async ({ page }) => {
  const files = ["infra/prod.tf", "infra/staging.tf", "infra/dns.tf"];
  await openCourse(page, "week", { width: 1440, height: 900 }, [], {
    tweak: (d) => {
      const [a, b] = d.items.map((i) => i.key);
      d.stuck = [];
      // As an older server words it, one file twice.
      d.suggestions = [{
        id: "sg-conflict", kind: "order", keys: [a, b], text: `${a} and ${b} both change ${[...files, files[0]].join(", ")}: do ${b} first`,
        why: `${a} and ${b} both change ${files[0]}.`, evidence: files.map((path) => ({ text: `${a} and ${b} both change ${path}`, repo: "acme/infra", path })),
        action: { kind: "add_rule", label: `Do ${b} first`, payload: {} },
      } as never];
    },
  }, "/navigator?view=everyone");
  const row = page.locator('[data-testid="navigator-suggestion"][data-id="sg-conflict"]');
  await expect(row.locator("h3")).toHaveText(/^Do ACME-\d+ before ACME-\d+$/);
  await expect(row.getByTestId("navigator-why")).toHaveText("Both change the same 3 files.");
  await expect(row.getByText(files[0])).toBeHidden();
  await row.getByText("Why", { exact: true }).click();
  await expect(row.getByText(files[0])).toHaveCount(1);
  await expect(row.getByText(files[0])).toBeVisible();
});
