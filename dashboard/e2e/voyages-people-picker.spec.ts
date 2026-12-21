import { expect, test, type Page } from "@playwright/test";
import path from "node:path";
import type { Item, Voyage } from "../src/lib/voyages";
import { VOYAGE_ID, mockVoyage, voyage, type PeopleAnswer } from "./voyages-page-data";

// The people picker on a plan row, with a team whose records are uneven:
// one teammate has a name, one only an email, one only a GitHub login, and
// one was read without a count of open items. Each row has words, exactly
// one row is ticked (none on an item nobody has), and a pick saves, moves
// the row and asks Jira to follow. Invented team fernway, Jira project FWY.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const PAGE = `/voyages/detail?id=${VOYAGE_ID}`;
const SHOTS = process.env.VOYAGE_SHOTS_DIR;
const ticket = (key: string): Item["ticket"] => ({ tracker: "jira", key, url: `https://fernway.atlassian.net/browse/${key}`, linked: true });

const base = { github_linked: true, machine_online: false, accepts_without_asking: false, can_be_given: true, you: false };
const TEAM: PeopleAnswer = {
  middle: 1,
  people: [
    { ...base, id: "u_ana", name: "Ana Ruiz", email: "ana@fernway.dev", open: 2 },
    { ...base, id: "u_leo", name: "", email: "leo@fernway.dev", github_linked: false, open: 0 },
    { ...base, id: "u_4242", name: "", login: "sam-dev", open: 1 },
    { ...base, id: "u_priya", name: "Priya Shah", email: "priya@fernway.dev", you: true },
  ],
};

/** Two open items: one Ana has, one nobody has. */
function plan(): Voyage {
  const items: Item[] = [
    { id: "a", key: "FWY-901", n: "1.1", milestone_id: "m1", order: 1, title: "Gift card balance on the account page", repo: "fernway/checkout-web", size: "small", state: "waiting", ticket: ticket("FWY-901"), assignee: "Ana Ruiz", assignee_id: "u_ana" },
    { id: "b", key: "FWY-902", n: "1.2", milestone_id: "m1", order: 2, title: "Email the shopper the gift card code", repo: "fernway/stock-reservations-api", size: "small", state: "waiting", ticket: ticket("FWY-902") },
  ];
  return voyage({
    title: "Gift cards at checkout",
    owner: "u_priya",
    owner_name: "Priya Shah",
    items,
    milestones: [{ id: "m1", n: 1, title: "Gift cards", state: "running", end_check: { kind: "none", detail: "", status: "" } }],
    needs_you: [],
    lanes: [],
    since_yesterday: [],
    risks: [],
    scope: undefined,
    forecast: { ...voyage().forecast!, likely: "2026-12-23", p80: "2026-12-28", merged: 0, total: 2, likely_to_slip: undefined, curve: [] },
    settings: { ...voyage().settings, parallel: 2, tracker: { jira: true, jira_project: "FWY", jira_epic: "FWY-900" } },
    sync: { ...voyage().sync!, parent_key: "FWY-900", parent_url: "https://fernway.atlassian.net/browse/FWY-900", children: 2, last_change: undefined },
  });
}

async function open(page: Page, size = DESKTOP) {
  await page.setViewportSize(size);
  const db = await mockVoyage(page);
  db.voyage = plan();
  db.people = TEAM;
  await page.goto(PAGE);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Gift cards at checkout");
  return db;
}

const row = (page: Page, key: string) => page.locator(`[data-testid="plan-row"][data-key="${key}"]`);
const ticked = (page: Page) => page.getByTestId("person-picker").locator('[role="option"][aria-selected="true"]');
const edits = (db: { calls: { method: string; path: string; body: unknown }[] }) =>
  db.calls.filter((c) => c.path.endsWith("/breakdown")).flatMap((c) => (c.body as { ops: Record<string, unknown>[] }).ops);
const shoot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};

for (const [label, size] of [["1440", DESKTOP], ["390", PHONE]] as const) {
  test(`every teammate has words and one row is ticked (${label})`, async ({ page }) => {
    await open(page, size);
    await row(page, "FWY-901").getByTestId("assignee").click();
    const picker = page.getByTestId("person-picker");
    await expect(picker.getByTestId("person-option")).toHaveCount(5);
    await shoot(page, `people-picker-assigned-${label}`);
    const names = picker.getByTestId("person-name");
    await expect(names).toHaveText(["Ana Ruiz", "leo@fernway.dev", "sam-dev", "Priya Shah (you)"]);
    // Counts only where the server counted.
    await expect(picker.locator('[data-person="u_ana"]').getByTestId("person-load")).toHaveText("2 open items");
    await expect(picker.locator('[data-person="u_leo"]').getByTestId("person-load")).toHaveText("No open items");
    await expect(picker.locator('[data-person="u_priya"]').getByTestId("person-load")).toHaveCount(0);
    // Exactly one tick, on Ana.
    await expect(ticked(page)).toHaveCount(1);
    await expect(ticked(page)).toHaveAttribute("data-person", "u_ana");
    await page.keyboard.press("Escape");

    // The item nobody has: only Unassigned is ticked.
    await row(page, "FWY-902").getByTestId("assignee").click();
    await expect(page.getByTestId("person-picker").getByTestId("person-option")).toHaveCount(5);
    await shoot(page, `people-picker-unassigned-${label}`);
    await expect(ticked(page)).toHaveCount(1);
    await expect(ticked(page)).toHaveAttribute("data-person", "");
  });
}

test("picking a teammate with only a login saves, moves the row and names the Jira ticket", async ({ page }) => {
  const db = await open(page);
  const r = row(page, "FWY-902");
  await expect(r.getByTestId("assignee")).toHaveText("Unassigned");
  await r.getByTestId("assignee").click();
  const picker = page.getByTestId("person-picker");
  await expect(picker).toContainText("Also changes the assignee on FWY-902 in Jira.");
  // Find works on logins and emails too.
  await page.getByTestId("person-find").fill("sam");
  await expect(picker.getByTestId("person-name")).toHaveText(["sam-dev"]);
  await picker.locator('[data-person="u_4242"]').click();
  await expect(r.getByTestId("assignee")).toHaveText("sam-dev");
  expect(edits(db).at(-1)).toEqual({ op: "assign", items: ["b"], to: "u_4242" });

  // Opened again: the tick moved to them, and only them.
  await r.getByTestId("assignee").click();
  await expect(ticked(page)).toHaveCount(1);
  await expect(ticked(page)).toHaveAttribute("data-person", "u_4242");
  // Picking the same person again saves nothing.
  const before = edits(db).length;
  await page.getByTestId("person-picker").locator('[data-person="u_4242"]').click();
  await expect(page.getByTestId("person-picker")).toHaveCount(0);
  expect(edits(db).length).toBe(before);

  // And back to nobody.
  await r.getByTestId("assignee").click();
  await page.getByTestId("person-picker").locator('[data-person=""]').click();
  await expect(r.getByTestId("assignee")).toHaveText("Unassigned");
  expect(edits(db).at(-1)).toEqual({ op: "assign", items: ["b"], to: null });
});

test("the Give panel shows the same words and one choice", async ({ page }) => {
  await open(page);
  await page.goto(`/voyages/detail?id=${VOYAGE_ID}&tab=people`);
  await page.getByTestId("people-assign-nobody").click();
  const panel = page.getByTestId("assign-panel");
  await expect(panel.getByTestId("assign-person-name")).toHaveText(["Ana Ruiz", "leo@fernway.dev", "sam-dev", "Priya Shah (you)"]);
  await expect(panel.locator('input[name="assign-who"]:checked')).toHaveCount(1);
  await expect(panel.getByTestId("assign-nobody").locator("input")).toBeChecked();
  await panel.locator('[data-testid="assign-person"][data-person="u_leo"]').click();
  await expect(panel.getByTestId("assign-submit")).toHaveText("Send leo@fernway.dev the request");
});

test("Change owner shows the same words and marks only the owner", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "More: owner, items, Run on" }).click();
  await page.getByRole("menuitem", { name: /Change owner/ }).click();
  const dialog = page.getByTestId("owner-dialog");
  await expect(dialog.getByTestId("owner-person-name")).toHaveText(["Ana Ruiz", "leo@fernway.dev", "sam-dev", "Priya Shah (you)"]);
  await expect(dialog.getByText("Owns it now")).toHaveCount(1);
  await expect(dialog.locator('[data-person="u_priya"]')).toContainText("Owns it now");
  await expect(dialog.locator('input[name="owner"]:checked')).toHaveCount(1);
  await dialog.locator('[data-person="u_4242"]').click();
  await expect(dialog.getByTestId("owner-submit")).toHaveText("Make sam-dev the owner");
});
