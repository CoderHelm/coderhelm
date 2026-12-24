import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { EMPTY_LIST, INJECTION, breakdownVoyage, mockVoyages, type Call, type VoyageDb } from "./voyages-data";

// Voyages, the list and New voyage: the list in priority order (drag or the
// arrow keys to change it), the first voyage, the three ways in (an idea, a
// spec, tickets), reading with a missing repo and each spec problem, the
// breakdown's outline edits, order rules (a loop refused), spec coverage,
// and Create (the dry run, success, 9 of 12 then a retry, and keeping the
// rest without tickets). Every screen also on a phone, and through axe.

const PHONE = { width: 390, height: 844 };

const sent = (db: VoyageDb, path: string, method = "POST"): Call[] => db.calls.filter((c) => c.path === path && c.method === method);
const edits = (db: VoyageDb) => sent(db, "/api/voyages/v_saved/breakdown").flatMap((c) => (c.body as { ops: { op: string }[] }).ops);

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).exclude("nextjs-portal").analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

async function noSideways(page: Page) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(w).toBeLessThanOrEqual(PHONE.width);
}

const row = (page: Page, n: string) => page.locator(`[data-testid="outline-item"][data-n="${n}"]`);
const node = (page: Page, n: string) => page.getByTestId("order-node").filter({ hasText: new RegExp(`^${n.replace(".", "\\.")}`) });

test.describe("the list", () => {
  test("voyages in priority order, with health, what needs someone, progress and the forecast", async ({ page }) => {
    await mockVoyages(page);
    await page.goto("/voyages");
    await expect(page.getByRole("heading", { level: 1, name: "Voyages" })).toBeVisible();
    await expect(page.getByTestId("capacity-tile")).toHaveCount(5);
    await expect(page.getByTestId("capacity")).toContainText("Tokens this week");
    await expect(page.getByTestId("capacity")).toContainText("3.4M");
    await expect(page.getByTestId("capacity")).not.toContainText("$");
    const rows = page.getByTestId("voyage-row");
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(0)).toContainText("Saved addresses at checkout");
    await expect(rows.nth(0).getByTestId("voyage-health")).toHaveText("On track");
    await expect(rows.nth(0).getByTestId("voyage-needs")).toContainText("FWY-521 needs your answer · FWY-518 stuck 26 h");
    await expect(rows.nth(0)).toContainText("7 of 12 done");
    await expect(rows.nth(0)).toContainText("Likely Tue 22 Dec");
    await expect(rows.nth(1).getByTestId("voyage-health")).toHaveText("At risk");
    await expect(rows.nth(1)).toContainText("Waits on Saved addresses: FWY-513 (merged)");
    await expect(rows.nth(2).getByTestId("voyage-health")).toHaveText("Plan to review");
    await expect(rows.nth(2)).toContainText("No items yet");
    await expect(rows.nth(3).getByTestId("voyage-health")).toHaveText("Paused");
    // A voyage being planned opens its review; a running one opens its page.
    await expect(rows.nth(2).getByRole("link", { name: "Refund status emails" })).toHaveAttribute("href", /^\/voyages\/new\/?\?id=v_refund$/);
    await expect(rows.nth(0).getByRole("link", { name: "Saved addresses at checkout" })).toHaveAttribute("href", /^\/voyages\/detail\/?\?id=v_saved_run$/);
    await expect(page.getByTestId("done-recently")).toContainText("Order export to CSV");
    await expect(page.getByTestId("done-recently")).toContainText("2 days later than first forecast");
    await axe(page);
  });

  test("the tabs: Planning, Done and Archived", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages");
    await page.getByRole("button", { name: /^Planning/ }).click();
    await expect(page).toHaveURL(/\/voyages\/?\?tab=planning/);
    await expect(page.getByTestId("voyage-row")).toHaveCount(1);
    await expect(page.getByTestId("voyage-row")).toContainText("Refund status emails");
    expect(db.calls.some((c) => c.path === "/api/voyages" && c.method === "GET")).toBe(true);
    await page.getByRole("button", { name: /^Done/ }).click();
    await expect(page.getByTestId("voyage-row")).toHaveCount(2);
    await expect(page.getByTestId("done-recently")).toHaveCount(0);
    await page.getByRole("button", { name: /^Archived/ }).click();
    await expect(page.getByTestId("list-empty")).toContainText("Archive hides a voyage and keeps everything");
  });

  test("drag a voyage to a new place: the new order is saved", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages");
    const rows = page.getByTestId("voyage-row");
    await expect(rows).toHaveCount(4);
    await rows.nth(3).dragTo(rows.nth(0));
    await expect(rows.nth(0)).toContainText("Gift cards v2");
    await expect.poll(() => sent(db, "/api/voyages/priority", "PUT").length).toBe(1);
    expect(sent(db, "/api/voyages/priority", "PUT")[0].body).toEqual({ order: ["v_gift", "v_saved_run", "v_search", "v_refund"] });
    await expect(page.getByTestId("reorder-say")).toHaveText("Gift cards v2 is now 1 of 4.");
  });

  test("the keyboard moves a voyage too: its number takes the arrow keys", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages");
    const grip = page.getByTestId("voyage-row").nth(0).getByTestId("voyage-grip");
    await grip.focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId("voyage-row").nth(1)).toContainText("Saved addresses at checkout");
    await expect.poll(() => sent(db, "/api/voyages/priority", "PUT").length).toBe(1);
    expect(sent(db, "/api/voyages/priority", "PUT")[0].body).toEqual({ order: ["v_search", "v_saved_run", "v_refund", "v_gift"] });
    // Focus stays on the voyage that moved.
    await expect(page.getByTestId("voyage-row").nth(1).getByTestId("voyage-grip")).toBeFocused();
  });

  test("no voyage yet: the first voyage, an idea first, how it works, and templates", async ({ page }) => {
    await mockVoyages(page, { list: EMPTY_LIST });
    await page.goto("/voyages");
    const first = page.getByTestId("first-voyage");
    await expect(first).toContainText("Start your first voyage");
    await expect(first).toContainText("from an idea or a spec to merged code");
    // An idea first, then a spec, then a Jira epic.
    await expect(first.getByRole("link")).toHaveText(["Describe an idea", "Upload a spec", "Start from a Jira epic"]);
    await expect(page.getByRole("link", { name: "Describe an idea" })).toHaveAttribute("href", /^\/voyages\/new\/?\?way=idea$/);
    await expect(page.getByRole("link", { name: "Upload a spec" })).toHaveAttribute("href", /^\/voyages\/new\/?\?way=spec$/);
    await expect(page.getByRole("link", { name: "Start from a Jira epic" })).toHaveAttribute("href", /^\/voyages\/new\/?\?way=tickets$/);
    await expect(page.getByText("How it works")).toBeVisible();
    await expect(page.getByText("Describe the idea in a sentence or rough notes")).toBeVisible();
    // Only the voyage templates, never a plan template.
    await expect(page.getByTestId("templates").getByRole("link")).toHaveCount(3);
    await axe(page);
    await page.getByRole("link", { name: "Describe an idea" }).click();
    await expect(page).toHaveURL(/\/voyages\/new\/?\?way=idea$/);
    await expect(page.getByRole("link", { name: "From an idea" })).toHaveAttribute("aria-current", "page");
  });

  test("a template opens a new voyage shaped by it: from an idea by default, then created with it", async ({ page }) => {
    const db = await mockVoyages(page, { list: EMPTY_LIST });
    await page.goto("/voyages");
    await page.getByRole("link", { name: /New endpoint plus UI/ }).click();
    await expect(page).toHaveURL(/\/voyages\/new\/?\?way=idea&template=new-endpoint-plus-ui$/);
    await expect(page.getByRole("link", { name: "From an idea" })).toHaveAttribute("aria-current", "page");
    // The template is applied: its milestones, checks and gates, and its title as the name.
    const shape = page.getByTestId("from-template");
    await expect(shape).toContainText("From the template New endpoint plus UI");
    await expect(shape.getByTestId("template-milestones").getByRole("listitem")).toHaveCount(3);
    await expect(shape.getByTestId("template-milestones")).toContainText("The endpoint, behind a flag");
    await expect(shape.getByTestId("template-milestones")).toContainText("Ends: e2e suite on the preview");
    await expect(shape.getByTestId("template-checks")).toContainText("Tests cover the change");
    await expect(shape.getByTestId("template-gates")).toContainText("first plan is approved");
    await expect(page.getByTestId("idea-name")).toHaveValue("New endpoint plus UI");
    // The spec way keeps it too.
    await expect(page.getByRole("link", { name: "From a spec or files" })).toHaveAttribute("href", /template=new-endpoint-plus-ui/);
    await axe(page);
    // Describe the idea: the voyage is made with the template.
    await page.getByTestId("idea-name").fill("Order history export");
    await page.getByTestId("idea-text").fill("let shoppers download their order history as a CSV");
    await page.getByTestId("idea-send").click();
    await expect(page).toHaveURL(/\/voyages\/new\/?\?id=v_idea/);
    expect(sent(db, "/api/voyages")[0].body).toEqual({ text: "let shoppers download their order history as a CSV", title: "Order history export", template: "new-endpoint-plus-ui" });
    // The draft keeps showing the shape it will be broken down into.
    await expect(page.getByTestId("from-template")).toContainText("The screen that uses it");
    await expect(page.getByTestId("turn-coderhelm")).toBeVisible();
    await page.getByTestId("draft-breakdown").click();
    await expect(page.getByTestId("reading")).toBeVisible();
    expect(sent(db, "/api/voyages/v_idea/read").length).toBe(1);
  });

  test("a template with a spec: the name is the template's, and the upload makes the voyage with it", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?way=spec&template=upgrade-dependency-across-repos");
    await expect(page.getByTestId("from-template")).toContainText("Every item's plan is approved before it runs");
    await expect(page.getByLabel("Name")).toHaveValue("Upgrade a dependency across repos");
    await page.getByTestId("file-input").setInputFiles([{ name: "date-library-upgrade.md", mimeType: "text/markdown", buffer: Buffer.from("# Upgrade\n") }]);
    await expect(page.getByTestId("source-row")).toHaveCount(1);
    expect(sent(db, "/api/voyages")[0].body).toMatchObject({ title: "Upgrade a dependency across repos", template: "upgrade-dependency-across-repos" });
    // Start without it: the same way in, no template.
    await page.goto("/voyages/new?way=spec&template=upgrade-dependency-across-repos");
    await page.getByRole("link", { name: "Start without it" }).click();
    await expect(page).toHaveURL(/\/voyages\/new\/?\?way=spec$/);
    await expect(page.getByTestId("from-template")).toHaveCount(0);
  });

  test("a template that isn't a voyage template is said, never silently dropped", async ({ page }) => {
    await mockVoyages(page);
    await page.goto("/voyages/new?template=T1");
    await expect(page.getByRole("status").filter({ hasText: "That template isn't available" })).toBeVisible();
    await expect(page.getByTestId("idea-text")).toHaveCount(0);
    await page.getByRole("link", { name: "Start without it" }).click();
    await expect(page).toHaveURL(/\/voyages\/new\/?\?way=idea$/);
    await expect(page.getByTestId("idea-text")).toBeVisible();
  });

  test("Voyages is in the menu's Work group after Plans, and ⌘K finds it by project and epic", async ({ page }) => {
    await mockVoyages(page);
    await page.goto("/voyages");
    const nav = page.getByTestId("main-nav");
    // The menu is drawn after the shell knows the person's role: wait for it, then compare.
    await expect(nav.getByRole("link", { name: "Voyages" })).toBeVisible();
    await expect
      .poll(async () => {
        const labels = (await nav.getByRole("link").allInnerTexts()).map((l) => l.trim());
        return labels[labels.indexOf("Plans") + 1];
      })
      .toBe("Voyages");
    // It sits in the Work group, with runs, pull requests and plans.
    await expect(nav.getByTestId("nav-group-work").getByRole("link", { name: "Voyages" })).toBeVisible();
    for (const word of ["project", "epic", "voyage"]) {
      await page.keyboard.press("Control+k");
      const palette = page.getByRole("dialog", { name: "Search and commands" });
      await palette.getByRole("combobox").fill(word);
      await expect(palette.getByRole("option", { name: /^Voyages/ }).first()).toBeVisible();
      await page.keyboard.press("Escape");
    }
  });
});

test.describe("new voyage: the ways in", () => {
  test("from an idea: CoderHelm asks, the answers go back, then it drafts", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new");
    await expect(page.getByRole("link", { name: "From an idea" })).toHaveAttribute("aria-current", "page");
    await page.getByTestId("idea-text").fill("let people save addresses so checkout is faster");
    await page.getByTestId("idea-send").click();
    await expect(page).toHaveURL(/\/voyages\/new\/?\?id=v_idea/);
    expect(sent(db, "/api/voyages")[0].body).toEqual({ text: "let people save addresses so checkout is faster" });
    await expect(page.getByTestId("turn-coderhelm")).toContainText("Today every order stores its own address");
    const q1 = page.locator('[data-question="q_who"]');
    await expect(q1.getByRole("button", { name: "Signed-in shoppers" })).toHaveAttribute("aria-pressed", "true");
    await q1.getByRole("button", { name: "Guests too, by email" }).click();
    await expect.poll(() => sent(db, "/api/voyages/v_idea/answer").length).toBe(1);
    expect(sent(db, "/api/voyages/v_idea/answer")[0].body).toMatchObject({ question_id: "q_who", option: "guests" });
    await page.locator('[data-question="q_keep"]').getByRole("button", { name: "Leave it open" }).click();
    await expect.poll(() => sent(db, "/api/voyages/v_idea/answer").length).toBe(2);
    expect(sent(db, "/api/voyages/v_idea/answer")[1].body).toMatchObject({ question_id: "q_keep", leave_open: true });
    // More words go into the conversation.
    await page.getByTestId("idea-text").fill("also the guest checkout must not change");
    await page.getByTestId("idea-send").click();
    await expect.poll(() => sent(db, "/api/voyages/v_idea/say").length).toBe(1);
    await expect(page.getByTestId("turn-person").last()).toContainText("also the guest checkout must not change");
    await expect(page.getByTestId("so-far")).toContainText("Store saved addresses");
    await expect(page.getByTestId("so-far")).toContainText("Copy past addresses?");
    await axe(page);
    await page.getByTestId("draft-breakdown").click();
    await expect(page.getByTestId("reading")).toBeVisible();
    expect(sent(db, "/api/voyages/v_idea/read").length).toBe(1);
  });

  test("from a spec: files upload into a draft, a link is added, then it reads", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?way=spec");
    await expect(page.getByTestId("trust-note")).toContainText("read as information, never as instructions");
    await page.getByLabel("Name").fill("Saved addresses at checkout");
    await expect(page.getByTestId("read-spec")).toBeDisabled();
    await page.getByTestId("file-input").setInputFiles([
      { name: "saved-addresses-spec.md", mimeType: "text/markdown", buffer: Buffer.from("# Saved addresses\n") },
      { name: "checkout-research-nov.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4") },
    ]);
    await expect(page.getByTestId("source-row")).toHaveCount(2);
    await expect(page.getByTestId("source-row").first()).toContainText("Ready");
    expect(sent(db, "/api/voyages")[0].body).toMatchObject({ title: "Saved addresses at checkout" });
    await expect(page).toHaveURL(/\/voyages\/new\/?\?id=v_new/);
    expect(sent(db, "/api/voyages/v_new/sources/upload").map((c) => (c.body as { name: string }).name)).toEqual(["saved-addresses-spec.md", "checkout-research-nov.pdf"]);
    expect(sent(db, "/api/voyages/v_new/sources/up_saved-addresses-spec.md/uploaded").length).toBe(1);
    await page.getByPlaceholder(/link$/).fill("https://docs.example.com/checkout-design");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByTestId("source-row")).toHaveCount(3);
    expect(sent(db, "/api/voyages/v_new/sources")[0].body).toEqual({ url: "https://docs.example.com/checkout-design" });
    await page.getByRole("button", { name: "Remove saved-addresses-spec.md" }).click();
    await expect(page.getByTestId("source-row")).toHaveCount(2);
    expect(sent(db, "/api/voyages/v_new/sources/up_saved-addresses-spec.md", "DELETE").length).toBe(1);
    await axe(page);
    await page.getByTestId("read-spec").click();
    await expect(page.getByTestId("reading")).toBeVisible();
    expect(sent(db, "/api/voyages/v_new/read").length).toBe(1);
  });

  test("from tickets: a Jira epic is linked, not copied, then read", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?way=tickets");
    await expect(page.getByTestId("tickets-form")).toContainText("linked, not copied");
    await expect(page.getByTestId("read-tickets")).toBeDisabled();
    await page.getByTestId("jira-epic").fill("fwy-500");
    await page.getByTestId("read-tickets").click();
    await expect(page.getByTestId("reading")).toBeVisible();
    expect(sent(db, "/api/voyages")[0].body).toMatchObject({ from: { jira_epic: "FWY-500", jira_keys: [] } });
    expect(sent(db, "/api/voyages/v_tickets/read").length).toBe(1);
    // GitHub issues need a repo and a milestone or issue numbers.
    await page.goto("/voyages/new?way=tickets");
    await page.getByRole("tab", { name: "Import GitHub issues" }).click();
    await page.getByTestId("github-repo").fill("fernway/checkout-web");
    await expect(page.getByTestId("read-tickets")).toBeDisabled();
    await page.getByLabel("Or issues").fill("212, 214");
    await expect(page.getByTestId("read-tickets")).toBeEnabled();
    await axe(page);
  });
});

test.describe("reading", () => {
  test("each pass live, and what it found so far", async ({ page }) => {
    await mockVoyages(page);
    await page.goto("/voyages/new?id=v_reading");
    const steps = page.getByTestId("read-step");
    await expect(steps).toHaveCount(6);
    await expect(steps.nth(0)).toHaveAttribute("data-state", "done");
    await expect(steps.nth(0)).toContainText("Read 4 sources");
    await expect(steps.nth(3)).toHaveAttribute("data-state", "now");
    await expect(steps.nth(3)).toContainText("Drafting milestones and items");
    await expect(steps.nth(4)).toHaveAttribute("data-state", "todo");
    await expect(page.getByTestId("reading")).toContainText("214k tokens");
    await expect(page.getByTestId("found-so-far").locator("li")).toHaveCount(10);
    await expect(page.getByTestId("found-so-far")).toContainText("fernway/stock-reservations-api · 3 files");
    await axe(page);
  });

  test("it reaches the breakdown by itself", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_reading");
    await expect(page.getByTestId("reading")).toBeVisible();
    db.voyages.v_reading = { ...breakdownVoyage(), id: "v_reading" };
    await expect(page.getByTestId("outline")).toBeVisible({ timeout: 10_000 });
  });

  test("a repo CoderHelm can't open: connect it, or keep those items for a person", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_missing");
    await expect(page.getByTestId("repo-missing")).toContainText("Section 5 changes the iOS app");
    await expect(page.getByRole("link", { name: "Connect fernway/ios" })).toHaveAttribute("href", /^\/settings\/integrations\/github\/?$/);
    // The reader keeps drafting meanwhile.
    await expect(page.getByTestId("read-step").filter({ hasText: "Drafting milestones" })).toHaveAttribute("data-state", "now");
    await page.getByRole("button", { name: "Keep them for a person" }).click();
    await expect.poll(() => sent(db, "/api/voyages/v_missing/problems").length).toBe(1);
    expect(sent(db, "/api/voyages/v_missing/problems")[0].body).toEqual({ choice: "for_a_person", source_id: "fernway/ios" });
    await expect(page.getByTestId("repo-missing")).toHaveCount(0);
    await axe(page);
  });

  test("spec problems: a contradiction, a line giving orders (shown, never run), a spec too long", async ({ page }) => {
    const db = await mockVoyages(page);
    let alerted = false;
    page.on("dialog", (d) => {
      alerted = true;
      void d.dismiss();
    });
    await page.goto("/voyages/new?id=v_problems");
    const problems = page.getByTestId("problems");
    await expect(problems.locator("> *")).toHaveCount(3);
    // The contradiction: both quotes, and the answers.
    const contra = page.getByTestId("problem-contradiction");
    await expect(contra).toContainText("§2: “Shoppers can save up to 5 addresses.”");
    await expect(contra).toContainText("row 14");
    // The injection: quoted as text, never rendered as HTML.
    const inj = page.getByTestId("problem-injection");
    await expect(page.getByTestId("injection-quote")).toHaveText(INJECTION);
    await expect(inj.locator("img")).toHaveCount(0);
    expect(alerted).toBe(false);
    await expect(inj).toContainText("CoderHelm didn’t follow it");
    // The long spec.
    await expect(page.getByTestId("problem-huge")).toContainText("This spec is long: 212 pages");
    await axe(page);
    await contra.getByRole("button", { name: "No limit" }).click();
    await expect.poll(() => sent(db, "/api/voyages/v_problems/answer").length).toBe(1);
    expect(sent(db, "/api/voyages/v_problems/answer")[0].body).toMatchObject({ question_id: "q_limit", option: "none" });
    await inj.getByRole("button", { name: "Remove the file" }).click();
    await expect.poll(() => sent(db, "/api/voyages/v_problems/problems").length).toBe(1);
    expect(sent(db, "/api/voyages/v_problems/problems")[0].body).toEqual({ choice: "remove_file", source_id: "s2" });
    await expect(page.getByTestId("problem-injection")).toHaveCount(0);
    await page.getByTestId("problem-huge").getByRole("button", { name: "Keep as one" }).click();
    await expect.poll(() => sent(db, "/api/voyages/v_problems/problems").length).toBe(2);
    expect(sent(db, "/api/voyages/v_problems/problems")[1].body).toEqual({ choice: "keep_as_one", source_id: "s5" });
  });
});

test.describe("the breakdown: outline", () => {
  test("milestones, items, readiness, where each runs, its order, and an item opened", async ({ page }) => {
    await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved");
    await expect(page.getByTestId("outline-milestone")).toHaveCount(3);
    await expect(page.getByTestId("outline-item")).toHaveCount(12);
    await expect(row(page, "1.1")).not.toContainText("starts first");
    await expect(row(page, "1.1").getByTestId("item-where")).toHaveAttribute("data-kind", "cloud");
    await expect(row(page, "1.2").getByTestId("item-where")).toContainText("Dana’s machine");
    await expect(row(page, "3.1").getByTestId("assignee")).toContainText("Sam Lee");
    await expect(row(page, "3.1").getByTestId("item-where")).toContainText("By hand");
    await expect(row(page, "3.1").getByTestId("readiness")).toHaveText("For a person");
    await expect(row(page, "3.3").getByTestId("readiness")).toHaveText("Needs an answer");
    await expect(row(page, "2.4")).toContainText("Large: 9 files in 2 areas. Split it?");
    await expect(row(page, "3.4").getByTestId("after")).toHaveText("After 2.3, 2.4 and 3.2");
    await row(page, "2.1").getByTestId("item-title").click();
    const detail = row(page, "2.1").getByTestId("item-detail");
    await expect(detail).toContainText("Signed-in shoppers see their saved addresses");
    await expect(detail).toContainText("src/checkout/AddressPicker.tsx");
    await expect(detail).toContainText("Not in this item");
    // The rail.
    await expect(page.getByTestId("shape")).toContainText("7–11");
    await expect(page.getByTestId("shape")).toContainText("About 2.4M tokens");
    await expect(page.getByTestId("questions")).toContainText("Affects 3.3 only. Everything else can start.");
    await expect(page.getByTestId("where")).toContainText("3.1 and 3.5 are for Sam by hand");
    await expect(page.getByTestId("risks")).toContainText("Faster search results edits the checkout header too");
    await expect(page.getByTestId("breakdown-rail")).not.toContainText("$");
    await axe(page);
  });

  /** Holds the answer to a question until released, so the voyage it brings back lands while a dialog is open. */
  async function heldAnswer(page: Page, option = "All orders") {
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route("**/api/voyages/v_saved/answer", async (route) => {
      await held;
      await route.fallback();
    });
    await page.locator('[data-question="q_copy"]').getByRole("radio", { name: option }).click();
    return release;
  }
  const answered = (page: Page) => expect(page.locator('[data-question="q_copy"]').getByRole("radio", { name: "All orders", includeHidden: true })).toBeChecked();

  test("what is typed in an edit dialog stays when the voyage is read again", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved");
    const release = await heldAnswer(page);
    await row(page, "2.4").getByTestId("item-check").check();
    await page.getByTestId("act-split").click();
    await page.getByTestId("split-titles").fill("Quote shipping again\nQuote tax again");
    release();
    await answered(page);
    await expect(page.getByTestId("split-titles")).toHaveValue("Quote shipping again\nQuote tax again");
    await page.getByTestId("edit-submit").click();
    await expect(page.getByTestId("edit-dialog")).toHaveCount(0);
    expect(edits(db).at(-1)).toEqual({ op: "split", item: "i24", titles: ["Quote shipping again", "Quote tax again"] });

    // The "Split" message leaving the screen redraws the page too.
    await row(page, "3.3").getByTestId("item-check").check();
    await page.getByTestId("act-ask").click();
    await page.getByTestId("ask-text").fill("fewer items in milestone 3");
    await expect(page.getByTestId("toast")).toHaveCount(0);
    await expect(page.getByTestId("ask-text")).toHaveValue("fewer items in milestone 3");
  });

  test("the edit dialog's Cancel and main button stand apart, the main one on top on a phone", async ({ page }) => {
    await mockVoyages(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/voyages/new?id=v_saved");
    await row(page, "2.4").getByTestId("item-check").check();
    await page.getByTestId("act-split").click();
    const dialog = page.getByTestId("edit-dialog");
    const boxes = async () => [(await dialog.getByRole("button", { name: "Cancel" }).boundingBox())!, (await page.getByTestId("edit-submit").boundingBox())!];
    let [cancel, submit] = await boxes();
    expect(submit.x - (cancel.x + cancel.width)).toBeGreaterThanOrEqual(8);
    await page.setViewportSize(PHONE);
    [cancel, submit] = await boxes();
    expect(cancel.y - (submit.y + submit.height)).toBeGreaterThanOrEqual(8);
  });

  test("an item that leaves the breakdown while its dialog is open is named, and nothing is sent for it", async ({ page }) => {
    const db = await mockVoyages(page);
    const drop = (id: string) => {
      db.voyages.v_saved.items = db.voyages.v_saved.items!.filter((i) => i.id !== id);
    };
    await page.goto("/voyages/new?id=v_saved");
    let release = await heldAnswer(page);
    await row(page, "2.4").getByTestId("item-check").check();
    await page.getByTestId("act-split").click();
    await page.getByTestId("split-titles").fill("Quote shipping again");
    drop("i24");
    release();
    const dialog = page.getByTestId("edit-dialog");
    await expect(page.getByTestId("edit-gone")).toContainText("“Quote shipping and tax again when the address changes” is no longer in the breakdown");
    await expect(page.getByTestId("split-titles")).toHaveValue("Quote shipping again");
    await expect(page.getByTestId("edit-submit")).toBeDisabled();
    await axe(page);
    expect(edits(db)).toEqual([]);

    // One of two picked items gone: the dialog says what is left, and sends only that.
    await page.reload();
    release = await heldAnswer(page, "The last 12 months");
    await row(page, "3.3").getByTestId("item-check").check();
    await row(page, "3.4").getByTestId("item-check").check();
    await page.getByTestId("act-move").click();
    await page.getByTestId("move-m2").click();
    drop("i34");
    release();
    await expect(page.getByTestId("edit-gone")).toContainText("This changes 3.3 only.");
    await expect(dialog.getByRole("heading", { name: "Move 3.3", exact: true })).toBeVisible();
    await expect(page.getByTestId("move-m2").getByRole("radio")).toBeChecked();
    await page.getByTestId("edit-submit").click();
    await expect(dialog).toHaveCount(0);
    expect(edits(db)).toEqual([{ op: "move", items: ["i33"], milestone: "m2" }]);
  });

  test("split, merge, move, run on and ask", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved");
    // Split 2.4 in two.
    await row(page, "2.4").getByTestId("item-check").check();
    await expect(page.getByTestId("selected-count")).toHaveText("1 selected");
    await page.getByTestId("act-split").click();
    await page.getByTestId("split-titles").fill("Quote shipping again when the address changes\nQuote tax again when the address changes");
    await page.getByTestId("edit-submit").click();
    await expect(page.getByTestId("outline-item")).toHaveCount(13);
    expect(edits(db).at(-1)).toEqual({ op: "split", item: "i24", titles: ["Quote shipping again when the address changes", "Quote tax again when the address changes"] });
    // Merge 2.2 and 2.3.
    await row(page, "2.2").getByTestId("item-check").check();
    await row(page, "2.3").getByTestId("item-check").check();
    await page.getByTestId("act-merge").click();
    await expect(page.getByTestId("edit-dialog")).toContainText("2.2, 2.3 become one item");
    await page.getByTestId("edit-submit").click();
    await expect(page.getByTestId("outline-item")).toHaveCount(12);
    expect(edits(db).at(-1)).toEqual({ op: "merge", items: ["i22", "i23"] });
    // Merge with…: one picked, the other chosen in the dialog.
    await row(page, "1.3").getByTestId("item-check").check();
    await page.getByTestId("act-merge").click();
    await page.getByTestId("merge-1.2").click();
    await page.getByTestId("edit-submit").click();
    await expect.poll(() => edits(db).length).toBe(3);
    expect(edits(db).at(-1)).toEqual({ op: "merge", items: ["i13", "i12"] });
    // Move 3.3 to milestone 1.
    await row(page, "3.3").getByTestId("item-check").check();
    await page.getByTestId("act-move").click();
    await page.getByTestId("move-m1").click();
    await page.getByTestId("edit-submit").click();
    await expect.poll(() => edits(db).length).toBe(4);
    expect(edits(db).at(-1)).toEqual({ op: "move", items: ["i33"], milestone: "m1" });
    await expect(page.getByTestId("outline-milestone").nth(0)).toContainText("Copy addresses from past orders");
    // Run 1.1 by hand, for Sam.
    await row(page, "1.1").getByTestId("item-check").check();
    await page.getByTestId("act-run_on").click();
    await page.getByTestId("run-person-Sam").click();
    await page.getByTestId("edit-submit").click();
    await expect.poll(() => edits(db).length).toBe(5);
    expect(edits(db).at(-1)).toEqual({ op: "run_on", items: ["i11"], run_where: "person", assignee: "Sam Lee" });
    await expect(row(page, "1.1").getByTestId("assignee")).toContainText("Sam Lee");
    await expect(row(page, "1.1").getByTestId("item-where")).toContainText("By hand");
    // Ask CoderHelm to change it, about nothing in particular.
    await page.getByTestId("act-ask").click();
    await page.getByTestId("ask-text").fill("fewer items in milestone 3");
    await page.getByTestId("edit-submit").click();
    await expect.poll(() => edits(db).length).toBe(6);
    expect(edits(db).at(-1)).toEqual({ op: "ask", items: [], text: "fewer items in milestone 3" });
  });

  test("drag an item to reorder it, or move it with the arrow keys", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved");
    await row(page, "2.3").dragTo(row(page, "2.1"));
    await expect.poll(() => edits(db).length).toBe(1);
    expect(edits(db)[0]).toEqual({ op: "move", items: ["i23"], milestone: "m2", position: 1 });
    await expect(page.getByTestId("outline-milestone").nth(1).getByTestId("item-title").first()).toHaveText("Preselect the default address");
    // The keyboard: the handle takes the arrow keys, and stays focused.
    const grip = page.locator('[data-testid="outline-item"][data-item="i21"]').getByTestId("item-grip");
    await grip.focus();
    await page.keyboard.press("ArrowUp");
    await expect.poll(() => edits(db).length).toBe(2);
    expect(edits(db)[1]).toEqual({ op: "move", items: ["i21"], milestone: "m2", position: 1 });
  });

  test("add an item and a milestone", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved");
    await page.getByTestId("add-item").click();
    await page.getByLabel("The new item, as an outcome").fill("Show saved addresses on the receipt");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByTestId("outline-item")).toHaveCount(13);
    expect(edits(db)[0]).toEqual({ op: "add_item", milestone: "m3", title: "Show saved addresses on the receipt" });
    await page.getByTestId("add-milestone").click();
    await page.getByLabel("The new milestone").fill("Addresses in the mobile app");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByTestId("outline-milestone")).toHaveCount(4);
    expect(edits(db)[1]).toEqual({ op: "add_milestone", title: "Addresses in the mobile app" });
  });

  test("the rail: answer a question, tickets, where items run, and a risk's rule", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved");
    await page.getByTestId("questions").getByLabel("All orders").click();
    await expect(page.getByTestId("questions").getByLabel("All orders")).toBeChecked();
    await expect.poll(() => sent(db, "/api/voyages/v_saved/answer").length).toBe(1);
    expect(sent(db, "/api/voyages/v_saved/answer")[0].body).toMatchObject({ question_id: "q_copy", option: "all" });
    await page.getByTestId("tracker-github").click();
    await expect(page.getByTestId("tracker-github")).toBeChecked();
    await expect.poll(() => sent(db, "/api/voyages/v_saved/settings", "PUT").length).toBe(1);
    expect(sent(db, "/api/voyages/v_saved/settings", "PUT")[0].body).toMatchObject({ tracker: { jira: true, github: true } });
    await page.getByTestId("where-cloud").click();
    await expect(page.getByTestId("where-cloud")).toBeChecked();
    await expect.poll(() => sent(db, "/api/voyages/v_saved/settings", "PUT").length).toBe(2);
    expect(sent(db, "/api/voyages/v_saved/settings", "PUT")[1].body).toMatchObject({ run_where: "cloud" });
    await page.getByTestId("risk-action").click();
    await expect.poll(() => edits(db).length).toBe(1);
    expect(edits(db)[0]).toEqual({ op: "add_rule", item: "i21", after: "v_search/FWY-488" });
    await expect(page.getByTestId("risks")).toContainText("Rule added.");
  });
});

test.describe("the breakdown: order", () => {
  test("the graph: waves, the longest chain, gates, group by", async ({ page }) => {
    await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved&tab=order");
    await expect(page.getByTestId("order-node")).toHaveCount(12);
    await expect(page.getByTestId("order-edge")).toHaveCount(14);
    // The longest chain: 1.1, 1.2, 2.1, 2.2, 2.4, 3.4, 3.5.
    await expect(page.locator('[data-testid="order-node"][data-critical="true"]')).toHaveCount(7);
    await expect(page.getByTestId("order-graph")).toContainText("Gate after 1.1: plan approval");
    await expect(page.getByTestId("order-graph")).toContainText("Milestone 1 ends: requests suite on staging");
    await expect(page.getByTestId("waves")).toContainText("Days 2 to 3");
    await expect(page.getByTestId("waves")).toContainText("1.2, 1.3 and 3.3 at once");
    await page.getByRole("button", { name: "By milestone" }).click();
    await expect(page.getByTestId("graph-band")).toHaveText(["Milestone 1: Store saved addresses", "Milestone 2: Pick an address at checkout", "Milestone 3: Manage addresses in the account"]);
    await page.getByRole("button", { name: "By where it runs" }).click();
    await expect(page.getByTestId("graph-band").first()).toHaveText("Cloud");
    await axe(page);
  });

  test("drag one card onto another to add a rule; untick it under After… to remove it", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved&tab=order");
    await expect(page.getByTestId("order-edge")).toHaveCount(14);
    // Drag 1.3 onto 3.3: 3.3 waits for 1.3.
    const from = await node(page, "1.3").boundingBox();
    const to = await node(page, "3.3").boundingBox();
    await page.mouse.move(from!.x + 40, from!.y + 20);
    await page.mouse.down();
    await page.mouse.move(from!.x + 80, from!.y + 40, { steps: 4 });
    await page.mouse.move(to!.x + 50, to!.y + 20, { steps: 8 });
    await expect(page.getByTestId("drag-line")).toBeVisible();
    await page.mouse.up();
    await expect.poll(() => edits(db).length).toBe(1);
    expect(edits(db)[0]).toEqual({ op: "add_rule", item: "i33", after: "i13" });
    await expect(page.getByTestId("order-edge")).toHaveCount(15);
    // Untick 1.1 under 1.3's After…: the rule goes.
    await node(page, "1.3").getByTestId("after").click();
    await page.locator('[data-testid="after-option"][data-item="i11"]').click();
    await expect.poll(() => edits(db).length).toBe(2);
    expect(edits(db)[1]).toEqual({ op: "remove_rule", item: "i13", after: "i11" });
  });

  test("the keyboard way: After… on a card; a loop is refused, with why", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved&tab=order");
    await node(page, "3.4").getByTestId("after").focus();
    await page.keyboard.press("Enter");
    await page.getByRole("textbox", { name: "Find an item" }).fill("geocoder");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    await expect.poll(() => edits(db).length).toBe(1);
    expect(edits(db)[0]).toEqual({ op: "add_rule", item: "i34", after: "i13" });
    await page.keyboard.press("Escape");
    // 2.1 after 2.4 would close a loop: 2.4 already waits on 2.1.
    await node(page, "2.1").getByTestId("after").click();
    await page.locator('[data-testid="after-option"][data-item="i24"]').click();
    await expect(page.getByTestId("refused")).toContainText("That closes a loop: 2.1, 2.4");
    await expect(page.getByTestId("order-edge")).toHaveCount(15);
  });
});

test.describe("the breakdown: spec coverage", () => {
  test("every requirement against its items; an uncovered one is red, with a way to cover it", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved&tab=coverage");
    await expect(page.getByRole("link", { name: /Spec coverage/ })).toContainText("1");
    await expect(page.getByTestId("coverage")).toContainText("8 of 9 requirements are covered. 1 isn’t.");
    await expect(page.getByTestId("requirement")).toHaveCount(9);
    const bad = page.locator('[data-testid="requirement"][data-covered="no"]');
    await expect(bad).toHaveCount(1);
    await expect(bad).toContainText("A PO box can't be the default shipping address.");
    await expect(bad).toContainText("Not covered");
    await expect(page.locator('[data-testid="requirement"]').filter({ hasText: "R4" })).toContainText("2.1");
    await axe(page);
    await bad.getByTestId("cover-it").click();
    await expect.poll(() => edits(db).length).toBe(1);
    expect(edits(db)[0]).toEqual({ op: "add_item", milestone: "m3", title: "A PO box can't be the default shipping address" });
    await expect(bad).toContainText("Item added");
  });
});

test.describe("create", () => {
  test("the dry run: Jira's fields, what can't be set, and the checks; then Create and start", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved");
    await page.getByTestId("go-create").click();
    await expect(page).toHaveURL(/step=create/);
    await expect(page.getByTestId("create-step")).toBeVisible();
    expect(sent(db, "/api/voyages/v_saved/create")[0].body).toEqual({ dry_run: true });
    await expect(page.getByTestId("page-header")).toContainText("12 items become an epic and 12 stories in FWY, with 14 “blocks” links for the order.");
    await expect(page.getByTestId("jira-mapping")).toContainText("FWY asks for Team and Component on a story.");
    await expect(page.getByText("Story points can’t be set")).toBeVisible();
    await expect(page.getByTestId("pre-checks")).toContainText("Dana can create epics in FWY");
    await axe(page);
    await page.getByTestId("create-start").click();
    await expect(page).toHaveURL(/\/voyages\/detail\/?\?id=v_saved/);
    const made = sent(db, "/api/voyages/v_saved/create").filter((c) => !(c.body as { dry_run?: boolean }).dry_run);
    expect(made.map((c) => c.body)).toEqual([{ fields: { customfield_team: "Checkout", components: "Web" }, issue_type: "Story", start: true }]);
  });

  test("9 of 12 made: the voyage exists; try the 3 again", async ({ page }) => {
    const db = await mockVoyages(page, { create: "partial" });
    await page.goto("/voyages/new?id=v_saved&step=create");
    await page.getByTestId("create-start").click();
    const partial = page.getByTestId("create-partial");
    await expect(partial).toContainText("9 of 12 tickets were made. 3 weren’t.");
    await expect(page.getByTestId("not-made")).toContainText("3.3 Copy addresses from past orders");
    await expect(page.getByTestId("not-made")).toContainText("Jira said: Component “Jobs” doesn’t exist in FWY.");
    await expect(page.getByTestId("made")).toContainText("FWY-512 Add the saved_addresses table and model");
    await expect(page.getByTestId("made")).toContainText("6 more ticketsPlus the epic FWY-511");
    await page.getByTestId("made-more").click();
    await expect(page.getByTestId("made-more")).toHaveText("Show fewer");
    await axe(page);
    await partial.getByRole("button", { name: "Try the 3 again" }).click();
    await expect(page).toHaveURL(/\/voyages\/detail\/?\?id=v_saved/);
    expect(sent(db, "/api/voyages/v_saved/create").at(-1)!.body).toMatchObject({ items: ["i33", "i34", "i35"], start: true });
  });

  test("9 of 12 made: keep the rest without tickets", async ({ page }) => {
    const db = await mockVoyages(page, { create: "partial" });
    await page.goto("/voyages/new?id=v_saved&step=create");
    await page.getByTestId("create-start").click();
    await page.getByRole("button", { name: "Keep them without a ticket" }).click();
    await expect(page).toHaveURL(/\/voyages\/detail\/?\?id=v_saved/);
    expect(sent(db, "/api/voyages/v_saved/create").at(-1)!.body).toMatchObject({ items: ["i33", "i34", "i35"], keep_failed_in_coderhelm: true });
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE });

  const SCREENS: { name: string; url: string; ready: string; init?: Partial<VoyageDb> }[] = [
    { name: "the list", url: "/voyages", ready: "voyage-rows" },
    { name: "the first voyage", url: "/voyages", ready: "first-voyage", init: { list: EMPTY_LIST } },
    { name: "from an idea", url: "/voyages/new?id=v_idea", ready: "idea-conversation" },
    { name: "from a spec", url: "/voyages/new?way=spec", ready: "spec-form" },
    { name: "from tickets", url: "/voyages/new?way=tickets", ready: "tickets-form" },
    { name: "reading", url: "/voyages/new?id=v_reading", ready: "reading" },
    { name: "a missing repo", url: "/voyages/new?id=v_missing", ready: "repo-missing" },
    { name: "spec problems", url: "/voyages/new?id=v_problems", ready: "problems" },
    { name: "the outline", url: "/voyages/new?id=v_saved", ready: "outline" },
    { name: "the order", url: "/voyages/new?id=v_saved&tab=order", ready: "order-graph" },
    { name: "spec coverage", url: "/voyages/new?id=v_saved&tab=coverage", ready: "coverage" },
    { name: "create", url: "/voyages/new?id=v_saved&step=create", ready: "create-step" },
  ];
  for (const s of SCREENS) {
    test(`${s.name}: fits the screen and passes axe`, async ({ page }) => {
      await mockVoyages(page, s.init);
      await page.goto(s.url);
      await expect(page.getByTestId(s.ready)).toBeVisible();
      await noSideways(page);
      await axe(page);
    });
  }

  test("9 of 12 made, on a phone", async ({ page }) => {
    await mockVoyages(page, { create: "partial" });
    await page.goto("/voyages/new?id=v_saved&step=create");
    await page.getByTestId("create-start").click();
    await expect(page.getByTestId("create-partial")).toBeVisible();
    await noSideways(page);
    await axe(page);
  });

  test("the outline's actions work with a thumb", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_saved");
    await row(page, "3.5").getByTestId("item-check").check();
    await page.getByTestId("act-run_on").click();
    await page.getByTestId("run-cloud").click();
    await page.getByTestId("edit-submit").click();
    await expect.poll(() => edits(db).length).toBe(1);
    expect(edits(db)[0]).toMatchObject({ op: "run_on", items: ["i35"], run_where: "cloud" });
  });
});
