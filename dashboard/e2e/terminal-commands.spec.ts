import { expect, test } from "@playwright/test";
import { machine, me, mockLocal, openRunState, runDetail, runLocal } from "./local-runs-mock";

// The runner's watch and steer commands: on Your machine, grouped by what a
// person wants to do, under the machine's own state; and on a run's page,
// filled in for that run, with only what the viewer can do.

test("Your machine: the state first, then watch, steer, take over and answer asks from the terminal", async ({ page }) => {
  await mockLocal(page);
  await page.goto("/machine");
  const cmds = page.getByTestId("control-centre").getByTestId("machine-commands");
  await expect(cmds.getByRole("heading", { name: "From your terminal" })).toBeVisible();
  // The page still leads with the machine: its card sits above the commands.
  const card = await page.getByTestId("machine-card").boundingBox();
  const box = await cmds.boundingBox();
  expect((card?.y ?? 0) < (box?.y ?? 0)).toBe(true);
  const groups = cmds.getByTestId("machine-command-list").getByTestId("machine-command-group");
  await expect(groups.locator("h3")).toHaveText(["Watch", "Steer", "Take over", "Answer asks"]);
  await expect(groups.nth(0).locator("code")).toHaveText(["coderhelm attach", "coderhelm watch", "coderhelm logs <ticket> -f", "coderhelm runs"]);
  await expect(groups.nth(1).locator("code")).toHaveText(['coderhelm say <run> "..."', "coderhelm move <ticket> --to cloud", "coderhelm start <ticket> --from-here"]);
  await expect(groups.nth(2).locator("code")).toHaveText(["coderhelm takeover <ticket>", "coderhelm giveback <ticket>"]);
  await expect(groups.nth(3).locator("code")).toHaveText(["coderhelm asks", "coderhelm allow <ask> once"]);
  await expect(groups.nth(1)).toContainText("Tell a run what to do differently. It reads it at its next step.");
  // Each one copies exactly the command.
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await cmds.getByRole("button", { name: 'Copy coderhelm say <run> "..."', exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('coderhelm say <run> "..."');
  // The rest stay closed until asked for.
  const more = cmds.getByTestId("machine-commands-more");
  await expect(more).toHaveAttribute("data-open", "false");
  await expect(cmds.getByTitle("coderhelm diagnose", { exact: true })).toHaveCount(0);
  await more.getByTestId("machine-commands-more-toggle").click();
  await expect(more).toHaveAttribute("data-open", "true");
  await expect(cmds.getByTitle("coderhelm diagnose", { exact: true })).toBeVisible();
});

test("run page, your run on your machine: attach, say and takeover filled in for it", async ({ page }) => {
  await openRunState(page, "r05-running");
  const row = page.getByTestId("run-terminal");
  await expect(row).toContainText("Follow or steer it from your terminal on Dana's MacBook");
  await expect(row.locator("code")).toHaveText(["coderhelm attach run_412", 'coderhelm say run_412 "..."', "coderhelm takeover ACME-412"]);
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await row.getByRole("button", { name: "Copy coderhelm takeover ACME-412", exact: true }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe("coderhelm takeover ACME-412");
});

test("run page, a teammate's run: only what works from the viewer's own machine, never takeover", async ({ page }) => {
  await mockLocal(page, {
    local: runLocal({ person_name: "Sam Patel", machine_name: "Sam's MacBook Pro", can_choose_local: false }),
    run: runDetail(),
    me: me({ machines: [machine({ running: [] })] }),
  });
  await page.goto("/runs/detail?id=run_412");
  const row = page.getByTestId("run-terminal");
  await expect(row).toContainText("on a machine with CoderHelm installed");
  await expect(row.locator("code")).toHaveText(["coderhelm attach run_412", 'coderhelm say run_412 "..."']);
  await expect(row).not.toContainText("takeover");
});

test("run page, a teammate's run and no CoderHelm here: no terminal row", async ({ page }) => {
  await mockLocal(page, {
    local: runLocal({ person_name: "Sam Patel", machine_name: "Sam's MacBook Pro", can_choose_local: false }),
    run: runDetail(),
    me: me({ machines: [], queue: [], recent: [], stats: null }),
  });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("local-outcome")).toBeVisible();
  await expect(page.getByTestId("run-terminal")).toHaveCount(0);
});

test("run page, moved to the cloud: nothing to follow on a machine, no terminal row", async ({ page }) => {
  await openRunState(page, "r09-moved-to-cloud");
  await expect(page.getByTestId("local-outcome")).toBeVisible();
  await expect(page.getByTestId("run-terminal")).toHaveCount(0);
});
