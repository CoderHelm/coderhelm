import { test, expect } from "@playwright/test";
import { LINUX, iso, machine, me, mockLocal } from "./local-runs-mock";

// Does my machine run my tickets: one answer, in the server's words, at the
// top of Your machine, beside Your machine in the menu, and in Run on.
// Invented data: team acme, Dana Ortiz, Dana's MacBook.

// The server's words (runner_api's verdict), as the CLI prints them first.
const NOT_READY = { state: "not_ready", headline: "Not running tickets: Claude is signed out for CoderHelm runs.", reason: "Claude is signed out for CoderHelm runs.", fix: "Sign Claude in for CoderHelm runs.", fix_command: "coderhelm claude-login" };
const COULDNT = { state: "couldnt_check", headline: "Ready: tickets run on this Mac, but CoderHelm couldn't check disk encryption.", reason: "The disk encryption check didn't answer.", fix: "Run coderhelm fix in a terminal on this Mac.", fix_command: "coderhelm fix" };

test("ready: the first thing on Your machine says tickets run here, and the menu agrees", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ running: [] }), LINUX], queue: [] }) });
  await page.goto("/machine");
  const status = page.getByTestId("machine-status");
  await expect(status).toHaveAttribute("data-state", "ready");
  await expect(page.getByTestId("machine-status-headline")).toHaveText("Ready: tickets run on this Mac.");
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
  // The headline says the reason already: it isn't said twice.
  await expect(page.getByTestId("machine-status-reason")).toHaveCount(0);
  await expect(page.getByTestId("machine-status-fix")).toHaveText(`Fix: ${NOT_READY.fix}`);
  await expect(page.getByTestId("machine-status-command")).toContainText("coderhelm claude-login");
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
  await expect(page.getByTestId("machine-status-headline")).toHaveText("Not running tickets: Run my tickets here is off.");
  await expect(page.getByTestId("machine-status-command")).toContainText("coderhelm settings set run-here on");
  await expect(page.getByTestId("machine-state")).not.toHaveText("Online");
});

test("an older server, offline: wake the Mac, never coderhelm resume", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ state: "offline", last_seen: iso(60 * 48), running: [] })], queue: [] }) });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-status")).toHaveAttribute("data-state", "offline");
  await expect(page.getByTestId("machine-status-command")).toContainText("coderhelm status");
  await expect(page.getByText("coderhelm resume")).toHaveCount(0);
});

test("paused: one Resume, the command without a Fix label, and Now says where tickets go", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ state: "paused", running: [] })], queue: [], recent: [], stats: { runs_30d: 3, merged_30d: 2, first_try: 2 } }) });
  await page.goto("/machine");
  const st = page.getByTestId("machine-status");
  await expect(st).toHaveAttribute("data-state", "paused");
  await expect(page.getByRole("button", { name: "Resume" })).toHaveCount(1);
  await expect(st.getByTestId("machine-status-fix")).toHaveCount(0);
  await expect(st.getByTestId("machine-status-meanwhile")).toHaveCount(0);
  await expect(st.getByTestId("machine-status-command")).toContainText("coderhelm resume");
  await expect(page.getByTestId("machine-now-empty")).toHaveText("Nothing running. New tickets run in CoderHelm's cloud while it's paused.");
});

test("offline: the status and Now say tickets wait for the Mac, by its own choice; no Pause", async ({ page }) => {
  const base = me();
  await mockLocal(page, { me: me({ machines: [machine({ state: "offline", last_seen: iso(60 * 48), running: [] })], settings: { ...(base.settings as object), machine_offline: { dev_mac: "wait_then_cloud" } }, team: { policy_on: true, paused: false, fallback_minutes: 15 }, queue: [], recent: [], stats: { runs_30d: 3, merged_30d: 2, first_try: 2 } }) });
  await page.goto("/machine");
  const words = "Tickets wait for this Mac, then run in CoderHelm's cloud after 15 minutes.";
  await expect(page.getByTestId("machine-status-meanwhile")).toHaveText(words);
  await expect(page.getByTestId("machine-now-empty")).toHaveText(`Nothing running. ${words}`);
  await expect(page.getByTestId("machine-pause")).toHaveCount(0);
});

test("not ready and off: each says where tickets go meanwhile", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ verdict: NOT_READY, running: [] })], verdict: NOT_READY, queue: [], recent: [], stats: { runs_30d: 3, merged_30d: 2, first_try: 2 } }) });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-status-meanwhile")).toHaveText("Tickets run in CoderHelm's cloud until it's fixed.");
  const base = me();
  await mockLocal(page, { me: me({ machines: [machine({ running: [] })], settings: { ...(base.settings as object), on: false }, queue: [], recent: [], stats: { runs_30d: 3, merged_30d: 2, first_try: 2 } }) });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-status-meanwhile")).toHaveText("New tickets run in CoderHelm's cloud while runs here are off.");
  await expect(page.getByTestId("machine-now-empty")).toHaveText("Nothing running. New tickets run in CoderHelm's cloud while runs here are off.");
  await expect(page.getByTestId("machine-pause")).toHaveCount(0);
});

test("the repos card never says curl is never allowed while the team allows a curl", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ running: [] })], queue: [] }) });
  await page.goto("/machine");
  await expect(page.getByText(/Never allowed:/)).toContainText("curl to any host not allowed above");
});

test("the menu's Your Mac comes from the bell's inbox on any page, before Your machine was ever opened", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [] }) });
  // Answered after mockLocal, so this inbox wins: the person's verdict rides with it.
  await page.route(
    (u) => u.pathname === "/api/local-runs/inbox",
    (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], unread: 0, on: true, verdict: { ...NOT_READY, os: "macos" } }) }),
  );
  await page.goto("/machine/connect?request=req_1");
  const dot = page.getByTestId("nav-machine-status").first();
  await expect(dot).toHaveAttribute("data-state", "not_ready");
  await expect(dot).toContainText("not ready");
  // The verdict's os names it: a Mac.
  await expect(page.getByTestId("main-nav")).toContainText("Your Macnot ready");
});

test("an inbox without a verdict (an older server) shows no status in the menu", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [] }) });
  await page.route(
    (u) => u.pathname === "/api/local-runs/inbox",
    (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ items: [], unread: 0, on: true }) }),
  );
  await page.goto("/machine/connect?request=req_1");
  await expect(page.getByTestId("main-nav").getByRole("link", { name: "Your machine" })).toBeVisible();
  await expect(page.getByTestId("nav-machine-status")).toHaveCount(0);
});

test("couldn't check still runs tickets here: Give keeps it on the Mac and says why", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ verdict: COULDNT })], verdict: COULDNT, queue: [] }) });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-status-headline")).toHaveText(COULDNT.headline);
  await expect(page.getByTestId("nav-machine-status").first()).toContainText("check it");
});
