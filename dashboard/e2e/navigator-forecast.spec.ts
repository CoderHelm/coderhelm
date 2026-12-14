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
  const progress = await text(page, "navigator-progress");
  const done = num(progress, /^(\d+) of \d+ done/);
  const total = num(progress, /^\d+ of (\d+) done/);
  // How it is worked out is folded away, one click from the headline.
  const method = page.getByTestId("navigator-method");
  await expect(method.getByTestId("navigator-past")).toBeHidden();
  await method.getByText("How this is worked out").click();
  await expect(method).toContainText(whose);
  const rows = method.getByTestId("navigator-past").locator("tbody tr");
  const each = await rows.evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll("td")].slice(1).map((td) => Number(td.textContent))));
  expect(each.length).toBeGreaterThan(0);
  // "Counts as" is what each sprint finished, no more than what is open now.
  for (const [more, counts] of each) expect(counts).toBe(Math.min(more, total - done));
  const counted = each.map(([, c]) => c);
  const reached = done + Math.round(counted.reduce((a, b) => a + b, 0) / counted.length);
  const headline = await text(page, "navigator-headline");
  const late = page.locator('[data-fact="late"]');
  if (reached === total) {
    expect(headline).toMatch(new RegExp(`^All ${total}\\b`));
    await expect(late).toHaveCount(0);
  } else {
    expect(num(headline, /^Likely (\d+) of/)).toBe(reached);
    expect(num(await late.innerText(), /^(\d+) likely late$/), "what is likely late is the rest").toBe(total - reached);
    await expect(page.getByTestId("navigator-help")).toContainText("Most likely to slip");
    // The list of late tickets holds as many as the headline leaves out.
    await late.click();
    await expect(page).toHaveURL(/show=late/);
    const main = page.getByTestId("navigator-main");
    await expect(main.getByTestId("navigator-card").first()).toBeVisible();
    // A long column folds: open every one.
    while (await main.getByTestId("navigator-show-more").count()) await main.getByTestId("navigator-show-more").first().click();
    await expect(main.getByTestId("navigator-card")).toHaveCount(total - reached);
  }
  // "At least": what all but the fewest of those sprints reached.
  const sorted = [...counted].sort((a, b) => a - b);
  const atLeast = done + sorted[counted.length >= 3 ? 1 : 0];
  const sure = await text(page, "navigator-sure");
  if (atLeast < reached) expect(num(sure, /^At least (\d+) is very likely/)).toBe(atLeast);
  else expect(sure).toMatch(/did at least that well|went on to finish everything/);
  expect(sure).not.toMatch(/\d\.\d/);
  await expect(card).not.toContainText(/At risk|probably won/);
}

const CASES: [string, CourseOpts, string, RegExp][] = [
  ["everyone's sprint at risk", {}, "/navigator?view=everyone", /The team\u2019s finished tickets in its last \d+ sprints/],
  ["the viewer's own tickets", {}, "/navigator?view=mine", /Your finished tickets in Jira, in your last \d+ sprints/],
  ["a sprint on track, with more finished before than is open now", { week: { forecast: "ok" } }, "/navigator?view=everyone", /The team\u2019s finished tickets/],
  ["the viewer's own, some sprints past what is open", { tweak: (d) => Object.assign(d.forecast, fromHere(2, 6, [9, 11, 4, 1, 7, 8], true), { curve: null, at_risk: d.forecast.at_risk.slice(0, 1) }) }, "/navigator?view=mine", /No sprint counts for more than the 6 still open/],
];

for (const [name, opts, path, whose] of CASES) {
  for (const width of [1440, 390]) {
    test(`the headline, the words, the sprints and the late list agree: ${name}, ${width} wide`, async ({ page }) => {
      await openCourse(page, "week", { width, height: 900 }, [], opts, path);
      await checkTheForecast(page, whose);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "nothing runs off the side").toBeLessThanOrEqual(0);
    });
  }
}

test("the chart draws this sprint so far, the past sprints from today and the sprint's tickets, each named", async ({ page }) => {
  await openCourse(page, "week", { width: 1440, height: 900 }, [], {}, "/navigator?view=mine");
  const chart = page.getByTestId("navigator-chart");
  await expect(chart.getByRole("img")).toHaveAttribute("aria-label", /^Tickets done by working day: \d+ of \d+ by today; past sprints went on to about \d+ by the end \(\d+ to \d+\)\. Use the left and right arrow keys to read each day\.$/);
  await expect(chart.getByTestId("navigator-chart-done")).toHaveCount(1);
  await expect(chart.getByTestId("navigator-chart-likely")).toHaveCount(1);
  await expect(chart.getByTestId("navigator-chart-band")).toHaveCount(1);
  await expect(chart.getByTestId("navigator-chart-legend")).toHaveText(/Done so far[^]*Your past sprints from here[^]*Tickets in the sprint/);
  await expect(chart).toContainText("Today");
  // Where the dashed line ends is the headline's number.
  const label = await chart.getByRole("img").getAttribute("aria-label");
  expect(num(label!, /about (\d+) by the end/)).toBe(num(await text(page, "navigator-headline"), /^Likely (\d+) of/));
  // The axis ends on the sprint's last day, the one the headline names, and the dots carry today's count and the headline's.
  const headline = await text(page, "navigator-headline");
  const by = headline.match(/by \w+, (\w+ \d+)\.$/)![1];
  await expect(chart.getByTestId("navigator-chart-tick-last")).toHaveText(by);
  await expect(chart.getByTestId("navigator-chart-end")).toHaveText(String(num(headline, /^Likely (\d+) of/)));
  await expect(chart.getByTestId("navigator-chart-now")).toHaveText(String(num(await text(page, "navigator-progress"), /^(\d+) of/)));
  await expect(chart.getByTestId("navigator-chart-total")).toHaveText(String(num(headline, /of your (\d+) tickets/)));
  await expect(chart.getByTestId("navigator-chart-legend")).toContainText("Range of your past sprints");
  // Everyone's view names the team.
  await openCourse(page, "week", { width: 1440, height: 900 }, [], {}, "/navigator?view=everyone");
  await expect(page.getByTestId("navigator-chart-legend")).toContainText("The team\u2019s past sprints from here");
});

/** The middle of working day `d` of the chart's plot, in page pixels. */
async function dayPoint(page: Page, d: number) {
  const plot = page.getByTestId("navigator-chart-plot");
  const box = (await plot.boundingBox())!;
  const n = await plot.locator("rect[data-day]").count();
  return { x: box.x + ((d + 0.5) / n) * box.width, y: box.y + box.height / 2 };
}

test("hovering any day of the chart shows its numbers, and nothing over the chart takes the pointer", async ({ page }) => {
  await openCourse(page, "week", { width: 1440, height: 900 }, [], {}, "/navigator?view=mine");
  const chart = page.getByTestId("navigator-chart");
  const tip = chart.getByTestId("navigator-chart-tip");
  await expect(tip).toHaveCount(0);
  const total = num(await text(page, "navigator-headline"), /of your (\d+) tickets/);
  // The last day, in the future: projected, with the range of past sprints.
  const n = await chart.locator("rect[data-day]").count();
  const last = await dayPoint(page, n - 1);
  // Whatever is drawn at that spot belongs to the chart's svg, not a label laid over it.
  for (const p of [last, await dayPoint(page, 0)]) {
    const owner = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.closest("svg")?.getAttribute("data-testid") ?? null, [p.x, p.y]);
    expect(owner, "the svg gets the pointer").toBe("navigator-chart-plot");
  }
  await page.mouse.move(last.x, last.y);
  await expect(tip).toBeVisible();
  const said = await tip.innerText();
  expect(said).toMatch(/^\w{3}, \w{3} \d+\n/);
  expect(said).toContain(`About ${num(await text(page, "navigator-headline"), /^Likely (\d+) of/)} done`);
  expect(said).toMatch(/Past sprints: \d+ to \d+/);
  expect(said).toContain(`${total} tickets in the sprint`);
  await expect(chart.getByTestId("navigator-chart-guide")).toBeVisible();
  // A past day says what was done, and leaving the chart hides it.
  const first = await dayPoint(page, 0);
  await page.mouse.move(first.x, first.y);
  await expect(tip).toContainText(/\d+ done/);
  await expect(tip).not.toContainText("Past sprints");
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);
  // The keyboard reads it day by day: focus starts on today, the arrows move.
  await chart.getByTestId("navigator-chart-plot").focus();
  await expect(tip).toContainText("done so far");
  const todayText = await tip.innerText();
  await page.keyboard.press("ArrowRight");
  await expect(tip).toContainText("Past sprints");
  expect(await tip.innerText()).not.toBe(todayText);
  await page.keyboard.press("End");
  await expect(tip).toContainText(`About ${num(await text(page, "navigator-headline"), /^Likely (\d+) of/)} done`);
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true });
  test("a tap on a day shows its numbers", async ({ page }) => {
    await openCourse(page, "week", { width: 390, height: 900 }, [], {}, "/navigator?view=mine");
    const plot = page.getByTestId("navigator-chart-plot");
    await plot.scrollIntoViewIfNeeded();
    const last = await dayPoint(page, (await plot.locator("rect[data-day]").count()) - 1);
    await page.touchscreen.tap(last.x, last.y);
    await expect(page.getByTestId("navigator-chart-tip")).toContainText("Past sprints");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
});

test("a late finisher hears it in one line, and only when the counts say so", async ({ page }) => {
  const late: CourseOpts["tweak"] = (d) => {
    d.forecast.pace!.halves = { second: 41, all: 56, mostly_second: true };
  };
  await openCourse(page, "week", { width: 1440, height: 900 }, [], { tweak: late }, "/navigator?view=mine");
  await expect(page.getByTestId("navigator-late-pattern")).toHaveText("You finish most tickets in the second half of a sprint: 41 of 56 in those sprints.");
  await page.getByText("How this is worked out").click();
  await expect(page.getByTestId("navigator-halves")).toHaveText("41 of the 56 tickets you finished in those sprints were finished in their second half.");
  await openCourse(page, "week", { width: 1440, height: 900 }, [], { tweak: (d) => { d.forecast.pace!.halves = { second: 25, all: 56, mostly_second: false }; } }, "/navigator?view=mine");
  await expect(page.getByTestId("navigator-headline")).toBeVisible();
  await expect(page.getByTestId("navigator-late-pattern")).toHaveCount(0);
});

test("the ticket most likely to slip opens, and counts show only when there is something to open", async ({ page }) => {
  await openCourse(page, "week", { width: 1440, height: 900 }, [], {}, "/navigator?view=everyone");
  const help = page.getByTestId("navigator-help");
  const key = await help.getByRole("button").getAttribute("data-key");
  const card = page.getByTestId("navigator-forecast");
  // No zero is drawn: every count on the card is a number above 0 that opens its tickets.
  for (const t of await page.getByTestId("navigator-fact").allInnerTexts()) expect(num(t, /^(\d+) /)).toBeGreaterThan(0);
  await expect(card).not.toContainText(/\b0 (stuck|with)/);
  await help.getByRole("button").click();
  await expect(page).toHaveURL(new RegExp(`item=${key}`));
});

test("an older server's answer, with no day by day curve and no at least, still reads plainly", async ({ page }) => {
  await openCourse(page, "week", { width: 1440, height: 900 }, [], {
    tweak: (d) => {
      d.forecast.curve = undefined;
      d.forecast.pace = { state: "ok", sprints: 6, yours: true, past: d.forecast.pace!.past };
    },
  }, "/navigator?view=mine");
  await expect(page.getByTestId("navigator-headline")).toHaveText(/^(Likely \d+ of your \d+ tickets|All \d+ of your tickets are likely) done by/);
  await expect(page.getByTestId("navigator-chart")).toHaveCount(0);
  await expect(page.getByTestId("navigator-sure")).toHaveText(/^Anywhere from \d+ to \d+\.$|^$/);
});

test("without each ticket's date there is no list of sprints, only the words", async ({ page }) => {
  await openCourse(page, "week", undefined, [], {
    tweak: (d) => {
      d.forecast.pace = { state: "ok", sprints: 3, past: null };
      d.forecast.basis = "6 done and 42 still open. The team finished 28 to 41 tickets in each of its last 3 sprints. Spread evenly over a sprint, that is 9 to 14 more from here.";
    },
  }, "/navigator?view=everyone");
  await page.getByText("How this is worked out").click();
  await expect(page.getByTestId("navigator-basis-full")).toContainText("Spread evenly over a sprint");
  await expect(page.getByTestId("navigator-past")).toHaveCount(0);
});

test("until the finished tickets are read there is no done count and no forecast, never a zero", async ({ page }) => {
  await openCourse(page, "week", undefined, [], { week: { forecast: "undone" } }, "/navigator?view=everyone");
  const card = page.getByTestId("navigator-forecast");
  await expect(page.getByTestId("navigator-headline")).toHaveText("42 tickets are still open.");
  await expect(page.getByTestId("navigator-basis")).toHaveText("Done tickets aren't counted yet, so there is no forecast.");
  await expect(page.getByTestId("navigator-progress")).toHaveCount(0);
  await expect(page.getByTestId("navigator-chart")).toHaveCount(0);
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
  await expect(page.getByTestId("navigator-headline")).toContainText(/^\d+ tickets are still open/);
  const card = page.getByTestId("navigator-forecast");
  await expect(card).not.toContainText(/\b0 of\b|probably won|unknown|likely/);
  await expect(page.locator('[data-fact="late"]')).toHaveCount(0);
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
