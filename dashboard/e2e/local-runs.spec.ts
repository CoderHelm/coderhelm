import { expect, test, type Page } from "@playwright/test";
import { mockForYou, type Sent } from "./foryou-data";
import { skipLanding } from "./needs-data";
import { LINUX, machine, me, mockLocal, openRunState, runDetail, runLocal } from "./local-runs-mock";
import { pickOption } from "./select";

// Local runs: Your machine (install, waiting to connected, the control
// centre, off by team, a phone), the consent page, Give's "Where it runs",
// the run page's key states, and an admin removing a machine.

const PHONE = { width: 390, height: 844 };

test("install: the status line flips from waiting to connected by itself", async ({ page }) => {
  const db = await mockLocal(page, { me: me({ machines: [], queue: [], recent: [], stats: null }) });
  await page.goto("/machine");
  const status = page.getByTestId("machine-status");
  await expect(status).toHaveAttribute("data-state", "waiting");
  await expect(status).toContainText("Waiting for your Mac");
  await expect(page.getByTestId("install-command")).toContainText("curl -fsSL https://coderhelm.com/install | sh");
  await expect(page.getByTestId("setup-step-1")).toHaveAttribute("data-state", "now");
  // Linux and WSL tabs change the command.
  await page.getByRole("tab", { name: "Windows (WSL)" }).click();
  await expect(page.getByTestId("install-command")).toContainText("wsl -- curl");
  // The machine connects: the page notices on its next look.
  db.me = me();
  await expect(status).toHaveAttribute("data-state", "connected", { timeout: 10_000 });
  await expect(status).toContainText("You’re set. Tickets given to CoderHelm that are assigned to you now run on this Mac.");
  await expect(status).toContainText("Dana's MacBook");
  await expect(page.getByTestId("setup-step-3")).toHaveAttribute("data-state", "now");
  await page.getByTestId("open-machine").click();
  await expect(page.getByTestId("control-centre")).toBeVisible();
});

test("install without GitHub linked: no warning up top, step 2 and the waiting line say what Allow needs, with Link GitHub", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [], queue: [], recent: [], stats: null, github_linked: false }) });
  await page.goto("/machine");
  await expect(page.getByTestId("install-hero")).toBeVisible();
  // Installing works without GitHub: nothing warns before the steps, and no "New" badge.
  await expect(page.getByText("Link your GitHub account first")).toHaveCount(0);
  await expect(page.getByTestId("install-hero").getByText("New", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("setup-step-1")).toHaveAttribute("data-state", "now");
  const allow = page.getByTestId("setup-step-2");
  await expect(allow).toHaveAttribute("data-github", "needed");
  await expect(allow).toContainText("Needs your GitHub account linked, so pull requests name you as the author.");
  // Link GitHub goes straight to the personal link flow and comes back to this page.
  await expect(page.getByTestId("step-link-github")).toHaveAttribute("href", /\/auth\/github\?purpose=user_link&return_to=%2Fmachine/);
  await expect(page.getByTestId("waiting-github")).toContainText("Allowing it in your browser needs your GitHub account linked, so pull requests name you as the author.");
  // What runs on the machine: collapsed until it's installed, the real commands inside.
  const cmds = page.getByTestId("machine-commands");
  await expect(cmds).toHaveAttribute("data-open", "false");
  await expect(cmds.getByTestId("machine-commands-toggle")).toHaveAttribute("aria-expanded", "false");
  await expect(cmds.getByTitle("coderhelm watch", { exact: true })).toHaveCount(0);
  await cmds.getByTestId("machine-commands-toggle").click();
  await expect(cmds).toHaveAttribute("data-open", "true");
  await expect(cmds.getByTestId("machine-command")).toHaveCount(19);
  await expect(cmds).toContainText("coderhelm logs <ticket> --full");
  // Grouped by what a person wants to do, then the rest; no prompt sign before any command.
  await expect(cmds.getByTestId("machine-command-group").locator("h3")).toHaveText(["Watch", "Steer", "Take over", "Answer asks", "This machine", "From Claude Code", "From the browser"]);
  const first = await cmds.getByTestId("machine-command").locator("code").allTextContents();
  expect(first.slice(0, 3)).toEqual(["coderhelm attach", "coderhelm watch", "coderhelm logs <ticket> -f"]);
  await expect(cmds.getByTestId("machine-command-list")).not.toContainText("$");
  // Each row's copy button is named for what it copies, reachable by keyboard, and says Copied.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const copy = cmds.getByRole("button", { name: "Copy coderhelm attach", exact: true });
  await copy.focus();
  await expect(copy).toHaveCSS("opacity", "1");
  await page.keyboard.press("Enter");
  await expect(copy).toHaveAttribute("data-copied", "true");
  await expect(cmds.getByTestId("machine-command").first()).toContainText("Copied");
  await expect(cmds.getByRole("button", { name: "Copy /coderhelm:runs", exact: true })).toHaveCount(1);
});

test("install with GitHub linked: step 2 is ready, no GitHub note anywhere", async ({ page }) => {
  const db = await mockLocal(page, { me: me({ machines: [], queue: [], recent: [], stats: null }) });
  await page.goto("/machine");
  const allow = page.getByTestId("setup-step-2");
  await expect(allow).toHaveAttribute("data-github", "linked");
  await expect(page.getByTestId("step-github-linked")).toHaveText("GitHub linked");
  await expect(allow).toContainText("One click in your browser, and one Claude sign in");
  await expect(page.getByTestId("step-link-github")).toHaveCount(0);
  await expect(page.getByTestId("waiting-github")).toHaveCount(0);
  await expect(page.getByTestId("machine-status")).toContainText("This flips by itself the moment it connects.");
  // Connected: every step done, and the commands open.
  db.me = me();
  await expect(page.getByTestId("machine-status")).toHaveAttribute("data-state", "connected", { timeout: 10_000 });
  await expect(page.getByTestId("setup-step-2")).toHaveAttribute("data-state", "done");
  await expect(page.getByTestId("machine-commands")).toHaveAttribute("data-open", "true");
  await page.getByTestId("open-machine").click();
  // On the machine's own page: watch, steer, take over and answer asks open; the rest one click away.
  const cmds = page.getByTestId("control-centre").getByTestId("machine-commands");
  await expect(cmds).toHaveAttribute("data-open", "true");
  for (const c of ["coderhelm attach", "coderhelm watch", 'coderhelm say <run> "..."', "coderhelm takeover <ticket>", "coderhelm giveback <ticket>", "coderhelm asks"]) {
    await expect(cmds.getByTitle(c, { exact: true })).toBeVisible();
  }
  await expect(cmds.getByTitle("coderhelm pause", { exact: true })).toHaveCount(0);
  await cmds.getByTestId("machine-commands-more-toggle").click();
  for (const c of ["coderhelm status", "coderhelm pause", "coderhelm resume", "coderhelm start <ticket>", "coderhelm diagnose", "coderhelm update", "/coderhelm:runs"]) {
    await expect(cmds.getByTitle(c, { exact: true })).toBeVisible();
  }
  await expect(cmds).toContainText("Click a desktop notification to open it.");
});

test("consent without GitHub linked: says what Allow needs, with Link GitHub back to this page", async ({ page }) => {
  await mockLocal(page, { me: me({ github_linked: false }) });
  await page.goto("/machine/connect?request=req_1");
  await expect(page.getByTestId("consent-no-github")).toContainText("Allowing it needs your GitHub account linked, so pull requests name you as the author.");
  await expect(page.getByTestId("consent-link-github")).toHaveAttribute("href", /return_to=%2Fmachine%2Fconnect(%2F)?%3Frequest%3Dreq_1/);
});

/** Just connected: one machine, nothing run, and the given settings repos and machine repos. */
function fresh(repos: string[], machineRepos: { repo: string; ready: boolean }[] = []) {
  const base = me();
  return me({
    machines: [machine({ repos: machineRepos, running: [] })],
    queue: [],
    recent: [],
    stats: null,
    settings: { ...base.settings, repos },
  });
}

test("connected with no repos: the one next step is picking them, saved in place, with no empty cards", async ({ page }) => {
  const db = await mockLocal(page, { me: fresh([]) });
  await page.goto("/machine");
  const pick = page.getByTestId("pick-repos");
  await expect(pick).toContainText("Pick the repos this machine runs");
  // Nothing empty around it: no Now card, no Repos card, no Other machines card with "Only this one".
  await expect(page.getByTestId("machine-now")).toHaveCount(0);
  await expect(page.getByTestId("machine-repos")).toHaveCount(0);
  await expect(page.getByTestId("add-machine")).toHaveCount(0);
  await expect(page.getByText("Only this one.")).toHaveCount(0);
  await expect(page.getByText("Choose them in Settings")).toHaveCount(0);
  // The commands stay.
  await expect(page.getByTestId("machine-commands")).toBeVisible();
  // The team's enabled repos, one click each; save needs at least one.
  await expect(pick.getByTestId("pick-repo")).toHaveCount(4);
  await expect(page.getByTestId("pick-repos-save")).toBeDisabled();
  // One org: named once, the rows show only the repo names.
  await expect(pick.getByTestId("pick-org")).toHaveText("acme");
  await pick.getByText("web", { exact: true }).click();
  await pick.getByRole("checkbox", { name: "acme/api" }).check();
  await page.getByTestId("pick-repos-save").click();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && /me\/settings$/.test(c.path)).map((c) => (c.body as { repos: string[] }).repos)).toEqual([["acme/web", "acme/api"]]);
  await expect(page.getByText("2 repos saved")).toBeVisible();
  // Saved: the step becomes Ready.
  await expect(page.getByTestId("machine-ready")).toContainText("Ready. Give it a ticket");
  await expect(page.getByTestId("machine-repos").locator('[data-repo="acme/api"]')).toBeVisible();
});

test("connected with no repos: Use every repo closes the step", async ({ page }) => {
  await mockLocal(page, { me: fresh([]) });
  await page.goto("/machine");
  await page.getByTestId("pick-every-repo").click();
  await expect(page.getByTestId("machine-ready")).toBeVisible();
  await expect(page.getByTestId("machine-repos")).toContainText("Every repo you can read.");
});

test("repos picked, nothing run yet: Ready with the three ways, and tickets at the same time changed in place", async ({ page }) => {
  const db = await mockLocal(page, { me: fresh(["acme/web"], [{ repo: "acme/web", ready: true }]) });
  await page.goto("/machine");
  const ready = page.getByTestId("machine-ready");
  await expect(ready).toContainText("Give to CoderHelm");
  await expect(ready).toContainText("Navigator");
  await expect(ready).toContainText("coderhelm");
  await expect(page.getByTestId("pick-repos")).toHaveCount(0);
  await expect(page.getByTestId("machine-now")).toHaveCount(0);
  await expect(page.getByTestId("slots-line")).toHaveText("Runs 1 ticket at a time. Change");
  await page.getByTestId("slots-change").click();
  await expect(page.getByTestId("slots-line")).toContainText("More at once uses more of your laptop and your Claude plan's limits.");
  await pickOption(page.getByTestId("slots-select"), "2");
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && /me\/settings$/.test(c.path)).map((c) => (c.body as { slots: number; version: number })).at(-1)).toMatchObject({ slots: 2, version: 3 });
  await expect(page.getByText("Tickets at the same time saved")).toBeVisible();
});

test("populated: Now changes tickets at the same time in place, up to 3", async ({ page }) => {
  const db = await mockLocal(page);
  await page.goto("/machine");
  const now = page.getByTestId("machine-now");
  await expect(now).toContainText("More at once uses more of your laptop");
  await pickOption(now.getByTestId("slots-select"), "3");
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && /me\/settings$/.test(c.path)).map((c) => (c.body as { slots: number }).slots)).toEqual([3]);
  await expect(page.getByText("Tickets at the same time saved")).toBeVisible();
  // Other machines shows when there is another one.
  await expect(page.getByTestId("add-machine")).toBeVisible();
});

test("control centre: when the laptop can't take work is a choice, waiting the default, changed in place", async ({ page }) => {
  // A team that never chose: the server leaves fallback_minutes out (wait).
  const db = await mockLocal(page, { me: me({ team: { policy_on: true, paused: false } }) });
  await page.goto("/machine");
  const off = page.getByTestId("machine-when-off");
  await expect(off).toContainText("When this Mac is asleep, off, busy or not ready");
  const select = off.getByRole("combobox", { name: "When this Mac is asleep, off, busy or not ready" });
  await expect(select).toContainText("Wait for the");
  await expect(off).toContainText("The default: work waits for this Mac");
  await pickOption(select, "cloud_now");
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").map((c) => (c.body as { machine_offline?: Record<string, string> }).machine_offline?.dev_mac)).toEqual(["cloud_now"]);
  await expect(select).toContainText("Cloud right away");
  // The install page's notes say it's a choice, not a rule.
  await expect(page.getByText("has to be awake")).toHaveCount(0);
});

test("control centre: a team's saved 10 minutes is kept", async ({ page }) => {
  await mockLocal(page);
  await page.goto("/machine");
  const select = page.getByTestId("machine-when-off").getByRole("combobox");
  await expect(select).toContainText("Cloud after 10 minutes");
});

test("control centre: the machine, what runs now, the queue, recent runs and Pause", async ({ page }) => {
  const db = await mockLocal(page);
  await page.goto("/machine");
  const card = page.getByTestId("machine-card");
  await expect(card).toContainText("Dana's MacBook");
  await expect(page.getByTestId("machine-state")).toContainText("Ready");
  await expect(page.getByTestId("machine-now")).toContainText("Let shoppers save a cart for later");
  await expect(page.getByTestId("machine-now")).toContainText("ACME-417 Fix the cart badge count");
  // Every repo is under acme: the org said once, the rows show only the names.
  await expect(page.getByTestId("can-do-org")).toHaveText("acme");
  await expect(page.getByTestId("can-do-repo-name")).toHaveText(["api", "billing", "web"]);
  await expect(page.getByText("Recent runs here")).toBeVisible();
  await page.getByTestId("machine-pause").click();
  await expect.poll(() => db.calls.some((c) => c.path === "/api/local-runs/machines/dev_mac/pause" && (c.body as { paused?: boolean })?.paused === true)).toBe(true);
  // Send the queue to cloud asks for each queued run.
  await page.getByTestId("queue-to-cloud").click();
  await expect.poll(() => db.calls.filter((c) => /\/local\/where$/.test(c.path)).length).toBe(2);
});

test("a machine that can't take tickets says why and the one line that fixes it", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine({ state: "not_ready", readiness: ["claude_signed_out"] }), LINUX] }) });
  await page.goto("/machine");
  const fix = page.getByTestId("machine-status");
  await expect(fix).toContainText("Not running tickets");
  await expect(fix).toContainText("Claude is signed out for CoderHelm runs.");
  await expect(fix.getByTestId("machine-status-command")).toContainText("coderhelm claude-login");
});

test("off by team: a member can ask the admin", async ({ page }) => {
  const db = await mockLocal(page, { role: "member", me: me({ team: { policy_on: false, paused: false }, machines: [] }) });
  await page.goto("/machine");
  await expect(page.getByTestId("machine-off-by-team")).toContainText("Your team runs tickets in CoderHelm’s cloud");
  await page.getByTestId("ask-admin").click();
  await expect(page.getByTestId("machine-off-by-team")).toContainText("Sent to Priya Nair.");
  expect(db.calls.some((c) => c.path === "/api/local-runs/ask-admin")).toBe(true);
});

test("phone: set up on your computer, and send the link", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await mockLocal(page, { me: me({ machines: [] }) });
  await page.goto("/machine");
  const setup = page.getByTestId("phone-setup");
  await expect(setup).toContainText("Set up on your computer");
  await page.getByTestId("send-link").click();
  await expect(setup).toContainText("Sent to dana@acme.dev");
  await expect(page.locator("body")).not.toHaveCSS("overflow-x", "scroll");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("consent: the code to match, then Allow", async ({ page }) => {
  await mockLocal(page);
  await page.goto("/machine/connect?request=req_1");
  await expect(page.getByTestId("consent-code")).toHaveText("4821");
  await page.getByTestId("consent-allow").click();
  await expect(page.getByTestId("consent-allowed")).toContainText("You’re set. Go back to your terminal.");
});

test("consent: the runner's /local-runs/connect link opens the same page, never a 404", async ({ page }) => {
  await mockLocal(page);
  await page.goto("/local-runs/connect?request=req_1");
  await expect(page.getByTestId("consent-code")).toHaveText("4821");
});

/** For you with its own mock, and local runs answered on top. */
async function openForYouLocal(page: Page, sent: Sent[], localMe: Record<string, unknown>) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockForYou(page, "busy", sent);
  await mockLocal(page, { me: localMe });
  await page.addInitScript(() => window.localStorage.setItem("coderhelm.foryou.open", JSON.stringify(["sprint", "suggested", "later", "stats"])));
  await skipLanding(page);
  await page.goto("/foryou");
}

test("Give to CoderHelm says where the ticket runs, and sends the choice", async ({ page }) => {
  const sent: Sent[] = [];
  await openForYouLocal(page, sent, me());
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-fit").click();
  await page.getByTestId("fy-give").click();
  const sheet = page.getByTestId("fy-give-sheet");
  const hint = sheet.getByTestId("give-where-hint");
  await expect(hint).toHaveText("Runs on Dana's MacBook: it's ready.");
  await sheet.getByTestId("give-where-cloud").click();
  await expect(hint).toHaveText("Runs in CoderHelm's cloud, on the team's token budget.");
  await sheet.getByTestId("give-where-local").click();
  await sheet.getByTestId("fy-give-confirm").click();
  await expect.poll(() => sent.filter((s) => s.path === "/api/foryou/give").map((s) => JSON.parse(s.body).where)).toEqual(["local"]);
});

test("Give to CoderHelm on a paused or not-ready Mac says it runs in the cloud, and why, before it's sent", async ({ page }) => {
  for (const [m, words] of [
    [machine({ state: "paused" }), "Runs in CoderHelm's cloud: your Mac is paused. You paused this Mac."],
    [machine({ state: "not_ready", readiness: ["disk_not_encrypted"] }), "Runs in CoderHelm's cloud: your Mac isn't ready. Your team requires disk encryption, and this Mac's disk isn't encrypted."],
  ] as const) {
    await openForYouLocal(page, [], me({ machines: [m] }));
    await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-fit").click();
    await page.getByTestId("fy-give").click();
    const sheet = page.getByTestId("fy-give-sheet");
    await expect(sheet.getByTestId("give-where-cloud").getByRole("radio")).toBeChecked();
    await sheet.getByTestId("give-where-local").click();
    await expect(sheet.getByTestId("give-where-hint")).toHaveText(words);
  }
});

test("Give to CoderHelm without a machine offers Run on my machine (set up)", async ({ page }) => {
  await openForYouLocal(page, [], me({ machines: [] }));
  await expect(page.getByTestId("fy-local-banner")).toContainText("Run your tickets on your own Claude");
  await page.getByTestId("fy-ticket").filter({ hasText: "BOOK-112" }).getByTestId("fy-fit").click();
  await page.getByTestId("fy-give").click();
  const sheet = page.getByTestId("fy-give-sheet");
  await expect(sheet.getByTestId("give-where-local")).toContainText("Run on my machine (set up)");
  await expect(sheet.getByTestId("give-where-hint")).toHaveText("Runs in CoderHelm's cloud, on the team's token budget.");
});

const RUN_CASES: [string, string, string][] = [
  ["r05-running", "Running on your Mac", "Running"],
  ["r04-queued", "Next on your Mac, after the run before it", "Queued"],
  ["r03-offline-at-assign", "Waiting for your Mac: asleep or off", "Waiting"],
  ["r07-needs-answer", "Claude has a question for you", "Needs you"],
  ["r09-moved-to-cloud", "Moved to CoderHelm's cloud", "Running"],
  ["r12-blocked-command", "Claude needed a command that isn't allowed here", "Stopped"],
  ["r16-claude-signed-out", "Claude Code is signed out on your Mac", "Waiting"],
  ["r17-repo-not-allowed", "Running in the cloud: acme/web stays off laptops", "Running"],
  ["r19-team-paused", "Local runs are paused for the team", "Running"],
  ["r20-plan-limit", "Your Claude plan hit its limit", "Paused"],
  ["r21-recheck-failed", "Tests failed on CoderHelm", "Checks failed"],
  ["r22-review-fixes", "Fixing 2 review findings on your Mac", "Fixing"],
  ["held-files", "This change also edits a file the plan didn't name", "Needs you"],
  ["refused", "CoderHelm didn't accept this change", "Not accepted"],
  ["r25-finished", "PR #1287 opened", "PR open"],
  ["r29-not-set-up", "Running in CoderHelm's cloud", "Running"],
  ["taken-over", "You took this over", "With you"],
];

for (const [name, headline, pill] of RUN_CASES) {
  test(`run page, ${name}: headline, badge and who does what`, async ({ page }) => {
    await openRunState(page, name);
    await expect(page.getByTestId("local-headline")).toContainText(headline);
    await expect(page.getByTestId("local-pill")).toContainText(pill);
    await expect(page.getByTestId("local-stages")).toContainText("Plan");
    await expect(page.getByTestId("local-strip-line")).not.toBeEmpty();
    await expect(page.getByTestId("local-stages").locator("[aria-current=step]")).toHaveCount(pill === "Done" || pill === "PR open" ? 0 : 1);
    expect(await page.getByTestId("local-actions").locator("a, button").count()).toBeLessThanOrEqual(2);
  });
}

test("run page: the live checklist has one live dot, and says the session isn't kept", async ({ page }) => {
  await openRunState(page, "r05-running");
  const prog = page.getByTestId("local-progress");
  await expect(prog).toContainText("Task 2 of 5");
  await expect(prog.locator(".animate-pulse")).toHaveCount(1);
  // The strip says where, so no chip beside the title repeats it.
  await expect(page.getByTestId("local-here")).toHaveCount(0);
  await expect(page.getByTestId("local-stages").locator("[data-stage=code] [data-testid=local-stage-place]")).toContainText("Your Mac");
  await expect(page.getByTestId("local-side-reach")).toContainText("Credentials and keys");
  await expect(page.getByTestId("local-session-note")).toHaveText("The full session isn’t kept, for security. Progress is above.");
  await expect(page.getByText("Open in terminal")).toHaveCount(0);
});

test("run page: Run in the cloud now asks the server to move it", async ({ page }) => {
  const db = await openRunState(page, "r03-offline-at-assign");
  await page.getByTestId("local-actions").getByRole("button", { name: "Run in the cloud now" }).click();
  await expect.poll(() => db.calls.find((c) => c.path === "/api/runs/run_412/local/where")?.body).toEqual({ where: "cloud" });
});

test("run page: waiting for the machine by default says why, with Run in the cloud now and Pick another machine", async ({ page }) => {
  await openRunState(page, "waits-default-not-ready");
  await expect(page.getByTestId("local-headline")).toHaveText("Waiting for your Mac: not ready: disk encryption");
  await expect(page.getByTestId("local-outcome")).toContainText("Nothing moves to the cloud on its own");
  await expect(page.getByText("Wait 10 min, then the cloud")).toHaveCount(0);
  await expect(page.getByTestId("local-actions").getByRole("button", { name: "Run in the cloud now" })).toBeVisible();
  await expect(page.getByTestId("local-actions").getByRole("link", { name: "Pick another machine" })).toHaveAttribute("href", /\/machine\/settings\/?\?id=dev_mac#which/);
  const dir = process.env.DATA_SHOTS_DIR;
  if (dir) {
    for (const [w, h] of [[1440, 1000], [390, 844]] as const) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${dir}/run-waiting-not-ready-${w}.png` });
    }
  }
  await openRunState(page, "waits-default-asleep");
  await expect(page.getByTestId("local-headline")).toHaveText("Waiting for your Mac: asleep or off");
});

test("run page: ask before each start, then Start", async ({ page }) => {
  const db = await openRunState(page, "awaiting-start");
  await expect(page.getByTestId("local-headline")).toHaveText("Start ACME-412 on your Mac?");
  await expect(page.getByTestId("local-outcome")).toContainText("coderhelm start ACME-412");
  await page.getByTestId("local-actions").getByRole("button", { name: "Start" }).click();
  await expect.poll(() => db.calls.some((c) => c.method === "POST" && c.path === "/api/runs/run_412/local/start")).toBe(true);
});

test("run page: an interrupted run whose work was sent goes on in the cloud first", async ({ page }) => {
  const db = await openRunState(page, "interrupted-work-sent");
  await expect(page.getByTestId("local-headline")).toHaveText("ACME-412 was interrupted on your Mac");
  await expect(page.getByTestId("local-outcome")).toContainText("too old to go on from it");
  await expect(page.getByTestId("local-outcome")).toContainText("coderhelm update");
  const buttons = page.getByTestId("local-actions").getByRole("button");
  await expect(buttons.nth(0)).toHaveText("Run it in the cloud");
  await expect(buttons.nth(1)).toHaveText("Begin again on my Mac");
  await buttons.nth(0).click();
  await expect.poll(() => db.calls.some((c) => c.method === "POST" && /^\/api\/runs\/run_412\/local\//.test(c.path))).toBe(true);
});

test("run page: a round whose sent work clashes begins again only after a yes", async ({ page }) => {
  const db = await openRunState(page, "clashes-work-sent");
  const outcome = page.getByTestId("local-outcome");
  await expect(outcome).toContainText("The same lines were changed after this run sent its work.");
  await expect(outcome).toContainText("goes on from that work and settles the clash later; it uses your team's tokens");
  await expect(outcome).toContainText("On your Mac it begins again without that work. CoderHelm keeps that work until your Mac sends something newer.");
  await expect(page.getByText("Waits for your choice").first()).toBeVisible();
  await page.getByTestId("local-actions").getByRole("button", { name: "Begin again on my Mac" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("CoderHelm keeps that work until your Mac sends something newer");
  const starts = () => db.calls.filter((c) => c.method === "POST" && c.path.startsWith("/api/runs/run_412/local/start"));
  expect(starts()).toHaveLength(0);
  await page.getByRole("alertdialog").getByRole("button", { name: "Begin again" }).click();
  await expect.poll(() => starts().length).toBe(1);
});

test("run page: a fix whose sent work clashes starts from the pull request in the cloud", async ({ page }) => {
  await openRunState(page, "clashes-fix-round");
  await expect(page.getByTestId("local-outcome")).toContainText("starts from the pull request and puts that work on a branch of its own");
  await expect(page.getByTestId("local-outcome")).not.toContainText("goes on from that work");
});

test.describe("in New York", () => {
  test.use({ timezoneId: "America/New_York" });
  test("run page: a used up token limit says which one, and until when in the reader's time", async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-12-27T15:00:00Z"));
    const db = await openRunState(page, "clashes-token-limit", {}, { max_tokens: 1000, counted_tokens: 1000 });
    await expect(page.getByTestId("local-outcome")).toContainText("The team's monthly limit for new tokens is reached until December 31, 7:00 PM, so the cloud can't take it before then.");
    const buttons = page.getByTestId("local-actions").getByRole("button");
    await expect(buttons).toHaveText(["Begin again on my Mac"]);
    // The team raises its limit: the cloud is there at once, whatever the date says.
    db.usage = { max_tokens: 5000, counted_tokens: 1000 };
    await page.reload();
    await expect(buttons).toHaveText(["Run it in the cloud", "Begin again on my Mac"]);
    await expect(page.getByTestId("local-outcome")).not.toContainText("can't take it before then");
    db.usage = { max_tokens: 1000, counted_tokens: 1000 };
    await page.reload();
    await expect(buttons).toHaveText(["Begin again on my Mac"]);
    // Once the limit is over, the cloud comes first again.
    await page.clock.setFixedTime(new Date("2027-01-01T15:00:00Z"));
    await page.reload();
    await expect(buttons).toHaveText(["Run it in the cloud", "Begin again on my Mac"]);
  });
});

test("run page: what happens offline is the person's own choice for the machine, else the team's", async ({ page }) => {
  const where = page.getByTestId("local-side-where");
  const settings = me().settings;
  for (const [own, said] of [["wait", "Wait for the machine"], ["cloud_now", "The cloud right away"], ["", "Wait 10 min, then the cloud"]]) {
    await mockLocal(page, { local: runLocal(), run: runDetail(), me: me({ settings: { ...settings, machine_offline: own ? { dev_mac: own } : {} } }) });
    await page.goto("/runs/detail?id=run_412");
    await expect(where).toContainText(said);
  }
});

test("run page: work the machine couldn't pick up is tried again, sent to the cloud or left", async ({ page }) => {
  await openRunState(page, "work-not-fetched");
  await expect(page.getByTestId("local-headline")).toHaveText("Your Mac couldn't pick up the earlier work of ACME-412");
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Continue on my Mac", "Run it in the cloud", "Begin again"]);
});

test("run page: a new round that waits for a yes isn't called interrupted", async ({ page }) => {
  await openRunState(page, "new-round-after-interrupted");
  await expect(page.getByTestId("local-headline")).toHaveText("Start ACME-412 on your Mac?");
  await expect(page.getByTestId("local-outcome")).toContainText("No answer by");
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Start", "Run in cloud instead"]);
});

test("run page: a fix round an older CoderHelm can't go on from offers its choices", async ({ page }) => {
  await openRunState(page, "fix-round-too-old");
  await expect(page.getByTestId("local-outcome")).toContainText("too old to go on from it");
  await expect(page.getByTestId("local-outcome")).toContainText("coderhelm update");
  await expect(page.getByTestId("local-actions").getByRole("button")).toHaveText(["Run it in the cloud", "Begin again on my Mac"]);
});

test("run page: an interrupted run goes on where it is started", async ({ page }) => {
  const db = await openRunState(page, "interrupted-goes-on");
  await expect(page.getByTestId("local-outcome")).toContainText("goes on from any work it sent");
  await page.getByTestId("local-actions").getByRole("button", { name: "Continue on my Mac" }).click();
  await expect.poll(() => db.calls.some((c) => c.method === "POST" && c.path === "/api/runs/run_412/local/start")).toBe(true);
});

test("run page: a finished run asks how it did, and sends the answer", async ({ page }) => {
  const db = await openRunState(page, "r25-finished");
  const rate = page.getByTestId("local-rate");
  await rate.getByRole("button", { name: "Not good" }).click();
  await rate.getByRole("button", { name: "Missed part of the ticket" }).click();
  await expect(rate).toContainText("Thanks.");
  expect(db.calls.find((c) => c.method === "POST" && c.path === "/api/runs/run_412/local/rating")?.body).toEqual({ good: false, reasons: ["Missed part of the ticket"] });
});

test("run page: a question from a local run is answered right under the banner", async ({ page }) => {
  const db = await openRunState(page, "r07-needs-answer");
  const q = page.getByTestId("local-question");
  await expect(q).toContainText("When a shopper restores a saved cart, which prices should it use?");
  await expect(q).toContainText("Answer here and a new run starts with your answer.");
  await expect(q).toContainText("The new run doesn’t have what this one wrote on your Mac.");
  await expect(q.getByTestId("run-question-default")).toContainText("it goes with: Today's prices");
  await q.getByRole("button", { name: "The prices when it was saved" }).click();
  await q.getByRole("button", { name: "Send answer" }).click();
  await expect.poll(() => db.calls.find((c) => c.method === "POST" && c.path === "/api/runs/run_412/answer")?.body).toEqual({ answers: [{ question_id: "q1", answer: "The prices when it was saved" }] });
});

test("run page: a question on a run with a pull request says what the new run goes on from", async ({ page }) => {
  await openRunState(page, "r07-needs-answer", { pr_number: 1287, pr_url: "https://github.com/acme/web/pull/1287" });
  const q = page.getByTestId("local-question");
  await expect(q).toContainText("Answer here and a new run starts with your answer.");
  await expect(q).toContainText("If the pull request is still open, the new run goes on from it. What this one hadn’t pushed from your Mac isn’t in it.");
  await expect(q).not.toContainText("doesn’t have");
});

test("run page: a cloud run for someone with no machine offers setup", async ({ page }) => {
  await openRunState(page, "r29-not-set-up");
  await expect(page.getByTestId("local-nudge")).toContainText("Set up in 2 minutes");
});

test("admin: remove a machine after confirming", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const db = await mockLocal(page);
  await page.goto("/settings/local-runs");
  const row = page.getByTestId("local-machine-row").filter({ hasText: "jun-mbp" });
  await expect(row).toContainText("Claude Code is too old for runs on this machine.");
  await row.getByRole("button", { name: "Remove machine" }).click();
  const dialog = page.getByRole("alertdialog");
  await expect(dialog).toContainText("Remove jun-mbp?");
  await expect(dialog).toContainText("Any ticket running there moves to CoderHelm's cloud");
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect.poll(() => db.calls.some((c) => c.method === "DELETE" && c.path === "/api/local-runs/machines/dev_jun")).toBe(true);
});

test("phone: the run page puts the progress first and stays inside the screen", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await openRunState(page, "r05-running");
  await expect(page.getByTestId("local-headline")).toContainText("Running on your Mac");
  await expect(page.getByTestId("local-progress")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("notifications: each channel's last delivery, a test, the grid without a channel that isn't sent, and the browser's time zone saved once", async ({ page }) => {
  const db = await mockLocal(page, { timeZone: "" });
  await page.goto("/settings/notifications");
  const desktop = page.getByTestId("notify-health-desktop");
  await expect(desktop).toContainText("Dana's MacBook");
  await expect(desktop.getByTestId("channel-status")).toContainText("delivered");
  const email = page.getByTestId("notify-health-email");
  await expect(email.getByTestId("channel-status")).toContainText("failed");
  await expect(email).toContainText("The address bounced");
  // No browser and phone column when the install can't send Web Push; no Slack anywhere.
  const grid = page.getByRole("table");
  await expect(grid.getByRole("columnheader", { name: "Browser and phone" })).toHaveCount(0);
  await expect(page.locator("main").getByText("Slack")).toHaveCount(0);
  await expect(page.getByText("When my machine is closed")).toHaveCount(0);
  // Asking before a start is desktop only.
  await expect(page.getByRole("checkbox", { name: "Ask before starting on my machine: Email" })).toHaveCount(0);
  // The first visit saved the browser's time zone.
  const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/notifications").map((c) => (c.body as { time_zone?: string }).time_zone)).toEqual([zone]);
  await desktop.getByRole("button", { name: "Send a test" }).click();
  await expect(desktop.getByTestId("channel-status")).toHaveText(/^Last sent (yesterday )?\d{1,2}:\d{2}\s?[AP]M · delivered$/);
  expect(db.calls.some((c) => c.method === "POST" && c.path === "/api/local-runs/notifications/test" && (c.body as { channel?: string }).channel === "desktop")).toBe(true);
  // A change saves the grid.
  await page.getByRole("checkbox", { name: "Started on my machine: Desktop app" }).check();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/notifications").length).toBe(2);
});

test("notifications: the browser and phone channel when the install sends Web Push", async ({ page }) => {
  await mockLocal(page, { push: true });
  await page.goto("/settings/notifications");
  await expect(page.getByRole("table").getByRole("columnheader", { name: "Browser and phone" })).toBeVisible();
  await expect(page.getByTestId("notify-health-push")).toContainText("iPhone, Safari");
  await expect(page.getByRole("checkbox", { name: "Needs your answer: Browser and phone" })).toBeChecked();
});

test("a notice's link opens the right page signed in: the answer box for a question", async ({ page }) => {
  await mockLocal(page);
  await page.goto("/foryou/answer?run=run_412");
  await expect(page).toHaveURL(/\/foryou\/answer\/?\?run=run_412/);
  await expect(page.getByRole("heading").first()).toBeVisible();
});

const NOTES = [
  { kind: "kept_awake", line: "This Mac stays awake while a run goes, when it's plugged in.", fix: "A closed lid still sleeps most Macs; the run picks up when it wakes.", warn: false },
  { kind: "proxy_not_set_up", detail: "proxy.acme.dev:3128", line: "Your shell uses an HTTPS proxy (proxy.acme.dev:3128) that CoderHelm wasn't given.", fix: "Runs pass it on to Claude. To make it the runner's own too, run: coderhelm setup --proxy <url>", warn: true },
  { kind: "managed", line: "This Mac is managed by your organization.", fix: "If CoderHelm stops after a restart, ask IT to allow its background item (com.coderhelm.runner).", warn: false },
];

test("about this Mac: what can stop a run, the ones that can stop it first; nothing when there's nothing", async ({ page }) => {
  const db = await mockLocal(page, { me: me({ machines: [machine({ notes: NOTES }), LINUX] }) });
  await page.goto("/machine");
  const card = page.getByTestId("machine-notes");
  await expect(card).toContainText("About this Mac");
  const items = card.locator("li");
  await expect(items).toHaveCount(3);
  await expect(items.first()).toHaveAttribute("data-testid", "machine-note-proxy_not_set_up");
  await expect(items.first()).toContainText("Needs a look:");
  await expect(card).toContainText("coderhelm setup --proxy <url>");
  // What can stop a run is under its own heading; the rest is good to know.
  await expect(card.getByTestId("machine-notes-stop")).toContainText("What can stop a run while you\u2019re away");
  await expect(card.getByTestId("machine-notes-stop").locator("li")).toHaveCount(1);
  await expect(card.getByTestId("machine-notes-know")).toContainText("Good to know");
  await expect(card.getByTestId("machine-notes-know").locator("li")).toHaveCount(2);
  // Nothing that can stop a run: no such heading, and none for the rest either.
  db.me = me({ machines: [machine({ notes: [NOTES[0], { kind: "commits_unsigned", detail: "1Password", line: "Commits CoderHelm pushes are signed and show Verified on GitHub.", fix: "Runs never use your own signing key, so 1Password or Touch ID never holds one up.", warn: false }] }), LINUX] });
  await page.reload();
  await expect(page.getByTestId("machine-notes")).toContainText("Commits CoderHelm pushes are signed and show Verified on GitHub.");
  await expect(page.getByTestId("machine-notes")).not.toContainText("What can stop a run");
  await expect(page.getByTestId("machine-notes")).not.toContainText("Good to know");
  db.me = me();
  await page.reload();
  await expect(page.getByTestId("control-centre")).toBeVisible();
  await expect(page.getByTestId("machine-notes")).toHaveCount(0);
});

test("machine settings: keep awake is on and lower priority off by default, and both save", async ({ page }) => {
  const db = await mockLocal(page);
  await page.goto("/machine/settings?id=dev_mac");
  const awake = page.getByTestId("setting-keep-awake").getByRole("switch");
  const low = page.getByTestId("setting-low-priority").getByRole("switch");
  await expect(page.getByTestId("setting-keep-awake")).toContainText("Keep this Mac awake while a run is going");
  await expect(awake).toHaveAttribute("aria-checked", "true");
  await expect(low).toHaveAttribute("aria-checked", "false");
  await awake.click();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").map((c) => (c.body as { keep_awake?: boolean }).keep_awake)).toEqual([false]);
  await low.click();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").map((c) => (c.body as { low_priority?: boolean }).low_priority).at(-1)).toBe(true);
});

test("machine settings: a window opens when I press the button, unless I turn it off", async ({ page }) => {
  const db = await mockLocal(page);
  await page.goto("/machine/settings?id=dev_mac");
  const row = page.getByTestId("setting-open-window");
  await expect(row).toContainText("Open Claude on this Mac from a run's page");
  await expect(row.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await row.getByRole("switch").click();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").map((c) => (c.body as { open_window?: boolean }).open_window)).toEqual([false]);
});

test("machine settings: a server that doesn't know the window setting shows no switch for it", async ({ page }) => {
  const db = await mockLocal(page);
  delete (db.me.settings as { open_window?: boolean }).open_window;
  await page.goto("/machine/settings?id=dev_mac");
  await expect(page.getByTestId("setting-keep-awake")).toBeVisible();
  await expect(page.getByTestId("setting-open-window")).toHaveCount(0);
});
