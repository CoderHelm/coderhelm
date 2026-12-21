import { test, expect } from "@playwright/test";
import { GLOBAL_19, ORG, mockMachinePage } from "./machine-page-data";

// Your machine with the shape of a real install (machine-page-data.ts):
// the person's Claude settings said once, what a run wouldn't use left out,
// short repo names with the org said once, and the empty states.

test("the person's Claude settings show once, by tool, and Allow all allows them in every repo", async ({ page }) => {
  const db = await mockMachinePage(page);
  await page.goto("/machine");
  const box = page.getByTestId("machine-repos");
  await expect(box.getByTestId("can-do-repo")).toHaveCount(6);
  // Once for the machine, never per repo.
  await expect(box.getByTestId("can-do-suggestions")).toHaveCount(1);
  await expect(box.getByTestId("can-do-repo").first()).not.toContainText("Claude settings");
  const mine = box.getByTestId("can-do-suggestions");
  await expect(mine).toContainText("From your Claude settings: 13 commands");
  await expect(mine).toContainText("6 more left out");
  // Collapsed until Review: no command list on the page.
  await expect(mine.getByTestId("can-do-by-tool")).toHaveCount(0);
  await mine.getByTestId("can-do-review").click();
  await expect(mine.getByTestId("can-do-by-tool").locator("dt").first()).toContainText("git 8");
  const left = mine.getByTestId("can-do-left-out");
  for (const junk of ["date -u -v-3d +%s", "rtk aws", "rtk gh", "rtk wc"]) await expect(left).toContainText(junk);
  await expect(mine.getByTestId("can-do-suggestion").filter({ hasText: "date" })).toHaveCount(0);
  // Untick one, then allow the rest in every repo they were suggested for.
  await mine.getByTestId("can-do-suggestion").filter({ hasText: "git reset" }).getByRole("checkbox").uncheck();
  await expect(mine.getByTestId("can-do-confirm")).toHaveText("Allow 12");
  await mine.getByTestId("can-do-confirm").click();
  await expect.poll(() => {
    const put = db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").pop();
    const cmds = (put?.body as { allowed_commands?: Record<string, { shape: string; repo: string; on: boolean }[]> })?.allowed_commands?.dev_mac ?? [];
    const allowed = cmds.filter((c) => c.on && GLOBAL_19.includes(c.shape));
    return `${new Set(allowed.map((c) => c.shape)).size} ${new Set(allowed.map((c) => c.repo)).size} ${allowed.some((c) => c.shape === "git reset *")}`;
  }).toBe("12 6 false");
  // Allowed in every repo: one line, not twelve chips in six rows.
  await expect(page.getByTestId("can-do-everywhere")).toContainText("Allowed in every repo: 12 commands");
  await expect(page.getByTestId("can-do-repo").first().getByTestId("can-do-rule")).toHaveCount(0);
  await expect(page.getByTestId("can-do-suggestions")).toContainText("1 command");
});

test("repo names drop the shared org, never break inside a word, and say their state", async ({ page }) => {
  await mockMachinePage(page);
  await page.goto("/machine");
  await expect(page.getByTestId("can-do-org")).toHaveText(ORG);
  const names = page.getByTestId("can-do-repo-name");
  await expect(names).toHaveText(["checkout-web", "data_pipelines", "fulfillment-service", "shop-mobile-app", "stock-reservations-api", "terraform_platform"]);
  await expect(names.first()).toHaveCSS("overflow-wrap", "normal");
  await expect(page.getByTestId("can-do-repo").filter({ hasText: "shop-mobile-app" }).getByTestId("can-do-repo-state")).toHaveText("Needs node 22");
  await expect(page.getByTestId("can-do-repo").filter({ hasText: "checkout-web" }).getByTestId("can-do-repo-state")).toHaveText("Ready");
  // The fix names the repo the same short way.
  await expect(page.getByTestId("repo-fix")).toContainText("shop-mobile-app");
  await expect(page.getByTestId("repo-fix")).not.toContainText(ORG);
});

test("nothing run yet: one line instead of empty stats, the next step first, the commands last", async ({ page }) => {
  await mockMachinePage(page);
  await page.goto("/machine");
  await expect(page.getByTestId("token-limit-banner")).toBeVisible();
  await expect(page.getByTestId("machine-stats-empty")).toContainText("No runs here yet.");
  await expect(page.getByTestId("machine-card")).not.toContainText("None yet");
  await expect(page.getByTestId("machine-ready")).toBeVisible();
  await expect(page.getByTestId("machine-commands-more")).toHaveAttribute("data-open", "false");
  // One column: the repos sit under the machine card, not beside it.
  const card = await page.getByTestId("machine-card").boundingBox();
  const repos = await page.getByTestId("machine-repos").boundingBox();
  expect(Math.abs((repos?.x ?? 0) - (card?.x ?? 0))).toBeLessThan(2);
  expect(Math.abs((repos?.width ?? 0) - (card?.width ?? 0))).toBeLessThan(2);
});

test("sparse: one repo keeps its full name and no suggestions block shows", async ({ page }) => {
  await mockMachinePage(page, "sparse");
  await page.goto("/machine");
  await expect(page.getByTestId("can-do-repo-name")).toHaveText(`${ORG}/stock-reservations-api`);
  await expect(page.getByTestId("can-do-org")).toHaveCount(0);
  await expect(page.getByTestId("can-do-suggestions")).toHaveCount(0);
});
