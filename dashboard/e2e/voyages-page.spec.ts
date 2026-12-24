import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { DECISIONS, VOYAGE_ID, mockVoyage, type VoyageDb } from "./voyages-page-data";

// The voyage page (screens 09 to 16): the forecast and what needs a person on
// a desktop and a phone, every state the voyage can be in, each one-click way
// on, the item panel, every setting, pause and resume, approving a plan or
// asking for changes, each way on for a stuck item, and the decisions search.
// Invented team fernway, Dana Ortiz and Sam Lee; see voyages-page-data.ts.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PAGE = `/voyages/detail?id=${VOYAGE_ID}`;

async function open(page: Page, state = "on_track", url = PAGE, size = DESKTOP): Promise<VoyageDb> {
  await page.setViewportSize(size);
  const db = await mockVoyage(page, state);
  await page.goto(url);
  return db;
}

async function axe(page: Page, include = "main") {
  const r = await new AxeBuilder({ page }).include(include).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const posted = (db: VoyageDb, path: string) => db.calls.filter((c) => c.method !== "GET" && c.path === `/api/voyages/${VOYAGE_ID}${path}`);

test.describe("the voyage page on a desktop", () => {
  test("on track: the line on top, its range, the slip, the plan in steps, since yesterday and the rail", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Saved addresses at checkout");
    await expect(page.getByTestId("voyage-health")).toHaveText("On track");
    await expect(page.getByTestId("voyage-lead")).toContainText("fernway/checkout-web, fernway/stock-reservations-api · Dana Ortiz · started Mon 7 Dec · Jira epic FWY-511 · 2.1M tokens so far");
    const card = page.getByTestId("forecast-card").first();
    await expect(card.getByTestId("progress-headline")).toHaveText("7 of 12 done");
    await expect(card.getByTestId("fact-needs")).toHaveText("2 items need you");
    await expect(card.getByTestId("forecast-head")).toHaveText("Likely done Tuesday 22 December");
    await expect(card).toContainText("8 in 10 by Wednesday 30 December, from this voyage’s own pace: 7 items in 6 working days. 24 to 31 December count as quiet days.");
    await expect(card.getByTestId("state-legend")).toContainText("1 needs an answer");
    await expect(card.getByRole("img", { name: /7 of 12 so far; likely all by Tuesday 22 December, 8 in 10 by Wednesday 30 December/ })).toBeVisible();
    await expect(page.getByTestId("likely-to-slip")).toContainText("FWY-518 Quote shipping and tax again · on the longest chain");
    // The plan: open items in steps, what each waits on said plainly, done items folded.
    await expect(page.locator("#plan").getByTestId("plan-step").first()).toBeVisible();
    await expect(page.locator('#plan [data-testid="plan-row"][data-key="FWY-522"]').getByTestId("after")).toHaveText("After FWY-517 and FWY-518");
    await expect(page.locator("#plan").getByTestId("plan-done")).toContainText("7 items");
    await expect(page.getByTestId("since-row")).toHaveCount(5);
    await page.locator("#plan").getByRole("button", { name: "Milestones" }).click();
    await expect(page.getByTestId("milestone")).toHaveCount(3);
    await expect(page.getByTestId("milestone").nth(0)).toContainText("Done Wed 9 Dec · requests suite on staging passed");
    await expect(page.locator('#plan [data-testid="item-row"][data-key="FWY-522"]')).toContainText("Waits on 2");
    await expect(page.getByTestId("rail-who")).toContainText("1 slot is free; the next item waits on an order rule.");
    await expect(page.getByTestId("rail-tokens")).toHaveText("2.1M of 4M budget");
    await expect(page.getByTestId("rail-sync")).toContainText("Synced with FWY-511");
    await expect(page.getByTestId("rail-sync")).toContainText("Two-way · 12 child issues · read 3 min ago");
    await expect(page.getByTestId("rail-decisions")).toContainText("All 9");
    // Tokens, never dollars, on the voyage page.
    await expect(page.locator("main")).not.toContainText("$");
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await axe(page);
  });

  test("at risk: the pill says so and the dates move", async ({ page }) => {
    await open(page, "at_risk");
    await expect(page.getByTestId("voyage-health")).toHaveText("At risk");
    await expect(page.getByTestId("forecast-head").first()).toHaveText("Likely done Tuesday 29 December");
  });

  test("paused: a note says why, nothing new starts, and Resume starts it again", async ({ page }) => {
    const db = await open(page, "paused");
    await expect(page.getByTestId("voyage-health")).toHaveText("Paused");
    await expect(page.getByTestId("paused-note")).toContainText("waiting on the design review");
    await page.getByTestId("pause").click();
    await expect(page.getByTestId("voyage-health")).toHaveText("On track");
    await expect(page.getByTestId("paused-note")).toHaveCount(0);
    expect(posted(db, "/resume")).toHaveLength(1);
  });

  test("pause from the header, then resume", async ({ page }) => {
    const db = await open(page);
    await expect(page.getByTestId("pause")).toHaveText("Pause");
    await page.getByTestId("pause").click();
    await expect(page.getByText("Paused. Running items finish their round; nothing new starts.")).toBeVisible();
    await expect(page.getByTestId("pause")).toHaveText("Resume");
    await page.getByTestId("pause").click();
    await expect(page.getByTestId("pause")).toHaveText("Pause");
    expect(posted(db, "/pause")).toHaveLength(1);
    expect(posted(db, "/resume")).toHaveLength(1);
  });

  test("over budget: what happened, in tokens, and a way to raise it", async ({ page }) => {
    await open(page, "over_budget");
    await expect(page.getByTestId("voyage-health")).toHaveText("Over budget");
    const note = page.getByTestId("budget-note");
    await expect(note).toContainText("4M tokens of 4M tokens");
    await expect(note).not.toContainText("$");
    await note.getByRole("link", { name: "Raise the budget" }).click();
    await expect(page.getByTestId("settings-tab")).toBeVisible();
  });

  test("done: the date it finished, every item merged, nothing needs anyone", async ({ page }) => {
    await open(page, "done");
    await expect(page.getByTestId("voyage-health")).toHaveText("Done");
    await expect(page.getByTestId("forecast-head").first()).toHaveText("Done Tuesday 22 December");
    await expect(page.getByTestId("need")).toHaveCount(0);
    await expect(page.getByTestId("pause")).toHaveCount(0);
    await expect(page.getByTestId("plan-step")).toHaveCount(0);
    await expect(page.locator("#plan").getByTestId("plan-done")).toContainText("12 items");
    await axe(page);
  });
});

test.describe("needs you, one click each", () => {
  test("answer a question with an option", async ({ page }) => {
    const db = await open(page);
    const q = page.locator('[data-testid="need"][data-kind="question"]');
    await expect(q).toContainText("How far back should addresses be copied?");
    await q.getByRole("button", { name: "The last 12 months" }).click();
    await expect(q).toHaveCount(0);
    expect(posted(db, "/answer")[0].body).toEqual({ question_id: "q_back", option: "months_12", text: null });
  });

  test("answer a question in words", async ({ page }) => {
    const db = await open(page);
    const q = page.locator('[data-testid="need"][data-kind="question"]');
    await q.getByRole("button", { name: "Answer in words" }).click();
    await q.getByTestId("answer-words").fill("The last 24 months");
    await q.getByRole("button", { name: "Send the answer" }).click();
    await expect(q).toHaveCount(0);
    expect(posted(db, "/answer")[0].body).toEqual({ question_id: "q_back", option: null, text: "The last 24 months" });
  });

  test("Mark the test flaky and go on", async ({ page }) => {
    const db = await open(page);
    const stuck = page.locator('[data-testid="need"][data-kind="stuck"]');
    await expect(stuck.locator("code")).toHaveText("cart_totals.spec.ts");
    await stuck.getByRole("button", { name: "Mark the test flaky and go on" }).click();
    await expect(stuck).toHaveCount(0);
    expect(posted(db, "/items/t518/act")[0].body).toEqual({ choice: "fix" });
  });

  test("Give it to Sam", async ({ page }) => {
    const db = await open(page);
    await page.locator('[data-testid="need"][data-kind="stuck"]').getByRole("button", { name: "Give it to Sam" }).click();
    await expect(page.getByText("Give it to Sam: done for FWY-518.")).toBeVisible();
    expect(posted(db, "/items/t518/act")[0].body).toEqual({ choice: "person" });
  });

  test("Open the run goes to the run", async ({ page }) => {
    await open(page);
    const link = page.locator('[data-testid="need"][data-kind="stuck"]').getByRole("link", { name: "Open the run" });
    await expect(link).toHaveAttribute("href", /\/runs\/detail\/?\?id=run_518/);
  });

  test("a refused action says why and keeps the card", async ({ page }) => {
    const db = await open(page);
    db.refuse = { status: 403, message: "Only the voyage's owner or an admin can do that." };
    const stuck = page.locator('[data-testid="need"][data-kind="stuck"]');
    await stuck.getByRole("button", { name: "Mark the test flaky and go on" }).click();
    await expect(page.getByText("Only the voyage's owner or an admin can do that.")).toBeVisible();
    await expect(stuck).toHaveCount(1);
  });
});

test.describe("the item panel", () => {
  test("a running item: where it is, done when, the spec, touches, order and who", async ({ page }) => {
    const db = await open(page);
    await page.locator('#plan [data-testid="plan-row"][data-key="FWY-517"]').getByTestId("plan-title").click();
    await expect(page).toHaveURL(/item=t517/);
    const panel = page.getByTestId("item-panel");
    await expect(panel.getByRole("heading", { name: "Preselect the default address" })).toBeVisible();
    await expect(panel).toContainText("FWY-517 · Milestone 2");
    await expect(panel.locator('[aria-current="step"]')).toContainText("Code");
    await expect(panel.getByTestId("item-now")).toContainText("212K tokens on Dana’s Claude plan");
    await expect(panel.locator('[data-testid="done-when"][data-met="true"]')).toHaveCount(2);
    await expect(panel).toContainText("saved-addresses-spec.md §3.2 · quoted as written");
    await expect(panel.locator('[data-testid="order-line"][data-met="true"]')).toContainText("Starts after FWY-515 merges");
    await expect(panel.getByTestId("item-who")).toContainText("Dana's MacBook because Dana is the assignee");
    await panel.getByRole("button", { name: "Send to the cloud" }).click();
    await expect(page.getByText("Send to the cloud: done for FWY-517.")).toBeVisible();
    expect(posted(db, "/items/t517/act")[0].body).toEqual({ choice: "send_to_cloud" });
    await axe(page, '[data-testid="item-panel"]');
    await page.keyboard.press("Escape");
    await expect(page).not.toHaveURL(/item=/);
  });

  test("a stuck item: the failed check and the way to its replan", async ({ page }) => {
    await open(page, "on_track", `${PAGE}&item=t518`);
    const panel = page.getByTestId("item-panel");
    await expect(panel.locator('[aria-current="step"]')).toHaveCount(0);
    await expect(panel.getByTestId("item-now")).toContainText("checks failed 3 times");
    await panel.getByRole("link", { name: "See the ways on" }).click();
    await expect(page).toHaveURL(/\/voyages\/replan\/?\?id=v_addr&item=t518/);
  });

  test("a person's item: by hand, no plan, no run", async ({ page }) => {
    await open(page, "on_track", `${PAGE}&item=t523`);
    const panel = page.getByTestId("item-panel");
    await expect(panel.getByTestId("item-who")).toContainText("Sam Lee by hand, because Sam took it");
    await expect(panel).toContainText("A person’s item: no plan to approve");
    await expect(panel.getByRole("link", { name: "Open the run" })).toHaveCount(0);
  });
});

test.describe("settings", () => {
  test("every control saves, in tokens, with dollars only on Settings, Budget", async ({ page }) => {
    const db = await open(page, "on_track", `${PAGE}&tab=settings`);
    const tab = page.getByTestId("settings-tab");
    await expect(tab).not.toContainText("$");
    await expect(tab.getByRole("link", { name: "See it in dollars in Settings, Budget" })).toHaveAttribute("href", /\/settings\/budget/);
    const last = () => posted(db, "/settings").at(-1)?.body as Record<string, unknown>;

    await tab.getByTestId("switch-autorun").click();
    await expect.poll(() => last()?.auto_run).toBe(false);
    await tab.getByRole("combobox", { name: "Who works an item" }).click();
    await page.getByRole("option", { name: "Always the cloud" }).click();
    await expect.poll(() => last()?.run_where).toBe("cloud");
    await tab.getByRole("combobox", { name: "At most at once" }).click();
    await page.getByRole("option", { name: "5 items" }).click();
    await expect.poll(() => last()?.parallel).toBe(5);
    await tab.getByRole("radio", { name: /Every item/ }).click();
    await expect.poll(() => last()?.plan_approval).toBe("every");
    await tab.getByTestId("switch-stop").click();
    await expect.poll(() => last()?.stop_between_milestones).toBe(false);
    await tab.getByTestId("budget-input").fill("6000000");
    await tab.getByTestId("budget-input").press("Enter");
    await expect.poll(() => last()?.token_budget).toBe(6_000_000);
    await expect(tab.getByTestId("budget-input")).toHaveValue("6,000,000");
    await tab.getByTestId("switch-laptop").click();
    await expect.poll(() => last()?.count_laptop_tokens).toBe(true);
    await tab.getByRole("radio", { name: /Stacked per milestone/ }).click();
    await expect.poll(() => last()?.pr_mode).toBe("stacked_milestone");
    await tab.getByRole("radio", { name: /Ask each time/ }).click();
    await expect.poll(() => last()?.on_conflict).toBe("ask_each_time");
    await tab.getByRole("combobox", { name: "A ticket deleted in Jira" }).click();
    await page.getByRole("option", { name: "Make it again" }).click();
    await expect.poll(() => last()?.on_deleted).toBe("recreate");
    await tab.getByRole("combobox", { name: "Digest", exact: true }).click();
    await page.getByRole("option", { name: "Daily at 08:00" }).click();
    await expect.poll(() => last()?.digest_hour).toBe(8);
    await tab.getByRole("combobox", { name: "Who gets the digest" }).click();
    await page.getByRole("option", { name: "Everyone on the voyage" }).click();
    await expect.poll(() => (last()?.digest_to as string[])?.sort()).toEqual(["u_dana", "u_sam"]);
    await tab.getByTestId("switch-weekly").click();
    await expect.poll(() => last()?.weekly).toBe(false);
    await tab.getByTestId("slack-input").fill("checkout-team");
    await tab.getByTestId("slack-input").press("Enter");
    await expect.poll(() => last()?.slack_channel).toBe("#checkout-team");
    await axe(page);
  });

  test("auto-run is refused without the permission, with its message", async ({ page }) => {
    const db = await open(page, "no_autorun", `${PAGE}&tab=settings`);
    const row = page.getByTestId("set-autorun");
    await expect(row).toContainText("Only people with the Auto-run voyages permission can turn it on");
    await row.getByTestId("switch-autorun").click();
    await expect(row.getByTestId("autorun-refused")).toContainText("Auto-run needs the Auto-run voyages permission");
    await expect(row.getByTestId("switch-autorun")).toHaveAttribute("aria-checked", "false");
    expect(posted(db, "/settings")).toHaveLength(0);
  });

  test("a setting the server refuses says why", async ({ page }) => {
    const db = await open(page, "on_track", `${PAGE}&tab=settings`);
    db.refuse = { status: 403, message: "A budget above the team default needs an admin." };
    await page.getByTestId("budget-input").fill("9000000");
    await page.getByTestId("budget-input").press("Enter");
    await expect(page.getByText("A budget above the team default needs an admin.")).toBeVisible();
    await expect(page.getByTestId("budget-input")).toHaveValue("4,000,000");
  });

  test("switch where tickets live, archive, abandon", async ({ page }) => {
    const db = await open(page, "on_track", `${PAGE}&tab=settings`);
    await page.getByTestId("tracker-change").click();
    const dialog = page.getByTestId("tracker-dialog");
    await dialog.getByRole("checkbox", { name: /GitHub issues/ }).check();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog).toHaveCount(0);
    expect((posted(db, "/tracker")[0].body as { tracker: { github: boolean; jira: boolean } }).tracker).toMatchObject({ jira: true, github: true });

    await page.getByTestId("archive").click();
    await page.getByRole("button", { name: "Archive" }).last().click();
    await expect(page.getByTestId("voyage-health")).toHaveText("Archived");
    expect(posted(db, "/archive")).toHaveLength(1);
  });

  test("ticks in the tickets dialog stay when the voyage is read again", async ({ page }) => {
    await page.clock.install();
    const db = await open(page, "on_track", `${PAGE}&tab=settings`);
    await page.getByTestId("tracker-change").click();
    const github = page.getByTestId("tracker-dialog").getByRole("checkbox", { name: /GitHub issues/ });
    const jira = page.getByTestId("tracker-dialog").getByRole("checkbox", { name: /Jira/ });
    await expect(jira).toBeChecked();
    await github.check();
    // A teammate turns Jira off and renames the voyage; the page reads it again.
    db.voyage = { ...db.voyage, title: "Checkout, renamed", settings: { ...db.voyage.settings, tracker: { ...db.voyage.settings.tracker, jira: false } } };
    await page.clock.fastForward(31_000);
    await expect(page.locator("h1")).toContainText("Checkout, renamed");
    await expect(github).toBeChecked();
    await expect(jira).toBeChecked();
  });

  test("abandon shows what was undone", async ({ page }) => {
    const db = await open(page, "on_track", `${PAGE}&tab=settings`);
    await page.getByTestId("abandon").click();
    await page.getByRole("button", { name: "Abandon" }).last().click();
    await expect(page.getByTestId("abandon-summary")).toContainText("Removed 9 order rules.");
    expect(posted(db, "/abandon")).toHaveLength(1);
  });
});

test.describe("the other tabs", () => {
  test("decisions are searchable", async ({ page }) => {
    await open(page, "on_track", `${PAGE}&tab=decisions`);
    await expect(page.getByTestId("decision")).toHaveCount(DECISIONS.length);
    await page.getByTestId("decisions-search").fill("Sam");
    await expect(page.getByTestId("decision")).toHaveCount(1);
    await expect(page.getByTestId("decision")).toContainText("Keep the old one-off address form for guests.");
    await page.getByTestId("decisions-search").fill("nothing like this");
    await expect(page.getByText("No decision mentions “nothing like this”.")).toBeVisible();
    await page.getByTestId("decisions-search").fill("split");
    await expect(page.getByTestId("decision")).toHaveCount(1);
    await expect(page.getByTestId("decision")).toContainText("FWY-515");
    await axe(page);
  });

  test("items filter by state; the order graph opens an item", async ({ page }) => {
    await open(page, "on_track", `${PAGE}&tab=items`);
    await expect(page.getByTestId("item-row")).toHaveCount(12);
    await page.getByRole("radio", { name: /Need a person/ }).click();
    await expect(page.getByTestId("item-row")).toHaveCount(2);
    await page.getByRole("tab", { name: "Order" }).or(page.getByRole("link", { name: "Order", exact: true })).first().click();
    await expect(page).toHaveURL(/tab=order/);
  });

  test("the spec: sources and what each requirement is covered by", async ({ page }) => {
    await open(page, "on_track", `${PAGE}&tab=spec`);
    await expect(page.getByTestId("sources").getByRole("listitem")).toHaveCount(3);
    await expect(page.getByTestId("requirement").filter({ hasText: "International postcodes" })).toContainText("Not covered");
  });
});

test.describe("on a phone", () => {
  test("the line on top, needs you, the plan and since yesterday with chips below", async ({ page }) => {
    await open(page, "on_track", PAGE, PHONE);
    const card = page.getByTestId("forecast-card").last();
    await expect(card.getByTestId("forecast-head")).toHaveText("Likely done Tue 22 Dec");
    await expect(card).toContainText("8 in 10 by Wed 30 Dec.");
    await expect(page.getByTestId("burnup").last()).toBeHidden();
    await expect(page.getByTestId("rail")).toBeHidden();
    // The chip sits under the words, so the words keep the row's width.
    const row = page.getByTestId("since-row").first();
    const words = await row.getByText("FWY-520 merged").boundingBox();
    const chip = await row.getByTestId("since-chip-below").boundingBox();
    expect(chip!.y).toBeGreaterThan(words!.y + words!.height - 1);
    await expect(page.locator("#plan").getByTestId("plan-step").first().getByTestId("plan-row").first()).toBeVisible();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await axe(page);
  });

  test("an item panel fills the screen", async ({ page }) => {
    await open(page, "on_track", `${PAGE}&item=t517`, PHONE);
    const panel = page.getByTestId("item-panel");
    await expect(panel).toBeVisible();
    const box = await panel.boundingBox();
    expect(Math.round(box!.width)).toBe(PHONE.width);
  });
});

test.describe("approve a plan", () => {
  for (const size of [PHONE, DESKTOP]) {
    test(`approve, at ${size.width} wide`, async ({ page }) => {
      const db = await open(page, "on_track", `/voyages/approve?id=${VOYAGE_ID}`, size);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Approve a plan");
      await expect(page.getByTestId("plan-card")).toContainText("FWY-519 · first item of milestone 3");
      await expect(page.getByTestId("covers")).toHaveText("Your yes covers the 4 later items in milestone 3 too, as long as their plans keep this shape.");
      await expect(page.getByTestId("plan-card")).toContainText("About 260K tokens");
      await expect(page.getByText("If nobody answers, it waits. Nothing runs without a yes.")).toBeVisible();
      await axe(page);
      expect(await sideways(page)).toBeLessThanOrEqual(0);
      await page.getByTestId("approve").click();
      await expect(page.getByTestId("approve-done")).toContainText("Approved");
      expect(posted(db, "/approve")[0].body).toEqual({ decision: "approve", item: "t519", note: null });
    });
  }

  test("ask for changes with a note", async ({ page }) => {
    const db = await open(page, "on_track", `/voyages/approve?id=${VOYAGE_ID}`, PHONE);
    await page.getByTestId("ask-changes").click();
    await page.getByTestId("changes-note").fill("Keep the form on one page.");
    await page.getByRole("button", { name: "Send the note" }).click();
    await expect(page.getByTestId("approve-done")).toContainText("Sent back for changes");
    expect(posted(db, "/approve")[0].body).toEqual({ decision: "changes", item: "t519", note: "Keep the form on one page." });
  });
});

test.describe("replan a stuck item", () => {
  test("impact first, then the five ways on, the suggested one picked", async ({ page }) => {
    await open(page, "on_track", `/voyages/replan?id=${VOYAGE_ID}&item=t518`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("FWY-518 failed 3 times");
    const impact = page.getByTestId("impact");
    await expect(impact).toContainText("2 items");
    await expect(impact).toContainText("FWY-522, FWY-523");
    await expect(impact).toContainText("Tue 22 Dec");
    await expect(impact).toContainText("It’s on the longest chain");
    const top = await impact.boundingBox();
    const ways = await page.getByTestId("choices").boundingBox();
    expect(top!.y).toBeLessThan(ways!.y);
    await expect(page.getByTestId("choice")).toHaveCount(5);
    await expect(page.getByRole("radio", { name: /Mark cart_totals.spec.ts flaky/ })).toBeChecked();
    await axe(page);
  });

  for (const [id, name] of [["fix", /flaky/], ["split", /Split it in two/], ["approach", /different approach/], ["person", /Give it to a person/], ["drop", /Drop it/]] as const) {
    test(`choose: ${id}`, async ({ page }) => {
      const db = await open(page, "on_track", `/voyages/replan?id=${VOYAGE_ID}&item=t518`);
      await page.getByRole("radio", { name }).check();
      await page.getByTestId("do-it").click();
      await expect(page).toHaveURL(/\/voyages\/detail\/?\?id=v_addr$/);
      expect(posted(db, "/items/t518/replan")[0].body).toEqual({ choice: id });
    });
  }

  test("on a phone, nothing goes sideways", async ({ page }) => {
    await open(page, "on_track", `/voyages/replan?id=${VOYAGE_ID}&item=t518`, PHONE);
    await expect(page.getByTestId("choice").first()).toBeVisible();
    expect(await sideways(page)).toBeLessThanOrEqual(0);
    await axe(page);
  });
});
