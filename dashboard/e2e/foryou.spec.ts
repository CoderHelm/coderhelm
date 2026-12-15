import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { ago, mockForYou, openAccounts, openForYou, pickFromMenu, type Sent } from "./foryou-data";

// For you with an invented team (the bookstore's acme/* repos, Dana Ortiz,
// @mara, @theo, @jun, BOOK tickets): the first thing to do and the groups
// after it, every section and state, Give to CoderHelm with its preview,
// suggestions (the offer, why, dismiss with reasons, undo), snooze and done
// with undo, Customize, linking Jira, the keyboard, the older backend, no
// sideways scroll at 320 and 375, and WCAG 2.2 AA.

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 375, height: 760 };

async function axe(page: Page, what: string) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).exclude("nextjs-portal").analyze();
  const found = r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(found, `${what}: axe WCAG 2.2 AA`).toEqual([]);
}

async function sideways(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

const body = (s: Sent[], path: string) => s.filter((x) => x.path === path).map((x) => JSON.parse(x.body || "{}"));

test.describe.configure({ mode: "parallel" });

/** A ticket's own Give to CoderHelm, behind what makes it a good fit. */
async function giveOf(page: Page, ticket: string) {
  await page.getByTestId("fy-ticket").filter({ hasText: ticket }).getByTestId("fy-fit").click();
  await page.getByTestId("fy-give").click();
}

test("one thing first, then what else is your move in groups, and one count everywhere", async ({ page }) => {
  await openForYou(page);
  await expect(page.getByTestId("fy-status")).toHaveText("6 things need you · 3 wait on others · 1 with CoderHelm.");
  // A question CoderHelm stopped on leads, with what is asked as its title and why it is first.
  const next = page.getByTestId("fy-section-next");
  await expect(next).toContainText("Should counts stored as 2.5 round down to 2 or up to 3?");
  await expect(next).toContainText("Store stock counts as whole numbers");
  await expect(next.getByTestId("fy-next-why")).toHaveText("First because CoderHelm has stopped until you answer");
  await expect(next.getByTestId("fy-need-action")).toHaveAttribute("href", /^\/foryou\/answer\/?\?run=run_101a$/);
  const rows = await page.getByTestId("fy-need").evaluateAll((els) => els.map((e) => `${e.getAttribute("data-group")}:${e.getAttribute("data-kind")}`));
  expect(rows).toEqual(["null:question", "answer:approval", "fix:checks_failing", "fix:changes_requested", "reviews:needs_review", "reviews:re_review"]);
  await expect(page.locator("#h-needs")).toContainText("5");
  const review = page.getByTestId("fy-need").filter({ hasText: "acme/web#482" });
  await expect(review).toContainText("@theo asked for your review. The repo needs 1 approval.");
  await expect(review).toContainText("1d 4h");
  await expect(review.getByTestId("fy-need-action")).toHaveAttribute("href", /^\/foryou\/pr\/?\?repo=acme%2Fweb\&number=482$/);
  await expect(page.getByTestId("fy-need").filter({ hasText: "Checks failing" }).getByTestId("fy-need-action")).toHaveText("Open checks");
  // Your own number, and nothing that ranks or counts output.
  const stats = page.getByTestId("fy-stats");
  await expect(stats.getByTestId("fy-stat-turnaround")).toHaveText("4h 10m");
  await expect(stats).toContainText("Only you see this.");
  await expect(stats).not.toContainText(/saved|streak|rank/i);
  // What waits on others is its own group, each with who has it and for how long.
  await expect(page.locator("#h-waiting")).toContainText("3");
  await expect(page.getByTestId("fy-waiting")).toHaveCount(3);
  await expect(page.getByTestId("fy-waiting").first()).toContainText("on @mara");
  await expect(page.getByTestId("fy-waiting").first()).toContainText("1d 6h");
  // What is put aside is folded (left open on this device here).
  await expect(page.getByTestId("fy-later-item")).toHaveCount(3);
  await page.getByTestId("fy-later-toggle").click();
  await expect(page.getByTestId("fy-later-item")).toHaveCount(0);
});

test("CoderHelm's work holds only the runs at work: one paused on you is your move and nowhere else", async ({ page }) => {
  await openForYou(page);
  await expect(page.locator("#h-working")).toHaveText(/With CoderHelm\s*1$/);
  await expect(page.getByTestId("fy-work")).toHaveCount(1);
  const now = page.locator('[data-run="run_097a"]').getByTestId("fy-work-now");
  await expect(now).toHaveText("Checks, round 2");
  await expect(now).toHaveAttribute("title", "Round 1 failed one snapshot test. CoderHelm is updating it.");
  await expect(page.getByTestId("fy-status")).toContainText("1 with CoderHelm");
  await expect(page.getByTestId("fy-section-next")).toContainText("Store stock counts as whole numbers");
  await expect(page.getByText("Store stock counts as whole numbers")).toHaveCount(1);
});

test("with every run paused on you there is no list of work at all", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { mutate: (b) => { b.working = b.working.filter((w) => w.waiting_on_you); } });
  await expect(page.getByTestId("fy-section-next")).toContainText("Store stock counts as whole numbers");
  await expect(page.getByTestId("fy-section-working")).toHaveCount(0);
  await expect(page.getByTestId("fy-status")).not.toContainText("with CoderHelm");
});

test("a run stopped by something other than you says Paused with why, and asks nothing", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], {
    mutate: (b) => {
      b.needs.asks = [];
      const w = b.working.find((x) => x.run_id === "run_101a")!;
      w.waiting_on_you = false;
      w.stage_label = "Paused";
      w.note = "The team reached its monthly token limit.";
    },
  });
  const paused = page.getByTestId("fy-section-working").locator('[data-run="run_101a"]').getByTestId("fy-work-now");
  await expect(paused).toHaveText("Paused");
  await expect(paused).toHaveAttribute("title", "The team reached its monthly token limit.");
  await expect(page.getByTestId("fy-section-working").getByTestId("fy-work")).toHaveCount(2);
  await expect(page.getByTestId("fy-status")).toContainText("4 things need you");
  await expect(page.getByTestId("fy-need").filter({ hasText: "Store stock counts" })).toHaveCount(0);
});

test("the sprint's stages are Navigator's, and its time left is in working days", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-03-05T17:30:00Z"));
  await openForYou(page, "busy", DESKTOP, [], {
    mutate: (b) => {
      b.working = [];
      b.sprint.meta = { ...b.sprint.meta!, end_date: "2026-03-12T00:00:00Z", days_left: 7 };
      const t = b.sprint.tickets[0];
      const as = (key: string, status: string, status_category: string, stage?: string) => ({ ...t, key, status, status_category, stage, delegated: null, note: null }) as never;
      b.sprint.tickets = [as("BOOK-301", "QA", "indeterminate", "in_review"), as("BOOK-302", "In Progress", "indeterminate", "in_review"), as("BOOK-303", "Latest look", "indeterminate", "building"), as("BOOK-304", "To Do", "new", "to_plan"), as("BOOK-305", "QA", "indeterminate")];
    },
  });
  const sprint = page.getByTestId("fy-section-sprint");
  await expect(sprint).toContainText("Sprint 24, 5 working days left");
  expect(await page.getByTestId("fy-sprint-counts").locator("li").allInnerTexts()).toEqual(["3 in review", "1 in progress", "1 not started"]);
});

test("a long review says over an hour, never 60 min for any size", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], {
    mutate: (b) => {
      const r = b.needs.reviews[0];
      b.needs.reviews = [[240, 24], [600, 60], [1200, 60], [0, 0]].map(([lines, minutes], i) => ({ ...r, key: `pr:acme/web#${700 + i}`, where: `acme/web#${700 + i}`, href: `https://github.com/acme/web/pull/${700 + i}`, pr: { repo: "acme/web", number: 700 + i }, size: lines ? { lines, minutes } : null })) as never;
    },
  });
  await page.getByTestId("fy-section-needs").getByTestId("fy-show-more").click();
  const sizes = page.getByTestId("fy-size");
  await expect(sizes).toHaveCount(3);
  expect((await sizes.allInnerTexts()).sort()).toEqual(["1200 lines, over an hour", "240 lines, about 24 min", "600 lines, about an hour"]);
  // The same words on a suggested review, whose text an older server writes itself.
  const old = await page.context().newPage();
  await openForYou(old, "busy", DESKTOP, [], { mutate: (b) => { for (const s of b.suggestions ?? []) if (s.kind === "review") s.effort = "1200 lines, about 60 min"; } });
  await expect(old.getByTestId("fy-section-suggested")).toContainText("1200 lines, over an hour");
});

test("what failed in an old kept page is not said while a new one is being made", async ({ page }) => {
  const failed = (b: Parameters<NonNullable<NonNullable<Parameters<typeof openForYou>[4]>["mutate"]>>[0]) => { b.sources = [{ name: "Jira", read: "failed", detail: "it didn't answer in time" }] as never; };
  await openForYou(page, "busy", DESKTOP, [], { mutate: (b) => { failed(b); b.kept = { as_of: null, stale: true, page_stale: true, updating: true }; } });
  await expect(page.getByTestId("fy-section-next")).toBeVisible();
  await expect(page.getByTestId("fy-sources")).toHaveCount(0);
  const now = await page.context().newPage();
  await openForYou(now, "busy", DESKTOP, [], { mutate: failed });
  await expect(now.getByTestId("fy-sources")).toContainText("Jira couldn\u2019t be read just now");
});

test("your own pull requests: a draft comes last, and the words speak to you", async ({ page }) => {
  const own = (number: number, kind: string, label: string, title: string, why: string, mins: number, files?: string[]) =>
    ({ key: `pr:acme/web#${number}`, group: "returned", kind, label, where: `acme/web#${number}`, title, why, since: ago(mins), who: null, by_coderhelm: false, action: { label: "Open", href: `https://github.com/acme/web/pull/${number}` }, href: `https://github.com/acme/web/pull/${number}`, pr: { repo: "acme/web", number }, files }) as never;
  await openForYou(page, "busy", DESKTOP, [], {
    mutate: (b) => {
      b.needs.asks = [];
      b.needs.fix = [];
      b.needs.reviews = [];
      b.working = b.working.filter((w) => !w.waiting_on_you);
      b.needs.returned = [
        own(301, "draft", "Your turn", "Try a wider book grid", "Still a draft: @dana-ortiz marks it ready for review when it is.", 60 * 24 * 12),
        own(302, "needs_merge_main", "Needs your merge of main", "Rename the `cart total` helper", "It conflicts with main in web/cart/total.ts, web/cart/row.tsx, web/cart/sum.ts and 1 more. Merge main into your branch to resolve it.", 60 * 30, ["web/cart/total.ts", "web/cart/row.tsx", "web/cart/sum.ts", "web/cart/tax.ts"]),
        own(303, "ready_to_merge", "Ready to merge", "Show the delivery window", "Approved and green. Merging it is left to a person on this repository.", 60 * 3),
        own(304, "needs_reviewer", "No reviewer yet", "Add a wish list", "Needs 1 approval (repo rule) and nobody is asked to review: @dana-ortiz asks a reviewer.", 60 * 2),
      ];
    },
  });
  const rows = page.getByTestId("fy-need");
  await expect(rows).toHaveCount(4);
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-kind")))).toEqual(["needs_merge_main", "ready_to_merge", "needs_reviewer", "draft"]);
  expect(await page.getByTestId("fy-section-needs").getByTestId("fy-need").evaluateAll((els) => els.map((e) => e.getAttribute("data-group")))).toEqual(["fix", "fix", "fix"]);
  // The files are listed once, under a sentence that counts them.
  await expect(rows.nth(0).getByTestId("fy-why")).toHaveText("It conflicts with main in 4 files. Merge main into your branch to resolve it.");
  await expect(rows.nth(0).locator("code").first()).toHaveText("cart total");
  await expect(page.getByTestId("fy-next-why")).toHaveText("First because it is your own work and it waits on you");
  await expect(rows.nth(1).getByTestId("fy-why")).toHaveText("Approved and green. Merge it when you are ready.");
  await expect(rows.nth(2).getByTestId("fy-why")).toHaveText("Needs 1 approval (repo rule), and nobody is asked to review it yet.");
  await expect(rows.nth(3).getByTestId("fy-why")).toHaveText("Still a draft. Mark it ready for review when it is.");
});

test("a draft never goes before a review someone waits for", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], {
    mutate: (b) => {
      b.needs.asks = [];
      b.needs.fix = [];
      b.working = [];
      b.needs.returned = [{ key: "pr:acme/web#301", group: "returned", kind: "draft", label: "Your turn", where: "acme/web#301", title: "Try a wider book grid", why: "Still a draft.", since: ago(60 * 24 * 12), who: null, by_coderhelm: false, action: { label: "Open", href: "https://github.com/acme/web/pull/301" }, href: "https://github.com/acme/web/pull/301" } as never];
    },
  });
  await expect(page.getByTestId("fy-section-next").getByTestId("fy-need")).toHaveAttribute("data-kind", "needs_review");
});

test("the sprint counts every ticket once and says which ones CoderHelm can do, and why", async ({ page }) => {
  await openForYou(page);
  const sprint = page.getByTestId("fy-section-sprint");
  await expect(sprint).toContainText(/Sprint 24, \d working days? left/);
  const parts = (await page.getByTestId("fy-sprint-counts").locator("li").allInnerTexts()).map((t) => Number(t.match(/\d+/)![0]));
  const total = parts.reduce((a, b) => a + b, 0);
  expect(total).toBe(8);
  // Tickets already listed as your move or with CoderHelm are counted, not repeated.
  await expect(page.getByTestId("fy-ticket")).toHaveCount(total - 2);
  await expect(page.getByTestId("fy-sprint-above")).toHaveText("2 more are shown above.");
  await expect(page.getByTestId("fy-fit")).toHaveText(["CoderHelm can do it", "CoderHelm can do it", "Needs a plan first", "Better for you"]);
  // The reasons and what's missing, no percentages, and the one action that fits.
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-115" }).getByTestId("fy-fit").click();
  const why = page.getByTestId("fy-fit-why");
  await expect(why).toContainText("No acceptance criteria. Add two lines and it can become a good fit");
  await expect(why).not.toContainText("%");
  await expect(why.getByTestId("fy-plan-first")).toHaveText("Draft a plan first");
  await expect(why.getByTestId("fy-give")).toHaveCount(0);
  await axe(page, "fit popover");
  await page.keyboard.press("Escape");
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-121" }).getByTestId("fy-fit").click();
  await expect(why).toContainText("It is security work");
  await expect(why.getByRole("button")).toHaveCount(0);
});

test("Give to CoderHelm: a preview first, then the run starts with you as the owner", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await giveOf(page, "BOOK-112");
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet).toContainText("BOOK-112 · Add an empty state to the saved carts list");
  await expect(sheet.getByTestId("fy-plan-text")).toContainText("CoderHelm writes its plan from the ticket and the code before any change");
  await expect(sheet).toContainText("acme/web");
  await expect(sheet).toContainText("You stay the owner. CoderHelm is the delegate.");
  await expect(sheet.getByTestId("fy-plan-first-check")).not.toBeChecked();
  await axe(page, "give sheet");
  expect(sent.filter((s) => s.path === "/api/foryou/give")).toHaveLength(0);
  await sheet.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("toast")).toContainText("CoderHelm picked up BOOK-112. You stay the owner.");
  expect(body(sent, "/api/foryou/give")).toEqual([{ key: "BOOK-112", plan_first: false }]);
  // Live status from the run, and the ticket is no longer offered.
  await expect(page.getByTestId("fy-work").first()).toContainText("Add an empty state to the saved carts list");
  await expect(page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" })).toHaveCount(0);
  await expect(page.getByTestId("fy-offer")).toContainText("CoderHelm can do BOOK-118.");
});

test("Draft a plan first asks for your OK before coding", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-115" }).getByTestId("fy-fit").click();
  await page.getByTestId("fy-plan-first").click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet.getByTestId("fy-plan-first-check")).toBeChecked();
  await expect(sheet.getByTestId("fy-give-confirm")).toHaveText(/Draft the plan/);
  await sheet.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("toast")).toContainText("It writes the plan first and waits for your OK.");
  expect(body(sent, "/api/foryou/give")).toEqual([{ key: "BOOK-115", plan_first: true }]);
});

test("a ticket given but not yet started says CoderHelm is on it, and is not offered again", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { giveStarting: true });
  await giveOf(page, "BOOK-112");
  await page.getByTestId("fy-give-confirm").click();
  const t = page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" });
  await expect(t).toContainText("CoderHelm is on it");
  await expect(t.getByTestId("fy-fit")).toHaveCount(0);
});

test("one offer for every ticket CoderHelm can do: why, not today, and a preview with a checked list", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  const offer = page.getByTestId("fy-offer");
  await expect(offer).toContainText("CoderHelm can do 2 of your tickets. You see what it will do before anything starts.");
  await pickFromMenu(page, offer, "Why these");
  await expect(offer.getByTestId("fy-sug-why-panel")).toHaveCount(2);
  await expect(offer).toContainText("Names the files: web/emails/refund.mjml");
  await expect(offer).toContainText("Opens a preview first. Nothing starts until you confirm.");
  await page.getByTestId("fy-batch").click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet).toContainText("Give 2 tickets to CoderHelm");
  await expect(sheet.getByTestId("fy-batch-check")).toHaveCount(2);
  await sheet.getByTestId("fy-batch-check").nth(1).uncheck();
  await sheet.getByTestId("fy-give-confirm").click();
  await expect(page.getByTestId("toast")).toBeVisible();
  expect(body(sent, "/api/foryou/give")).toEqual([{ key: "BOOK-112", plan_first: false }]);
  // Put off until tomorrow, the offer goes and the tickets stay.
  await pickFromMenu(page, offer, /^Not today/);
  await expect(offer).toHaveCount(0);
  expect(body(sent, "/api/foryou/suggestions").at(-1)).toMatchObject({ key: "give:BOOK-118", action: "snooze", when: "tomorrow" });
  await expect(page.getByTestId("fy-ticket").filter({ hasText: "BOOK-118" })).toBeVisible();
});

test("a suggestion hides in one click, with optional reasons and undo", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  const t = page.getByTestId("fy-ticket").filter({ hasText: "BOOK-118" });
  await t.getByTestId("fy-fit").click();
  await page.getByTestId("fy-sug-dismiss").click();
  const reasons = t.getByTestId("fy-sug-reasons");
  await expect(reasons.getByTestId("fy-reason")).toHaveText(["Already handled", "Not now", "Not me", "Don’t suggest this kind"]);
  expect(body(sent, "/api/foryou/suggestions")).toEqual([{ key: "give:BOOK-118", action: "dismiss" }]);
  await expect(page.getByTestId("fy-offer")).toContainText("CoderHelm can do BOOK-112.");
  await axe(page, "dismiss reasons");
  await reasons.getByTestId("fy-reason").filter({ hasText: "Don’t suggest this kind" }).click();
  await expect(t.getByTestId("fy-sug-said")).toContainText("No more suggestions for copy fixes. Turn them back on in Customize.");
  expect(body(sent, "/api/foryou/suggestions").at(-1)).toEqual({ key: "give:BOOK-118", action: "reason", reason: "dont_suggest_kind" });
  // Undo takes the reason's change back too.
  await t.getByTestId("fy-sug-said").getByTestId("fy-sug-undo").click();
  await expect(page.getByTestId("fy-offer")).toContainText("CoderHelm can do 2 of your tickets.");
  expect(body(sent, "/api/foryou/suggestions").at(-1)).toEqual({ key: "give:BOOK-118", action: "undo", reason: "dont_suggest_kind" });
});

test("each dismiss reason says what it changed", async ({ page }) => {
  for (const [label, effect] of [
    ["Already handled", "It comes back only if the ticket or pull request changes."],
    ["Not now", "Snoozed until tomorrow at 9:00."],
    ["Not me", "Never suggested to you again for this one."],
  ]) {
    await openForYou(page);
    await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-fit").click();
    await page.getByTestId("fy-sug-dismiss").click();
    await page.getByTestId("fy-reason").filter({ hasText: label }).click();
    await expect(page.getByTestId("fy-sug-said")).toContainText(effect);
  }
});

test("a review nobody asked of you is apart and never counted; accepting adds you as a reviewer", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  const part = page.getByTestId("fy-section-suggested");
  await expect(part).toContainText("Reviews you could pick up");
  const row = part.getByTestId("fy-suggested");
  await expect(row).toContainText("Split tax calculation by region");
  await expect(row).toContainText("Suggested");
  await expect(row.getByTestId("fy-sug-reason")).toHaveText("You changed invoice/tax.ts in 3 of your 5 merged pull requests here; no reviewer yet");
  await pickFromMenu(page, row, "Why this is suggested");
  await expect(row.getByTestId("fy-sug-why-panel")).toContainText("Adds you as a reviewer on GitHub. No comment is posted.");
  await row.getByTestId("fy-sug-accept").click();
  await expect(part.getByTestId("fy-sug-said")).toContainText("You are reviewing it.");
  expect(body(sent, "/api/foryou/suggestions")).toEqual([{ key: "review:acme/billing#218", action: "accept" }]);
});

test("snooze and done take a row away with undo, and the count follows", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  const row = (where: string) => page.getByTestId("fy-need").filter({ hasText: where });
  await pickFromMenu(page, row("acme/web#470"), /^Snooze until tomorrow/);
  await expect(row("acme/web#470")).toHaveCount(0);
  expect(body(sent, "/api/foryou/items")[0]).toMatchObject({ key: "pr:acme/web#470", action: "snooze" });
  await expect(page.getByTestId("fy-status")).toContainText("5 things need you");
  await page.getByTestId("toast").getByRole("button", { name: "Undo" }).click();
  await expect(row("acme/web#470")).toHaveCount(1);
  expect(body(sent, "/api/foryou/items").at(-1)).toEqual({ key: "pr:acme/web#470", action: "undo" });
  await pickFromMenu(page, row("acme/api#479"), /^Mark done/);
  await expect(row("acme/api#479")).toHaveCount(0);
  expect(body(sent, "/api/foryou/items").at(-1)).toMatchObject({ key: "pr:acme/api#479", action: "done" });
});

test("the keyboard: j/k move, H snoozes, ? lists the keys, G then F comes back", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await expect(page.getByTestId("fy-need")).toHaveCount(6);
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("j");
  await expect(page.getByTestId("fy-need").first()).toBeFocused();
  await page.keyboard.press("j");
  await expect(page.getByTestId("fy-need").nth(1)).toBeFocused();
  await page.keyboard.press("k");
  await expect(page.getByTestId("fy-need").first()).toBeFocused();
  await page.keyboard.press("h");
  await expect.poll(() => body(sent, "/api/foryou/items")[0]?.key).toBe("run:run_101a");
  await page.keyboard.press("?");
  await expect(page.getByTestId("fy-help")).toContainText("G then F");
  await page.keyboard.press("Escape");
  await page.goto("/prs");
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("g");
  await page.keyboard.press("f");
  await expect(page).toHaveURL(/\/foryou\/?$/);
});

test("Customize hides parts, keeps the order, picks the landing page, and turns muted kinds back on", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await pickFromMenu(page, page, "Customize", "More for this page");
  const dlg = page.getByTestId("fy-customize");
  await expect(dlg.getByTestId("fy-customize-row")).toHaveCount(6);
  await expect(dlg.getByTestId("fy-customize-row").filter({ hasText: "Yours now" })).toHaveCount(0);
  await dlg.getByTestId("fy-customize-row").filter({ hasText: "Waiting on others" }).getByRole("checkbox").uncheck();
  await expect(dlg.getByRole("button", { name: /^Move / })).toHaveCount(0);
  await dlg.getByTestId("fy-landing-foryou").check();
  await axe(page, "customize");
  await dlg.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("fy-section-waiting")).toHaveCount(0);
  const last = body(sent, "/api/foryou/prefs").at(-1);
  expect(last.layout.hidden).toEqual(["waiting"]);
  expect(last.layout.landing).toBe("foryou");
  // The order stays the same: Do this next, Yours now, With CoderHelm, then the folds.
  const order = await page.locator("section[data-testid^=fy-section-]").evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
  expect(order.slice(0, 4)).toEqual(["fy-section-next", "fy-section-needs", "fy-section-working", "fy-section-sprint"]);
  expect(await page.evaluate(() => localStorage.getItem("ch-landing"))).toBe("foryou");
});

test("the chosen landing page opens a visit there, on a wide screen too", async ({ page }) => {
  await mockForYou(page);
  await page.addInitScript(() => localStorage.setItem("ch-landing", "foryou"));
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  await expect(page).toHaveURL(/\/foryou\/?$/);
});

test("unset, a wide screen opens on Runs and a phone on For you", async ({ page }) => {
  await mockForYou(page);
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  await expect(page.getByTestId("foryou")).toHaveCount(0);
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await page.evaluate(() => sessionStorage.clear());
  await page.setViewportSize(PHONE);
  await page.goto("/");
  await expect(page).toHaveURL(/\/foryou\/?$/);
});

test("quiet: says nothing needs you once, and what waits on others is listed below it", async ({ page }) => {
  await openForYou(page, "quiet");
  await expect(page.getByTestId("fy-status")).toContainText("Nothing needs you");
  await expect(page.getByTestId("fy-quiet")).toContainText("Nothing needs you");
  // The oldest pull request out is the first of Waiting on others, not said twice.
  await expect(page.getByTestId("fy-quiet")).not.toContainText("Your oldest pull request");
  await expect(page.getByTestId("fy-waiting").first()).toContainText("Paginate the orders export");
  await expect(page.getByTestId("fy-waiting").first().getByTestId("fy-nudge")).toBeVisible();
  await expect(page.getByTestId("fy-section-next")).toHaveCount(0);
  await expect(page.getByTestId("fy-offer")).toContainText("CoderHelm can do 2 of your tickets");
  await axe(page, "quiet");
});

test("GitHub on, Jira not: one click on the suggestion, or search, or a code from Jira", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "partial", DESKTOP, sent);
  await expect(page.getByTestId("fy-status")).toContainText("4 things need you");
  const link = page.getByTestId("fy-link-jira");
  await expect(link.getByTestId("jira-link-question")).toContainText("Are you Dana Ortiz in Jira?");
  await expect(link.getByTestId("fy-seen-on")).toHaveText("Seen on BOOK-112, BOOK-115");
  await expect(page.getByTestId("fy-accounts-line")).toContainText("Jira: not linked");
  await expect(link.getByTestId("jira-link-pick")).toBeVisible();
  await axe(page, "partial");
  // The code stays, as the secondary way.
  await link.getByTestId("jira-link-code").click();
  const code = page.getByTestId("fy-link-code");
  await expect(code.getByTestId("fy-code")).toHaveText("K7QF-2MXA-9RTB-HC4D");
  await expect(code).toContainText("Link my CoderHelm account");
  await expect(code).toContainText(/it works once, for 1[45] min/);
  await expect(code).toContainText("Your admin’s Jira connection, and what CoderHelm can read, don’t change.");
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira" && s.method === "POST")).toHaveLength(1);
  await page.keyboard.press("Escape");
  await link.getByTestId("jira-link-not-me").click();
  expect(body(sent, "/api/foryou/link/jira/not-me")).toEqual([{ account_id: "557058:dana0001" }]);
});

test("unlinking Jira is the person's own, one click", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYou(page, "busy", DESKTOP, sent);
  await openAccounts(page);
  await page.getByTestId("fy-unlink").click();
  await expect(page.getByTestId("toast")).toContainText("Jira unlinked");
  expect(sent.filter((s) => s.path === "/api/foryou/link/jira" && s.method === "DELETE")).toHaveLength(1);
});

test("not connected: both accounts to link, and no claim about what it cannot see", async ({ page }) => {
  await openForYou(page, "nc");
  await expect(page.getByTestId("fy-status")).toHaveText("Link your GitHub account to see what is waiting on you.");
  await expect(page.getByTestId("fy-connect-github")).toHaveAttribute("href", /\/auth\/github\?purpose=user_link&return_to=%2Fforyou(%2F)?$/);
  await expect(page.getByTestId("jira-link-card")).toBeVisible();
  // Nothing is known yet, so nothing is said to be clear and no number shows.
  await expect(page.getByTestId("fy-quiet")).toHaveCount(0);
  await expect(page.getByTestId("fy-stats")).toHaveCount(0);
  await axe(page, "not connected");
});

test("loading, error and an older backend", async ({ page }) => {
  await openForYou(page, "loading");
  await expect(page.getByTestId("fy-loading")).toBeVisible();

  await openForYou(page, "error");
  await expect(page.getByTestId("fy-error")).toContainText("For you couldn't be read");
  await expect(page.getByTestId("fy-error").getByRole("button", { name: "Try again" })).toBeVisible();

  // An older backend: the Inbox's rows stand in as what needs you.
  await openForYou(page, "old");
  await expect(page.getByTestId("fy-fallback")).toContainText("This CoderHelm is an older version");
  await expect(page.getByTestId("fy-need").first()).toBeVisible();
  await expect(page.getByTestId("fy-sprint-problem")).toContainText("It arrives with the next update.");
});

test("an empty sprint and an older Jira app each say so", async ({ page }) => {
  await openForYou(page, "empty_sprint");
  await expect(page.getByTestId("fy-sprint-empty")).toContainText("No open tickets in your sprint");
  await openForYou(page, "app_old");
  await expect(page.getByTestId("fy-sprint-problem")).toContainText("older CoderHelm app that can't read a sprint");
});

test("plans and security findings that wait on you are in the list and the count", async ({ page }) => {
  await openForYou(page, "busy", DESKTOP, [], { decisions: true });
  await page.getByTestId("fy-section-needs").getByTestId("fy-show-more").click();
  await expect(page.locator("[data-testid=fy-need][data-kind=plan]")).toHaveCount(2);
  await expect(page.locator("[data-testid=fy-need][data-kind=security]")).toHaveCount(1);
  await expect(page.getByTestId("fy-status")).toContainText("9 things need you");
});

test("plans and findings already in the first answer are not asked for again, and one that failed is", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname;
    if (p === "/api/plans" || p === "/api/security/findings") asked.push(p);
  });
  const plan = { key: "plan:p1", group: "asks", kind: "plan", label: "Plan", where: "acme/api", title: "Move book search to its own service", why: "A plan waits for your OK.", since: null, who: null, by_coderhelm: true, action: { label: "Read plan", href: "/plans/detail?id=p1" }, href: "/plans/detail?id=p1" } as never;
  await openForYou(page, "busy", DESKTOP, [], { decisions: true, mutate: (b) => { b.needs.asks.push(plan); b.decisions_read = { plans: true, security: true }; } });
  await expect(page.locator("[data-testid=fy-need][data-kind=plan]")).toHaveCount(1);
  await expect(page.getByTestId("fy-status")).toContainText("7 things need you");
  await expect(page.getByTestId("fy-more-loading")).toHaveCount(0);
  expect(asked).toEqual([]);
  // The findings were too slow for the first answer: they come from their own endpoint.
  await openForYou(page, "busy", DESKTOP, [], { decisions: true, mutate: (b) => { b.needs.asks.push(plan); b.decisions_read = { plans: true, security: false }; } });
  await expect(page.getByTestId("fy-status")).toContainText("8 things need you");
  await page.getByTestId("fy-section-needs").getByTestId("fy-show-more").click();
  await expect(page.locator("[data-testid=fy-need][data-kind=security]")).toHaveCount(1);
  await expect(page.getByTestId("fy-status")).toContainText("8 things need you");
  expect(new Set(asked)).toEqual(new Set(["/api/security/findings"]));
});

test("the sidebar starts with For you, then Your machine, Navigator, Voyages and Runs; Setup sits lower; /inbox comes here", async ({ page }) => {
  await openForYou(page);
  const nav = page.getByTestId("main-nav").first().getByRole("link");
  await expect(nav.first()).toHaveText(/^For you/);
  await expect(nav.nth(1)).toHaveText(/^Your machine/);
  await expect(nav.nth(2)).toHaveText(/^Navigator/);
  await expect(nav.nth(3)).toHaveText(/^Voyages/);
  await expect(nav.nth(4)).toHaveText(/^Runs/);
  const labels = (await nav.allInnerTexts()).map((t) => t.replace(/\d+/g, "").trim());
  expect(labels.indexOf("Setup")).toBeGreaterThan(labels.indexOf("Insights"));
  await expect(nav.first()).toHaveAttribute("aria-current", "page");
  await expect(nav.first()).toHaveAccessibleName(/^For you,? 6 things need you/);
  await page.goto("/inbox");
  await expect(page).toHaveURL(/\/foryou\/?$/);
});

for (const state of ["busy", "partial", "nc"] as const) {
  test(`phone (${state}): no sideways scroll at 320 and 375, and WCAG 2.2 AA`, async ({ page }) => {
    await openForYou(page, state, PHONE);
    await expect(page.getByTestId("fy-status")).toBeVisible();
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 760 });
      await page.waitForTimeout(200);
      expect(await sideways(page), `${state} at ${width}px`).toBeLessThanOrEqual(0);
    }
    await axe(page, `phone ${state}`);
  });
}

test("phone: Yours now shows five rows and a way to the rest, and Customize is in the page's menu", async ({ page }) => {
  await openForYou(page, "busy", PHONE);
  await pickFromMenu(page, page, "Customize", "More for this page");
  await expect(page.getByTestId("fy-customize")).toBeVisible();
  await page.keyboard.press("Escape");
  await openForYou(page, "big", PHONE);
  const yours = page.getByTestId("fy-section-needs");
  await expect(yours.getByTestId("fy-need")).toHaveCount(5);
  const all = Number((await page.locator("#h-needs").innerText()).match(/(\d+)\s*$/)![1]);
  await yours.getByTestId("fy-show-more").click();
  await expect(yours.getByTestId("fy-need")).toHaveCount(all);
  await yours.getByTestId("fy-show-more").click();
  await expect(yours.getByTestId("fy-need")).toHaveCount(5);
});

test("phone: the give sheet and suggestions pass at 375 with no sideways scroll", async ({ page }) => {
  await openForYou(page, "busy", PHONE);
  await giveOf(page, "BOOK-112");
  await expect(page.getByTestId("fy-plan-text")).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await axe(page, "phone give sheet");
});

test("a row keeps room for its words at every laptop width: the button goes under the text when the list is narrow", async ({ page }) => {
  for (const [width, under] of [[1440, false], [1280, false], [1100, true], [1024, true], [900, false]] as const) {
    await openForYou(page, "busy", { width, height: 900 });
    const row = page.getByTestId("fy-suggested").first();
    const words = (await row.locator("> div").first().boundingBox())!;
    const button = (await row.getByTestId("fy-sug-accept").boundingBox())!;
    expect(words.width, `the words at ${width}`).toBeGreaterThan(260);
    expect(button.y >= words.y + words.height, `the button at ${width}`).toBe(under);
  }
});
