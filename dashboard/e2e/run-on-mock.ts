import { expect, type Locator, type Page } from "@playwright/test";

// "Run on", the choice of where a fix runs on the button that starts it
// (`GET /api/local-runs/run-on`). Invented data: team acme, Dana Reyes's own
// MacBook Pro, Sam Lee's Mac Studio (allows the kind) and Robin's MacBook Air
// (doesn't). With RUN_ON_SHOTS_DIR set, the open menu is pictured at 1440
// and 390.

const NOUN: Record<string, string> = {
  security: "security fixes",
  aws_vulnerability: "AWS vulnerabilities",
  alert: "alerts",
  flaky_test: "flaky tests",
  ci_and_review: "CI fixes and review rounds",
};

export function runOnView(kind: string, opts: { canChoose?: boolean; repo?: string | null } = {}) {
  const noun = NOUN[kind] ?? "this kind of work";
  const cloud = { value: "cloud", label: "CoderHelm cloud", group: "cloud", default: true, disabled: false };
  if (opts.canChoose === false) {
    return { kind, can_choose: false, default: "cloud", default_label: "CoderHelm cloud", options: [cloud] };
  }
  return {
    kind,
    can_choose: true,
    default: "cloud",
    default_label: "CoderHelm cloud",
    options: [
      cloud,
      { value: "machine:dana-mbp", label: "MacBook Pro", group: "mine", machine_name: "MacBook Pro", person_name: "Dana Reyes", status: "online", default: false, disabled: false },
      { value: "machine:sam-studio", label: "Sam's Mac Studio", group: "team", machine_name: "Mac Studio", person_name: "Sam Lee", status: "busy", default: false, disabled: false },
      {
        value: "machine:robin-air",
        label: "Robin's MacBook Air",
        group: "team",
        machine_name: "MacBook Air",
        person_name: "Robin Ortiz",
        status: "offline",
        default: false,
        disabled: true,
        why: opts.repo ? `No repo picked for ${opts.repo}` : `Robin hasn't allowed ${noun} on this MacBook Air`,
      },
    ],
  };
}

/** Answers the run-on read for every kind; `asked` collects the kinds and repos read. */
export async function mockRunOn(page: Page, opts: { canChoose?: boolean } = {}) {
  const asked: { kind: string; repo: string | null }[] = [];
  await page.route(
    (u) => u.pathname === "/api/local-runs/run-on",
    (route) => {
      const u = new URL(route.request().url());
      const kind = u.searchParams.get("kind") ?? "";
      asked.push({ kind, repo: u.searchParams.get("repo") });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(runOnView(kind, opts)) });
    },
  );
  return asked;
}

/** Opens the menu of the button `testId`, checks the disabled reason, and picks Sam's Mac Studio. */
export async function pickSam(page: Page, scope: Page | Locator, testId: string, shotName?: string) {
  await scope.getByTestId(`${testId}-menu`).click();
  const options = page.getByTestId(`${testId}-options`);
  await expect(options).toBeVisible();
  await expect(options.getByTestId(`${testId}-option-cloud`)).toContainText("(team default)");
  const robin = options.getByTestId(`${testId}-option-machine:robin-air`);
  await expect(robin).toBeDisabled();
  await expect(robin).toContainText("hasn't allowed");
  await expect(options.getByTestId(`${testId}-option-machine:sam-studio`)).toContainText("Busy");
  if (shotName) await shot(page, shotName, scope.getByTestId(`${testId}-menu`));
  await options.getByTestId(`${testId}-option-machine:sam-studio`).click();
  await expect(options).toBeHidden();
}

const DIR = process.env.RUN_ON_SHOTS_DIR;

/** The page with the menu open, at 1440 and on a phone. */
export async function shot(page: Page, name: string, at?: Locator) {
  if (!DIR) return;
  const before = page.viewportSize();
  for (const [size, vp] of [["1440", { width: 1440, height: 900 }], ["390", { width: 390, height: 844 }]] as const) {
    await page.setViewportSize(vp);
    // The button mid screen, clear of the phone tab bar, with its menu in view.
    await at?.evaluate((el) => el.scrollIntoView({ block: "center" })).catch(() => {});
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${DIR}/${name}-${size}.png` });
  }
  if (before) await page.setViewportSize(before);
  await page.waitForTimeout(200);
}
