import { expect, test } from "@playwright/test";
import { forecastOf, openCourse } from "./navigator-data";
import type { CourseItem, Stage } from "../src/lib/navigator";

// Pictures of Navigator's summary card on an invented 54 ticket sprint (7 in
// review, 11 being built, 36 not started, 41 with no plan yet), at a phone's
// width and a desktop's. Only runs with NAV_SUMMARY_SHOTS_DIR set.

const DIR = process.env.NAV_SUMMARY_SHOTS_DIR;
test.skip(!DIR, "NAV_SUMMARY_SHOTS_DIR not set");

function sprint54(): CourseItem[] {
  return Array.from({ length: 54 }, (_, n) => {
    const stage: Stage = n < 7 ? "in_review" : n < 18 ? "building" : n % 2 ? "ready" : "to_plan";
    return {
      key: `ACME-${700 + n}`,
      title: `Invented ticket number ${n + 1}`,
      url: `https://acme.atlassian.net/browse/ACME-${700 + n}`,
      stage,
      assignee: { kind: "person", name: n % 3 === 0 ? "Dana Ortiz" : "Marco Diaz" },
      jira_status: stage === "in_review" ? "In Review" : stage === "building" ? "In Progress" : "To Do",
      status_line: stage === "ready" || stage === "to_plan" ? "Not started" : "In flight",
      waits_on: [],
    } as CourseItem;
  });
}

for (const [name, viewport] of [["phone-390", { width: 390, height: 1100 }], ["desktop-1440", { width: 1440, height: 1100 }]] as const) {
  for (const kind of ["short", "thin"] as const) {
    test(`${name}: the summary card, ${kind}`, async ({ page }) => {
      await openCourse(page, "scrum", viewport, [], {
        tweak: (d) => {
          const items = sprint54();
          d.items = items;
          d.forecast = forecastOf(items, kind === "thin" ? null : 30, []);
          const unplanned = items.filter((i) => i.stage === "to_plan" || i.stage === "ready").map((i) => i.key).slice(0, 36);
          const more = items.slice(10, 15).map((i) => i.key);
          d.unplanned = [...unplanned, ...more];
          d.unplanned_count = 41;
          d.unknowns = [];
          d.stuck = [];
          d.suggestions = [];
          d.waves = [];
        },
      });
      await expect(page.getByTestId("navigator-forecast")).toBeVisible();
      await expect(page.getByTestId("navigator-unplanned")).toBeVisible();
      await page.screenshot({ path: `${DIR}/summary-${name}-${kind}.png`, clip: await clipOf(page) });
    });
  }
}

async function clipOf(page: import("@playwright/test").Page) {
  const top = (await page.getByRole("heading", { level: 1 }).boundingBox())?.y ?? 0;
  const un = await page.getByTestId("navigator-unplanned").boundingBox();
  const vp = page.viewportSize()!;
  return { x: 0, y: Math.max(0, top - 16), width: vp.width, height: Math.min(vp.height - Math.max(0, top - 16), (un ? un.y + un.height : 800) - Math.max(0, top - 16) + 16) };
}
