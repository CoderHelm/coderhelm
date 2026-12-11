import { expect, test } from "@playwright/test";
import { openForYou, ago } from "./foryou-data";

// For you's "CoderHelm asks you": a long reason is cut at a word with a More
// link, and runs nobody owns sit on one collapsed Unowned line an admin sees
// (invented bookstore team: acme/web, Dana Ortiz, tickets BOOK-n).

const LONG =
  "CoderHelm asks: The weekly stock report can be built from the orders table or from the warehouse feed, and the two disagree about returned items, so which of them should the report trust when they differ for the same week, and should the report say which source it used at the top of the page or only in the footnote";

test("a long reason is cut at a word and More shows the rest", async ({
  page,
}) => {
  await openForYou(page, "busy", { width: 1440, height: 900 }, [], {
    mutate: (b) => {
      b.needs.asks = [
        {
          key: "run:r-long",
          group: "asks",
          kind: "question",
          label: "Question",
          where: "BOOK-1 · acme/web",
          title: "Save the weekly stock report",
          why: LONG,
          since: ago(120),
          who: null,
          by_coderhelm: true,
          action: { label: "Answer", href: "/foryou/answer?run=r-long" },
          href: "/runs/detail?id=r-long",
        } as never,
      ];
      b.header.needs = 1;
    },
  });
  const need = page.locator('[data-testid="fy-need"][data-kind="question"]');
  await expect(need).toBeVisible();
  const shown = (await need.textContent()) ?? "";
  expect(shown).toContain("…");
  expect(shown).not.toContain("footnote");
  // Cut at a word: the text before the ellipsis ends on a whole word of the original.
  const head = shown.split("…")[0].trim().split(/\s+/).pop() ?? "";
  expect(LONG.split(/\s+/)).toContain(head);
  await need.getByTestId("fy-more-text").click();
  await expect(need).toContainText("footnote");
  await need.getByTestId("fy-more-text").click();
  await expect(need).not.toContainText("footnote");
});

test("an admin sees one collapsed Unowned line with a reason for each run", async ({
  page,
}) => {
  await openForYou(page, "busy", { width: 1440, height: 900 }, [], {
    mutate: (b) => {
      b.unowned = {
        count: 2,
        items: [
          {
            key: "unowned:r-1",
            title: "BOOK-4 Add saved carts",
            where: "acme/web",
            reason:
              "nobody is recorded as having started it, and its ticket has no owner",
            since: ago(300),
            href: "/runs/detail?id=r-1",
          },
          {
            key: "unowned:r-2",
            title: "BOOK-5 Turn off the flag",
            where: "acme/api",
            reason:
              "CoderHelm started it on its own, and its ticket has no owner",
            since: ago(900),
            href: "/runs/detail?id=r-2",
          },
        ],
      };
    },
  });
  const line = page.getByTestId("fy-unowned");
  await expect(line).toBeVisible();
  await expect(page.getByTestId("fy-unowned-toggle")).toContainText(
    "2 runs with no owner",
  );
  await expect(page.getByTestId("fy-unowned-item")).toHaveCount(0);
  await page.getByTestId("fy-unowned-toggle").click();
  await expect(page.getByTestId("fy-unowned-item")).toHaveCount(2);
  await expect(line).toContainText("CoderHelm started it on its own");
});

test("nobody else gets an Unowned line", async ({ page }) => {
  await openForYou(page);
  await expect(page.getByTestId("fy-need").first()).toBeVisible();
  await expect(page.getByTestId("fy-unowned")).toHaveCount(0);
});
