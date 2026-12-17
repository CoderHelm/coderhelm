import { expect, test, type Page, type Route } from "@playwright/test";
import { openCourse, type Sent } from "./navigator-data";
import type { CourseData } from "../src/lib/navigator";
import type { GiveAllStatus } from "../src/lib/give-all";
import { hers, PREVIEW, queueOf } from "./give-all-data";
import { me as localMeOf, machine } from "./local-runs-mock";

// Give the sprint to CoderHelm from Navigator: the one button, the list in
// Navigator's order with what CoderHelm recommends pre-ticked and one line
// why for each, what is skipped and why, where each runs, untick and
// confirm, the strip while it runs (with the queue place on each ticket),
// Pause, Resume and Stop, a pause from the token limit, and Navigator's own
// suggestion that opens the same list. Invented data: team Acme, ACME
// tickets, Dana Ortiz gives hers.

const SHOTS = process.env.E2E_SHOTS_DIR;
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

interface World {
  status: GiveAllStatus;
  sent: Sent[];
}

async function open(page: Page, opts: { status?: Partial<GiveAllStatus>; width?: number; mutate?: (d: CourseData) => void; localMe?: Record<string, unknown> } = {}) {
  const w: World = {
    status: { sprint: { id: "71", name: "Sprint 14" }, queue: null, can_give: true, offer: null, ...opts.status },
    sent: [],
  };
  await page.addInitScript(() => localStorage.setItem("coderhelm:navigator-view", "everyone"));
  await openCourse(page, "scrum", { width: opts.width ?? 1440, height: 900 }, w.sent, {
    mutate: (d) => {
      hers(d);
      opts.mutate?.(d);
    },
    before: async (p) => {
      // The person's machine, when a spec gives them one (the plan choice reads it).
      const localMe = opts.localMe;
      if (localMe) await p.route((url) => url.hostname === "localhost" && url.pathname === "/api/local-runs/me", (route) => json(route, localMe));
      await p.route((url) => url.hostname === "localhost" && url.pathname.startsWith("/api/navigator/give-all"), async (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        if (req.method() !== "GET") w.sent.push({ method: req.method(), path, body: req.postData() ?? "" });
        if (path === "/api/navigator/give-all/preview") return json(route, PREVIEW);
        if (path === "/api/navigator/give-all" && req.method() === "GET") return json(route, w.status);
        if (path === "/api/navigator/give-all" && req.method() === "POST") {
          const b = JSON.parse(req.postData() || "{}");
          w.status = { ...w.status, queue: queueOf(b.keys), offer: null };
          return json(route, { queue: w.status.queue, message: `CoderHelm has ${b.keys.length} tickets. ${b.keys[0]} first; each next one starts when the one before it merges.` }, 202);
        }
        const q = w.status.queue!;
        if (path.endsWith("/pause")) {
          w.status.queue = { ...q, state: "paused", pause: { by: "person", why: "Paused by Dana Ortiz", at: 1_790_000_100 } };
          return json(route, { queue: w.status.queue, message: "Paused. What is running keeps going; nothing new starts until you resume." });
        }
        if (path.endsWith("/resume")) {
          w.status.queue = { ...q, state: "running", pause: null };
          return json(route, { queue: w.status.queue, message: "Resumed. The next ticket starts when its turn comes." });
        }
        if (path.endsWith("/stop")) {
          w.status.queue = { ...q, state: "stopped", pause: null, entries: q.entries.map((e) => (e.state === "waiting" ? { ...e, state: "not_given" } : e)) };
          return json(route, { queue: w.status.queue, message: `Stopped. ${q.next} went back to you. What is running keeps going: give it back from its ticket to stop it.` });
        }
        return json(route, { error: "Not mocked" }, 404);
      });
    },
  });
  return w;
}

const posts = (w: World, path: string) => w.sent.filter((s) => s.path === path && s.method === "POST").map((s) => (s.body ? JSON.parse(s.body) : null));

test("the list shows the order, what is recommended and why, what is skipped and where each runs; untick and confirm gives the rest", async ({ page }) => {
  const w = await open(page);
  // One button for the sprint, beside the order.
  const button = page.getByTestId("navigator-give-all");
  await expect(button).toHaveText("Give all to CoderHelm");
  await button.click();
  const panel = page.getByTestId("give-all-panel");
  const rows = panel.getByTestId("give-all-row");
  await expect(rows).toHaveCount(3);
  // Navigator's order, with the recommended ones ticked and the other not.
  await expect(rows.nth(0)).toContainText("1.ACME-246Pick a saved address at checkout");
  await expect(rows.nth(0).getByTestId("give-all-check")).toBeChecked();
  await expect(rows.nth(0).getByTestId("give-all-reason")).toHaveText("Recommended: Clear plan and small scope");
  await expect(rows.nth(0).getByTestId("give-all-where")).toHaveText("Your laptop");
  await expect(rows.nth(1).getByTestId("give-all-check")).toBeChecked();
  await expect(rows.nth(2).getByTestId("give-all-check")).not.toBeChecked();
  await expect(rows.nth(2).getByTestId("give-all-reason")).toHaveText("Not recommended: Touches checkout code and its repository has no tests CoderHelm can run");
  await expect(rows.nth(2).getByTestId("give-all-where")).toHaveText("CoderHelm cloud");
  // What isn't given, and why.
  const skipped = panel.getByTestId("give-all-skipped");
  await expect(skipped.locator("summary")).toHaveText("4 tickets aren’t given, and why");
  await skipped.locator("summary").click();
  await expect(skipped.locator("[data-key=ACME-241]")).toContainText("CoderHelm already has it");
  await expect(skipped.locator("[data-key=ACME-239]")).toContainText("Already done");
  await expect(skipped.locator("[data-key=ACME-249]")).toContainText("Nobody is assigned. Assign it to yourself in Jira to give it");
  await expect(skipped.locator("[data-key=ACME-251]")).toContainText("Needs a decision first: its run asks a question");
  await expect(panel.getByTestId("give-all-basis")).toContainText("No model was asked (0 tokens)");
  // One after the other by default.
  await expect(panel.getByTestId("give-all-pace-1")).toBeChecked();
  await expect(panel.getByTestId("give-all-how")).toContainText("one after the other: each starts when the one before it merges. ACME-246 starts first.");
  // Untick one, tick another: the button counts them.
  const confirm = panel.getByTestId("give-all-confirm");
  await expect(confirm).toHaveText("Give 2 tickets");
  await rows.nth(1).getByTestId("give-all-check").uncheck();
  await rows.nth(2).getByTestId("give-all-check").check();
  await expect(confirm).toHaveText("Give 2 tickets");
  await rows.nth(0).getByTestId("give-all-check").uncheck();
  await rows.nth(2).getByTestId("give-all-check").uncheck();
  await expect(confirm).toHaveText("Tick a ticket to give");
  await expect(confirm).toBeDisabled();
  await rows.nth(0).getByTestId("give-all-check").check();
  await rows.nth(2).getByTestId("give-all-check").check();
  await confirm.click();
  // In Navigator's order, whatever order they were ticked in.
  expect(posts(w, "/api/navigator/give-all")).toEqual([{ sprint: "71", keys: ["ACME-246", "ACME-250"], parallel: 1 }]);
  await expect(page.getByTestId("toast").filter({ hasText: "CoderHelm has 2 tickets. ACME-246 first; each next one starts when the one before it merges." })).toBeVisible();
  await expect(panel).toBeHidden();
  // The strip, and each ticket's place.
  const strip = page.getByTestId("give-all-strip");
  await expect(strip.getByTestId("give-all-words")).toHaveText("0 of 2 done, running ACME-246, next ACME-250");
  await expect(page.locator("[data-testid=navigator-card][data-key=ACME-250]").getByTestId("navigator-queue-place")).toHaveText("Next in the queue");
  await expect(page.locator("[data-testid=navigator-card][data-key=ACME-246]").getByTestId("navigator-queue-place")).toHaveText("Running from the queue");
  // One give button for the sprint: gone while its queue runs.
  await expect(page.getByTestId("navigator-give-all")).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/give-all-strip-1440.png`, fullPage: false });
});

test("two at a time is a choice, and its words say so", async ({ page }) => {
  const w = await open(page);
  await page.getByTestId("navigator-give-all").click();
  const panel = page.getByTestId("give-all-panel");
  await panel.getByTestId("give-all-pace-2").check();
  await expect(panel.getByTestId("give-all-how")).toContainText("two at a time");
  await panel.getByTestId("give-all-confirm").click();
  expect(posts(w, "/api/navigator/give-all")[0].parallel).toBe(2);
});

test("pause, resume and stop act on the queue and say what happens to what runs", async ({ page }) => {
  const w = await open(page, { status: { queue: queueOf(["ACME-246", "ACME-244", "ACME-250"]) } });
  const strip = page.getByTestId("give-all-strip");
  await expect(strip.getByTestId("give-all-words")).toHaveText("0 of 3 done, running ACME-246, next ACME-244");
  await strip.getByTestId("give-all-pause").click();
  await expect(strip).toHaveAttribute("data-state", "paused");
  await expect(strip).toContainText("Paused by Dana Ortiz. What is running keeps going.");
  await expect(page.getByTestId("toast").filter({ hasText: "Paused. What is running keeps going; nothing new starts until you resume." })).toBeVisible();
  await strip.getByTestId("give-all-resume").click();
  await expect(strip).toHaveAttribute("data-state", "running");
  await strip.getByTestId("give-all-stop").click();
  const dialog = page.getByRole("alertdialog").or(page.getByRole("dialog"));
  await expect(dialog).toContainText("Tickets whose turn hasn’t come go back to you.");
  await dialog.getByRole("button", { name: "Stop the queue" }).click();
  await expect(page.getByTestId("toast").filter({ hasText: "Stopped. ACME-244 went back to you." })).toBeVisible();
  await expect(strip).toBeHidden();
  expect(w.sent.filter((s) => s.method === "POST").map((s) => s.path)).toEqual(["/api/navigator/give-all/pause", "/api/navigator/give-all/resume", "/api/navigator/give-all/stop"]);
  expect(posts(w, "/api/navigator/give-all/stop")).toEqual([{ sprint: "71" }]);
});

test("a token limit pauses the queue and the strip says so", async ({ page }) => {
  await open(page, {
    status: { queue: queueOf(["ACME-246", "ACME-244"], "paused", { by: "limit", why: "Monthly token limit exceeded (40000000 / 40000000 tokens)", at: 1_790_000_100 }) },
  });
  const strip = page.getByTestId("give-all-strip");
  await expect(strip).toContainText("Queue paused");
  await expect(strip).toContainText("Paused: Monthly token limit exceeded (40000000 / 40000000 tokens). It goes on by itself once the limit allows.");
  await expect(strip.getByTestId("give-all-resume")).toBeVisible();
});

test("Navigator suggests giving what it recommends, and the suggestion opens the same list", async ({ page }) => {
  await open(page, { status: { offer: { recommended: 2, keys: ["ACME-246", "ACME-244"] } } });
  const row = page.locator("[data-testid=navigator-suggestion][data-kind=give_all]");
  await expect(row).toContainText("Give 2 recommended tickets to CoderHelm");
  await expect(row).toContainText("You see the list in Navigator’s order and untick any before anything is given");
  await row.getByTestId("navigator-give-all-offer").click();
  await expect(page.getByTestId("give-all-panel").getByTestId("give-all-row")).toHaveCount(3);
});

test("a person who can't give tickets sees no button, and a flagged ticket says why on its card", async ({ page }) => {
  const q = queueOf(["ACME-246", "ACME-244"]);
  q.entries[0] = { ...q.entries[0], state: "failed", why: "Its run failed" };
  q.failed = 1;
  q.running = [];
  q.words = "0 of 2 done, next ACME-244";
  await open(page, { status: { can_give: false, queue: q } });
  await expect(page.getByTestId("give-all-strip").getByTestId("give-all-flagged")).toHaveText(" 1 flagged: the queue moved on past it.");
  await expect(page.locator("[data-testid=navigator-card][data-key=ACME-246]").getByTestId("navigator-queue-place")).toHaveText("Flagged in the queue: its run failed");
  await expect(page.getByTestId("navigator-give-all")).toHaveCount(0);
});

test("shots: the list with a recommended and a not recommended row, and the strip, at 1440 and 390", async ({ page }) => {
  test.skip(!SHOTS, "Only when shots are asked for");
  for (const width of [1440, 390]) {
    await open(page, { width });
    await page.getByTestId("navigator-give-all").click();
    const panel = page.getByTestId("give-all-panel");
    await expect(panel.getByTestId("give-all-row")).toHaveCount(3);
    await page.screenshot({ path: `${SHOTS}/give-all-panel-${width}.png` });
    await panel.getByTestId("give-all-confirm").click();
    await expect(page.getByTestId("give-all-strip")).toBeVisible();
    await page.getByTestId("give-all-strip").scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/give-all-running-${width}.png` });
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("plan on: for the tickets that run on her laptop, preset from her setting, sent with the give; an offline Mac can't be picked", async ({ page }) => {
  const w = await open(page, { localMe: localMeOf() });
  await page.getByTestId("navigator-give-all").click();
  const panel = page.getByTestId("give-all-panel");
  const choice = panel.getByTestId("give-all-plan-on");
  await expect(choice).toContainText("For the tickets that run on your laptop.");
  await expect(choice.getByRole("button", { name: "My Mac" })).toHaveAttribute("aria-pressed", "true");
  await choice.getByRole("button", { name: "CoderHelm" }).click();
  await panel.getByTestId("give-all-confirm").click();
  await expect.poll(() => posts(w, "/api/navigator/give-all").map((b) => b.plan_on)).toEqual(["cloud"]);
});

test("plan on: an offline Mac reads My Mac (offline) and the give plans on CoderHelm", async ({ page }) => {
  const w = await open(page, { localMe: localMeOf({ machines: [machine({ state: "offline", running: [] })] }) });
  await page.getByTestId("navigator-give-all").click();
  const panel = page.getByTestId("give-all-panel");
  await expect(panel.getByTestId("give-all-plan-on").getByRole("button", { name: "My Mac (offline)" })).toBeDisabled();
  await panel.getByTestId("give-all-confirm").click();
  await expect.poll(() => posts(w, "/api/navigator/give-all").map((b) => b.plan_on)).toEqual(["cloud"]);
});

test("plan on: without a machine, the give carries no plan choice", async ({ page }) => {
  const w = await open(page);
  await page.getByTestId("navigator-give-all").click();
  const panel = page.getByTestId("give-all-panel");
  await expect(panel.getByTestId("give-all-plan-on")).toHaveCount(0);
  await panel.getByTestId("give-all-confirm").click();
  await expect.poll(() => posts(w, "/api/navigator/give-all").map((b) => b.plan_on ?? null)).toEqual([null]);
});
