import { expect, type Locator, type Page } from "@playwright/test";

// "Run on", the choice of where a fix runs on the button that starts it
// (`GET /api/local-runs/run-on`). Invented data: team acme, Dana Reyes's own
// MacBook Pro and desk machine (not allowed for the kind yet), Sam Lee's
// Mac Studio (allows the kind) and Robin's MacBook Air (doesn't). With RUN_ON_SHOTS_DIR set, the open menu is pictured at 1440
// and 390.

const NOUN: Record<string, string> = {
  security: "security fixes",
  aws_vulnerability: "AWS vulnerabilities",
  alert: "alerts",
  flaky_test: "flaky tests",
  ci_and_review: "CI fixes and review rounds",
  voyage: "Voyages items",
};

export function runOnView(kind: string, opts: { canChoose?: boolean; repo?: string | null; allowed?: string[] } = {}) {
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
      opts.allowed?.includes(kind)
        ? { value: "machine:dana-desk", label: "Desk machine", group: "mine", machine_name: "Desk machine", person_name: "Dana Reyes", status: "online", default: false, disabled: false }
        : {
            value: "machine:dana-desk",
            label: "Desk machine",
            group: "mine",
            machine_name: "Desk machine",
            person_name: "Dana Reyes",
            status: "online",
            default: false,
            disabled: true,
            can_allow: true,
            why: `You haven't allowed ${noun} on this machine`,
          },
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
        why: opts.repo ? `No repo picked for ${opts.repo}` : `Robin hasn't allowed ${noun} on Robin's MacBook Air`,
      },
    ],
  };
}

/** Answers the run-on read for every kind; `asked` collects the kinds and repos read. */
export async function mockRunOn(page: Page, opts: { canChoose?: boolean; allowed?: string[] } = {}) {
  const asked: { kind: string; repo: string | null }[] = [];
  // Kinds Dana allowed on the desk machine from the menu ("Allow ... here").
  const allowed = opts.allowed ?? [];
  await page.route(
    (u) => u.pathname === "/api/local-runs/run-on",
    (route) => {
      const u = new URL(route.request().url());
      const kind = u.searchParams.get("kind") ?? "";
      asked.push({ kind, repo: u.searchParams.get("repo") });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(runOnView(kind, { ...opts, allowed })) });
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

/** Your machine's settings, as "Allow ... here" reads and saves them; `saved` collects each PUT. */
export async function mockMySettings(page: Page, allowed: string[] = []) {
  const saved: { body: Record<string, unknown>; ifMatch: string | null }[] = [];
  let settings: Record<string, unknown> = { on: true, repos: [], fixes: "always", limit: "ask", pause_on_low_battery: true, slots: 1, paused: false, version: 4, team_work: { "dana-mbp": ["alert"] } };
  await page.route(
    (u) => u.pathname === "/api/local-runs/me/settings",
    async (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      saved.push({ body, ifMatch: route.request().headers()["if-match"] ?? null });
      settings = { ...body, version: Number(body.version) + 1 };
      const desk = (body.team_work as Record<string, string[]> | undefined)?.["dana-desk"] ?? [];
      allowed.push(...desk.filter((k) => !allowed.includes(k)));
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(settings) });
    },
  );
  await page.route(
    (u) => u.pathname === "/api/local-runs/me",
    (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ person_id: "USER#dana", person_name: "Dana Reyes", role: "admin", team: { on: true, paused: false, fallback_minutes: 10 }, machines: [], settings }),
      }),
  );
  return saved;
}
