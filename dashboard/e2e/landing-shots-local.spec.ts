import { expect, test, type Page } from "@playwright/test";
import { bottomOf, capture, prepare, SHOTS_DIR } from "./landing-shots-kit";
import { me, mockLocal, openRunState, policy } from "./local-runs-mock";

// Runs on your own machine, for coderhelm.com, from the made up data of
// local-runs-mock.ts (team acme, Dana Ortiz and "Dana's MacBook"): a run
// coding on the laptop, Your machine once it's connected, and Your machine
// before setup. Only runs with LANDING_SHOTS_DIR set (see landing-shots-kit.ts).

test.skip(!SHOTS_DIR, "LANDING_SHOTS_DIR not set");
test.beforeEach(({ page }) => prepare(page));

/** The nearest page pixel to `y` that no line of text, button or row crosses. */
async function between(page: Page, y: number): Promise<number> {
  return page.evaluate((target) => {
    const boxes = Array.from(document.querySelectorAll("main *"))
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.height > 0 && r.width > 0 && r.height < 80)
      .map((r) => ({ top: r.top + window.scrollY, bottom: r.bottom + window.scrollY }));
    // A gap of a few pixels that no line crosses, the closest under or over the target.
    const clear = (y: number) => boxes.every((r) => r.bottom <= y - 1 || r.top >= y + 1);
    for (let d = 0; d < 400; d++) {
      if (clear(target + d)) return Math.round(target + d);
      if (clear(target - d)) return Math.round(target - d);
    }
    return Math.round(target);
  }, y);
}

test.describe("desktop", () => {
  test.use({ deviceScaleFactor: 2, viewport: { width: 1440, height: 2400 } });

  // Running on Dana's MacBook: where each part runs, the plan's tasks as the
  // machine reports them and the tokens on Dana's plan, ending under the
  // Working on it card (the side column goes on below; the site fades it).
  test("local-run: running on Dana's MacBook", async ({ page }) => {
    await openRunState(page, "r05-running");
    await expect(page.getByTestId("local-headline")).toBeVisible();
    await expect(page.getByText("Running on Dana's MacBook").first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    const end = await bottomOf(page.getByText("Working on it", { exact: true }).locator("xpath=ancestor::*[contains(@class,'rounded-lg')][1]"));
    await capture(page, "local-run", undefined, await between(page, end + 16));
  });

  // Your machine, connected: the machine, what runs now and waits, recent
  // runs, its repos and what happens while it's off.
  test("local-machine: the machine's page", async ({ page }) => {
    // Push available, as on coderhelm.com: a phone gets the step that turns
    // notifications on for it.
    // No team command list: the common case, where people's answers build what runs can do.
    await mockLocal(page, { push: true, policy: policy({ allowable_commands: [] }) });
    // A phone that hasn't been asked yet, as a person first sees it: headless
    // Chromium answers "denied" on its own, which would show the blocked note.
    await page.addInitScript(() => {
      if ("Notification" in window) Object.defineProperty(Notification, "permission", { get: () => "default" });
    });
    await page.goto("/machine");
    await expect(page.getByTestId("control-centre")).toBeVisible();
    await expect(page.getByTestId("machine-when-off")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    // The page down to When your laptop is off; the commands under it are left out.
    await capture(page, "local-machine", undefined, (await bottomOf(page.getByTestId("machine-when-off"))) + 24);
  });

  // Your machine before setup: the three steps, the one line to run, and
  // what you get and what to know.
  test("local-install: set up in one line", async ({ page }) => {
    await mockLocal(page, { me: me({ machines: [], queue: [], recent: [], stats: null }) });
    await page.goto("/machine");
    await expect(page.getByTestId("install-hero")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await capture(page, "local-install", undefined, (await bottomOf(page.getByRole("heading", { name: "Good to know" }).locator("xpath=ancestor::section[1]"))) + 24);
  });
});
