import { expect, test, type Page } from "@playwright/test";
import { openForYou } from "./foryou-data";
import { heavyWeek } from "./foryou-heavy";
import { fullWeek } from "./foryou-week";

// What a person sees on For you: one thing to do next with the page's only
// filled button, then the rest by whose turn it is, each thing once, and a
// plain "Nothing needs you" when it is quiet.

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** Every key a row of the page stands for, in reading order. */
const keysOn = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-testid="fy-need"], [data-testid="fy-waiting"], [data-testid="fy-work"]')).map((e) => {
      const link = e.querySelector<HTMLAnchorElement>("a[href]")?.getAttribute("href") ?? "";
      return e.dataset.run ? `run:${e.dataset.run}` : link.replace(/\/(checks|files)$/, "");
    }),
  );

for (const [name, size] of [["wide", DESKTOP], ["phone", PHONE]] as const) {
  test(`one thing to do next, on top, with the only filled button (${name})`, async ({ page }) => {
    await openForYou(page, "busy", size, [], { open: [], mutate: (b) => fullWeek(b) });
    const next = page.getByTestId("fy-section-next");
    await expect(next).toBeVisible();
    await expect(next.getByRole("heading", { name: "Do this next" })).toBeVisible();
    // It is the first thing under the title, and it is on the first screen.
    const box = await next.boundingBox();
    expect(box!.y).toBeLessThan(size.height * 0.6);
    await expect(next.getByTestId("fy-need-action")).toHaveCount(1);
    await expect(next.getByTestId("fy-next-why")).toContainText(/^First because/);
    // Its button is the page's one filled button.
    const filled = await page.getByTestId("foryou").evaluate((root) =>
      Array.from(root.querySelectorAll<HTMLElement>("a, button")).filter((e) => e.offsetParent && getComputedStyle(e).backgroundColor === getComputedStyle(root.querySelector('[data-next] [data-primary]') as HTMLElement).backgroundColor).length,
    );
    expect(filled).toBe(1);
  });
}

test("the rest is grouped by whose turn it is, in a fixed order", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { open: [], mutate: (b) => fullWeek(b) });
  await expect(page.getByTestId("fy-section-working")).toBeVisible();
  const ids = await page.locator('section[data-testid^="fy-section-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  expect(ids.slice(0, 4)).toEqual(["fy-section-next", "fy-section-needs", "fy-section-waiting", "fy-section-working"]);
  await expect(page.locator("#h-needs")).toContainText("Yours now");
  await expect(page.locator("#h-waiting")).toContainText("Waiting on others");
  await expect(page.locator("#h-working")).toContainText("With CoderHelm");
  // Each row has one button at most beside its menu.
  for (const row of await page.getByTestId("fy-section-needs").getByTestId("fy-need").all()) await expect(row.getByTestId("fy-need-action")).toHaveCount(1);
  // The sprint, suggestions, older things and numbers are folded below.
  for (const id of ["sprint", "later", "stats"]) await expect(page.getByTestId(`fy-${id}-toggle`)).toHaveAttribute("aria-expanded", "false");
});

test("each thing shows once across the page", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { open: [], mutate: (b) => fullWeek(b) });
  await expect(page.getByTestId("fy-section-next")).toBeVisible();
  for (const more of await page.getByTestId("fy-show-more").all()) await more.click();
  const keys = (await keysOn(page)).filter(Boolean);
  expect(keys.length).toBeGreaterThan(5);
  expect(new Set(keys).size, `repeated: ${keys.filter((k, i) => keys.indexOf(k) !== i).join(", ")}`).toBe(keys.length);
  // A run paused on you is yours, never also at work.
  await expect(page.locator('[data-testid="fy-work"][data-run="run_101a"]')).toHaveCount(0);
});

test("many security findings are one row that opens Security, and count once", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { mutate: heavyWeek });
  const bundle = page.getByTestId("fy-bundle");
  await expect(bundle).toHaveCount(1);
  await expect(bundle).toContainText("46 security findings to decide");
  await expect(bundle.getByTestId("fy-bundle-open")).toHaveAttribute("href", /\/security\/?$/);
  await expect(page.locator('[data-testid="fy-need"][data-kind="security"]')).toHaveCount(0);
  // Four fresh plans, three fresh pull requests of yours, one bundle (the old ones are folded): the number the side menu shows too.
  await expect(page.getByTestId("fy-status")).toContainText("8 things need you");
  await expect(page.getByTestId("fy-section-needs")).toContainText("Answer a question");
  await expect(page.locator("nav").getByRole("link", { name: /^For you/ }).first()).toContainText("8");
  await expect(page.locator("#h-needs")).toContainText("7");
  // The bundle stays in sight past the row limit.
  await expect(bundle).toBeVisible();
});

test("counts show only when they aren't zero", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], {
    mutate: (b) => {
      b.waiting = [];
      b.working = b.working.filter((w) => w.waiting_on_you);
    },
  });
  await expect(page.getByTestId("fy-status")).not.toContainText("wait on others");
  await expect(page.getByTestId("fy-status")).not.toContainText("with CoderHelm");
  await expect(page.getByTestId("fy-section-waiting")).toHaveCount(0);
  await expect(page.getByTestId("fy-section-working")).toHaveCount(0);
});

for (const [name, size] of [["wide", DESKTOP], ["phone", PHONE]] as const) {
  test(`nothing needs you: said plainly, with what CoderHelm is doing (${name})`, async ({ page }) => {
    await openForYou(page, "quiet", size);
    const quiet = page.getByTestId("fy-quiet");
    await expect(quiet.getByRole("heading", { name: "Nothing needs you" })).toBeVisible();
    await expect(page.getByTestId("fy-quiet-working")).toContainText("CoderHelm has 1 thing of yours");
    await expect(page.getByTestId("fy-status")).toContainText("Nothing needs you");
    await expect(page.getByTestId("fy-section-next")).toHaveCount(0);
    await expect(page.getByTestId("fy-section-working").getByTestId("fy-work")).toHaveCount(1);
  });
}

test("nothing needs you and nothing at work says that too", async ({ page }) => {
  await openForYou(page, "quiet", DESKTOP, [], { mutate: (b) => void (b.working = []) });
  await expect(page.getByTestId("fy-quiet-working")).toContainText("CoderHelm has nothing of yours right now");
});

test("every capability is still one or two clicks away", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { open: [], mutate: (b) => fullWeek(b) });
  // Give to CoderHelm, from the sprint.
  await page.getByTestId("fy-sprint-toggle").click();
  await expect(page.getByTestId("fy-batch")).toBeVisible();
  // Nudge a reviewer.
  await expect(page.getByTestId("fy-section-waiting").getByTestId("fy-nudge").first()).toBeVisible();
  // Customize and accounts, from the page's menu.
  await page.getByRole("button", { name: "More for this page" }).click();
  await expect(page.getByRole("menuitem", { name: "Customize" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Connected accounts" })).toBeVisible();
});

test("no row runs past the screen on a phone", async ({ page }) => {
  await openForYou(page, "busy", PHONE, [], { mutate: heavyWeek });
  await expect(page.getByTestId("fy-section-needs")).toBeVisible();
  const wide = await page.evaluate(() => Array.from(document.querySelectorAll<HTMLElement>('[data-testid="foryou"] li')).filter((e) => e.scrollWidth > e.clientWidth + 1).length);
  expect(wide).toBe(0);
});

test("the page shows the server's order, the one an app's for_you reads too", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], {
    open: [],
    mutate: (b) => {
      heavyWeek(b);
      // The server chose a different first thing than the page would: the page follows it.
      const mine = b.needs.returned.filter((r) => r.kind !== "draft");
      const ready = mine.find((r) => r.kind === "ready_to_merge")!;
      const plans = b.needs.asks.filter((a) => a.kind === "plan").slice(6);
      const security = b.needs.asks.filter((a) => a.kind === "security");
      Object.assign(b as unknown as Record<string, unknown>, {
        next: { item: ready, more: [], group: "fix", group_title: "Finish your pull requests", why: "First because it is your own work and it waits on you" },
        groups: [
          {
            key: "yours",
            title: "Yours now",
            count: 7,
            items: [...plans.map((item) => ({ item, more: [], group: "answer" })), ...mine.filter((r) => r !== ready).map((item) => ({ item, more: [], group: "fix" }))],
            bundles: [{ id: "security", count: security.length, title: `${security.length} security findings to decide`, action: { label: "Open Security", href: "/security" }, since: null, keys: security.map((s) => s.key) }],
          },
          { key: "working", title: "With CoderHelm", count: 2, items: [{ kind: "run", work: b.working[0] }, { kind: "pr", item: b.waiting[0] }] },
        ],
        counts: { needs: 8, waiting: 0, working: 2, status: "8 things need you · 2 with CoderHelm." },
        folded: [{ key: "later", title: "Older and snoozed", summary: "", count: 0, stale: [] }],
      });
    },
  });
  const next = page.getByTestId("fy-section-next");
  await expect(next).toContainText("Round tax per line instead of per invoice");
  await expect(next.getByTestId("fy-next-why")).toHaveText(/^First because it is your own work/);
  await expect(page.getByTestId("fy-status")).toContainText("8 things need you · 2 with CoderHelm");
  await expect(page.getByTestId("fy-bundle")).toContainText("46 security findings to decide");
  await expect(page.locator('[data-testid="fy-need"][data-key="plan:p6"]')).toHaveCount(1);
  await expect(page.locator("nav").getByRole("link", { name: /^For you/ }).first()).toContainText("8");
});
