import { expect, test, type Page, type Route } from "@playwright/test";
import { iso, mockLocal, runDetail, runLocal, type LocalDb } from "./local-runs-mock";

// Where a run codes, and why, near the top of the run page: the server's
// placement, said for the person viewing. Invented data. With
// RUN_WHERE_SHOTS_DIR set, each case is also pictured at desktop and phone
// widths.

const DIR = process.env.RUN_WHERE_SHOTS_DIR;
const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } } as const;

const MAC = { machine_os: "macos", machine_name: "Dana's MacBook", person_name: "Dana Ortiz" };

function placement(over: Record<string, unknown> = {}) {
  return { stage: "after_plan", executor: "cloud", why: "other", mine: true, can_local: false, can_cloud: false, ...MAC, ...over };
}

const notLocal = (p: Record<string, unknown>) => ({ run_id: "run_412", local: false, placement: p });

/** A run on its plan step, as the page reads it. */
const planning = runDetail({ status: "running", current_pass: "plan", pass_history: [{ pass: "triage" }, { pass: "plan" }] });

async function open(page: Page, local: Record<string, unknown>, init: Partial<LocalDb> = {}, approvals: unknown[] = []) {
  const db = await mockLocal(page, { run: planning, local, ...init });
  await page.route(
    (url) => url.pathname === "/api/agents/approvals",
    (route: Route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ approvals, can: { approve: true, always: false } }) }),
  );
  // The overview, as the person in the report had it open.
  await page.goto("/runs/detail?id=run_412&tab=overview");
  await expect(page.getByTestId("run-where")).toBeVisible();
  return db;
}

async function shot(page: Page, name: string) {
  if (!DIR) return;
  for (const [size, viewport] of Object.entries(SIZES)) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(300);
    // The phone's tab bar is fixed: grow the screen to the page, so it sits at the bottom.
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: viewport.width, height: Math.max(viewport.height, h) });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${DIR}/${name}-${size}.png` });
  }
  await page.setViewportSize(SIZES.desktop);
}

test.describe("where the run codes", () => {
  test("a run about to go to the assignee's Mac after its plan, with the move to the cloud", async ({ page }) => {
    const db = await open(page, notLocal(placement({ executor: "local", why: "machine_ready", can_cloud: true })));
    const where = page.getByTestId("run-where");
    await expect(where).toHaveAttribute("data-stage", "after_plan");
    await expect(page.getByTestId("run-where-line")).toHaveText("Codes on your Mac (Dana's MacBook) after the plan");
    await expect(page.getByTestId("run-where-reason")).toHaveCount(0);
    await shot(page, "where-after-plan-local");
    db.local = notLocal(placement({ why: "chose_cloud", chosen_by_viewer: true, can_local: true }));
    await page.getByTestId("run-where-move").click();
    await expect(page.getByTestId("run-where-line")).toHaveText("Runs in CoderHelm's cloud");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/You chose cloud/);
    await expect(page.getByTestId("run-where-move")).toHaveText("Run it on my Mac instead");
    expect(db.calls.find((c) => c.method === "POST" && c.path.endsWith("/local/where"))?.body).toEqual({ where: "cloud" });
  });

  test("a run waiting for an asleep Mac says how long it waits", async ({ page }) => {
    await open(page, notLocal(placement({ executor: "local", why: "machine_offline", waits: true, wait_minutes: 10, can_cloud: true })));
    await expect(page.getByTestId("run-where-reason")).toHaveText(/Your Mac is offline; it waits up to 10 minutes, then CoderHelm's cloud/);
    await shot(page, "where-after-plan-offline");
  });

  test("a run on the assignee's Mac says so once, in its own panel", async ({ page }) => {
    await mockLocal(page, { run: runDetail(), local: runLocal({ placement: placement({ stage: "decided", executor: "local", why: "machine_ready", mine: false }) }) });
    await page.goto("/runs/detail?id=run_412&tab=overview");
    await expect(page.getByTestId("local-headline")).toHaveText("Running on Dana's MacBook");
    await expect(page.getByTestId("run-where")).toHaveCount(0);
    await shot(page, "where-local-running");
  });

  const CLOUD: [string, Record<string, unknown>, RegExp][] = [
    ["not-set-up", { why: "not_set_up", machine_os: undefined, machine_name: undefined }, /isn't set up: Set it up/],
    ["offline", { why: "machine_offline" }, /Your Mac is offline$/],
    ["repo-not-picked", { why: "repo_not_picked", can_local: true }, /This repo isn't picked on your Mac: Open settings/],
    ["not-assigned", { why: "not_assigned", mine: false, person_name: undefined, machine_os: undefined, machine_name: undefined }, /The ticket isn't assigned to you/],
    ["jira-not-linked", { why: "jira_not_linked", mine: false, viewer_jira_unlinked: true, person_name: undefined, machine_os: undefined, machine_name: undefined }, /Your Jira account isn't linked yet: Connect/],
    ["jira-unconfirmed", { why: "jira_link_unconfirmed", mine: false, viewer_jira_unlinked: true, person_name: undefined, machine_os: undefined, machine_name: undefined }, /Your Jira link isn't confirmed/],
    ["unassigned-local-runs-off", { why: "local_runs_off", mine: false, person_name: undefined, machine_os: undefined, machine_name: undefined }, /Your team runs tickets in the cloud/],
    ["team-repo", { why: "team_cloud_repo" }, /Your team runs this repo in the cloud/],
    ["chose-cloud", { why: "chose_cloud", chosen_by_viewer: true, can_local: true }, /You chose cloud/],
  ];
  for (const [name, over, reason] of CLOUD) {
    test(`a cloud run says why: ${name}`, async ({ page }) => {
      await open(page, notLocal(placement(over)));
      await expect(page.getByTestId("run-where")).toHaveAttribute("data-place", "cloud");
      await expect(page.getByTestId("run-where-line")).toHaveText("Runs in CoderHelm's cloud");
      await expect(page.getByTestId("run-where-reason")).toHaveText(reason);
      await expect(page.getByTestId("run-where-move")).toHaveCount(over.can_local ? 1 : 0);
      await shot(page, `where-cloud-${name}`);
    });
  }

  test("an unconfirmed Jira link offers Confirm, which opens the Jira code on For you", async ({ page }) => {
    await open(page, notLocal(placement({ why: "jira_link_unconfirmed", mine: false, viewer_jira_unlinked: true, person_name: undefined, machine_os: undefined, machine_name: undefined })));
    await expect(page.getByTestId("run-where-fix")).toHaveText("Confirm");
    await expect(page.getByTestId("run-where-fix")).toHaveAttribute("href", /\/foryou/);
  });

  test("a run that stopped at its plan still says where coding would have gone", async ({ page }) => {
    await open(page, notLocal(placement({ why: "not_assigned", mine: false, person_name: undefined, machine_os: undefined, machine_name: undefined })), {
      run: runDetail({ status: "failed", current_pass: "plan", pass_history: [{ pass: "plan" }], error: "The repository's default branch couldn't be read.\nat fetch_ref (git.rs:88)" }),
    });
    // The failure card says its own reason, never "the reason above" (the line above is where it codes).
    await expect(page.getByTestId("run-failure-reason")).toHaveText("It stopped during the plan step: The repository's default branch couldn't be read.");
    await expect(page.getByTestId("run-outcome")).not.toContainText("reason above");
    await expect(page.getByTestId("run-where-line")).toHaveText("Stopped before coding; it would have run in CoderHelm's cloud");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/The ticket isn't assigned to you/);
    await shot(page, "where-stopped-at-plan");
  });

  // The first step runs on CoderHelm's servers whatever comes next: until
  // the hand-off decides, the page never says "the cloud".
  const readingRun = runDetail({ status: "running", repo: "/", current_pass: "triage", pass_history: [{ pass: "triage" }] });
  const readingPlace = (over: Record<string, unknown> = {}) => ({ stage: "reading", executor: "cloud", why: "other", mine: true, person_name: "Dana Ortiz", can_local: false, can_cloud: false, ...over });

  test("a Jira run reading its ticket, its repo not picked yet, names no place and no machine", async ({ page }) => {
    await open(page, notLocal(readingPlace({ choosing_repo: true })), { run: readingRun });
    const where = page.getByTestId("run-where");
    await expect(where).toHaveAttribute("data-stage", "reading");
    await expect(where).toHaveAttribute("data-place", "none");
    await expect(page.getByTestId("run-where-line")).toHaveText("Reading the ticket");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/Choosing a repository/);
    await expect(page.getByTestId("run-where-move")).toHaveCount(0);
    await expect(where).not.toContainText(/cloud|Mac/i);
    // A Jira run's "/" is no repo: it is still being chosen.
    await expect(page.getByText("Choosing a repository…")).toBeVisible();
    await shot(page, "where-reading-pending");
  });

  // A ticket across several repositories.
  const several = ["fernway/storefront", "fernway/orders-api"];

  test("a Jira ticket naming several repositories is choosing repositories", async ({ page }) => {
    await open(page, notLocal(readingPlace({ choosing_repo: true, repos: several })), { run: readingRun });
    await expect(page.getByTestId("run-where-line")).toHaveText("Reading the ticket");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/Choosing repositories/);
    await expect(page.getByText("Choosing repositories…")).toBeVisible();
    await expect(page.getByTestId("run-where")).not.toContainText(/cloud|Mac/i);
    await shot(page, "where-reading-repositories");
  });

  test("the Mac next for several repositories names them, and the one it isn't ready for sends it to the cloud", async ({ page }) => {
    const db = await open(page, notLocal(readingPlace({ executor: "local", why: "machine_ready", ...MAC, can_cloud: true, next: { plans: true }, repos: several })), {
      run: { ...readingRun, repo: "fernway/storefront" },
    });
    await expect(page.getByTestId("run-where")).toHaveAttribute("data-place", "local");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/Your Mac \(Dana's MacBook\) takes the plan and code for storefront and orders-api next/);
    await shot(page, "where-reading-several-your-mac");
    // Decided after the plan: the Mac isn't ready for one of them.
    db.local = notLocal(placement({ stage: "decided", executor: "cloud", why: "machine_not_ready", repos: several, blocked_repo: "fernway/orders-api" }));
    await page.getByTestId("run-where-move").click();
    await expect(page.getByTestId("run-where-line")).toHaveText("Runs in CoderHelm's cloud");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/Your Mac isn't ready for orders-api/);
    await shot(page, "where-several-blocked");
  });

  test("a run across repositories on the Mac says one copy each", async ({ page }) => {
    await open(page, notLocal(placement({ stage: "decided", executor: "local", why: "machine_ready", repos: [...several, "fernway/ledger"] })));
    await expect(page.getByTestId("run-where-line")).toHaveText("Running on Dana's MacBook");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/One copy each of storefront, orders-api and ledger/);
    await shot(page, "where-several-on-mac");
  });

  test("a run reading its ticket with its repo picked but no ready machine says no place", async ({ page }) => {
    await open(page, notLocal(readingPlace()), { run: { ...readingRun, repo: "fernway/shop" } });
    await expect(page.getByTestId("run-where")).toHaveAttribute("data-place", "none");
    await expect(page.getByTestId("run-where-line")).toHaveText("Reading the ticket");
    await expect(page.getByTestId("run-where-reason")).toHaveCount(0);
    await expect(page.getByTestId("run-where")).not.toContainText(/cloud/i);
  });

  test("a run reading its ticket names the assignee's ready Mac that takes it next", async ({ page }) => {
    const db = await open(page, notLocal(readingPlace({ executor: "local", why: "machine_ready", ...MAC, can_cloud: true, next: { plans: true } })), {
      run: { ...readingRun, repo: "fernway/shop" },
    });
    await expect(page.getByTestId("run-where")).toHaveAttribute("data-place", "local");
    await expect(page.getByTestId("run-where-line")).toHaveText("Reading the ticket");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/Your Mac \(Dana's MacBook\) takes the plan and code next/);
    await shot(page, "where-reading-your-mac");
    // The plan step starts and the hand-off decides: the real place, as before.
    db.local = notLocal(placement({ stage: "decided", executor: "cloud", why: "chose_cloud", chosen_by_viewer: true }));
    await page.getByTestId("run-where-move").click();
    await expect(page.getByTestId("run-where")).toHaveAttribute("data-stage", "decided");
    await expect(page.getByTestId("run-where-line")).toHaveText("Runs in CoderHelm's cloud");
    expect(db.calls.find((c) => c.method === "POST" && c.path.endsWith("/local/where"))?.body).toEqual({ where: "cloud" });
  });

  test("someone else's ready Mac is named by its person", async ({ page }) => {
    await open(page, notLocal(readingPlace({ executor: "local", why: "machine_ready", mine: false, person_name: "Sam Lee", machine_os: "macos", next: { plans: false } })), {
      run: { ...readingRun, repo: "fernway/shop" },
    });
    await expect(page.getByTestId("run-where-reason")).toHaveText(/Sam's Mac codes it after the plan/);
    await expect(page.getByTestId("run-where-move")).toHaveCount(0);
  });

  test("once the hand-off decided, the run says its real place", async ({ page }) => {
    await open(page, notLocal(placement({ stage: "decided", why: "switched_off" })), {
      run: runDetail({ status: "running", repo: "fernway/shop", current_pass: "implement", pass_history: [{ pass: "triage" }, { pass: "plan" }, { pass: "implement" }] }),
    });
    await expect(page.getByTestId("run-where")).toHaveAttribute("data-place", "cloud");
    await expect(page.getByTestId("run-where-line")).toHaveText("Runs in CoderHelm's cloud");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/"Run my tickets on my machine" is off/);
    await shot(page, "where-decided-cloud");
  });

  test("an older server's 404 shows no line, and nothing else breaks", async ({ page }) => {
    await mockLocal(page, { run: planning, local: null });
    await page.goto("/runs/detail?id=run_412");
    await expect(page.getByTestId("run-outcome")).toBeVisible();
    await expect(page.getByTestId("run-where")).toHaveCount(0);
  });
});

test.describe("what the run waits on", () => {
  const signIn = { server_id: "sentry", server_name: "Sentry", need: "team_missing", message: "Sentry isn't connected for the team. Ask an admin to connect it; this run goes on without it.", link_path: "/settings/integrations/#mcp-servers", ask_admin: true };

  test("a sign-in suggestion never reads as waiting on you", async ({ page }) => {
    await open(page, notLocal(placement({ why: "team_cloud_repo" })), { run: { ...planning, sign_in_prompts: [signIn] } });
    await expect(page.getByTestId("run-outcome")).toHaveAttribute("data-tone", "live");
    await expect(page.getByTestId("run-who")).toHaveText("Nothing needed from you");
    await expect(page.getByTestId("run-agent-asks")).toHaveCount(0);
    await expect(page.getByTestId("run-suggestions")).toContainText("Could help this run");
    await expect(page.getByTestId("sign-in-card")).toBeVisible();
    await shot(page, "asks-suggestion-only");
  });

  test("an admin gets Connect on a team connection's suggestion", async ({ page }) => {
    await open(page, notLocal(placement({ why: "team_cloud_repo" })), { run: { ...planning, sign_in_prompts: [signIn] }, role: "admin" });
    await expect(page.getByTestId("sign-in-connect-team")).toHaveText("Connect Sentry");
    await expect(page.getByTestId("sign-in-card")).not.toContainText("Only an admin");
  });

  test("an open approval says so on the status card", async ({ page }) => {
    const approval = {
      id: "apr_1", status: "pending", agent: "coder", kind: "mcp", tool: "tfcloud__plan", server: "tfcloud", repo: "acme/infra", run_id: "run_412",
      args: { workspace: "network" }, args_hash: "h1", risk: "write", why: "Plan the change to the shared network.",
      asked_because: { by: "default", risk: "write" }, reason: "Changes ask by default.", created_at: iso(2), expires_at: iso(-30),
    };
    await open(page, notLocal(placement({ why: "team_cloud_repo" })), {}, [approval]);
    await expect(page.getByTestId("run-outcome")).toHaveAttribute("data-tone", "waiting");
    await expect(page.getByTestId("run-who")).toHaveText("Needs a person");
    await expect(page.getByTestId("run-outcome")).toContainText("An approval below needs your answer before it goes on");
    await expect(page.getByTestId("run-agent-asks")).toContainText("Waiting on you");
    await shot(page, "asks-approval-blocking");
  });

  test("a stop note says its own reason on the status card", async ({ page }) => {
    await open(page, notLocal(placement({ why: "team_cloud_repo" })), { run: { ...planning, policy_note: "Agents are paused for the team until an admin turns them back on." } });
    await expect(page.getByTestId("run-outcome")).toContainText("It stopped during the plan step: Agents are paused for the team until an admin turns them back on.");
  });
});
