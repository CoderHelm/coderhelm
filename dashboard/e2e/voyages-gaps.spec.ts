import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { breakdownVoyage, mockVoyages } from "./voyages-data";
import { DROP_ARTICLE, mockGaps } from "./voyages-gaps-data";
import { VOYAGE_ID } from "./voyages-page-data";

// Scope proposals and risk actions on a running voyage: a spec update
// proposes items (accept or refuse each, or add them all), and a risk whose
// action is a whole breakdown edit as JSON (drop an item the spec no longer
// asks for: asks first, and says what coverage is lost). The breakdown's
// rail sends the same JSON edit with no question, since nothing runs yet.

const PHONE = { width: 390, height: 844 };
const URL_ = `/voyages/detail?id=${VOYAGE_ID}`;

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).exclude("nextjs-portal").analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

const acts = (db: { calls: { method: string; path: string; body: unknown }[] }) => db.calls.filter((c) => c.method === "POST" && /\/items\/[^/]+\/act$/.test(c.path));
const edits = (db: { calls: { method: string; path: string; body: unknown }[] }) => db.calls.filter((c) => c.method === "POST" && c.path.endsWith("/breakdown"));

test.describe("scope proposals", () => {
  test("the Scope card opens the review: each item says where it goes and what it covers; add one, leave one out", async ({ page }) => {
    const db = await mockGaps(page);
    await page.goto(URL_);
    await page.getByTestId("scope-review-open").click();
    const review = page.getByTestId("scope-review");
    await expect(review.getByRole("heading", { name: "2 proposed items" })).toBeVisible();
    const first = review.locator('[data-item="t524"]');
    await expect(first).toContainText("Check international postcodes by country");
    await expect(first).toContainText("From the spec update · fernway/stock-reservations-api");
    await expect(first).toContainText("Joins milestone 2, Pick an address at checkout, after FWY-514.");
    await expect(first).toContainText("Covers R5 (§5.1): International postcodes are checked by country.");
    const second = review.locator('[data-item="t525"]');
    await expect(second).toContainText("Joins milestone 3, Manage addresses in the account, after FWY-519.");
    await expect(second).toContainText("shoppers abroad can tell them apart");
    await expect(review.getByTestId("accept-all")).toHaveText("Add all 2");
    await axe(page);
    await first.getByTestId("accept-one").click();
    await expect(first.getByTestId("proposal-state")).toHaveText("Added");
    expect(acts(db).map((c) => [c.path, c.body])).toEqual([[`/api/voyages/${VOYAGE_ID}/items/t524/act`, { choice: "accept_scope" }]]);
    await expect(review.getByTestId("accept-all")).toHaveCount(0);
    await second.getByTestId("reject-one").click();
    await expect(second.getByTestId("proposal-state")).toHaveText("Left out");
    expect(acts(db)[1].body).toEqual({ choice: "reject_scope" });
    await review.getByRole("button", { name: "Done" }).click();
    await expect(review).toBeHidden();
    // Nothing waits now: the Scope card and the needs-you card say so.
    await expect(page.getByTestId("scope-review-open")).toHaveCount(0);
    await expect(page.locator('[data-testid="need"][data-kind="scope_proposal"]')).toHaveCount(0);
  });

  test("the needs-you card opens the same review; Add all sends one choice per item", async ({ page }) => {
    const db = await mockGaps(page);
    await page.goto(URL_);
    const card = page.locator('[data-testid="need"][data-kind="scope_proposal"]');
    await expect(card).toContainText("2 new items proposed");
    await card.getByTestId("review-proposal").click();
    await page.getByTestId("accept-all").click();
    await expect(page.getByTestId("proposal-state")).toHaveText(["Added", "Added"]);
    expect(acts(db).map((c) => c.path)).toEqual([`/api/voyages/${VOYAGE_ID}/items/t524/act`, `/api/voyages/${VOYAGE_ID}/items/t525/act`]);
    expect(acts(db).every((c) => (c.body as { choice: string }).choice === "accept_scope")).toBe(true);
  });
});

test.describe("risk actions", () => {
  test("a JSON edit on a running voyage: dropping asks first and says what coverage is lost", async ({ page }) => {
    const db = await mockGaps(page);
    await page.goto(URL_);
    const risk = page.getByTestId("rail-risks").locator('[data-kind="spec_removed"]');
    await expect(risk).toContainText("The spec no longer asks for the help article");
    await risk.getByTestId("risk-action").click();
    const ask = page.getByRole("alertdialog");
    await expect(ask).toContainText("Drop FWY-523?");
    await expect(ask).toContainText("Nothing else covers this requirement: R6 (§6): The help center explains saved addresses.");
    await axe(page);
    // Keep it: nothing is sent.
    await ask.getByRole("button", { name: "Cancel" }).click();
    expect(edits(db)).toHaveLength(0);
    await risk.getByTestId("risk-action").click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Drop it" }).click();
    await expect.poll(() => edits(db).length).toBe(1);
    expect(edits(db)[0].body).toEqual({ ops: [DROP_ARTICLE] });
    await expect(page.getByTestId("rail-risks").locator('[data-kind="spec_removed"]')).toHaveCount(0);
  });

  test("the PM's add_rule string still works on the voyage page, with no question", async ({ page }) => {
    const db = await mockGaps(page);
    await page.goto(URL_);
    await page.getByTestId("rail-risks").locator('[data-kind="shared_files"]').getByTestId("risk-action").click();
    await expect.poll(() => edits(db).length).toBe(1);
    expect(edits(db)[0].body).toEqual({ ops: [{ op: "add_rule", item: "t518", after: "t517" }] });
    await expect(page.getByTestId("rail-risks").locator('[data-kind="shared_files"]').getByTestId("risk-done")).toHaveText("Rule added.");
  });

  test("in the breakdown, a JSON edit is sent as it is: nothing runs yet, so no question", async ({ page }) => {
    const v = breakdownVoyage();
    v.risks = [...(v.risks ?? []), { kind: "spec_removed", tone: "warn", title: "The spec no longer asks for the help article", text: "The update removed §6.", action: { id: '{"op":"remove","item":"i35"}', label: "Remove 3.5" } }];
    const db = await mockVoyages(page, { voyages: { v_saved: v } });
    await page.goto("/voyages/new?id=v_saved");
    await page.getByTestId("risks").locator('[data-kind="spec_removed"]').getByTestId("risk-action").click();
    await expect.poll(() => db.calls.filter((c) => c.path === "/api/voyages/v_saved/breakdown").length).toBe(1);
    expect(db.calls.find((c) => c.path === "/api/voyages/v_saved/breakdown")!.body).toEqual({ ops: [{ op: "remove", item: "i35" }] });
    await expect(page.getByTestId("outline-item")).toHaveCount(11);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: PHONE });

  test("the needs-you card opens the review; it fits and passes axe", async ({ page }) => {
    const db = await mockGaps(page);
    await page.goto(URL_);
    await page.locator('[data-testid="need"][data-kind="scope_proposal"]').getByTestId("review-proposal").click();
    const review = page.getByTestId("scope-review");
    await expect(review.getByTestId("proposal")).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
    await axe(page);
    await review.locator('[data-item="t525"]').getByTestId("reject-one").click();
    await expect.poll(() => acts(db).length).toBe(1);
    expect(acts(db)[0].body).toEqual({ choice: "reject_scope" });
  });

  test("risks show under what needs you, and dropping still asks", async ({ page }) => {
    const db = await mockGaps(page);
    await page.goto(URL_);
    const risks = page.getByTestId("phone-risks");
    await expect(risks).toBeVisible();
    await risks.locator('[data-kind="spec_removed"]').getByTestId("risk-action").click();
    await expect(page.getByRole("alertdialog")).toContainText("R6 (§6)");
    await axe(page);
    await page.getByRole("alertdialog").getByRole("button", { name: "Drop it" }).click();
    await expect.poll(() => edits(db).length).toBe(1);
  });
});
