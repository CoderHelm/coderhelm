import { test, expect } from "@playwright/test";
import { mockLocal, openRunState, runLocal } from "./local-runs-mock";

// Taking a run over on your machine, and giving it back, from the run page.
// Invented data only. With LOCAL_SHOTS_DIR set, it also takes the pictures
// for the docs, light and dark, at 1440 and on a phone.

const DIR = process.env.LOCAL_SHOTS_DIR;

test("run page: the assignee takes a running run over, after a yes", async ({ page }) => {
  const db = await openRunState(page, "r05-running");
  const actions = page.getByTestId("local-actions");
  await expect(actions.getByRole("button")).toHaveText(["Continue in Claude yourself", "Send to cloud"]);
  await actions.getByRole("button", { name: "Continue in Claude yourself" }).click();
  const dialog = page.getByTestId("confirm-dialog");
  await expect(dialog).toContainText("Continue ACME-412 yourself?");
  await expect(dialog).toContainText("The run's copy opens on your Mac");
  // Cancel sends nothing.
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(db.calls.some((c) => c.path.endsWith("/local/takeover"))).toBe(false);
  await actions.getByRole("button", { name: "Continue in Claude yourself" }).click();
  await page.getByTestId("confirm-dialog").getByRole("button", { name: "Continue in Claude yourself" }).click();
  await expect.poll(() => db.calls.filter((c) => c.path === "/api/runs/run_412/local/takeover" && c.method === "POST").length).toBe(1);
  await expect(page.getByText("Yours now. The copy opens on your Mac.")).toBeVisible();
  await expect(page.getByTestId("local-headline")).toHaveText("You took this over");
});

test("run page: someone else's running run offers the cloud, never their machine", async ({ page }) => {
  await mockLocal(page, { local: runLocal({ can_choose_local: false }) });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Send to cloud"]);
});

test("run page: a taken-over run is with you, and Give it back asks first", async ({ page }) => {
  const db = await openRunState(page, "taken-over");
  await expect(page.getByTestId("local-pill")).toContainText("With you");
  await expect(page.getByTestId("local-why")).toContainText("Its copy stays on your Mac");
  await expect(page.getByText("coderhelm giveback ACME-412")).toBeVisible();
  await page.getByTestId("local-actions").getByRole("button", { name: "Give it back" }).click();
  const dialog = page.getByTestId("confirm-dialog");
  await expect(dialog).toContainText("your work stays on your machine and you get the commands to push it");
  await dialog.getByRole("button", { name: "Give it back" }).click();
  await expect.poll(() => db.calls.filter((c) => c.path === "/api/runs/run_412/local/giveback").length).toBe(1);
  await expect(page.getByText("Dana's MacBook answers when it's next online.")).toBeVisible();
});

// The docs' pictures (dark, as the app draws it) and, for review, the same
// screens in the site's light colors, at 1440 and on a phone.
for (const [size, viewport] of [["d1440", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
  test(`shots: hand-off, ${size}`, async ({ page }) => {
    test.skip(!DIR, "LOCAL_SHOTS_DIR not set");
    process.env.LANDING_SHOTS_DIR = DIR;
    const { capture, prepare } = await import("./landing-shots-kit");
    await prepare(page);
    await page.setViewportSize(viewport);
    await openRunState(page, "r05-running");
    await expect(page.getByTestId("local-headline")).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${DIR}/run-page-${size}.png`, fullPage: true });
    await page.getByTestId("local-actions").getByRole("button", { name: "Continue in Claude yourself" }).click();
    await expect(page.getByTestId("confirm-dialog")).toBeVisible();
    await page.waitForTimeout(400);
    await capture(page, `handover-confirm-${size}`);
    await openRunState(page, "taken-over");
    await expect(page.getByTestId("local-headline")).toHaveText("You took this over");
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${DIR}/taken-over-${size}.png`, fullPage: true });
    await capture(page, `handover-with-you-${size}`);
  });
}
