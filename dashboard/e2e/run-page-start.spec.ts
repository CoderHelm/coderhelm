import { expect, test, type Page, type Route } from "@playwright/test";
import { mockLocal, runDetail } from "./local-runs-mock";
import { runTimeline, stillToCome } from "../src/lib/run-timeline";
import { signInMessage } from "../src/lib/sign-in-words";

// The run page while a run starts: the "Working on it" card agrees with the
// line at the top (reading the ticket is the step now, never still to come),
// a suggestion to connect a team connection reads right for an admin and for
// anyone else, and the person who started the run is named. Invented data.
// With RUN_START_SHOTS_DIR set, each case is pictured at 1440 and 390.

const DIR = process.env.RUN_START_SHOTS_DIR;
const SIZES = { desktop: { width: 1440, height: 900 }, phone: { width: 390, height: 844 } } as const;

async function shot(page: Page, name: string) {
  if (!DIR) return;
  for (const [size, viewport] of Object.entries(SIZES)) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(300);
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: viewport.width, height: Math.max(viewport.height, h) });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${DIR}/${name}-${size}.png` });
  }
  await page.setViewportSize(SIZES.desktop);
}

const reading = { stage: "reading", executor: "cloud", why: "other", mine: true, can_local: false, can_cloud: false };
const notLocal = { run_id: "run_412", local: false, placement: reading };

async function open(page: Page, run: Record<string, unknown>, role = "admin") {
  await mockLocal(page, { run: runDetail(run), local: notLocal, role });
  await page.route(
    (url) => url.pathname === "/api/agents/approvals",
    (route: Route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ approvals: [], can: { approve: false, always: false } }) }),
  );
  await page.goto("/runs/detail?id=run_412&tab=overview");
  await expect(page.getByTestId("run-timeline")).toBeVisible();
}

test.describe("the first step", () => {
  test("a run that started reads its ticket now, and it isn't still to come", () => {
    const now = new Date().toISOString();
    for (const status of ["running", "pending"]) {
      const steps = runTimeline({ status, current_pass: "", pass_history: [], created_at: now, hasPr: false });
      expect(steps.map((s) => [s.title, s.state])).toEqual([["Reading the ticket", "running"]]);
      const ahead = stillToCome({ status, current_pass: "", pass_history: [], hasPr: false });
      expect(ahead).not.toContain("reading the ticket");
      expect(ahead[0]).toBe("the plan");
    }
    // Queued: nothing started, so the ticket is still to come.
    expect(stillToCome({ status: "queued", current_pass: "", pass_history: [], hasPr: false })[0]).toBe("reading the ticket");
    expect(runTimeline({ status: "queued", pass_history: [], hasPr: false })).toEqual([]);
    // A recorded step is the step, as before.
    const planned = runTimeline({ status: "running", current_pass: "plan", pass_history: [{ pass: "triage", started_at: now }, { pass: "plan", started_at: now }], hasPr: false });
    expect(planned.map((s) => s.title)).toEqual(["Read the ticket", "Planning the change"]);
  });

  test("the card agrees with the top line while the ticket is read", async ({ page }) => {
    await open(page, { status: "running", current_pass: "", pass_history: [], repo: "/", ticket_source: "jira" });
    await expect(page.getByTestId("run-where-line")).toHaveText("Reading the ticket");
    const card = page.getByTestId("run-timeline");
    await expect(card).toContainText("Reading the ticket");
    await expect(card).not.toContainText("Starting. The first step shows here in a moment.");
    await expect(page.getByTestId("run-upcoming")).toHaveText("Still to come: the plan, the change, tests, a security check, the pull request, its checks");
    await shot(page, "first-step");
  });
});

test.describe("a connection that could help the run", () => {
  const old = { server_id: "sentry", server_name: "Sentry", need: "team_missing", message: "Sentry isn't connected for the team. Ask an admin to connect it; this run goes on without it.", link_path: "/settings/integrations/#mcp-servers", ask_admin: true };
  const now = { ...old, message: "Sentry isn't connected for the team; this run goes on without it." };

  test("the words fit the viewer, for the server's old and new words", () => {
    for (const p of [old, now] as const) {
      expect(signInMessage(p as never, true)).toBe("Sentry isn't connected for the team; this run goes on without it.");
      expect(signInMessage(p as never, false)).toBe("Sentry isn't connected for the team; this run goes on without it. Ask an admin to connect it.");
    }
    const chat = { ...old, message: "Sentry isn't connected for the team yet. Ask an admin to connect it, then try again." };
    expect(signInMessage(chat as never, true)).toBe("Sentry isn't connected for the team yet.");
    const personal = { ...old, need: "personal", ask_admin: false, message: "Sign in to Sentry to use it in this run." };
    expect(signInMessage(personal as never, false)).toBe(personal.message);
  });

  test("an admin gets Connect and is never told to ask an admin", async ({ page }) => {
    await open(page, { status: "running", current_pass: "plan", pass_history: [{ pass: "triage" }, { pass: "plan" }], sign_in_prompts: [old] }, "admin");
    const card = page.getByTestId("sign-in-card");
    await expect(page.getByTestId("sign-in-connect-team")).toHaveText("Connect Sentry");
    await expect(card).not.toContainText(/ask an admin/i);
    await shot(page, "suggestion-admin");
  });

  test("anyone else is told to ask an admin, with no button", async ({ page }) => {
    await open(page, { status: "running", current_pass: "plan", pass_history: [{ pass: "triage" }, { pass: "plan" }], sign_in_prompts: [now] }, "member");
    const card = page.getByTestId("sign-in-card");
    await expect(page.getByTestId("sign-in-message")).toHaveText("Sentry isn't connected for the team; this run goes on without it. Ask an admin to connect it.");
    await expect(card.getByRole("button")).toHaveCount(0);
    await expect(card.getByRole("link")).toHaveCount(0);
    await shot(page, "suggestion-member");
  });
});

test("the person who started the run is named", async ({ page }) => {
  await open(page, { status: "running", current_pass: "plan", pass_history: [{ pass: "triage" }, { pass: "plan" }], trigger: { kind: "jira", label: "Jira", ref: "ACME-412", ref_url: null, by: "Dana Ortiz" } });
  await expect(page.getByTestId("run-trigger").first()).toContainText("by Dana Ortiz");
});
