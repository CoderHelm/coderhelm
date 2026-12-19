import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { PEOPLE, VOYAGE_ID, mockVoyage, voyage, type VoyageDb } from "./voyages-page-data";
import { mockVoyages } from "./voyages-data";
import { mockMySettings, mockRunOn } from "./run-on-mock";
import { bothThemes } from "./theme-shots";

bothThemes();

// Who answers for a voyage and where its items run, from the voyage page:
// change the owner, give one item or several selected ones to a teammate,
// and "Run on" for the voyage and for one item. A change that reaches an
// item running now says first what happens to its run. Invented team acme;
// see voyages-page-data.ts. VOYAGE_HANDS_SHOTS_DIR pictures each at 1440 and
// 390, dark and light.

test.use({ timezoneId: "America/New_York", locale: "en-US" });

const PAGE = `/voyages/detail?id=${VOYAGE_ID}`;
const writes = (db: VoyageDb, path: string) => db.calls.filter((c) => c.method !== "GET" && c.path === `/api/voyages/${VOYAGE_ID}${path}`);
const DIR = process.env.VOYAGE_HANDS_SHOTS_DIR;

async function open(page: Page, state = "assigning", url = PAGE): Promise<VoyageDb> {
  await page.setViewportSize({ width: 1440, height: 900 });
  const db = await mockVoyage(page, state);
  await mockRunOn(page);
  await mockMySettings(page);
  await page.goto(url);
  await expect(page.getByTestId("voyage-page")).toBeVisible();
  return db;
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

/** The open dialog at 1440 and 390, light and dark. */
async function shot(page: Page, name: string) {
  if (!DIR) return;
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.evaluate((s) => {
      document.documentElement.dataset.theme = s;
      document.documentElement.classList.toggle("dark", s === "dark");
      document.documentElement.classList.toggle("light", s === "light");
    }, scheme);
    for (const [w, h] of [[1440, 900], [390, 844]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${DIR}/${name}-${w}-${scheme}.png` });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
}

test("the owner changes from the page's More menu", async ({ page }) => {
  const db = await open(page);
  await page.getByRole("button", { name: "More: owner, items, Run on" }).click();
  await page.getByRole("menuitem", { name: /Change owner/ }).click();
  const dialog = page.getByTestId("owner-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('[data-person="u_priya"]')).toContainText("Owns it now");
  await expect(dialog.getByTestId("owner-submit")).toBeDisabled();
  await dialog.locator('[data-person="u_dana"]').click();
  await expect(dialog.getByTestId("owner-submit")).toHaveText("Make Dana the owner");
  await shot(page, "voyage-owner");
  await axe(page);
  await dialog.getByTestId("owner-submit").click();
  await expect(dialog).toHaveCount(0);
  expect(writes(db, "/owner").at(-1)?.body).toEqual({ to: "u_dana" });
  await expect(page.getByTestId("voyage-lead")).toContainText("Dana Ortiz");
});

test("a refused owner change says why and keeps the dialog", async ({ page }) => {
  const db = await open(page);
  db.refuse = { status: 403, message: "Only the voyage's owner, or someone who may run voyages, can change its owner." };
  await page.getByRole("button", { name: "More: owner, items, Run on" }).click();
  await page.getByRole("menuitem", { name: /Change owner/ }).click();
  const dialog = page.getByTestId("owner-dialog");
  await dialog.locator('[data-person="u_sam"]').click();
  await dialog.getByTestId("owner-submit").click();
  await expect(dialog.getByTestId("owner-error")).toContainText("Only the voyage's owner");
  await expect(dialog).toBeVisible();
});

test("give one item from its panel, and several selected from the Items tab", async ({ page }) => {
  const db = await open(page, "assigning", `${PAGE}&tab=items`);
  // Several: select two open items; merged ones can't be picked.
  await expect(page.locator('[data-testid="item-row"][data-key="ACME-512"]').getByTestId("item-select")).toBeDisabled();
  await expect(page.getByTestId("items-give")).toBeDisabled();
  await page.locator('[data-testid="item-row"][data-key="ACME-521"]').getByTestId("item-select").check();
  await page.locator('[data-testid="item-row"][data-key="ACME-522"]').getByTestId("item-select").check();
  await expect(page.getByTestId("items-selected")).toHaveText("2 selected");
  await page.getByTestId("items-give").click();
  const panel = page.getByTestId("assign-panel");
  await expect(panel).toContainText("Give 2 items to someone");
  await panel.locator('[data-testid="assign-person"][data-person="u_ana"]').click();
  await panel.getByTestId("how-cloud").click();
  await shot(page, "voyage-give-selected");
  await panel.getByTestId("assign-submit").click();
  await expect(panel).toHaveCount(0);
  expect((writes(db, "/breakdown").at(-1)?.body as { ops: unknown[] }).ops[0]).toEqual({ op: "assign", items: ["t521", "t522"], to: "u_ana", how: "cloud" });
  await expect(page.getByTestId("items-selected")).toContainText("Select items");

  // One: from the item's panel.
  await page.goto(`${PAGE}&tab=items&item=t523`);
  await page.getByTestId("give-open").click();
  await expect(page.getByTestId("assign-panel")).toContainText("Give 3.5 to someone");
});

test("giving a running item says what happens to its run, and can move it to the cloud now", async ({ page }) => {
  const db = await open(page, "on_track", `${PAGE}&tab=items&item=t517`);
  await page.getByTestId("give-open").click();
  const panel = page.getByTestId("assign-panel");
  await panel.locator('[data-testid="assign-person"][data-person="u_sam"]').click();
  await panel.getByTestId("how-machine").click();
  const note = panel.getByTestId("handover-note");
  await expect(note).toContainText("It is running now");
  await expect(note).toContainText("2.3 is running on Dana's MacBook now. That run finishes there; the next round goes to Sam Lee, CoderHelm on Sam's machine.");
  await expect(note.getByTestId("handover-move-now")).toHaveCount(0);
  // To the cloud: the run on the laptop can move now instead.
  await panel.getByTestId("how-cloud").click();
  await expect(note.getByTestId("handover-move-now")).toBeVisible();
  await note.getByTestId("handover-move-now").check();
  await expect(note).toContainText("The run on Dana's MacBook stops at its next step");
  await shot(page, "voyage-give-running");
  await axe(page);
  await panel.getByTestId("assign-submit").click();
  expect((writes(db, "/breakdown").at(-1)?.body as { ops: unknown[] }).ops[0]).toEqual({ op: "assign", items: ["t517"], to: "u_sam", how: "cloud", move_now: true });
});

test("Run on for the voyage, from the More menu, with the shared Run on menu", async ({ page }) => {
  const db = await open(page, "on_track");
  await expect(page.getByTestId("voyage-lead")).not.toContainText("Runs on");
  await page.getByRole("button", { name: "More: owner, items, Run on" }).click();
  await page.getByRole("menuitem", { name: /Run on/ }).click();
  const dialog = page.getByTestId("run-on-dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("run-on-save")).toBeDisabled();
  await dialog.getByTestId("voyage-run-on-menu").click();
  const options = page.getByTestId("voyage-run-on-options");
  await expect(options.getByTestId("voyage-run-on-option-cloud")).toContainText("(team default)");
  await expect(options.getByTestId("voyage-run-on-option-machine:robin-air")).toBeDisabled();
  // My own desk machine lacks my OK for voyage items: "Allow Voyages items here".
  await expect(options.getByTestId("voyage-run-on-allow-machine:dana-desk")).toHaveText("Allow Voyages items here");
  await shot(page, "voyage-run-on-menu");
  await options.getByTestId("voyage-run-on-option-machine:sam-studio").click();
  // 2.3 is running on Dana's MacBook: it finishes there.
  await expect(dialog.getByTestId("handover-note")).toContainText("That run finishes there; the next round goes to Sam's Mac Studio.");
  await dialog.getByTestId("run-on-save").click();
  await expect(dialog).toHaveCount(0);
  expect(writes(db, "/run-on").at(-1)?.body).toEqual({ where: "machine:sam-studio", items: [], move_now: false });
  await expect(page.getByTestId("voyage-lead")).toContainText("Runs on Sam's Mac Studio");
});

test("Run on for one item, over the voyage's choice, and back", async ({ page }) => {
  const db = await open(page, "on_track", `${PAGE}&tab=items&item=t518`);
  await expect(page.getByTestId("item-run-on")).toContainText("The voyage's choice (The team's default)");
  await page.getByTestId("item-run-on-open").click();
  const dialog = page.getByTestId("run-on-dialog");
  await expect(dialog).toContainText("Run on for 2.4");
  await dialog.getByTestId("voyage-run-on-menu").click();
  await page.getByTestId("voyage-run-on-option-cloud").click();
  await expect(dialog.getByTestId("handover-note")).toHaveCount(0);
  await shot(page, "voyage-item-run-on");
  await dialog.getByTestId("run-on-save").click();
  expect(writes(db, "/run-on").at(-1)?.body).toEqual({ where: "cloud", items: ["t518"], move_now: false });
  await expect(page.getByTestId("item-run-on")).toContainText("Run on: CoderHelm cloud");
  // Back to the voyage's choice.
  await page.getByTestId("item-run-on-open").click();
  await page.getByTestId("run-on-clear").click();
  await page.getByTestId("run-on-save").click();
  expect(writes(db, "/run-on").at(-1)?.body).toEqual({ where: "default", items: ["t518"], move_now: false });
});

test("a finished voyage offers no owner, items or Run on changes", async ({ page }) => {
  await open(page, "done");
  await expect(page.getByRole("button", { name: "More: owner, items, Run on" })).toHaveCount(0);
});

test("a list row's menu changes the owner and opens Run on, without leaving the list", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockVoyages(page);
  await mockRunOn(page);
  await page.goto("/voyages");
  const row = page.getByTestId("voyage-row").first();
  await expect(row).toBeVisible();
  const id = (await row.getAttribute("data-id"))!;
  // The voyage the dialogs read and change (registered last, so it answers first).
  const owners: unknown[] = [];
  const one = voyage({ id, owner: "u_dana", owner_name: "Dana Ortiz" });
  await page.route((u) => u.pathname === "/api/voyages/people", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(PEOPLE) }));
  await page.route(
    (u) => u.pathname.startsWith(`/api/voyages/${id}`),
    (r) => {
      const u = new URL(r.request().url());
      if (u.pathname.endsWith("/owner")) {
        owners.push(r.request().postDataJSON());
        return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...one, owner: "u_sam", owner_name: "Sam Lee" }) });
      }
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(one) });
    },
  );
  await row.getByRole("button", { name: /^Actions for / }).click();
  await expect(page.getByRole("menuitem", { name: /Give items to someone/ })).toBeVisible();
  await page.getByRole("menuitem", { name: /Change owner/ }).click();
  const dialog = page.getByTestId("owner-dialog");
  await dialog.locator('[data-person="u_sam"]').click();
  await shot(page, "voyage-list-row-owner");
  await dialog.getByTestId("owner-submit").click();
  await expect(dialog).toHaveCount(0);
  expect(owners).toEqual([{ to: "u_sam" }]);
  await expect(page.getByTestId("voyages-page")).toBeVisible();

  await row.getByRole("button", { name: /^Actions for / }).click();
  await page.getByRole("menuitem", { name: /Run on/ }).click();
  await expect(page.getByTestId("run-on-dialog")).toContainText("Run on for this voyage");
  await shot(page, "voyage-list-row-run-on");
});
