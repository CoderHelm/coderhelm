import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mockVoyages } from "./voyages-data";

// New voyage, Describe it: one frame for the three ways in, one primary
// button at a time that says why it is off, progress where the button is,
// errors with Try again, and nothing that moves when a way is picked, a word
// is typed or a button is pressed. The layout checks compare element boxes
// before and after, the way a layout shift score would.

const PHONE = { width: 390, height: 844 };
type Box = { x: number; y: number; width: number; height: number };

/** Where each part of the frame is, by test id or role. */
async function boxes(page: Page, ids: string[]): Promise<Record<string, Box>> {
  const out: Record<string, Box> = {};
  // Boxes on the page, not the window: a click may scroll its button into view.
  const [sx, sy] = await page.evaluate(() => [window.scrollX, window.scrollY]);
  for (const id of ids) {
    const loc = id === "tabs" ? page.getByRole("navigation", { name: "Ways to start" }) : page.getByTestId(id).first();
    await loc.waitFor();
    const b = await loc.boundingBox();
    if (!b) throw new Error(`${id} has no box`);
    out[id] = { x: Math.round(b.x + sx), y: Math.round(b.y + sy), width: Math.round(b.width), height: Math.round(b.height) };
  }
  return out;
}

/** Same place and width (and height unless `grows`). */
function same(a: Record<string, Box>, b: Record<string, Box>, grows: string[] = []) {
  for (const k of Object.keys(b)) {
    const pick = (x: Box) => (grows.includes(k) ? { x: x.x, y: x.y, width: x.width } : x);
    expect(pick(b[k]), `${k} moved`).toEqual(pick(a[k]));
  }
}

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"]).exclude("nextjs-portal").analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}x ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

const FRAME = ["page-header", "voyage-steps", "tabs", "way-panel", "way-rail"];

test.describe("new voyage: one frame, nothing moves", () => {
  test("switching ways keeps the header, steps, tabs, card and rail where they are", async ({ page }) => {
    await mockVoyages(page);
    await page.goto("/voyages/new");
    await expect(page.getByTestId("idea-flow")).toBeVisible();
    const idea = await boxes(page, [...FRAME, "panel-footer"]);
    await page.getByRole("link", { name: "From tickets" }).click();
    await expect(page.getByTestId("tickets-form")).toBeVisible();
    const tickets = await boxes(page, [...FRAME, "panel-footer"]);
    // Idea and tickets fit the card's one height: even the footer stays put.
    same(idea, tickets, ["way-rail"]);
    await page.getByRole("link", { name: "From a spec or files" }).click();
    await expect(page.getByTestId("spec-form")).toBeVisible();
    // The spec form is taller; everything above it and beside it stays.
    same(idea, await boxes(page, FRAME), ["way-panel", "way-rail"]);
    await page.getByRole("link", { name: "From an idea" }).click();
    await expect(page.getByTestId("idea-flow")).toBeVisible();
    same(idea, await boxes(page, [...FRAME, "panel-footer"]));
  });

  test("the spec's upload and paste boxes are one height, and so are Jira and GitHub", async ({ page }) => {
    await mockVoyages(page);
    await page.goto("/voyages/new?way=spec");
    const upload = await boxes(page, ["way-panel", "panel-footer"]);
    await page.getByRole("tab", { name: "Paste text" }).click();
    await expect(page.getByTestId("paste-text")).toBeVisible();
    same(upload, await boxes(page, ["way-panel", "panel-footer"]));
    await page.goto("/voyages/new?way=tickets");
    const jira = await boxes(page, ["way-panel", "panel-footer"]);
    await page.getByRole("tab", { name: "Import GitHub issues" }).click();
    await expect(page.getByTestId("github-repo")).toBeVisible();
    same(jira, await boxes(page, ["way-panel", "panel-footer"]));
  });

  test("typing moves nothing, and Start says why it is off until there are words", async ({ page }) => {
    await mockVoyages(page);
    await page.goto("/voyages/new");
    const send = page.getByTestId("idea-send");
    await expect(send).toBeDisabled();
    await expect(page.getByTestId("panel-note")).toHaveText("Write a sentence or two to start.");
    const before = await boxes(page, [...FRAME, "panel-footer", "idea-send", "idea-text"]);
    await page.getByTestId("idea-text").fill("Let shoppers save addresses so checkout is faster. ".repeat(20));
    await expect(send).toBeEnabled();
    await expect(page.getByTestId("panel-note")).toContainText("to start");
    same(before, await boxes(page, [...FRAME, "panel-footer", "idea-send", "idea-text"]));
    // The tickets form: typing an epic turns the button on in place.
    await page.goto("/voyages/new?way=tickets");
    await expect(page.getByTestId("panel-note")).toHaveText("Add an epic or ticket keys.");
    const t0 = await boxes(page, [...FRAME, "panel-footer", "read-tickets"]);
    await page.getByTestId("jira-epic").fill("ACME-500");
    await expect(page.getByTestId("read-tickets")).toBeEnabled();
    same(t0, await boxes(page, [...FRAME, "panel-footer", "read-tickets"]));
  });

  test("pressing Start shows progress in place, then the conversation in the same card", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new");
    await page.getByTestId("idea-text").fill("let people save addresses so checkout is faster");
    const before = await boxes(page, [...FRAME, "panel-footer", "idea-send"]);
    db.delayMs = 1500;
    await page.getByTestId("idea-send").click();
    await expect(page.getByTestId("idea-send")).toHaveAttribute("aria-busy", "true");
    await expect(page.getByTestId("idea-send")).toContainText("Starting");
    await expect(page.getByTestId("panel-note")).toHaveText("CoderHelm is reading your code…");
    same(before, await boxes(page, [...FRAME, "panel-footer", "idea-send"]));
    db.delayMs = 0;
    await expect(page).toHaveURL(/\/voyages\/new\/?\?id=v_idea/);
    await expect(page.getByTestId("turn-coderhelm")).toBeVisible();
    // The draft is here: the header, steps, tabs, card and rail did not move.
    same(before, await boxes(page, FRAME), ["way-panel", "way-rail"]);
  });

  test("one primary button at a time: Send until there is enough, then Draft the breakdown", async ({ page }) => {
    const db = await mockVoyages(page);
    const v = db.voyages.v_idea;
    db.voyages.v_idea = { ...v, so_far: { ...v.so_far, can_draft: false } };
    await page.goto("/voyages/new?id=v_idea");
    await expect(page.getByTestId("draft-breakdown")).toBeDisabled();
    await expect(page.getByTestId("draft-note")).toHaveText("A few more words and CoderHelm can draft the breakdown.");
    await page.getByTestId("idea-text").fill("guests too");
    await expect(page.getByTestId("idea-send")).toHaveClass(/bg-inverse/);
    await expect(page.getByTestId("draft-breakdown")).not.toHaveClass(/bg-inverse/);
    // Enough to draft: Draft is the one primary, Send steps back.
    db.voyages.v_idea = { ...v, so_far: { ...v.so_far, can_draft: true } };
    await page.reload();
    await expect(page.getByTestId("draft-breakdown")).toBeEnabled();
    await expect(page.getByTestId("draft-breakdown")).toHaveClass(/bg-inverse/);
    await expect(page.getByTestId("idea-send")).not.toHaveClass(/bg-inverse/);
    await expect(page.locator("main button.bg-inverse")).toHaveCount(1);
    // Drafting shows in the rail, and nothing moves while it starts.
    const before = await boxes(page, [...FRAME, "draft-breakdown"]);
    db.delayMs = 1500;
    await page.getByTestId("draft-breakdown").click();
    await expect(page.getByTestId("draft-note")).toHaveText("Starting the breakdown…");
    await expect(page.getByTestId("draft-breakdown")).toHaveAttribute("aria-busy", "true");
    same(before, await boxes(page, [...FRAME, "draft-breakdown"]));
    db.delayMs = 0;
    await expect(page.getByTestId("reading")).toBeVisible();
  });

  test("an answer shows as chosen at once while it saves", async ({ page }) => {
    const db = await mockVoyages(page);
    await page.goto("/voyages/new?id=v_idea");
    const q = page.locator('[data-question="q_who"]');
    db.delayMs = 1500;
    await q.getByRole("button", { name: "Guests too, by email" }).click();
    await expect(q.getByRole("button", { name: "Guests too, by email" })).toHaveAttribute("aria-pressed", "true");
    await expect(q.getByRole("button", { name: "Signed-in shoppers" })).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("panel-note")).toHaveText("Saving your answer…");
    db.delayMs = 0;
    await expect(page.getByTestId("panel-note")).not.toHaveText("Saving your answer…");
  });

  test("on a phone the frame stacks and still does not move when a way is picked", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await mockVoyages(page);
    await page.goto("/voyages/new");
    const idea = await boxes(page, ["page-header", "voyage-steps", "tabs", "way-panel"]);
    await page.getByRole("link", { name: "From tickets" }).click();
    await expect(page.getByTestId("tickets-form")).toBeVisible();
    same(idea, await boxes(page, ["page-header", "voyage-steps", "tabs", "way-panel"]), ["way-panel"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
  });
});

test.describe("new voyage: errors say so and can be tried again", () => {
  test("Start fails: the words stay, Try again starts it", async ({ page }) => {
    await mockVoyages(page);
    let fail = true;
    await page.route((url) => url.pathname === "/api/voyages", async (route) => {
      if (route.request().method() === "POST" && fail) {
        fail = false;
        return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "CoderHelm is busy. Try again in a moment." }) });
      }
      return route.fallback();
    });
    await page.goto("/voyages/new");
    await page.getByTestId("idea-text").fill("let people save addresses");
    await page.getByTestId("idea-send").click();
    await expect(page.getByTestId("idea-error")).toBeVisible();
    await expect(page.getByTestId("idea-text")).toHaveValue("let people save addresses");
    await axe(page);
    await page.getByTestId("idea-retry").click();
    await expect(page).toHaveURL(/\/voyages\/new\/?\?id=v_idea/);
    await expect(page.getByTestId("idea-error")).toHaveCount(0);
  });

  test("a file that didn't upload has Try again", async ({ page }) => {
    await mockVoyages(page);
    let fail = true;
    await page.route((url) => url.pathname.startsWith("/upload/"), (route) => {
      if (fail) {
        fail = false;
        return route.fulfill({ status: 500, body: "" });
      }
      return route.fulfill({ status: 200, body: "" });
    });
    await page.goto("/voyages/new?way=spec");
    await expect(page.getByTestId("panel-note")).toHaveText("Add a file, a link or pasted text to read.");
    await page.getByTestId("file-input").setInputFiles([{ name: "saved-addresses-spec.md", mimeType: "text/markdown", buffer: Buffer.from("# Saved addresses\n") }]);
    const row = page.getByTestId("source-row");
    await expect(row).toContainText("Didn’t upload");
    await expect(page.getByTestId("read-spec")).toBeDisabled();
    await page.getByTestId("upload-retry").click();
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Ready");
    await expect(page.getByTestId("read-spec")).toBeEnabled();
    await expect(page.getByTestId("panel-note")).toContainText("Reading a spec this size uses about");
  });

  test("the tickets can't be read: Try again reads them", async ({ page }) => {
    const db = await mockVoyages(page);
    let fail = true;
    await page.route((url) => url.pathname === "/api/voyages", async (route) => {
      if (route.request().method() === "POST" && fail) {
        fail = false;
        return route.fulfill({ status: 502, contentType: "application/json", body: JSON.stringify({ error: "Jira didn't answer." }) });
      }
      return route.fallback();
    });
    await page.goto("/voyages/new?way=tickets");
    await page.getByTestId("jira-epic").fill("ACME-500");
    await page.getByTestId("read-tickets").click();
    await expect(page.getByTestId("tickets-error")).toBeVisible();
    await page.getByTestId("tickets-error").getByRole("button", { name: "Try again" }).click();
    await expect(page.getByTestId("reading")).toBeVisible();
    expect(db.calls.filter((c) => c.path === "/api/voyages/v_tickets/read").length).toBe(1);
  });

  test("the dry run before Create fails: Try again runs it", async ({ page }) => {
    const db = await mockVoyages(page);
    // Fails until Try again (the dev server runs the first load twice).
    let fail = true;
    await page.route((url) => url.pathname === "/api/voyages/v_saved/create", async (route) => {
      if (fail) {
        return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Jira didn't answer." }) });
      }
      return route.fallback();
    });
    await page.goto("/voyages/new?id=v_saved&step=create");
    await expect(page.getByTestId("dry-run-problem")).toBeVisible();
    fail = false;
    await page.getByTestId("dry-run-retry").click();
    await expect(page.getByTestId("create-step")).toBeVisible();
    // Create says it is working without changing size, so Back and the other button stay put.
    const b0 = await boxes(page, ["create-start", "create-only"]);
    db.delayMs = 1500;
    await page.getByTestId("create-start").click();
    await expect(page.getByTestId("create-start")).toHaveAttribute("aria-busy", "true");
    same(b0, await boxes(page, ["create-start", "create-only"]));
    db.delayMs = 0;
    await expect(page).toHaveURL(/\/voyages\/detail/);
  });
});
