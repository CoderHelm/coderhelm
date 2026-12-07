import { expect, test, type Page } from "@playwright/test";
import type { PrsOverview } from "../src/lib/api";
import { overview, type Scenario } from "./prs-overview-data";
import { mockOverview } from "./prs-overview-mock";

// The overview's panels read as sentences, labelled rows and bars, never as
// strings of figures joined by dots or slashes. SHOTS_DIR and SHOTS_TAG also
// write a screenshot of each panel for the PR.
const IMG = process.env.SHOTS_DIR ?? "";
const tag = process.env.SHOTS_TAG ?? "after";

const PANELS = ["stale", "failures", "review", "security", "events"] as const;

async function open(page: Page, scenario: Scenario | (() => PrsOverview), w: number) {
  await page.setViewportSize({ width: w, height: w < 600 ? 812 : 900 });
  await mockOverview(page, scenario);
  await page.goto("/prs/overview?org=acme");
  await expect(page.getByTestId("overview-summary")).toBeVisible();
}

const FIXTURES: [string, Scenario][] = [["sparse", "young"], ["medium", "normal"], ["busy", "bad"]];

for (const [name, scenario] of FIXTURES) {
  for (const w of [1440, 375]) {
    test(`readable panels, ${name} data at ${w}px`, async ({ page }) => {
      await open(page, scenario, w);
      // On a phone each panel sits behind its one-sentence fold.
      if (w < 600) {
        for (const id of ["stale", "failures", "review", "security", "events", "coderhelm"]) {
          const fold = page.getByTestId(`phone-${id}`);
          if (await fold.isVisible()) await fold.click();
        }
      }
      const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(wide).toBeLessThanOrEqual(0);
      for (const p of [...PANELS, "coderhelm"]) {
        const panel = page.getByTestId(p === "coderhelm" ? "overview-coderhelm" : `panel-${p}`).filter({ visible: true });
        if ((await panel.count()) === 0) continue;
        const text = await panel.first().innerText();
        // No dot-joined or slash-joined stat strings.
        expect(text, `${p} has a dot-joined string`).not.toMatch(/\d\s·\s|\s·\s\d|[a-z]\s·\s[a-z]/);
        expect(text, `${p} has a slash-joined string`).not.toMatch(/\d\s\/\s\d|\w\s\/\s\w/);
        // Nothing inside scrolls sideways.
        const inner = await panel.first().evaluate((el) => el.scrollWidth - el.clientWidth);
        expect(inner, `${p} scrolls sideways`).toBeLessThanOrEqual(0);
        if (IMG && w) await panel.first().screenshot({ path: `${IMG}/readable-${tag}-${name}-${p}-${w}.png` });
      }
      if (IMG) await page.screenshot({ path: `${IMG}/readable-${tag}-${name}-${w}.png`, fullPage: true });
    });
  }
}

test("each panel with something to say opens with one plain sentence", async ({ page }) => {
  await open(page, "bad", 1440);
  for (const p of ["stale", "failures", "review", "security"]) {
    const t = page.getByTestId(`panel-${p}`).getByTestId("takeaway");
    await expect(t).toBeVisible();
    expect(((await t.innerText()).match(/\./g) ?? []).length).toBeLessThanOrEqual(2);
  }
  await expect(page.getByTestId("panel-review").getByTestId("takeaway")).toHaveText(/pull requests? (has|have) waited over 3 days for a first human review\./);
  await expect(page.getByTestId("panel-events").getByTestId("takeaway")).toContainText("notable event");
  await expect(page.getByTestId("overview-coderhelm").getByTestId("takeaway")).toContainText("CoderHelm");
});

test("the review queue is bars with counts, zero buckets muted, and the over 3 days bar links to the list", async ({ page }) => {
  await open(page, "bad", 1440);
  const q = overview("bad").review.queue!;
  const q0 = page.getByTestId("review-queue");
  await expect(q0.getByTestId("bar-count")).toHaveText([q.under_4h, q.h4_24, q.d1_3, q.over_3d].map(String));
  await expect(q0.getByRole("link", { name: /Over 3 days/ })).toHaveAttribute("href", /stage=first_review/);
  await expect(page.getByTestId("review-stamps").getByTestId("bar-row")).toHaveCount(3);
  await expect(page.getByTestId("review-funnel").getByTestId("bar-row")).toHaveCount(4);
});

test("the asked-versus-done chart has a title, a legend, date and count axes and hover values", async ({ page }) => {
  await open(page, "normal", 1440);
  const fig = page.getByTestId("queue-flow-figure");
  await expect(fig).toContainText("Review requests asked and reviews done, per week");
  await expect(fig).toContainText("Reviews done");
  await expect(fig.locator("svg text").first()).toBeVisible();
  await fig.getByTestId("queue-flow").hover({ position: { x: 150, y: 60 } });
  await expect(fig.getByTestId("queue-flow-tip")).toContainText("Week of");
});

test("long lists show three items and Show all", async ({ page }) => {
  await open(page, () => {
    const o = overview("normal");
    o.review.single_reviewer_paths = ["a", "b", "c", "d", "e"].map((x) => ({ repo: "acme/web", path: `src/${x}/` }));
    return o;
  }, 1440);
  const list = page.getByTestId("single-reviewer-paths");
  await expect(list.locator("li")).toHaveCount(3);
  await list.getByRole("button", { name: "Show all (5)" }).click();
  await expect(list.locator("li")).toHaveCount(5);
  await expect(list.locator("code").first()).toBeVisible();
});

test("an info icon explains a metric on focus", async ({ page }) => {
  await open(page, "normal", 1440);
  const icon = page.getByTestId("panel-review").getByTestId("info-icon").first();
  await icon.focus();
  await expect(icon.locator("xpath=following-sibling::*[@data-testid='info-text']")).toBeVisible();
});
