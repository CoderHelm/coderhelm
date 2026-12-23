import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { mockForYou, type Sent } from "./foryou-data";
import { skipLanding } from "./needs-data";
import { iso, LINUX, machine, me, mockLocal, runDetail, runLocal, type LocalDb } from "./local-runs-mock";
import { pickOption, expectSelectValue } from "./select";
import { bothThemes } from "./theme-shots";

bothThemes();

// Planning on the person's own Mac, and the models a run uses: Your machine's
// Planning rows (plan here, where plans run, the planning and coding
// models), Give's "Plan on: My Mac / CoderHelm", and the run page's planning
// line (where it plans, with which model, why, and moving it before it
// starts), with a plan on the Mac shown live like a coding round. Invented
// data: Dana Ortiz, Dana's MacBook, acme/web, ACME-412.

const SHOTS = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const PHONE = { width: 390, height: 844 };

async function shot(page: Page, name: string, fullPage = true) {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, name), fullPage });
}

const puts = (db: LocalDb) => db.calls.filter((c) => c.path === "/api/local-runs/me/settings" && c.method === "PUT").map((c) => c.body as Record<string, unknown>);

const MAC = () => machine({ plan_folder: "~/code" });

async function openMachine(page: Page, over: Record<string, unknown> = {}) {
  const db = await mockLocal(page, { me: me({ machines: [MAC(), LINUX], ...over }) });
  await page.goto("/machine/settings?id=dev_mac");
  await expect(page.getByTestId("setting-plan-here")).toBeVisible();
  return db;
}

test("Your machine: Plan on this Mac too is on by default, and saves in the same settings record", async ({ page }) => {
  const db = await openMachine(page);
  const row = page.getByTestId("setting-plan-here");
  await expect(row).toContainText("Plan on this Mac too");
  const sw = row.getByRole("switch");
  await expect(sw).toHaveAttribute("aria-checked", "true");
  await sw.click();
  await expect.poll(() => puts(db).at(-1)?.plan_here).toBe(false);
  // Every other choice rides along: one record.
  expect(puts(db).at(-1)?.repos).toEqual(["acme/web", "acme/api", "acme/billing"]);
});

test("Your machine: running tickets here off leaves planning off too, and says why", async ({ page }) => {
  const db = await mockLocal(page, { me: me({ machines: [MAC(), LINUX], settings: { ...(me().settings as object), on: false } }) });
  await page.goto("/machine/settings?id=dev_mac");
  const row = page.getByTestId("setting-plan-here");
  await expect(row.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(row.getByRole("switch")).toBeDisabled();
  await expect(row).toContainText("Turn on running tickets on this Mac first");
  expect(puts(db)).toEqual([]);
});

test("Your machine: where plans run shows the picked folder, takes a chosen one, refuses a wide one, and picks again", async ({ page }) => {
  const db = await openMachine(page);
  const row = page.getByTestId("setting-plan-folder");
  await expect(row.getByTestId("plan-folder-value")).toContainText("~/code");
  await expect(row.getByTestId("plan-folder-value")).toContainText("Picked for your repos");
  await row.getByRole("button", { name: "Change" }).click();
  const input = row.getByRole("textbox", { name: "Where plans run" });
  await input.fill("~");
  await expect(row).toContainText("too wide to plan in");
  await expect(row.getByRole("button", { name: "Save" })).toBeDisabled();
  await input.fill("~/Documents");
  await expect(row.getByRole("button", { name: "Save" })).toBeDisabled();
  await input.fill("code");
  await expect(row).toContainText("Use a full path");
  await input.fill("~/code/acme");
  await expect(row).toContainText("it must be there, readable, and hold the repo's clone");
  await row.getByRole("button", { name: "Save" }).click();
  await expect.poll(() => puts(db).at(-1)?.plan_folder).toEqual({ dev_mac: "~/code/acme" });
  await expect(row.getByTestId("plan-folder-value")).toContainText("~/code/acme");
  await expect(row.getByTestId("plan-folder-value")).toContainText("Chosen by you");
  await row.getByRole("button", { name: "Pick for me" }).click();
  await expect.poll(() => puts(db).at(-1)?.plan_folder).toEqual({});
  await expect(row.getByTestId("plan-folder-value")).toContainText("Picked for your repos");
});

test("Your machine: the planning and coding models default to the team's, and a person can choose their own", async ({ page }) => {
  const db = await openMachine(page, { team: { policy_on: true, paused: false, fallback_minutes: 10, plan_model: "claude-opus-5-6", code_model: "claude-opus-5-5" } });
  const plan = page.getByRole("combobox", { name: "Planning model" });
  const code = page.getByRole("combobox", { name: "Coding model" });
  await expectSelectValue(plan, "team");
  await expect(plan).toContainText("Team default (Claude Opus 5.6)");
  await expectSelectValue(code, "team");
  await expect(code).toContainText("Team default (Claude Opus 5.5)");
  // Each row names the model id this machine passes to Claude Code.
  await expect(page.getByTestId("setting-plan-model")).toContainText("Runs here start your Claude Code with claude-opus-5-6.");
  await expect(page.getByTestId("setting-code-model")).toContainText("Runs here start your Claude Code with claude-opus-5-5.");
  await expect(page.getByTestId("setting-plan-model")).toContainText("Your own Claude plan must include it");
  await page.getByTestId("setting-plan-folder").scrollIntoViewIfNeeded();
  await shot(page, "your-machine-planning-1280.png");
  await pickOption(plan, "claude-fable-5-1");
  await expect.poll(() => puts(db).at(-1)?.plan_model).toBe("claude-fable-5-1");
  await pickOption(code, "claude-sonnet-5-6");
  await expect.poll(() => puts(db).at(-1)?.code_model).toBe("claude-sonnet-5-6");
  await expect(page.getByTestId("setting-code-model")).toContainText("Runs here start your Claude Code with claude-sonnet-5-6.");
  // Back to the team's: saved as "" (the team's).
  await pickOption(plan, "team");
  await expect.poll(() => puts(db).at(-1)?.plan_model).toBe("");
});

test("Your machine on a phone: the planning rows fit, no sideways scroll", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openMachine(page);
  await page.getByTestId("setting-plan-folder").getByRole("button", { name: "Change" }).click();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.getByTestId("setting-plan-here").evaluate((el) => { el.scrollIntoView({ block: "start" }); window.scrollBy(0, -200); });
  await shot(page, "your-machine-planning-390.png", false);
});

/** For you with local runs answered on top. */
async function openForYou(page: Page, sent: Sent[], localMe: Record<string, unknown>) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockForYou(page, "busy", sent);
  await mockLocal(page, { me: localMe });
  await page.addInitScript(() => window.localStorage.setItem("coderhelm.foryou.open", JSON.stringify(["sprint", "suggested", "later", "stats"])));
  await skipLanding(page);
  await page.goto("/foryou");
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-fit").click();
  await page.getByTestId("fy-give").click();
  return page.getByTestId("fy-give-sheet");
}

const gives = (sent: Sent[]) => sent.filter((s) => s.path === "/api/foryou/give").map((s) => JSON.parse(s.body));

test("Give: Plan on My Mac is preset from the setting and sent with the give", async ({ page }) => {
  const sent: Sent[] = [];
  const sheet = await openForYou(page, sent, me());
  const choice = sheet.getByTestId("plan-on");
  await expect(choice.getByRole("button", { name: "My Mac" })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByTestId("fy-give-confirm").click();
  await expect.poll(() => gives(sent).map((g) => [g.where, g.plan_on])).toEqual([["local", "mac"]]);
});

test("Give: the person can plan this one on CoderHelm, against their setting", async ({ page }) => {
  const sent: Sent[] = [];
  const sheet = await openForYou(page, sent, me());
  await sheet.getByTestId("plan-on").getByRole("button", { name: "CoderHelm" }).click();
  await sheet.getByTestId("fy-give-confirm").click();
  await expect.poll(() => gives(sent).map((g) => g.plan_on)).toEqual(["cloud"]);
});

test("Give: with the setting off it is preset to CoderHelm, and My Mac can still be picked", async ({ page }) => {
  const sent: Sent[] = [];
  const sheet = await openForYou(page, sent, me({ settings: { ...(me().settings as object), plan_here: false } }));
  const choice = sheet.getByTestId("plan-on");
  await expect(choice.getByRole("button", { name: "CoderHelm" })).toHaveAttribute("aria-pressed", "true");
  await choice.getByRole("button", { name: "My Mac" }).click();
  await sheet.getByTestId("fy-give-confirm").click();
  await expect.poll(() => gives(sent).map((g) => g.plan_on)).toEqual(["mac"]);
});

test("Give: an offline Mac reads My Mac (offline) and can't be picked; running in the cloud hides the choice", async ({ page }) => {
  const sent: Sent[] = [];
  const sheet = await openForYou(page, sent, me({ machines: [machine({ state: "offline", last_seen: iso(30), running: [] }), LINUX] }));
  // An offline Mac makes the cloud the preset of Where it runs: pick the Mac to see the choice.
  await sheet.getByTestId("give-where-local").click();
  const mac = sheet.getByTestId("plan-on").getByRole("button", { name: "My Mac (offline)" });
  await expect(mac).toBeDisabled();
  await expect(sheet.getByTestId("plan-on").getByRole("button", { name: "CoderHelm" })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByTestId("give-where-cloud").click();
  await expect(sheet.getByTestId("plan-on")).toHaveCount(0);
  await sheet.getByTestId("fy-give-confirm").click();
  await expect.poll(() => gives(sent).map((g) => [g.where, g.plan_on ?? null])).toEqual([["cloud", null]]);
});

// ── The run page ──

const PLAN_ROUND = { round: 0, kind: "plan", executor: "local", route_reason: "assignee_runner", state: "working", started_at: iso(5) };
const ev = (seq: number, minsAgo: number, kind: string, rest: Record<string, unknown> = {}) => ({ seq, at: iso(minsAgo), kind, ...rest });
/** A plan on the Mac as the runner reports it: started (reading), then its one step "plan" started (writing) and done (handed over). */
const planProgress = (step: number) => [
  ev(1, 5, "started", { claude_version: "2.4.0", model: "claude-opus-5-5", only_coderhelm_mcp: true, requested_model: "claude-opus-5-5" }),
  ...(step >= 2 ? [ev(2, 3, "plan_task", { task_id: "plan", status: "started" })] : []),
  ...(step >= 3 ? [ev(3, 1, "plan_task", { task_id: "plan", status: "done" })] : []),
  ev(10, 1, "tool_running", { class: "other", seconds: 4 }),
  ev(12, 0, "usage", { input_tokens: 9_000 * step, output_tokens: 2_000 * step, turns: 3 * step, minutes: 2 + step }),
];

async function openRun(page: Page, run: Record<string, unknown>, local: Record<string, unknown> | null, extra: Partial<LocalDb> = {}) {
  const db = await mockLocal(page, { run: runDetail(run), local, me: me({ machines: [MAC(), LINUX] }), ...extra });
  await page.goto("/runs/detail?id=run_412");
  return db;
}

test("run page: a plan on the Mac shows where, in which folder, and ticks its checklist live with activity, time and tokens", async ({ page }) => {
  const db = await openRun(
    page,
    { status: "running", current_pass: "plan", plan_where: { on: "mac", reason: "mac_setting", reason_words: "Plan on this Mac too is on", machine: "Dana's MacBook", folder: "~/code", choice: "", state: "running" }, models: { planned_with: "", plan_model_note: "", coded_with: "", code_model_note: "" } },
    runLocal({ state: "running", round: 0, rounds: [PLAN_ROUND], progress: planProgress(1) }),
  );
  await expect(page.getByTestId("run-plan-where")).toHaveText("Planning on your Mac in ~/code");
  const prog = page.getByTestId("local-progress");
  await expect(prog).toContainText("Planning");
  await expect(prog).toContainText("Step 1 of 3");
  await expect(prog).toContainText("Read the ticket and the code");
  await expect(prog).toContainText("Running a command");
  // The time is in the strip's line, not repeated in the stats.
  await expect(page.getByTestId("local-strip-line")).toContainText("3 min");
  await expect(page.getByTestId("local-stats")).toContainText(/On your Claude plan\s*11K tokens/);
  await shot(page, "run-planning-on-mac-1280.png");
  // The machine reports more: the page moves by itself (no reload).
  db.local = runLocal({ state: "running", round: 0, rounds: [PLAN_ROUND], progress: planProgress(2) });
  await expect(prog).toContainText("Step 2 of 3", { timeout: 20_000 });
  await expect(page.getByTestId("local-stats")).toContainText(/On your Claude plan\s*22K tokens/);
  await expect(page.getByTestId("local-strip-line")).toContainText("4 min");
  // The Agent log carries the machine's steps too.
  await page.goto("/runs/detail?id=run_412&tab=log");
  const steps = page.getByTestId("log-machine-steps");
  await expect(steps).toContainText("On your Mac");
  await expect(steps).toContainText("Writing the plan");
  db.local = runLocal({ state: "running", round: 0, rounds: [PLAN_ROUND], progress: planProgress(3) });
  await expect(steps).toContainText("Wrote the plan and handed it to CoderHelm", { timeout: 20_000 });
});

test("run page on a phone: the planning line and the checklist fit", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openRun(
    page,
    { status: "running", current_pass: "plan", plan_where: { on: "mac", reason: "mac_setting", reason_words: "", machine: "Dana's MacBook", folder: "~/code", choice: "", state: "running" } },
    runLocal({ state: "running", round: 0, rounds: [PLAN_ROUND], progress: planProgress(2) }),
  );
  await expect(page.getByTestId("run-plan-where")).toHaveText("Planning on your Mac in ~/code");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await shot(page, "run-planning-on-mac-390.png", false);
});

test("run page: which models planned and coded, and why a plan fell back", async ({ page }) => {
  await openRun(
    page,
    {
      status: "completed", plan_where: { on: "cloud", reason: "mac_offline", reason_words: "your Mac was offline", machine: "Dana's MacBook", folder: "", choice: "", state: "done" },
      models: { planned_with: "claude-sonnet-5-5", plan_model_note: "Sonnet 5.5: your Claude plan doesn't include Opus 5.5", coded_with: "claude-opus-5-5", code_model_note: "" },
    },
    null,
  );
  await expect(page.getByTestId("run-plan-where")).toHaveText("Planned in CoderHelm's cloud: your Mac was offline");
  await expect(page.getByTestId("run-models")).toHaveText("Planned with Sonnet 5.5 · Coded with Opus 5.5");
  await expect(page.getByTestId("run-plan-model-note")).toHaveText("Planned with Sonnet 5.5: your Claude plan doesn't include Opus 5.5");
  await expect(page.getByTestId("run-plan-move")).toHaveCount(0);
  await shot(page, "run-planned-models-1280.png");
});

test("run page: a server note that already says what it is shows as it is", async ({ page }) => {
  await openRun(page, { status: "completed", models: { planned_with: "claude-opus-5-5", plan_model_note: "Planned with Opus 5.5: the team's key can't use Fable 5.1", coded_with: "claude-opus-5-5", code_model_note: "" } }, null);
  await expect(page.getByTestId("run-plan-model-note")).toHaveText("Planned with Opus 5.5: the team's key can't use Fable 5.1");
});

test("run page: while it waits for the Mac, Plan on CoderHelm instead moves it", async ({ page }) => {
  const db = await openRun(
    page,
    { status: "running", current_pass: "plan", plan_where: { on: "mac", reason: "mac_setting", reason_words: "", machine: "Dana's MacBook", folder: "~/code", choice: "", state: "waiting" } },
    runLocal({ state: "offered", round: 0, rounds: [{ ...PLAN_ROUND, started_at: undefined }], progress: [] }),
  );
  await expect(page.getByTestId("run-plan-where")).toHaveText("Waiting for your Mac in ~/code to plan");
  await page.getByTestId("run-plan-move").filter({ hasText: "Plan on CoderHelm instead" }).click();
  await expect.poll(() => db.calls.filter((c) => c.path === "/api/runs/run_412/local/plan-on").map((c) => c.body)).toEqual([{ on: "cloud" }]);
  await expect(page.getByTestId("run-plan-where")).toHaveText("Planning in CoderHelm's cloud: you chose CoderHelm for this run");
});

test("run page: before the plan starts, Plan on my Mac instead says when the Mac is offline and offers CoderHelm, never switching by itself", async ({ page }) => {
  const db = await openRun(
    page,
    { status: "queued", current_pass: "", plan_where: { on: "", reason: "", reason_words: "", machine: "", folder: "", choice: "", state: "" } },
    null,
    { planOn: { status: 409, body: { code: "invalid", message: "Your Mac is offline.", offer: "cloud" } } },
  );
  await page.getByTestId("run-plan-move").filter({ hasText: "Plan on my Mac instead" }).click();
  const refused = page.getByTestId("run-plan-refused");
  await expect(refused).toContainText("Your Mac is offline.");
  const calls = () => db.calls.filter((c) => c.path === "/api/runs/run_412/local/plan-on").map((c) => c.body);
  await expect.poll(calls).toEqual([{ on: "mac" }]);
  db.planOn = undefined;
  await refused.getByTestId("run-plan-offer-cloud").click();
  await expect.poll(calls).toEqual([{ on: "mac" }, { on: "cloud" }]);
});

// The docs' pictures, at the docs' size (1440 wide, the first screen).
test("docs pictures: the give sheet's plan choice, Your machine's Planning rows, a plan on the Mac", async ({ page }) => {
  const DOCS = { width: 1440, height: 1000 };
  const view = async (name: string) => {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, name) });
  };
  const sheet = await openForYou(page, [], me());
  await page.setViewportSize(DOCS);
  await sheet.getByTestId("plan-on").scrollIntoViewIfNeeded();
  await view("docs-give-where-1440.png");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await mockLocal(page, { me: me({ machines: [MAC(), LINUX], team: { policy_on: true, paused: false, fallback_minutes: 10, plan_model: "claude-opus-5-6", code_model: "claude-opus-5-6" } }) });
  await page.goto("/machine/settings?id=dev_mac");
  await page.getByTestId("setting-plan-model").scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const el = document.querySelector('[data-testid="setting-plan-here"]');
    el?.scrollIntoView({ block: "start" });
    window.scrollBy(0, -200);
  });
  await view("docs-plan-settings-1440.png");
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await openRun(
    page,
    { status: "running", current_pass: "plan", plan_where: { on: "mac", reason: "mac_setting", reason_words: "", machine: "Dana's MacBook", folder: "~/code", choice: "", state: "running" } },
    runLocal({ state: "running", round: 0, rounds: [PLAN_ROUND], progress: planProgress(2) }),
  );
  await expect(page.getByTestId("local-progress")).toContainText("Step 2 of 3");
  await view("docs-plan-on-mac-1440.png");
});
