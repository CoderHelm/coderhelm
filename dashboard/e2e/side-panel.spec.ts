import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockSidePanelApi, newDb, ORG } from "./side-panel-data";

// The shared right-side panel: long create and edit forms and an item's
// settings open on the right with Cancel and the main button pinned at the
// bottom. Escape closes it, focus goes back where it was, a form with changes
// asks before it is thrown away, and a phone gets the whole screen.

async function expectOnScreen(page: Page, el: Locator, label: string) {
  await expect(el, label).toBeVisible();
  const box = (await el.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.y, `${label}: below the top`).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height, `${label}: above the bottom`).toBeLessThanOrEqual(vp.height);
  const hit = await el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && (top === node || node.contains(top));
  });
  expect(hit, `${label}: nothing covers it`).toBe(true);
}

test("adding a webhook endpoint opens on the right; Escape closes it and focus goes back", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockSidePanelApi(page);
  await page.goto("/settings/webhooks/");
  const opener = page.getByRole("button", { name: "Add endpoint" }).first();
  await opener.click();
  const panel = page.getByTestId("webhook-panel");
  await expect(panel).toBeVisible();
  // On the right, full height, about 34rem wide.
  const box = (await panel.boundingBox())!;
  expect(Math.round(box.x + box.width)).toBe(1440);
  expect(box.y).toBe(0);
  expect(box.height).toBe(900);
  expect(box.width).toBeGreaterThanOrEqual(480);
  expect(box.width).toBeLessThanOrEqual(560);
  await expect(panel.getByLabel("Address")).toBeFocused();
  // Nothing typed: Escape closes at once.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("events read in plain words with the technical name under them, grouped with counts", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockSidePanelApi(page);
  await page.goto("/settings/webhooks/");
  await page.getByRole("button", { name: "Add endpoint" }).first().click();
  const panel = page.getByTestId("webhook-panel");
  const all = panel.getByRole("switch", { name: "All events" });
  await expect(all).toHaveAttribute("aria-checked", "true");
  await expect(panel.getByTestId("event-group")).toHaveCount(0);
  await all.click();
  await expect(panel.getByTestId("event-group")).toHaveCount(9);
  const runs = panel.locator('[data-group="Runs"]');
  await expect(runs.getByRole("button", { name: /^Runs/ })).toContainText("0 of 4");
  // A whole group at once, from its own box.
  await runs.getByRole("checkbox", { name: "Every runs event" }).check();
  await expect(runs.getByRole("button", { name: /^Runs/ })).toContainText("4 of 4");
  await expect(panel.getByTestId("events-picked")).toHaveText("4 events picked");
  // Opened, the plain words come first, the name second.
  await runs.getByRole("button", { name: /^Runs/ }).click();
  const failed = runs.locator("label", { hasText: "A run failed" });
  await expect(failed).toContainText("run.failed");
  await failed.getByRole("checkbox").uncheck();
  await expect(runs.getByRole("button", { name: /^Runs/ })).toContainText("3 of 4");
});

test("a form with changes asks before it is thrown away", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockSidePanelApi(page);
  await page.goto("/settings/webhooks/");
  await page.getByRole("button", { name: "Add endpoint" }).first().click();
  const panel = page.getByTestId("webhook-panel");
  await panel.getByLabel("Address").fill("https://hooks.example.com/coderhelm");
  await page.keyboard.press("Escape");
  await expect(panel).toBeVisible();
  await expect(panel.getByText("Discard your changes?")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Keep editing" })).toBeFocused();
  await panel.getByRole("button", { name: "Keep editing" }).click();
  await expect(panel.getByLabel("Address")).toHaveValue("https://hooks.example.com/coderhelm");
  // Cancel asks too.
  await panel.getByRole("button", { name: "Cancel" }).click();
  await panel.getByRole("button", { name: "Discard" }).click();
  await expect(panel).toHaveCount(0);
});

test("on a 768px-tall screen the footer stays reachable with every group open", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 768 });
  await mockSidePanelApi(page);
  await page.goto("/settings/webhooks/");
  await page.getByRole("button", { name: "Add endpoint" }).first().click();
  const panel = page.getByTestId("webhook-panel");
  await panel.getByRole("switch", { name: "All events" }).click();
  for (const b of await panel.getByTestId("event-group").getByRole("button").all()) await b.click();
  const body = panel.locator("[data-modal-body]");
  expect(await body.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  const add = panel.locator("[data-modal-footer]").getByRole("button", { name: "Add endpoint" });
  await expectOnScreen(page, add, "Add endpoint");
  await expectOnScreen(page, panel.getByRole("button", { name: "Cancel" }), "Cancel");
  await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expectOnScreen(page, add, "Add endpoint (scrolled)");
});

test("adding an endpoint from the panel still saves, then shows the secret in the same panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const db = await mockSidePanelApi(page);
  await page.goto("/settings/webhooks/");
  await page.getByRole("button", { name: "Add endpoint" }).first().click();
  const panel = page.getByTestId("webhook-panel");
  await panel.getByLabel("Address").fill("https://hooks.example.com/coderhelm/release");
  await panel.getByRole("switch", { name: "All events" }).click();
  await panel.locator('[data-group="Pull requests"]').getByRole("checkbox", { name: "Every pull requests event" }).check();
  await panel.getByRole("switch", { name: "Send events now" }).click();
  await panel.locator("[data-modal-footer]").getByRole("button", { name: "Add endpoint" }).click();
  const post = db.calls.find((c) => c.method === "POST" && c.path === "/api/webhooks/endpoints");
  expect(post?.body).toEqual({
    url: "https://hooks.example.com/coderhelm/release",
    description: "",
    events: ["pull_request.opened", "pull_request.merged"],
    enabled: false,
  });
  const made = page.getByTestId("webhook-created");
  await expect(made.getByTestId("new-webhook-secret")).toHaveText("whsec_example_new_secret");
  await made.getByRole("button", { name: "Done" }).click();
  await expect(made).toHaveCount(0);
});

test("editing an endpoint opens its picked groups and saves", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const db = await mockSidePanelApi(page);
  await page.goto("/settings/webhooks/?endpoint=ep_one");
  await page.getByRole("button", { name: "Edit" }).click();
  const panel = page.getByTestId("webhook-panel");
  await expect(panel.getByRole("checkbox", { name: /run\.completed/ })).toBeChecked();
  await panel.locator('[data-group="Reviews"]').getByRole("checkbox", { name: "Every reviews event" }).check();
  await panel.getByRole("button", { name: "Save" }).click();
  await expect(panel).toHaveCount(0);
  const put = db.calls.find((c) => c.method === "PUT" && c.path === "/api/webhooks/endpoints/ep_one");
  expect(put?.body?.events).toEqual(["run.completed", "run.failed", "review.completed"]);
});

test("on a phone the panel fills the screen with its buttons at the bottom", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSidePanelApi(page);
  await page.goto("/settings/webhooks/");
  await page.getByRole("button", { name: "Add endpoint" }).first().click();
  const panel = page.getByTestId("webhook-panel");
  const box = (await panel.boundingBox())!;
  expect(box).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await expectOnScreen(page, panel.locator("[data-modal-footer]").getByRole("button", { name: "Add endpoint" }), "Add endpoint");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("repositories are one line each; a repo's settings open in its panel", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const db = await mockSidePanelApi(page);
  await page.goto("/settings/repos/");
  const list = page.getByRole("list", { name: "Repositories" });
  const rows = list.getByTestId("repo-row");
  await expect(rows).toHaveCount(8);
  // Every repo is in one org, so the rows drop it; no buttons in the rows.
  const web = list.locator(`[data-repo="${ORG}/storefront-web"]`);
  await expect(web).toContainText("storefront-web");
  await expect(web).not.toContainText(`${ORG}/`);
  await expect(web.getByTestId("repo-type")).toHaveText("Website");
  await expect(web.getByRole("button")).toHaveCount(1);
  for (const r of await rows.all()) expect((await r.boundingBox())!.height).toBeLessThanOrEqual(56);
  await expect(list.locator(`[data-repo="${ORG}/legacy-admin"]`)).toContainText("Set up");

  await web.getByRole("button").click();
  await expect(page).toHaveURL(/repo=northwind%2Fstorefront-web/);
  const panel = page.getByTestId("repo-panel");
  await expect(panel.getByRole("switch", { name: `Let CoderHelm work on ${ORG}/storefront-web` })).toHaveAttribute("aria-checked", "true");
  await expect(panel.getByTestId("repo-staging")).toContainText("dataset staging");
  await expect(panel.getByTestId("repo-preview")).toContainText("protected by a header");
  await expect(panel.getByTestId("repo-codegen")).toContainText("2 values");

  // The type saves at once.
  await panel.getByRole("combobox", { name: `Role of ${ORG}/storefront-web` }).click();
  await page.getByRole("option", { name: "Content site" }).click();
  await expect.poll(() => db.calls.some((c) => c.path === `/api/repos/${ORG}/storefront-web/role`)).toBe(true);

  // A connection's form opens in the panel with Save pinned at the bottom, and saves.
  await panel.getByRole("button", { name: `Change staging content for ${ORG}/storefront-web` }).click();
  await panel.getByLabel("Staging dataset", { exact: true }).fill("staging-two");
  await page.keyboard.press("Escape");
  await expect(panel.getByText("Discard your changes?")).toBeVisible();
  await panel.getByRole("button", { name: "Keep editing" }).click();
  await panel.getByLabel("Token with write access to the staging dataset").fill("sk-example");
  await expectOnScreen(page, panel.locator("[data-modal-footer]").getByRole("button", { name: "Save" }), "Save");
  await panel.locator("[data-modal-footer]").getByRole("button", { name: "Save" }).click();
  await expect(panel.getByTestId("repo-staging")).toContainText("dataset staging-two");

  // Done closes it and focus goes back to the row.
  await panel.getByRole("button", { name: "Done" }).click();
  await expect(panel).toHaveCount(0);
  await expect(web.getByRole("button")).toBeFocused();
});

test("turning a repository on from its panel leaves the panel open to finish setting it up", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const db = newDb();
  await mockSidePanelApi(page, db);
  await page.goto("/settings/repos/");
  await page.locator(`[data-repo="${ORG}/legacy-admin"]`).getByRole("button").click();
  const panel = page.getByTestId("repo-panel");
  await expect(panel.getByTestId("repo-type-section")).toHaveCount(0);
  await panel.getByRole("switch", { name: `Let CoderHelm work on ${ORG}/legacy-admin` }).click();
  await expect(panel.getByTestId("repo-type-section")).toBeVisible();
  await expect(panel.getByTestId("repo-staging")).toContainText("Not set up");
  await expect(panel.getByRole("button", { name: `Set up preview access for ${ORG}/legacy-admin` })).toBeVisible();
  expect(db.repos.find((r) => r.name === `${ORG}/legacy-admin`)?.enabled).toBe(true);
});

test("a repository panel on a phone fills the screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockSidePanelApi(page);
  await page.goto(`/settings/repos/?repo=${encodeURIComponent(`${ORG}/storefront-web`)}`);
  const panel = page.getByTestId("repo-panel");
  await expect(panel).toBeVisible();
  expect(await panel.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  await expectOnScreen(page, panel.getByRole("button", { name: "Done" }), "Done");
});

/** Opens a repository's connection while its saved values are still being read; `answer` lets the read finish. */
async function openWhileReading(page: Page, path: string, button: RegExp) {
  await mockSidePanelApi(page);
  let answer = () => {};
  const held = new Promise<void>((done) => (answer = done));
  let hold = false;
  await page.route(
    (url) => url.pathname.endsWith(path),
    async (route) => {
      if (hold) await held;
      await route.fallback();
    },
  );
  await page.goto(`/settings/repos/?repo=${encodeURIComponent(`${ORG}/storefront-web`)}`);
  const panel = page.getByTestId("repo-panel");
  await expect(panel.getByRole("button", { name: button })).toBeVisible();
  hold = true;
  await panel.getByRole("button", { name: button }).click();
  return { panel, answer };
}

for (const [what, path, button, label, typed] of [
  ["staging content", "/staging-cms", /Change staging content/, "Staging dataset", "staging-two"],
  ["preview access", "/preview-access", /Change preview access/, "Preview address (optional)", "https://pr-{pr}.preview.example.com"],
] as const) {
  test(`${what}: nothing can be typed until the saved values are read, then Escape asks`, async ({ page }) => {
    const { panel, answer } = await openWhileReading(page, path, button);
    await expect(panel.getByText("Loading…")).toBeVisible();
    await expect(panel.getByRole("textbox")).toHaveCount(0);
    answer();
    const field = panel.getByLabel(label, { exact: true });
    await field.fill(typed);
    await page.keyboard.press("Escape");
    await expect(panel.getByText("Discard your changes?")).toBeVisible();
    await panel.getByRole("button", { name: "Keep editing" }).click();
    await expect(field).toHaveValue(typed);
  });

  test(`${what}: a failed read says so and can be tried again`, async ({ page }) => {
    await mockSidePanelApi(page);
    let fail = true;
    await page.route(
      (url) => url.pathname.endsWith(path),
      (route) => (fail ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" }) : route.fallback()),
    );
    await page.goto(`/settings/repos/?repo=${encodeURIComponent(`${ORG}/storefront-web`)}`);
    const panel = page.getByTestId("repo-panel");
    await panel.getByRole("button", { name: new RegExp(`${what} for`) }).click();
    await expect(panel.getByText("Nothing has changed.")).toBeVisible();
    await expect(panel.getByRole("textbox")).toHaveCount(0);
    fail = false;
    await panel.getByRole("button", { name: "Try again" }).click();
    await expect(panel.getByLabel(label, { exact: true })).toBeVisible();
  });
}

test("Escape in the same moment as a keystroke still asks", async ({ page }) => {
  await mockSidePanelApi(page);
  await page.goto(`/settings/repos/?repo=${encodeURIComponent(`${ORG}/storefront-web`)}`);
  const panel = page.getByTestId("repo-panel");
  await panel.getByRole("button", { name: /Change staging content/ }).click();
  const field = panel.getByLabel("Staging dataset", { exact: true });
  await expect(field).toHaveValue("staging");
  for (let i = 0; i < 10; i++) {
    // Both events in one task: nothing gets to run between them.
    await field.evaluate((el: HTMLInputElement) => {
      el.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, `${el.value}x`);
      el.dispatchEvent(new InputEvent("input", { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });
    await expect(panel.getByText("Discard your changes?")).toBeVisible();
    await panel.getByRole("button", { name: "Keep editing" }).click();
    await field.fill("staging");
  }
});
