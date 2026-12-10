import { expect, test, type Page } from "@playwright/test";
import { openCourse, type CourseOpts } from "./navigator-data";

// The count in the headline is a sum anyone can do from what the page shows:
// what is done, plus the pace times the working days left. These tests do it
// from the words on the page, the way a reader would.

const text = (page: Page, id: string) => page.getByTestId(id).innerText();
const num = (s: string, re: RegExp) => {
  const m = s.match(re);
  expect(m, `${re} in "${s}"`).not.toBeNull();
  return Number(m![1]);
};

async function doTheSum(page: Page) {
  const card = page.getByTestId("navigator-forecast");
  const basis = await text(page, "navigator-basis");
  const all = await card.innerText();
  const done = num(all, /(\d+) of \d+ done/);
  const total = num(all, /\d+ of (\d+) done/);
  const days = num(all, /(\d+) of \d+ left/);
  const pace = num(basis, /about ([\d.]+) a day/);
  // The line under the headline uses the same numbers as the bars.
  expect(num(basis, /^(\d+) done/)).toBe(done);
  expect(num(basis, /(\d+) working days? left/)).toBe(days);
  const reached = Math.min(total, done + Math.round(pace * days));
  const late = Number((await page.locator('[data-fact="late"]').innerText()).match(/\d+/)?.[0] ?? "0");
  expect(late, "what is likely late is the rest").toBe(total - reached);
  return { done, total, reached };
}

const CASES: [string, CourseOpts, string][] = [
  ["everyone's sprint at risk", {}, "/navigator?view=everyone"],
  ["the viewer's own tickets", {}, "/navigator?view=mine"],
  ["a sprint on track", { week: { forecast: "ok" } }, "/navigator?view=everyone"],
];

for (const [name, opts, path] of CASES) {
  test(`the count shown is reached from the pace and the days shown: ${name}`, async ({ page }) => {
    await openCourse(page, "week", undefined, [], opts, path);
    const { total, reached } = await doTheSum(page);
    const headline = await text(page, "navigator-headline");
    if (reached === total) expect(headline).toMatch(new RegExp(`^All ${total}\\b`));
    else expect(num(headline, /^About (\d+) of/)).toBe(reached);
    const range = page.getByTestId("navigator-range");
    if (await range.count()) {
      const words = await range.innerText();
      expect(num(words, /between (\d+)/)).toBeLessThanOrEqual(reached);
      expect(num(words, /and (\d+)\.$/)).toBeGreaterThanOrEqual(reached);
    }
  });
}

test("until the finished tickets are read there is no done count and no forecast, never a zero", async ({ page }) => {
  await openCourse(page, "week", undefined, [], { week: { forecast: "undone" } }, "/navigator?view=everyone");
  const card = page.getByTestId("navigator-forecast");
  await expect(page.getByTestId("navigator-badge")).toHaveText("No forecast yet");
  await expect(page.getByTestId("navigator-headline")).toHaveText("42 tickets still open, with 3 of 9 working days left.");
  await expect(page.getByTestId("navigator-basis")).toHaveText("Done tickets aren't counted yet, so there is no forecast.");
  await expect(card).toContainText("42 open");
  await expect(card).not.toContainText(/\b0\b/);
  const done = page.locator('[data-testid="navigator-column"][data-stage="done"]');
  await expect(done).toContainText("Done tickets aren\u2019t counted yet.");
  await expect(done.locator("h3")).toHaveText(/\?$/);
});
