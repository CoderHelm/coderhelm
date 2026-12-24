import { expect, test, type Page, type Route } from "@playwright/test";

// Starting a run from the Runs page, and the tasks that start by themselves.
// Every API call is answered here; nothing reaches a real backend. With
// SHOTS_DIR set, the pages are also pictured at desktop and phone widths.

const SHOTS = process.env.SHOTS_DIR ?? "";
const MAC = { stage: "after_plan", executor: "local", why: "machine_ready", mine: true, machine_os: "macos", machine_name: "Dana's MacBook", person_name: "Dana Ortiz", can_local: true, can_cloud: true };
const RUN = { run_id: "01RUN", url: "/runs/detail/?id=01RUN", ticket_id: "ASK-4", repo: "fernway/storefront", title: "Add a size guide", repo_why: "", message: "" };

interface Start {
  key: string;
  body: Record<string, unknown>;
}
interface Db {
  starts: Start[];
  answer: (body: Record<string, unknown>) => { status?: number; body: unknown };
  stopped: string | null;
  role: string;
  on: boolean;
  tasks: Record<string, unknown>[];
  wheres: string[];
  pictured?: boolean;
}

const task = (over: Record<string, unknown> = {}) => ({
  id: "t1", name: "Weekly dependency check", text: "Update the dependencies that have fixes out.", repo: "fernway/storefront", plan_first: false, cloud: false,
  trigger: { kind: "schedule", cron: "0 9 * * MON", timezone: "America/New_York" }, per_day: 3, on: true, owner_name: "Dana Ortiz", off_why: "", mine: true, can_stop: true, secret_hint: "",
  starts_today: 1, next: { at: "2030-03-11T13:00:00Z", label: "Mon 11 Mar 09:00 EDT" },
  last: { id: "e1", at: "2030-03-04T14:00:00Z", did: "started", label: "On schedule", link: "", why: "", run_id: "01RUN", ticket_id: "ASK-4" },
  ...over,
});

async function mock(page: Page, over: Partial<Db> = {}): Promise<Db> {
  const db: Db = { starts: [], answer: () => ({ body: { ...RUN, status: "queued", created: true } }), stopped: null, role: "admin", on: false, tasks: [], wheres: [], ...over };
  const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route((url) => url.hostname !== "localhost", (route) => route.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    const m = req.method();
    const body = () => JSON.parse(req.postData() || "{}") as Record<string, unknown>;
    if (p === "/api/me") return json(route, { user_id: "u_1", team_id: "t_1", github_login: "dana", email: "dana@example.com", name: "Dana Ortiz", avatar_url: "", role: db.role, auth_provider: "email", mfa_enabled: false });
    if (p === "/api/banners") return json(route, { banners: [] });
    if (p === "/api/teams") return json(route, { teams: [{ team_id: "t_1", org: "fernway", status: "active", current: true }] });
    if (p === "/api/usage") return json(route, { month: "2030-03", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/repos") return json(route, { repos: [{ name: "fernway/storefront", enabled: true }, { name: "fernway/orders-api", enabled: true }] });
    if (p === "/api/runs")
      return json(route, { runs: [{ run_id: "01OLD", team_id: "t_1", status: "merged", title: "Show stock on the product page", ticket_source: "github", ticket_id: "fernway/storefront#31", repo: "fernway/storefront", created_at: "2030-03-03T15:00:00Z", updated_at: "2030-03-03T16:00:00Z", duration_s: 1900 }], next: null });
    if (p === "/api/runs/start/options") return json(route, { repos: [{ repo: "fernway/storefront", about: "The shop" }, { repo: "fernway/orders-api", about: "Orders" }], stopped: db.stopped });
    if (p === "/api/runs/start/where") {
      const repo = url.searchParams.get("repo") ?? "";
      db.wheres.push(repo);
      return json(route, { placement: repo === "fernway/storefront" ? MAC : { ...MAC, executor: "cloud", why: "repo_not_picked", can_local: false } });
    }
    if (p === "/api/runs/start" && m === "POST") {
      db.starts.push({ key: req.headers()["idempotency-key"] ?? "", body: body() });
      const a = db.answer(body());
      return json(route, a.body, a.status);
    }
    if (p === "/api/skill-runs") return json(route, { schedules: [], can_edit: true });
    if (p === "/api/skill-runs/options") return json(route, { skills: [], servers: [], aws_accounts: [] });
    if (p === "/api/auto-tasks" && m === "GET")
      return json(route, { on: db.on, switched_by: db.on ? "Dana Ortiz" : "", can_switch: db.role === "admin", can_create: db.role !== "viewer", tasks: db.tasks });
    if (p === "/api/auto-tasks/switch") {
      db.on = body().on as boolean;
      return json(route, { on: db.on, switched_by: "Dana Ortiz" });
    }
    if (p === "/api/auto-tasks" && m === "POST") {
      const b = body();
      const hook = (b.trigger as { kind: string }).kind === "webhook";
      const t = task({ ...b, id: "t9", on: false, next: null, last: null, starts_today: 0, ...(hook ? { hook_url: "https://api.example.com/webhooks/tasks/h9", secret_hint: "whsec_…9xyz" } : {}) });
      db.tasks.push(t);
      return json(route, { task: t, ...(hook ? { secret: "whsec_example_TEST_secret" } : {}) });
    }
    const own = /^\/api\/auto-tasks\/(\w+)\/(\w+)$/.exec(p);
    if (own?.[2] === "on") {
      const t = db.tasks.find((x) => x.id === own[1])!;
      t.on = body().on;
      return json(route, { task: t });
    }
    const gone = /^\/api\/auto-tasks\/(\w+)$/.exec(p);
    if (gone && m === "DELETE") {
      db.tasks = db.tasks.filter((x) => x.id !== gone[1]);
      return json(route, { deleted: true });
    }
    if (own?.[2] === "test")
      return body().plan
        ? json(route, { run: { run_id: "01RUN" } })
        : json(route, { checks: [{ ok: false, what: "Automatic tasks are off for the team. An admin turns them on." }, { ok: true, what: "Dana Ortiz may start runs in fernway/storefront." }] });
    if (own?.[2] === "history")
      return json(route, {
        history: [
          { id: "e2", at: "2030-03-04T15:00:00Z", did: "refused", label: "Label needs-docs on fernway/storefront#12", link: "https://github.com/fernway/storefront/issues/12", why: "The team's token limit is used up.", run_id: "", ticket_id: "" },
          { id: "e1", at: "2030-03-04T14:00:00Z", did: "started", label: "On schedule", link: "", why: "", run_id: "01RUN", ticket_id: "ASK-4" },
        ],
      });
    if (p === "/api/runs/01RUN") return json(route, { run_id: "01RUN", team_id: "t_1", status: "queued", title: "Add a size guide", ticket_source: "task", ticket_id: "ASK-4", repo: "fernway/storefront", created_at: "2030-03-04T14:00:00Z", updated_at: "2030-03-04T14:00:00Z" });
    return json(route, { error: `not mocked: ${m} ${p}` }, 404);
  });
  return db;
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

const box = (page: Page) => page.getByRole("form", { name: "Start a task" });
/** The box is one line until it is used. */
const openBox = async (page: Page) => {
  await box(page).getByRole("textbox").focus();
  await expect(box(page).getByRole("button", { name: "Start", exact: true })).toBeVisible();
};
const pickRepo = async (page: Page, name: string) => {
  await box(page).getByTestId("start-repo").click();
  await page.getByRole("option", { name }).first().click();
};

test("a task starts in the repository picked, says where it will run first, and opens its run", async ({ page }) => {
  const db = await mock(page);
  await page.goto("/");
  // Someone who only reads the list sees one line, and GitHub isn't asked.
  await expect(box(page).getByRole("textbox")).toBeVisible();
  await expect(box(page).getByRole("button")).toHaveCount(0);
  expect((await box(page).boundingBox())!.height).toBeLessThan(56);
  await shot(page, "start-box-closed");
  await openBox(page);
  await page.keyboard.press("Escape");
  await expect(box(page).getByRole("button")).toHaveCount(0);
  await openBox(page);
  const where = box(page).getByTestId("start-where");
  // Nothing is decided before a repository is: no place is named.
  await expect(where).toContainText("CoderHelm picks the repository first");
  await expect(where).not.toContainText(/cloud/i);
  await expect(box(page).getByRole("button", { name: "Start", exact: true })).toBeDisabled();
  await shot(page, "start-box-empty");

  await box(page).getByRole("textbox").fill("Add a size guide to the product page");
  await pickRepo(page, "storefront");
  await expect(where).toContainText("Codes on your Mac");
  await expect(where).toHaveAttribute("data-place", "local");
  await box(page).getByLabel("Show me the plan first").check();
  await shot(page, "start-box-ready");
  await box(page).getByRole("button", { name: "Start", exact: true }).click();
  await expect(page).toHaveURL(/\/runs\/detail\/?\?id=01RUN/);
  expect(db.starts).toHaveLength(1);
  expect(db.starts[0].body).toEqual({ task: "Add a size guide to the product page", repo: "fernway/storefront", plan_first: true });
  expect(db.starts[0].key).not.toBe("");
});

test("the cloud can be chosen for one run, and a machine that isn't used says why", async ({ page }) => {
  const db = await mock(page);
  await page.goto("/");
  await box(page).getByRole("textbox").fill("Add a size guide");
  await pickRepo(page, "storefront");
  await box(page).getByRole("button", { name: "Run it in the cloud instead" }).click();
  await expect(box(page).getByTestId("start-where")).toContainText("Runs in CoderHelm's cloud");
  await box(page).getByRole("button", { name: "Start", exact: true }).click();
  await expect.poll(() => db.starts[0]?.body.where).toBe("cloud");

  await page.goto("/");
  await openBox(page);
  await pickRepo(page, "orders-api");
  await expect(box(page).getByTestId("start-where")).toContainText("This repo isn't picked on your");
});

test("when CoderHelm can't tell the repository, nothing starts until one is picked", async ({ page }) => {
  const db = await mock(page, {
    answer: (b) =>
      b.repo
        ? { body: { ...RUN, status: "queued", created: true } }
        : { status: 409, body: { error: "Pick the repository.", code: "choose_repo", why: "The task could belong to the shop or to its orders.", likely: "fernway/orders-api", candidates: [{ repo: "fernway/storefront", about: "The shop" }, { repo: "fernway/orders-api", about: "Orders" }] } },
  });
  await page.goto("/");
  await box(page).getByRole("textbox").fill("Show the delivery date");
  await box(page).getByRole("button", { name: "Start", exact: true }).click();
  const choose = box(page).getByTestId("start-choose");
  await expect(choose).toContainText("The task could belong to the shop or to its orders.");
  await expect(choose.getByRole("button")).toHaveText(["fernway/orders-api", "fernway/storefront"]);
  await shot(page, "start-box-choose");
  await choose.getByRole("button", { name: "fernway/orders-api" }).click();
  await expect(page).toHaveURL(/id=01RUN/);
  expect(db.starts.map((s) => s.body.repo)).toEqual([undefined, "fernway/orders-api"]);
});

test("a pasted ticket starts that ticket, and one with an open pull request shows its run", async ({ page }) => {
  const db = await mock(page, {
    answer: (b) => ({ body: b.again ? { ...RUN, status: "queued", created: true } : { ...RUN, run_id: "01OLD", status: "pr_open", created: false, message: "fernway/storefront#42 already has an open pull request." } }),
  });
  await page.goto("/");
  await box(page).getByRole("textbox").fill("https://github.com/fernway/storefront/issues/42");
  await expect(box(page).getByTestId("start-where")).toContainText("Starts fernway/storefront#42");
  await expect(box(page).getByTestId("start-repo")).toHaveCount(0);
  await box(page).getByRole("button", { name: "Start", exact: true }).click();
  const has = box(page).getByTestId("start-has");
  await expect(has).toContainText("already has an open pull request");
  await expect(has.getByRole("link", { name: "Open the run" })).toHaveAttribute("href", /id=01OLD/);
  await shot(page, "start-box-has-run");
  await has.getByRole("button", { name: "Start again anyway" }).click();
  await expect(page).toHaveURL(/id=01RUN/);
  expect(db.starts.map((s) => s.body)).toEqual([{ ticket: "fernway/storefront#42" }, { ticket: "fernway/storefront#42", again: true }]);
});

test("a retry after a lost answer keeps its key; a changed task gets a new one", async ({ page }) => {
  const db = await mock(page, { answer: () => ({ status: 503, body: { error: "Try again in a moment." } }) });
  await page.goto("/");
  await box(page).getByRole("textbox").fill("Add a size guide");
  const start = box(page).getByRole("button", { name: "Start", exact: true });
  await start.click();
  await expect(box(page).getByRole("alert")).toHaveText("Try again in a moment.");
  await start.click();
  await expect.poll(() => db.starts.length).toBe(2);
  await box(page).getByRole("textbox").fill("Add a size guide and a fit note");
  await start.click();
  await expect.poll(() => db.starts.length).toBe(3);
  expect(db.starts[1].key).toBe(db.starts[0].key);
  expect(db.starts[2].key).not.toBe(db.starts[0].key);
});

test("a used up limit is said before anything is typed", async ({ page }) => {
  await mock(page, { stopped: "The team's token limit is used up until April 1." });
  await page.goto("/");
  await openBox(page);
  await expect(box(page).getByTestId("start-stopped")).toHaveText("The team's token limit is used up until April 1.");
  await box(page).getByRole("textbox").fill("Add a size guide");
  await expect(box(page).getByRole("button", { name: "Start", exact: true })).toBeDisabled();

});

test("a viewer reads the runs without the box", async ({ page }) => {
  await mock(page, { role: "viewer" });
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Runs" })).toBeVisible();
  await expect(box(page)).toHaveCount(0);
});

test("an automatic task is set up, tested without starting anything, and turned on", async ({ page }) => {
  const db = await mock(page);
  await page.goto("/automatic-tasks/");
  await expect(page.getByTestId("auto-switch")).toContainText("Off for the whole team");
  await expect(page.getByRole("switch", { name: "Let tasks start runs by themselves" })).toBeEnabled();
  await shot(page, "auto-tasks-empty");
  await page.getByRole("button", { name: "New task" }).click();
  const form = page.getByTestId("auto-task-form");
  await form.getByLabel("Name").fill("Docs for new labels");
  await form.getByLabel("What should CoderHelm do?").fill("Write the docs the issue asks for.");
  await form.getByTestId("auto-task-repo").click();
  await page.getByRole("option", { name: "storefront" }).first().click();
  await shot(page, "auto-task-form");
  await form.getByRole("combobox", { name: "Starts" }).click();
  await page.getByRole("option", { name: "When something happens" }).click();
  await form.getByLabel("Label", { exact: true }).fill("needs-docs");
  await form.getByRole("button", { name: "Save" }).click();
  const card = page.getByTestId("auto-task");
  await expect(card).toContainText("When an issue in fernway/storefront gets the label needs-docs");
  const byItself = card.getByRole("switch", { name: "Run Docs for new labels by itself" });
  await expect(byItself).not.toBeChecked();
  await expect(card.getByRole("button")).toHaveText(["Edit", "", "Show history"]);
  expect(db.tasks[0]).toMatchObject({ repo: "fernway/storefront", trigger: { kind: "event", event: "issue_labeled", repo: "", filter: "needs-docs" }, per_day: 3 });

  await card.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Test" }).click();
  await expect(card.getByTestId("auto-checks")).toContainText("Nothing was started.");
  await expect(card.getByTestId("auto-checks")).toContainText("Automatic tasks are off for the team.");
  await byItself.click();
  await expect(card).toContainText("Waiting for the team's switch");
  await page.getByRole("switch", { name: "Let tasks start runs by themselves" }).click();
  await expect(card.getByText("Waiting for the team's switch")).toHaveCount(0);
  await expect(byItself).toBeChecked();
  await card.getByRole("button", { name: "Try it: write a plan only" }).click();
  await expect(page).toHaveURL(/id=01RUN/);
});

test("a task is deleted from its menu, after a question", async ({ page }) => {
  const db = await mock(page, { on: true, tasks: [task()] });
  await page.goto("/automatic-tasks/");
  const card = page.getByTestId("auto-task");
  const ask = async () => {
    await card.getByRole("button", { name: "More actions" }).click();
    if (!db.pictured) await shot(page, "auto-task-menu");
    db.pictured = true;
    await page.getByRole("menuitem", { name: "Delete" }).click();
  };
  await ask();
  await expect(page.getByRole("alertdialog")).toContainText("Delete Weekly dependency check?");
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await expect(card).toHaveCount(1);
  await ask();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByTestId("auto-empty")).toBeVisible();
});

test("a phone keeps the filters behind one button, and the statuses on one line", async ({ page }) => {
  await mock(page);
  // A phone opens on For you, so the page is opened first.
  await page.goto("/");
  await expect(box(page)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  const filters = page.getByTestId("list-toolbar").getByRole("button", { name: /^Filters/ });
  await expect(page.getByTestId("where-filter")).toBeHidden();
  const statuses = page.getByRole("group", { name: "Show runs" });
  expect((await statuses.boundingBox())!.height).toBeLessThan(60);
  await filters.click();
  await page.getByTestId("where-filter").click();
  await page.getByRole("option", { name: "In the cloud" }).click();
  await expect(filters).toHaveAccessibleName("Filters, 1 on");
  await expect(page.getByTestId("started-by-filter")).toBeVisible();
  await expect(page.getByTestId("repo-filter")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/runs-filters-open-390.png` });
  // A link straight to a status far along the line shows it.
  await page.goto("/?status=closed&where=cloud");
  await expect(statuses.getByRole("button", { name: "Closed" })).toBeInViewport({ ratio: 1 });
  // Also when the statuses before it grow later, as when their counts arrive.
  await statuses.evaluate((line) => {
    for (const b of line.querySelectorAll<HTMLElement>("button:not([aria-pressed='true'])")) b.style.paddingRight = "40px";
  });
  await expect(statuses.getByRole("button", { name: "Closed" })).toBeInViewport({ ratio: 1 });
  await expect(filters).toHaveAccessibleName("Filters, 1 on");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(filters).toBeHidden();
  await expect(page.getByTestId("where-filter")).toBeVisible();
});

test("a signed call's secret shows once", async ({ page }) => {
  await mock(page, { on: true });
  await page.goto("/automatic-tasks/");
  await page.getByRole("button", { name: "New task" }).click();
  const form = page.getByTestId("auto-task-form");
  await form.getByLabel("Name").fill("Release notes");
  await form.getByLabel("What should CoderHelm do?").fill("Write the release notes for the release in the call.");
  await form.getByTestId("auto-task-repo").click();
  await page.getByRole("option", { name: "storefront" }).first().click();
  await form.getByRole("combobox", { name: "Starts" }).click();
  await page.getByRole("option", { name: "When your own system calls it" }).click();
  await form.getByRole("button", { name: "Save" }).click();
  const made = page.getByTestId("auto-secret");
  await expect(made).toContainText("whsec_example_TEST_secret");
  await expect(made).toContainText("https://api.example.com/webhooks/tasks/h9");
  await shot(page, "auto-task-secret");
  await made.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("auto-hook")).toContainText("whsec_…9xyz");
  await expect(page.getByText("whsec_example_TEST")).toHaveCount(0);
});

test("everyone sees what each task did; only its owner changes it", async ({ page }) => {
  await mock(page, {
    on: true,
    role: "member",
    tasks: [
      task(),
      task({ id: "t2", name: "Docs for new labels", trigger: { kind: "event", event: "issue_labeled", repo: "", filter: "needs-docs" }, mine: false, can_stop: false, owner_name: "Lee Park", on: false, off_why: "It failed three times in a row, so CoderHelm turned it off.", next: null }),
    ],
  });
  await page.goto("/automatic-tasks/?task=t1");
  const [mine, theirs] = [page.locator("#task-t1"), page.locator("#task-t2")];
  await expect(mine.getByTestId("auto-history")).toContainText("The team's token limit is used up.");
  await expect(mine.getByRole("link", { name: "Open the run" })).toHaveAttribute("href", /id=01RUN/);
  await expect(mine).toContainText("Every Monday at 9:00 AM (America/New York)");
  await expect(theirs).toContainText("CoderHelm turned this off");
  await expect(theirs.getByRole("button")).toHaveText(["Show history"]);
  await expect(theirs.getByRole("switch")).toHaveCount(0);
  await expect(page.getByTestId("auto-switch").getByRole("switch")).toHaveCount(0);
  await expect(page.getByTestId("auto-switch")).toContainText("Only an admin can change this");
  await shot(page, "auto-tasks-member");
});

test("automatic tasks sit under Runs, and the old address still opens them", async ({ page }) => {
  await mock(page, { on: true, tasks: [task(), task({ id: "t2", name: "Docs for new labels", trigger: { kind: "event", event: "issue_labeled", repo: "", filter: "needs-docs" }, mine: false, owner_name: "Lee Park", next: null })] });
  await page.goto("/skills/schedules/?task=t1");
  await expect(page).toHaveURL(/\/automatic-tasks\/?\?task=t1/);
  await expect(page.locator("#task-t1")).toBeVisible();
  await expect(page.getByRole("link", { name: "Runs", exact: true }).and(page.locator("[aria-current]")).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Knowledge", exact: true }).and(page.locator("[aria-current]"))).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: /breadcrumb/i })).toContainText("Runs");
  await expect(page.getByTestId("auto-switch").getByRole("switch")).toBeChecked();
  await shot(page, "auto-tasks-list");
});
