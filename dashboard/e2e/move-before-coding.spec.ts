import { expect, test, type Page, type Route } from "@playwright/test";
import { mockLocal, runDetail, runLocal } from "./local-runs-mock";
import { mockRunOn } from "./run-on-mock";

// A run CoderHelm's cloud is about to code, moved to a machine before its
// coding starts: "Run it on my Mac instead" for the assignee, "Move to a
// machine" with "Run on"'s machines, and the move said while it is on its
// way. The server's placement says when each is open. Invented data. With
// MOVE_SHOTS_DIR set, each step is pictured at 1440 and 390.

const DIR = process.env.MOVE_SHOTS_DIR;

function placement(over: Record<string, unknown> = {}) {
  return {
    stage: "decided",
    executor: "cloud",
    why: "machine_offline",
    mine: true,
    person_name: "Dana Ortiz",
    machine_os: "macos",
    machine_name: "Dana's MacBook",
    can_local: true,
    can_cloud: false,
    can_move: true,
    kind: "assigned",
    ...over,
  };
}

/** The routed cloud run as `GET /api/runs/{id}/local` answers it. */
function cloudRun(p: Record<string, unknown>) {
  return runLocal({ executor: "cloud", route_reason: "no_runner", state: null, progress: [], placement: p });
}

async function open(page: Page, p: Record<string, unknown>) {
  await mockRunOn(page);
  const db = await mockLocal(page, { run: runDetail({ status: "running", current_pass: "implement", pass_history: [{ pass: "triage" }, { pass: "plan" }, { pass: "implement" }] }), local: cloudRun(p) });
  await page.route(
    (url) => url.pathname === "/api/agents/approvals",
    (route: Route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ approvals: [], can: { approve: true, always: false } }) }),
  );
  await page.goto("/runs/detail?id=run_412&tab=overview");
  await expect(page.getByTestId("run-where")).toBeVisible();
  return db;
}

async function shot(page: Page, name: string) {
  if (!DIR) return;
  for (const [size, vp] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(vp);
    await page.getByTestId("run-where").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${DIR}/${name}-${size}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(200);
}

const posted = (db: { calls: { method: string; path: string; body: unknown }[] }) =>
  db.calls.filter((c) => c.method === "POST" && c.path.endsWith("/local/where")).map((c) => c.body);

/**
 * The run as the server answers once the move is asked: set when the POST
 * arrives, never before. The run page polls its placement every few
 * seconds, so a state set ahead of the click could reach the page first and
 * take away the button the test is about to press.
 */
async function answerMoveWith(page: Page, db: { local?: unknown }, next: unknown) {
  await page.route(
    (url) => /^\/api\/runs\/[^/]+\/local\/where$/.test(url.pathname),
    async (route: Route) => {
      if (route.request().method() === "POST") db.local = next;
      await route.fallback();
    },
  );
}

test.describe("moving a cloud run before its coding starts", () => {
  test("the assignee picks one of the machines, and the move is said until it lands", async ({ page }) => {
    const db = await open(page, placement());
    await expect(page.getByTestId("run-where-line")).toHaveText("Runs in CoderHelm's cloud");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/Your Mac is offline/);
    await expect(page.getByTestId("run-where-move")).toHaveText("Run it on my Mac instead");
    await expect(page.getByTestId("run-where-pick")).toHaveText(/Move to a machine/);
    await shot(page, "move-cloud-before-coding");

    await page.getByTestId("run-where-pick").click();
    const options = page.getByTestId("run-where-pick-options");
    await expect(options).toBeVisible();
    // Run on's machines, mine first; never the cloud the run is in.
    await expect(options.getByRole("menuitem")).toHaveCount(4);
    await expect(options.getByRole("menuitem").first()).toContainText("MacBook Pro");
    await expect(page.getByTestId("run-where-pick-cloud")).toHaveCount(0);
    const robin = options.getByTestId("run-where-pick-machine:robin-air");
    await expect(robin).toBeDisabled();
    await expect(robin).toContainText("hasn't allowed");
    await expect(options.getByTestId("run-where-pick-machine:sam-studio")).toContainText("Busy");
    await shot(page, "move-machine-menu");

    await answerMoveWith(page, db, cloudRun(placement({ can_local: false, can_move: false, moving: { label: "Sam's Mac Studio", by_name: "Dana Ortiz" } })));
    await options.getByTestId("run-where-pick-machine:sam-studio").click();
    await expect(options).toBeHidden();
    await expect.poll(() => posted(db)).toEqual([{ where: "machine", machine: "sam-studio" }]);
    await expect(page.getByTestId("run-where-line")).toHaveText("Moving to Sam's Mac Studio before coding starts");
    await expect(page.getByTestId("run-where-reason")).toHaveText(/Asked by Dana Ortiz; the cloud stops before writing any code/);
    await expect(page.getByTestId("run-where")).toHaveAttribute("data-place", "local");
    await expect(page.getByTestId("run-where-move")).toHaveCount(0);
    await expect(page.getByTestId("run-where-pick")).toHaveCount(0);
    await shot(page, "move-on-its-way");
  });

  test("Run it on my Mac instead sends the assignee's own move", async ({ page }) => {
    const db = await open(page, placement());
    await answerMoveWith(page, db, cloudRun(placement({ can_local: false, can_move: false, moving: { label: "Dana's machine", by_name: "Dana Ortiz" } })));
    await page.getByTestId("run-where-move").click();
    await expect.poll(() => posted(db)).toEqual([{ where: "local" }]);
    await expect(page.getByTestId("run-where-line")).toHaveText("Moving to Dana's machine before coding starts");
  });

  test("once the cloud started coding, nothing is offered", async ({ page }) => {
    await open(page, placement({ can_local: false, can_move: false }));
    await expect(page.getByTestId("run-where-line")).toHaveText("Runs in CoderHelm's cloud");
    await expect(page.getByTestId("run-where-move")).toHaveCount(0);
    await expect(page.getByTestId("run-where-pick")).toHaveCount(0);
  });
});
