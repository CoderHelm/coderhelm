import { test, expect } from "@playwright/test";
import { RUN_STATES, claudeHere, iso, mockLocal, openRunState, runDetail, runLocal } from "./local-runs-mock";

// Taking a run over on your machine, and giving it back, from the run page.
// Invented data only. With LOCAL_SHOTS_DIR set, it also takes the pictures
// for the docs, light and dark, at 1440 and on a phone.

const DIR = process.env.LOCAL_SHOTS_DIR;
// A picture for people is taken at 2x.
if (DIR) test.use({ deviceScaleFactor: 2 });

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

// ── "Work on it in Claude Code" ───────────────────────────────────────

test("run page: one press opens Claude on your Mac, with no command to type", async ({ page }) => {
  const db = await openRunState(page, "claude-can-open");
  const actions = page.getByTestId("local-actions");
  await expect(actions.getByRole("button")).toHaveText(["Work on it in Claude Code", "Send to cloud"]);
  await expect(page.getByText("coderhelm takeover")).toHaveCount(0);
  await actions.getByRole("button", { name: "Work on it in Claude Code" }).click();
  await expect.poll(() => db.calls.filter((c) => c.path === "/api/runs/run_412/local/open" && c.method === "POST").length).toBe(1);
  await expect(page.getByText("Asked Dana's MacBook to open Claude.")).toBeVisible();
  await expect(page.getByTestId("local-headline")).toHaveText("With you, on Dana's MacBook");
  await expect(page.getByTestId("local-why")).toHaveText("Claude is opening there.");
});

test("run page: why Claude can't open there is the server's sentence", async ({ page }) => {
  const db = await openRunState(page, "claude-can-open");
  db.openRefused = "Dana's MacBook is offline. Wake it up and try again.";
  await page.getByTestId("local-actions").getByRole("button", { name: "Work on it in Claude Code" }).click();
  await expect(page.getByText("Dana's MacBook is offline. Wake it up and try again.")).toBeVisible();
  await expect(page.getByTestId("local-headline")).toContainText("Running on your Mac");
});

test("run page: a run that is still planning asks first, and leaving it takes nothing", async ({ page }) => {
  const db = await openRunState(page, "claude-planning");
  const opened = () => db.calls.filter((c) => c.path === "/api/runs/run_412/local/open").length;
  const button = page.getByTestId("local-actions").getByRole("button", { name: "Work on it in Claude Code" });
  const dialog = page.getByTestId("confirm-dialog");
  await button.click();
  await expect(dialog).toContainText("plans what is left on top of your work");
  await dialog.getByRole("button", { name: "Leave it planning" }).click();
  await expect(dialog).toHaveCount(0);
  expect(opened()).toBe(0);
  await button.click();
  await dialog.getByRole("button", { name: "Take it over" }).click();
  await expect.poll(opened).toBe(1);
});

test("run page: once the plan is written there is nothing to open, and a press that comes too late takes nothing", async ({ page }) => {
  const db = await openRunState(page, "claude-planning");
  db.openRefused = "CoderHelm is checking this run's work.";
  await expect(page.getByTestId("local-headline")).toContainText("Planning on your Mac");
  await page.getByTestId("local-actions").getByRole("button", { name: "Work on it in Claude Code" }).click();
  // The plan was finished between the page's last look and the press.
  db.afterRefusal = { ...db.local, state: "checking" };
  await page.getByTestId("confirm-dialog").getByRole("button", { name: "Take it over" }).click();
  await expect(page.getByText("CoderHelm is checking this run's work.")).toBeVisible();
  await expect(page.getByTestId("local-headline")).toContainText("CoderHelm checks the plan");
  await expect(page.getByRole("button", { name: "Work on it in Claude Code" })).toHaveCount(0);
});

test("run page: the question closes by itself when the planning is over", async ({ page }) => {
  const dialog = page.getByTestId("confirm-dialog");
  const button = page.getByTestId("local-actions").getByRole("button", { name: "Work on it in Claude Code" });
  // It writes the code now; and the plan is written, which its record still says is being made.
  const coding = { local: RUN_STATES["claude-can-open"].local, run: runDetail(), headline: "Running on your Mac" };
  const checked = { local: { ...RUN_STATES["claude-planning"].local, state: "checking" }, run: null, headline: "CoderHelm checks the plan" };
  for (const over of [coding, checked]) {
    const db = await openRunState(page, "claude-planning");
    await button.click();
    await expect(dialog).toBeVisible();
    db.local = over.local;
    if (over.run) db.run = over.run;
    await expect(dialog).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByTestId("local-headline")).toContainText(over.headline);
    expect(db.calls.filter((c) => c.path === "/api/runs/run_412/local/open")).toHaveLength(0);
  }
});

test("run page: where it plans is said once", async ({ page }) => {
  await openRunState(page, "claude-planning");
  await expect(page.getByTestId("local-headline")).toContainText("Planning on your Mac");
  await expect(page.getByText("Planning on your Mac")).toHaveCount(1);
});

test("run page: a plan on a Mac that can't open Claude lists the command, and somebody else's lists none", async ({ page }) => {
  const planning = RUN_STATES["claude-planning"];
  const takeover = page.getByTestId("run-terminal-command").filter({ hasText: "coderhelm takeover ACME-412" });
  for (const [claude, listed] of [[claudeHere({ planning: true, can_open: false, cant_open: "old_runner", give_back: "older" }), 1], [null, 0]] as const) {
    await mockLocal(page, { local: { ...planning.local, claude }, run: runDetail(planning.run) });
    await page.goto("/runs/detail?id=run_412");
    await page.getByTestId("run-terminal").locator("summary").click();
    await expect(page.getByTestId("run-terminal-command").first()).toBeVisible();
    await expect(takeover).toHaveCount(listed);
    await expect(page.getByRole("button", { name: "Work on it in Claude Code" })).toHaveCount(0);
  }
});

test("run page: when changes can't go back, the question says so before anything is taken over", async ({ page }) => {
  const db = await openRunState(page, "claude-planning-cant");
  await page.getByTestId("local-actions").getByRole("button", { name: "Work on it in Claude Code" }).click();
  const dialog = page.getByTestId("confirm-dialog");
  await expect(dialog).toContainText("CoderHelm can only take back a run in one");
  await expect(dialog).toContainText("What you change stays in your copy");
  await expect(dialog).not.toContainText("plans what is left");
  await dialog.getByRole("button", { name: "Leave it planning" }).click();
  expect(db.calls.filter((c) => c.path === "/api/runs/run_412/local/open")).toHaveLength(0);
});

test("run page: a Mac with an older CoderHelm keeps the button it had", async ({ page }) => {
  await openRunState(page, "claude-old-runner");
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Continue in Claude yourself", "Send to cloud"]);
});

test("run page: with you, each step says one thing and offers what works", async ({ page }) => {
  // Fourteen pages, one after the other.
  test.setTimeout(300_000);
  const want: [string, string, string[]][] = [
    ["claude-open", "With you, on Dana's MacBook", ["Give it back"]],
    ["claude-kept", "With you, on Dana's MacBook", ["Open Claude", "Give it back"]],
    ["claude-locked", "With you, on Dana's MacBook", ["Open Claude", "Give it back"]],
    ["claude-no-copy", "With you, on Dana's MacBook", ["Open Claude", "Give it back"]],
    ["claude-turned-off", "With you, on Dana's MacBook", ["Copy", "Give it back"]],
    ["claude-back-asleep", "With you, on Dana's MacBook.", []],
    ["claude-back-asked", "Give it back in Claude's window", []],
    ["claude-sending", "Putting your work on the branch.", []],
    ["claude-cant-give-back", "With you, on Dana's MacBook", ["Open Claude"]],
    ["claude-back-failed", "It wasn't given back", ["Try again", "Open Claude"]],
    ["claude-back-pressed", "With you, on Dana's MacBook.", []],
    ["claude-no-answer", "With you, on Dana's MacBook", ["Open Claude", "Give it back"]],
    ["claude-updating", "With you, on Dana's MacBook", ["Open Claude", "Try again"]],
    ["claude-offline", "With you, on Dana's MacBook", []],
  ];
  for (const [state, headline, buttons] of want) {
    await openRunState(page, state);
    await expect(page.getByTestId("local-headline"), state).toHaveText(headline);
    await expect(page.getByTestId("local-outcome").getByRole("button"), state).toHaveText(buttons);
    await expect(page.getByText("coderhelm giveback"), state).toHaveCount(0);
  }
});

test("run page: with windows off the command is there, and a sleeping Mac gives it back later", async ({ page }) => {
  await openRunState(page, "claude-turned-off");
  await expect(page.getByTestId("local-outcome").getByText("coderhelm takeover ACME-412")).toBeVisible();
  await openRunState(page, "claude-back-asleep");
  await expect(page.getByTestId("local-why")).toHaveText("It's offline. It's given back when your Mac is on again.");
});

test("run page: a machine that couldn't get the copy says why, as text", async ({ page }) => {
  const db = await openRunState(page, "claude-no-copy");
  await expect(page.getByTestId("local-why")).toHaveText("ACME-412 is yours, but its copy couldn't be made. GitHub didn't accept that computer's git sign-in for acme/web. Sign in to GitHub on that computer, then open Claude again.");
  await expect(page.getByTestId("local-side-where")).toContainText("Dana's MacBook");
  await expect(page.getByTestId("local-works-in")).toHaveCount(0);
  await page.getByTestId("local-actions").getByRole("button", { name: "Give it back" }).click();
  const dialog = page.getByTestId("confirm-dialog");
  await expect(dialog).toContainText("CoderHelm goes on from what is on the run's branch. There is no copy of the run on your Mac. Anything you didn't push isn't included.");
  await dialog.getByRole("button", { name: "Give it back" }).click();
  await expect(page.getByText("Given back. CoderHelm carries on.")).toBeVisible();
  db.local = { ...(db.local as object), claude: claudeHere({ step: "not_opened", why: "failed", failed: "<b>No</b>" }) };
  await expect(page.getByTestId("local-why")).toHaveText("<b>No</b>");
  // Without the machine's word that nothing is there, it looks first.
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Open Claude", "Give it back"]);
  await page.getByTestId("local-actions").getByRole("button", { name: "Give it back" }).click();
  await expect(dialog).toContainText("Your Mac looks for your work first. If there is none, CoderHelm goes on from what is on the run's branch.");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  // What it can't do isn't named by the reason either.
  db.local = { ...(db.local as object), claude: claudeHere({ step: "not_opened", why: "failed", failed: "It has no branch and no code yet. Give it back, and CoderHelm goes on with it.", give_back: "not", no_push: { code: "kept_work", message: "Kept." } }) };
  await expect(page.getByTestId("local-why")).toHaveText("It has no branch and no code yet.");
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Open Claude"]);
  await openRunState(page, "claude-no-copy-kept-work");
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Open Claude"]);
  await expect(page.getByTestId("local-outcome")).toContainText("You can't give it back from here: CoderHelm keeps work of this run that isn't on its branch yet. To get it, run coderhelm takeover with this ticket in a terminal on that machine. CoderHelm puts the work on the branch first, so your copy has it, and you can give it back from there. If that can't be done, it tells you when you give the run back.");
});

test("run page: a refused Start over is gone once the run was given back, and the run is read again", async ({ page }) => {
  const db = await openRunState(page, "claude-no-copy");
  await page.route(/\/api\/runs\/run_412\/reset$/, (route) => route.fulfill({ status: 409, json: { error: "Dana took this run over. Give it back first.", code: "conflict" } }));
  await page.getByTestId("page-actions").getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: /Start over from scratch/ }).click();
  await page.getByRole("button", { name: "Start over", exact: true }).click();
  const refused = page.getByTestId("run-refused");
  await expect(refused).toContainText("Dana took this run over. Give it back first.");
  const giveBack = async (answer: string) => {
    await page.getByTestId("local-actions").getByRole("button", { name: "Give it back" }).click();
    await page.getByTestId("confirm-dialog").getByRole("button", { name: answer }).click();
  };
  await giveBack("Cancel");
  await expect(refused).toBeVisible();
  const title = page.getByRole("heading", { level: 1 });
  db.run = { ...(db.run as object), title: "Read again after the give-back" };
  await giveBack("Give it back");
  await expect(page.getByText("Given back. CoderHelm carries on.")).toBeVisible();
  await expect(refused).toHaveCount(0);
  await expect(title).toContainText("Read again after the give-back");
});

test("run page: a long repository name in the reason stays inside a phone's screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const db = await openRunState(page, "claude-no-copy");
  const name = `acme/${"storefront".repeat(9)}`;
  db.local = { ...(db.local as object), claude: claudeHere({ step: "not_opened", why: "failed", failed: `GitHub didn't let you into ${name}.` }) };
  const why = page.getByTestId("local-why");
  await expect(why).toContainText(name);
  expect(await why.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
  expect(await wide()).toBeLessThanOrEqual(390);
  // The longest reason of the server's.
  await openRunState(page, "claude-no-copy-kept-work");
  const kept = page.getByText("CoderHelm keeps work of this run that isn't on its branch yet.");
  await expect(kept).toBeVisible();
  expect(await kept.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  expect(await wide()).toBeLessThanOrEqual(390);
});

for (const [when, clears] of [["after the press", true], ["before the press already", false]] as const) {
  test(`run page: a run given back in a terminal ${when} ${clears ? "clears" : "keeps"} the refusal`, async ({ page }) => {
    let looks = 0;
    page.on("requestfinished", (r) => { if (new URL(r.url()).pathname === "/api/runs/run_412/local") looks++; });
    const twoLooks = async () => { const from = looks; await expect.poll(() => looks, { timeout: 40_000 }).toBeGreaterThanOrEqual(from + 2); };
    const db = await openRunState(page, "claude-kept");
    await page.route(/\/api\/runs\/run_412\/reset$/, (route) => route.fulfill({ status: 409, json: { error: "This was refused.", code: "conflict" } }));
    await expect(page.getByTestId("local-headline")).toHaveText("With you, on Dana's MacBook");
    if (!clears) db.local = runLocal();
    await page.getByTestId("page-actions").getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: /Start over from scratch/ }).click();
    await page.getByRole("button", { name: "Start over", exact: true }).click();
    const refused = page.getByTestId("run-refused");
    await expect(refused).toContainText("This was refused.");
    await twoLooks();
    await expect(refused).toBeVisible();
    if (!clears) return;
    db.local = runLocal();
    await expect(refused).toHaveCount(0, { timeout: 40_000 });
  });
}

test("run page: a refusal is followed by a new look at the run and its machine at once", async ({ page }) => {
  let looks = 0;
  page.on("requestfinished", (r) => { if (new URL(r.url()).pathname === "/api/runs/run_412/local") looks++; });
  await openRunState(page, "claude-kept");
  await expect(page.getByTestId("local-headline")).toHaveText("With you, on Dana's MacBook");
  let from = 0;
  await page.route(/\/api\/runs\/run_412\/reset$/, (route) => {
    from = looks;
    return route.fulfill({ status: 409, json: { error: "This was refused.", code: "conflict" } });
  });
  // Right after a regular look, so that the next one of those is far.
  const before = looks;
  await expect.poll(() => looks, { timeout: 40_000 }).toBeGreaterThan(before);
  await page.getByTestId("page-actions").getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: /Start over from scratch/ }).click();
  await page.getByRole("button", { name: "Start over", exact: true }).click();
  await expect(page.getByTestId("run-refused")).toContainText("This was refused.");
  await expect.poll(() => looks, { timeout: 2500, intervals: [100] }).toBeGreaterThan(from);
});

test("run page: the run is read again when it was given back in a terminal", async ({ page }) => {
  let reads = 0;
  page.on("requestfinished", (r) => { if (new URL(r.url()).pathname === "/api/runs/run_412") reads++; });
  const db = await openRunState(page, "taken-over");
  await expect(page.getByTestId("local-headline")).toHaveText("You took this over");
  const before = reads;
  db.run = runDetail({ status: "running" });
  db.local = runLocal();
  await expect(page.getByTestId("local-headline")).toContainText("Running on your Mac", { timeout: 40_000 });
  await expect.poll(() => reads).toBeGreaterThan(before);
});

test("run page: files outside the plan are kept or dropped in one answer", async ({ page }) => {
  const db = await openRunState(page, "held-files-three");
  const sent = () => db.calls.filter((c) => c.path === "/api/runs/run_412/local/held").map((c) => c.body);
  const files = page.getByTestId("local-held");
  const send = page.locator("[data-action=keep_all]");
  await expect(send).toHaveText("Keep them");
  await expect(files.getByRole("button", { name: "Drop it: web/package.json" })).toBeVisible();
  await files.getByRole("button", { name: "Drop it: web/package.json" }).click();
  await expect(send).toHaveText("Keep 2, drop 1");
  // Marked, not sent: it can be taken back.
  await files.getByRole("button", { name: "Keep it: web/package.json" }).click();
  await expect(send).toHaveText("Keep them");
  await files.getByRole("button", { name: "Drop it: web/package.json" }).click();
  expect(sent()).toEqual([]);
  await send.click();
  await expect.poll(sent).toEqual([{ keep: ["web/src/theme.css", "web/src/checkout/summary/price-lines-with-discounts-and-taxes.tsx"], drop: ["web/package.json"] }]);
  // One file goes with the press.
  const one = await openRunState(page, "held-files");
  await page.getByTestId("local-held").getByRole("button", { name: "Drop it: web/src/theme.css" }).click();
  await expect.poll(() => one.calls.filter((c) => c.path === "/api/runs/run_412/local/held").map((c) => c.body)).toEqual([{ keep: [], drop: ["web/src/theme.css"] }]);
});

test("run page: a mark is for its round's files, and a file that waits alone goes with one press", async ({ page }) => {
  const db = await openRunState(page, "held-files-three");
  const sent = () => db.calls.filter((c) => c.path === "/api/runs/run_412/local/held").map((c) => c.body);
  const files = page.getByTestId("local-held");
  const path = "web/package.json";
  const alone = (round: number) => runLocal({ round, state: "held_files", gate: [{ code: "out_of_scope", path, message: "The plan didn't name this file." }] });
  await files.getByRole("button", { name: `Drop it: ${path}` }).click();
  await expect(page.locator("[data-action=keep_all]")).toHaveText("Keep 2, drop 1");
  db.local = alone(2);
  await page.locator("[data-action=keep_all]").click();
  await expect(files.getByRole("listitem")).toHaveCount(1);
  await expect(files.getByRole("button")).toHaveText("Drop it");
  await expect(page.locator("[data-action=keep_all]")).toHaveText("Keep it");
  await files.getByRole("button").click();
  await expect.poll(() => sent()[1]).toEqual({ keep: [], drop: [path] });
  db.local = alone(3);
  await page.locator("[data-action=keep_all]").click();
  await expect.poll(() => sent()[2]).toEqual({ keep: [path], drop: [] });
});

test("run page: a mark is gone when a later round holds the files without an answer in between", async ({ page }) => {
  const db = await openRunState(page, "held-files-three");
  await page.getByRole("button", { name: "Drop it: web/package.json" }).click();
  await expect(page.locator("[data-action=keep_all]")).toHaveText("Keep 2, drop 1");
  db.local = { ...(db.local as object), round: 2 };
  await expect(page.locator("[data-action=keep_all]")).toHaveText("Keep them", { timeout: 40_000 });
});

test("run page: dropping all says so, and the page goes on at what the run does now", async ({ page }) => {
  const db = await openRunState(page, "held-files-three");
  for (const b of ["web/src/theme.css", "web/src/checkout/summary/price-lines-with-discounts-and-taxes.tsx", "web/package.json"]) await page.getByRole("button", { name: `Drop it: ${b}` }).click();
  const send = page.locator("[data-action=keep_all]");
  await expect(send).toHaveText("Drop them");
  // Said aloud too: the button is further down.
  await expect(page.getByTestId("local-held-says")).toHaveText("Drop them");
  db.local = runLocal({ state: "checking" });
  await send.click();
  await expect(page.getByText("Dropped. CoderHelm goes on with the rest of the change.")).toBeVisible();
  await expect(page.getByTestId("local-headline")).toContainText("Checking the work on CoderHelm");
  await expect(page.getByTestId("local-headline")).toBeFocused();
});

test("run page: a failure without a reason takes an earlier refusal away", async ({ page }) => {
  await openRunState(page, "held-files-three");
  let status = 403;
  await page.route(/\/api\/runs\/run_412\/local\/held$/, (route) => route.fulfill({ status, json: status === 403 ? { code: "forbidden", message: "Not yours to say." } : {} }));
  await page.locator("[data-action=keep_all]").click();
  await expect(page.getByTestId("run-refused")).toContainText("Not yours to say.");
  status = 500;
  await page.locator("[data-action=keep_all]").click();
  await expect(page.getByText("Couldn't do that just now. Try again in a moment.")).toBeVisible();
  await expect(page.getByTestId("run-refused")).toHaveCount(0);
});

const OVER = "This run is over, so its files aren't waiting for you any more.";
const DECIDED = "The files were decided on already; the run goes on in the cloud.";
const FILES_WAIT = "This run's work is finished, but it changed files outside the plan. The person whose machine did the work, or the one the run is assigned to, says on the run's page which of them to keep and which to drop. CoderHelm then puts the work on the run's branch, and you can take the run over once that's done.";

/** Presses what the server refuses, on a page that is behind: the run moved on just before. */
async function refusedAs(page: import("@playwright/test").Page, what: "over" | "decided" | "still" | "waits" | "not-yours") {
  const opens = what === "waits" || what === "not-yours";
  const db = await openRunState(page, opens ? "claude-can-open" : "held-files-three");
  const button = opens ? page.locator("[data-action=open_claude]") : page.locator("[data-action=keep_all]");
  await expect(button).toBeVisible();
  await page.route(/\/api\/runs\/run_412\/local\/(held|open)$/, (route) => {
    if (what === "over") db.run = runDetail({ status: "closed", closed_by: "Sam Lee", closed_at: iso(0) });
    if (what === "decided") db.local = { ...(db.local as object), executor: "cloud", route_reason: "runner_not_ready", state: "moved_to_cloud", rounds: [{ round: 1, kind: "continue", executor: "cloud", route_reason: "runner_not_ready", state: "working", started_at: iso(0) }] };
    // "still": decided on, though the run has yet to leave its files.
    if (opens) db.local = runLocal({ state: "held_files", can_choose_local: what === "waits", gate: [{ code: "out_of_scope", path: "web/src/theme.css", message: "The plan didn't name this file." }] });
    return route.fulfill({ status: 409, json: { code: "invalid", message: what === "over" ? OVER : opens ? FILES_WAIT : DECIDED } });
  });
  await button.click();
  return db;
}

test("run page: an answer about files of a run that is over says so, and nothing is left to press", async ({ page }) => {
  await refusedAs(page, "over");
  await expect(page.getByTestId("run-refused")).toContainText(OVER);
  await expect(page.getByTestId("run-refused")).toContainText("This run is over");
  await expect(page.getByText("Your choice wasn't taken")).toHaveCount(0);
  await expect(page.getByText("This run was closed")).toBeVisible();
  await expect(page.getByTestId("local-held")).toHaveCount(0);
  await expect(page.locator("[data-action=keep_all]")).toHaveCount(0);
});

test("run page: a second answer about the files says that the first one counts", async ({ page }) => {
  await refusedAs(page, "decided");
  await expect(page.getByTestId("run-refused")).toContainText(DECIDED);
  await expect(page.getByTestId("run-refused")).toContainText("Already decided");
  await expect(page.getByText("Your choice wasn't taken")).toHaveCount(0);
  await expect(page.getByTestId("local-held")).toHaveCount(0);
  await expect(page.locator("[data-action=keep_all]")).toHaveCount(0);
  await expect(page.getByTestId("local-outcome")).toContainText("the run went to the cloud after the choice about the files");
  await expect(page.getByText("stopped reporting")).toHaveCount(0);
});

test("run page: files that were decided on aren't asked about while the run still lists them", async ({ page }) => {
  const db = await refusedAs(page, "still");
  await expect(page.getByTestId("run-refused")).toContainText("Already decided");
  await expect(page.getByTestId("local-outcome")).toContainText("The files were decided on");
  await expect(page.getByTestId("local-held")).toHaveCount(0);
  await expect(page.locator("[data-action=keep_all]")).toHaveCount(0);
  // Files of a later round are asked about again.
  const held = db.local;
  db.local = runLocal();
  await expect(page.getByTestId("local-headline")).toContainText("Running on your Mac", { timeout: 40_000 });
  db.local = held;
  await expect(page.locator("[data-action=keep_all]")).toBeVisible({ timeout: 40_000 });
});

for (const [who, refusedToo] of [["somebody else's answer", true], ["the person's own answer", false]] as const) {
  test(`run page: files that still wait a while after ${who} are asked about again`, async ({ page }) => {
    await page.clock.install();
    await openRunState(page, "held-files-three");
    if (refusedToo) await page.route(/\/api\/runs\/run_412\/local\/held$/, (route) => route.fulfill({ status: 409, json: { code: "conflict", message: DECIDED } }));
    const send = page.locator("[data-action=keep_all]");
    await send.click();
    await expect(page.getByTestId("local-headline")).toContainText("The files were decided on");
    if (refusedToo) await expect(page.getByTestId("run-refused")).toContainText("Already decided");
    await expect(send).toHaveCount(0);
    await page.clock.fastForward(15_000);
    await expect(page.getByTestId("local-headline")).toContainText("The files were decided on");
    // The run never left its files, in the same round.
    await page.clock.fastForward(20_000);
    await expect(send).toBeVisible();
    await expect(page.getByTestId("local-held").getByRole("listitem")).toHaveCount(3);
    await expect(page.getByTestId("run-refused")).toHaveCount(0);
  });
}

test("run page: a choice that a person may not make is refused as a warning", async ({ page }) => {
  await openRunState(page, "held-files-three");
  await page.route(/\/api\/runs\/run_412\/local\/held$/, (route) => route.fulfill({ status: 403, json: { code: "forbidden", message: "Only the person whose machine did the work says which files to keep." } }));
  await page.locator("[data-action=keep_all]").click();
  await expect(page.getByTestId("run-refused")).toContainText("Your choice wasn't taken");
  await expect(page.locator("[data-action=keep_all]")).toBeVisible();
});

test("run page: a run whose files wait for an answer isn't taken over, and says who answers", async ({ page }) => {
  const db = await refusedAs(page, "waits");
  await expect(page.getByTestId("run-refused")).toContainText(`Claude wasn't opened`);
  await expect(page.getByTestId("run-refused")).toContainText("Decide below which files to keep. Then you can open Claude.");
  await expect(page.locator("[data-action=open_claude]")).toHaveCount(0);
  await expect(page.getByTestId("local-held")).toContainText("web/src/theme.css");
  // Once they are decided on, the box is gone with them.
  db.local = runLocal();
  await expect(page.getByTestId("run-refused")).toHaveCount(0, { timeout: 40_000 });
});

test("run page: who may not decide on the files reads whose word it is", async ({ page }) => {
  await refusedAs(page, "not-yours");
  await expect(page.getByTestId("run-refused")).toContainText(FILES_WAIT);
});

for (const [size, viewport] of [["d1728", { width: 1728, height: 1080 }], ["d1280", { width: 1280, height: 900 }], ["phone", { width: 390, height: 844 }]] as const) {
  test(`shots: files outside the plan, ${size}`, async ({ page }) => {
    test.setTimeout(240_000);
    test.skip(!DIR, "LOCAL_SHOTS_DIR not set");
    process.env.LANDING_SHOTS_DIR = DIR;
    const { capture, prepare } = await import("./landing-shots-kit");
    await prepare(page);
    await page.setViewportSize(viewport);
    await openRunState(page, "held-files-three");
    await page.getByTestId("local-held").getByRole("button", { name: /^Drop it: web.package/ }).click();
    await page.waitForTimeout(400);
    await capture(page, `held-marked-${size}`);
    for (const what of ["over", "decided", "still", "waits"] as const) {
      await refusedAs(page, what);
      await expect(page.getByTestId("run-refused")).toBeVisible();
      await page.waitForTimeout(400);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
      await capture(page, `refused-${what}-${size}`);
    }
  });
}

test("run page: closing a run with no copy on your machine doesn't speak of work there", async ({ page }) => {
  await openRunState(page, "claude-no-copy");
  await page.getByRole("button", { name: "Close run" }).click();
  const dialog = page.getByTestId("close-run-dialog");
  await expect(dialog).toContainText("You took this run over. You can't give it back while the run is closed.");
  await expect(dialog).not.toContainText("Your work stays");
});

test("run page: closing a run that's with you says what happens to your work", async ({ page }) => {
  await openRunState(page, "claude-kept");
  await page.getByRole("button", { name: "Close run" }).click();
  await expect(page.getByTestId("close-run-dialog")).toContainText("Your work stays on your machine, but you can't give it back while the run is closed.");
});

test("run page: why it can't go back is the server's sentence, as text, and Try again reads it anew", async ({ page }) => {
  await page.clock.install();
  const db = await openRunState(page, "claude-updating");
  await expect(page.getByTestId("local-outcome")).toContainText("CoderHelm is being updated");
  // The page looks by itself every few seconds, until its clock stops. A look answered before the press still
  // says what it said, so the button is there to press.
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  await page.evaluate(() => {
    const pressed = (e: Event) => { if ((e.target as Element).closest("button")?.textContent?.includes("Try again")) document.body.dataset.pressed = "yes"; };
    document.addEventListener("click", pressed, true);
  });
  let changed = false;
  await page.route((url) => url.pathname === "/api/runs/run_412/local", async (route) => {
    if (!changed && (await page.evaluate(() => document.body.dataset.pressed === "yes"))) {
      changed = true;
      db.local = { ...(db.local as object), claude: claudeHere({ step: "kept" }) };
    }
    await route.fallback();
  });
  await page.getByTestId("local-actions").getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Open Claude", "Give it back"]);
  await page.clock.resume();
  db.local = { ...(db.local as object), claude: claudeHere({ step: "kept", give_back: "not", no_push: { code: "new_one", message: "<b>Not now</b>" } }) };
  await expect(page.getByTestId("local-outcome")).toContainText("<b>Not now</b>");
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Open Claude"]);
});

test("run page: Open Claude again, and Give it back by the branch", async ({ page }) => {
  const db = await openRunState(page, "claude-kept");
  const actions = page.getByTestId("local-actions");
  await actions.getByRole("button", { name: "Give it back" }).click();
  const dialog = page.getByTestId("confirm-dialog");
  await expect(dialog).toContainText("puts your work on the run's branch, and CoderHelm goes on from there");
  await dialog.getByRole("button", { name: "Give it back" }).click();
  await expect.poll(() => db.calls.filter((c) => c.path === "/api/runs/run_412/local/giveback").length).toBe(1);
  await expect(page.getByText("Asked your Mac to give it back.")).toBeVisible();
  await actions.getByRole("button", { name: "Open Claude" }).click();
  await expect.poll(() => db.calls.filter((c) => c.path === "/api/runs/run_412/local/open").length).toBe(1);
});

test("run page: a run whose work is being checked says so, and stays as it was", async ({ page }) => {
  const db = await openRunState(page, "claude-can-open");
  db.openRefused = "Your machine's work is on the run's branch, and CoderHelm is checking it now. Take the run over once that's done.";
  await page.getByTestId("local-actions").getByRole("button", { name: "Work on it in Claude Code" }).click();
  await expect(page.getByText("Take the run over once that's done.")).toBeVisible();
  await expect(page.getByTestId("local-actions").getByRole("button", { name: "Work on it in Claude Code" })).toBeEnabled();
});

for (const [size, viewport] of [["d1728", { width: 1728, height: 1080 }], ["d1440", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
  test(`shots: Claude Code from the run page, ${size}`, async ({ page }) => {
    test.setTimeout(240_000);
    test.skip(!DIR, "LOCAL_SHOTS_DIR not set");
    process.env.LANDING_SHOTS_DIR = DIR;
    const { capture, prepare } = await import("./landing-shots-kit");
    await prepare(page);
    await page.setViewportSize(viewport);
    for (const state of ["claude-can-open", "claude-open", "claude-kept", "claude-locked", "claude-no-copy", "claude-turned-off", "claude-back-asleep", "claude-back-asked", "claude-sending", "claude-cant-give-back", "claude-back-failed", "claude-back-pressed", "claude-no-answer", "claude-updating", "claude-offline", "claude-waiting"]) {
      await openRunState(page, state);
      await expect(page.getByTestId("local-headline")).toBeVisible();
      await page.waitForTimeout(400);
      await capture(page, `${state}-${size}`);
    }
    await mockLocal(page);
    await page.goto("/machine/settings?id=dev_mac");
    const row = page.getByTestId("setting-open-window");
    await row.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await capture(page, `claude-setting-${size}`);
  });
}

test("shots: the docs' pictures of working on a run in Claude Code", async ({ page }) => {
  test.skip(!DIR, "LOCAL_SHOTS_DIR not set");
  process.env.LANDING_SHOTS_DIR = DIR;
  const { capture, prepare } = await import("./landing-shots-kit");
  await prepare(page);
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const [state, name] of [["claude-can-open", "work-on-it"], ["claude-kept", "with-you"]]) {
    await openRunState(page, state);
    await expect(page.getByTestId("local-headline")).toBeVisible();
    // Down to the run's tabs.
    const tabs = await page.getByText("Overview", { exact: true }).filter({ visible: true }).first().boundingBox();
    await capture(page, name, undefined, tabs!.y - 16);
  }
});
