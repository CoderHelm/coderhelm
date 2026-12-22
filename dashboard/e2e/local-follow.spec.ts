import { expect, test, type Page } from "@playwright/test";
import { follow, iso, mockLocal, openRunState, policy, RUN_STATES, runDetail, runLocal, me } from "./local-runs-mock";
import { bothThemes } from "./theme-shots";

bothThemes();

// Sticky follow-through: a follow-up waits for the machine its run started
// on (asleep: a countdown, "Run in cloud now" and "Wait for my MacBook";
// busy with another ticket: "Next on Dana's MacBook, after ACME-415"), the
// "Where follow-ups run" card, the person's "Follow-ups on my runs" and the
// admin's Follow-through caps. Invented data: team acme, Dana Ortiz,
// ACME-412 in acme/web, #1287.

const SHOTS = process.env.FOLLOW_SHOTS_DIR;

const followCalls = (db: { calls: { method: string; path: string; body: unknown }[] }) =>
  db.calls.filter((c) => c.method === "POST" && c.path === "/api/runs/run_412/local/follow-up").map((c) => (c.body as { action?: string }).action);

test("asleep: review findings wait for the MacBook, with a countdown and the person's two choices", async ({ page }) => {
  const db = await openRunState(page, "r06-asleep-followup");
  await expect(page.getByTestId("local-headline")).toHaveText("Review findings are waiting for Dana's MacBook");
  await expect(page.getByTestId("local-outcome")).toContainText(/Cloud in \d+ min/);
  await expect(page.getByTestId("local-why")).toContainText("2 review findings came in at");
  await expect(page.getByTestId("local-why")).toContainText("The MacBook is asleep. If it doesn't wake by");
  await expect(page.getByTestId("local-countdown")).toBeVisible();
  await expect(page.getByTestId("local-why-here")).toContainText("This run started on Dana's MacBook.");
  await expect(page.getByTestId("local-why-here")).toContainText("wait 10 minutes, then the cloud");
  await expect(page.getByTestId("local-timeline")).toContainText("Offered to Dana's MacBook. It is asleep");
  const card = page.getByTestId("local-side-follow");
  await expect(card).toContainText("Where follow-ups run");
  await expect(card).toContainText("Asleep");
  await expect(card).toContainText("This run started there. CI failures, review findings and @coderhelm asks follow it.");
  await expect(card).toContainText("Wait 10 minutes, then the cloud");
  await expect(card).toContainText("Merge conflicts, reruns of flaky checks, reverts");
  await expect(card).toContainText("2 of 3 on this pull request");
  await expect(card).toContainText("4 of 10 for Dana");
  await expect(page.getByTestId("local-side-where")).toHaveCount(0);

  await page.getByTestId("local-actions").getByRole("button", { name: "Wait for my MacBook" }).click();
  await expect.poll(() => followCalls(db)).toEqual(["wait_for_machine"]);
  db.local = RUN_STATES["r06-asleep-followup"].local;
  await page.reload();
  await page.getByTestId("local-actions").getByRole("button", { name: "Run in cloud now" }).click();
  await expect.poll(() => followCalls(db)).toEqual(["wait_for_machine", "cloud_now"]);
});

test("busy: next on the MacBook after another ticket, never stopping it", async ({ page }) => {
  const db = await openRunState(page, "r08-busy");
  await expect(page.getByTestId("local-headline")).toHaveText("Next on Dana's MacBook, after ACME-415");
  await expect(page.getByTestId("local-outcome")).toContainText("1 ahead");
  await expect(page.getByTestId("local-why")).toContainText("@coderhelm ask from Sam Lee came in at");
  await expect(page.getByTestId("local-why")).toContainText("The MacBook is busy with ACME-415.");
  await expect(page.getByTestId("local-why-here")).toContainText("It has one slot, and ACME-415 holds it.");
  await expect(page.getByTestId("local-timeline")).toContainText("Queued behind ACME-415 on the MacBook");
  const card = page.getByTestId("local-side-follow");
  await expect(card).toContainText("Busy");
  await expect(card).toContainText("@coderhelm ask from Sam Lee");
  await expect(card).toContainText("Goes to the cloud if it waits more than 30 min");

  await page.getByTestId("local-actions").getByRole("button", { name: "Run in cloud now" }).click();
  await expect.poll(() => followCalls(db)).toEqual(["cloud_now"]);
  await card.getByRole("button", { name: "Send follow-ups to the cloud" }).click();
  await expect.poll(() => followCalls(db)).toEqual(["cloud_now", "follow_ups_to_cloud"]);
  await expect(card).toContainText("You sent this run's follow-ups there.");
  await card.getByRole("button", { name: "Follow-ups go to my MacBook again" }).click();
  await expect.poll(() => followCalls(db)).toEqual(["cloud_now", "follow_ups_to_cloud", "follow_ups_to_machine"]);
});

test("someone else's run: the state shows, the buttons don't", async ({ page }) => {
  const s = RUN_STATES["r06-asleep-followup"];
  const local = { ...s.local, can_choose_local: false, machine_name: "", follow: follow({ machine: "Dana's machine", machine_state: "asleep", can_act: false, pending: (s.local.follow as { pending: unknown }).pending }) };
  await mockLocal(page, { local, run: runDetail(s.run ?? {}), me: me(s.me ?? {}) });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("local-headline")).toHaveText("Review findings are waiting for Dana's machine");
  await expect(page.getByTestId("local-actions")).toHaveCount(0);
  await expect(page.getByTestId("local-side-follow").getByRole("button")).toHaveCount(0);
});

test("a run that started in the cloud keeps its follow-ups there, and offers one round on the machine", async ({ page }) => {
  const local = runLocal({
    executor: "cloud", route_reason: "origin_machine", state: undefined, machine_name: "", progress: [],
    rounds: [{ round: 2, kind: "ci_fix", executor: "cloud", route_reason: "origin_machine", state: "done", started_at: iso(30) }],
    follow: follow({ goes_to: "cloud", origin_executor: "cloud", machine: "", machine_state: "", pr_rounds_today: 1 }),
  });
  const db = await mockLocal(page, { local, run: runDetail({ status: "awaiting_ci", pr_number: 1287, pr_url: "https://github.com/acme/web/pull/1287" }) });
  await page.goto("/runs/detail?id=run_412");
  const card = page.getByTestId("local-side-follow");
  await expect(card).toContainText("This run started there, so its follow-ups stay there.");
  await card.getByRole("button", { name: /Run the next round on my/ }).click();
  await expect.poll(() => followCalls(db)).toEqual(["next_on_my_machine"]);
});

test("your machine: Follow-through, where follow-ups on my runs go and when that machine is off", async ({ page }) => {
  const db = await mockLocal(page);
  await page.goto("/machine/settings?id=dev_mac");
  const row = page.getByTestId("setting-follow-ups");
  await expect(page.getByRole("heading", { name: "Follow-through" })).toBeVisible();
  await expect(row).toContainText("go to the machine the run started on");
  await expect(row.getByRole("combobox")).toContainText("Where the run started");
  await row.getByRole("combobox").click();
  await page.getByRole("option", { name: "Always the cloud" }).click();
  await expect
    .poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").map((c) => (c.body as { follow_ups?: string }).follow_ups))
    .toEqual(["cloud"]);
  const off = page.getByTestId("setting-when-off");
  await expect(off).toContainText("Merge conflicts and reruns always stay on CoderHelm.");
  await expect(off.getByRole("combobox")).toContainText("Wait 10 min, then cloud");
  await off.getByRole("combobox").click();
  await page.getByRole("option", { name: "Cloud at once" }).click();
  await expect
    .poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").map((c) => (c.body as { machine_offline?: Record<string, string> }).machine_offline?.dev_mac))
    .toEqual([undefined, "cloud_now"]);
});

test("admin: Follow-through caps, the rule and the busy wait save with the policy", async ({ page }) => {
  const db = await mockLocal(page, { policy: policy({ follow_through: "origin_machine", busy_wait_minutes: 30 }) });
  await page.goto("/settings/local-runs");
  await expect(page.getByRole("heading", { name: "Follow-through" })).toBeVisible();
  await expect(page.getByText("Follow-ups go to the machine the run started on")).toBeVisible();
  const rounds = page.getByTestId("caps-rounds");
  await expect(rounds).toContainText("3 per pull request");
  await expect(rounds).toContainText("10 per person");
  const wait = page.getByTestId("caps-busy-wait");
  await expect(wait).toContainText("30 minutes");
  await wait.getByRole("combobox").click();
  await page.getByRole("option", { name: "1 hour", exact: true }).click();
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/policy").map((c) => (c.body as { busy_wait_minutes?: number }).busy_wait_minutes)).toEqual([60]);
});

test("admin: Check again in the cloud is off until someone turns it on", async ({ page }) => {
  const db = await mockLocal(page, { policy: policy({}) });
  await page.goto("/settings/local-runs");
  const again = page.getByRole("switch", { name: "Check again in the cloud" });
  await expect(again).toHaveAttribute("aria-checked", "false");
  await again.click();
  await page.getByRole("button", { name: /^Save/ }).click();
  await expect.poll(() => db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/policy").map((c) => (c.body as { cloud_recheck?: boolean }).cloud_recheck)).toEqual([true]);
});

// Pictures at 1440 wide for the design check (FOLLOW_SHOTS_DIR).
test.describe("shots", () => {
  test.skip(!SHOTS, "FOLLOW_SHOTS_DIR not set");
  test.use({ viewport: { width: 1440, height: 1000 } });

  async function shot(page: Page, name: string) {
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  }

  for (const name of ["r06-asleep-followup", "r08-busy"]) {
    test(`run ${name}`, async ({ page }) => {
      await openRunState(page, name);
      await expect(page.getByTestId("local-side-follow")).toBeVisible();
      await shot(page, `v2-${name}`);
    });
  }

  test("settings person", async ({ page }) => {
    await mockLocal(page);
    await page.goto("/machine/settings?id=dev_mac");
    await expect(page.getByTestId("setting-follow-ups")).toBeVisible();
    await shot(page, "v2-settings-person");
  });

  test("settings admin", async ({ page }) => {
    await mockLocal(page, { policy: policy({ follow_through: "origin_machine", busy_wait_minutes: 30 }) });
    await page.goto("/settings/local-runs");
    await expect(page.getByTestId("caps-busy-wait")).toBeVisible();
    await shot(page, "v2-settings-admin");
  });
});
