import { test, expect } from "@playwright/test";
import { LINUX, iso, machine, me, mockLocal } from "./local-runs-mock";

// Does my machine run my tickets: one answer, in the server's words, at the
// top of Your machine, beside Your machine in the menu, and in Run on.
// Invented data: team acme, Dana Ortiz, Dana's MacBook.

const NOT_READY = { state: "not_ready", headline: "Not running tickets", reason: "Your team requires disk encryption, and this Mac's disk isn't encrypted.", fix: "Turn on FileVault: System Settings, Privacy & Security, FileVault.", fix_command: "" };
const COULDNT = { state: "couldnt_check", headline: "Couldn't check this Mac", reason: "The disk encryption check didn't answer.", fix: "Run coderhelm fix in a terminal on this Mac.", fix_command: "coderhelm fix" };

test("ready: the first thing on Your machine says tickets run here, and the menu agrees", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ running: [] }), LINUX], queue: [] }) });
  await page.goto("/machine");
  const status = page.getByTestId("machine-status");
  await expect(status).toHaveAttribute("data-state", "ready");
  await expect(page.getByTestId("machine-status-headline")).toHaveText("Ready: tickets run on this Mac");
  // Nothing above it in the page's column.
  const first = await page.getByTestId("control-centre").evaluate((el) => el.querySelector("[data-testid]")?.getAttribute("data-testid"));
  expect(first).toBe("machine-status");
  await expect(page.getByTestId("machine-state")).toHaveText("Ready");
  await expect(page.getByTestId("nav-machine-status").first()).toHaveAttribute("data-state", "ready");
  await expect(page.getByTestId("nav-machine-status").first()).toContainText("ready");
});

test("not ready: the server's reason and fix, word for word, and no Online pill", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ state: "not_ready", readiness: ["disk_not_encrypted"], verdict: NOT_READY })], verdict: NOT_READY, queue: [] }) });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-status-headline")).toHaveText(NOT_READY.headline);
  await expect(page.getByTestId("machine-status-reason")).toHaveText(NOT_READY.reason);
  await expect(page.getByTestId("machine-status-fix")).toHaveText(`Fix: ${NOT_READY.fix}`);
  // No fix command the CLI can't act on.
  await expect(page.getByTestId("machine-status-command")).toHaveCount(0);
  await expect(page.getByTestId("machine-state")).toHaveText("Not ready");
  await expect(page.getByTestId("nav-machine-status").first()).toContainText("not ready");
});

test("couldn't check: said as its own state, with the command", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ verdict: COULDNT })], verdict: COULDNT, queue: [] }) });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-status")).toHaveAttribute("data-state", "couldnt_check");
  await expect(page.getByTestId("machine-status-command")).toContainText("coderhelm fix");
  await expect(page.getByTestId("machine-state")).toHaveText("Couldn't check");
});

test("an older server, Run my tickets off: online is not the same as running tickets", async ({ page }) => {
  const base = me();
  await mockLocal(page, { me: me({ machines: [machine({ running: [] })], settings: { ...(base.settings as object), on: false }, queue: [] }) });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-status")).toHaveAttribute("data-state", "off");
  await expect(page.getByTestId("machine-status-headline")).toHaveText("Not running tickets");
  await expect(page.getByTestId("machine-status-reason")).toHaveText("Run my tickets on my machine is off.");
  await expect(page.getByTestId("machine-state")).not.toHaveText("Online");
});

test("an older server, offline: wake the Mac, never coderhelm resume", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ state: "offline", last_seen: iso(60 * 48), running: [] })], queue: [] }) });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-status")).toHaveAttribute("data-state", "offline");
  await expect(page.getByTestId("machine-status-command")).toContainText("coderhelm status");
  await expect(page.getByText("coderhelm resume")).toHaveCount(0);
});

test("paused: Resume is right on the status", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ state: "paused", running: [] })], queue: [] }) });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-status")).toHaveAttribute("data-state", "paused");
  await expect(page.getByTestId("machine-status").getByRole("button", { name: "Resume" })).toBeVisible();
});
