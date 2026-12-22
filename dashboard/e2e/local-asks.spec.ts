import { test, expect, type Page } from "@playwright/test";
import { ask, iso, machine, me, mockLocal, policy, runDetail, RUN_STATES } from "./local-runs-mock";
import { partPicture } from "./shot-colors";
import { bothThemes } from "./theme-shots";

bothThemes();

// Permission asks: the run page asks the person, Your machine lists what
// runs can do in each repo. Pictures at 1440 and 390, light and dark, when
// LOCAL_SHOTS_DIR is set. Invented data only.

const DIR = process.env.LOCAL_SHOTS_DIR;

const ASKS = [
  ask({ ask_id: "01JASK0003", kind: "command", subject: "node scripts/check-prices.mjs --all", asked_at: iso(1), deadline: iso(-9) }),
  ask({ learned: true, deadline: iso(-60 * 24 * 7) }),
  ask({ ask_id: "01JASK0002", kind: "command", subject: "NODE_ENV=test pnpm test:e2e", can_always: false, asked_at: iso(9), answer: "once", answered_at: iso(8), answered_in: "dashboard", note: "Allowed once: this command can't be a rule." }),
];

function withRules() {
  const base = me();
  return me({
    settings: {
      ...(base.settings as Record<string, unknown>),
      allowed_commands: { dev_mac: [{ shape: "just check *", repo: "acme/web", note: "You said Always on Dec 16, from ACME-399", on: true }] },
      allowed_domains: { dev_mac: [{ host: "api.staging.acme.dev", repo: "acme/api", note: "You said Always on Dec 15, from ACME-405", on: true }] },
    },
    machines: [machine({ suggestions: [
      { repo: "acme/web", shape: "pnpm run test:e2e *", from: "package.json", default: true },
      { repo: "acme/web", shape: "pnpm run db:reset *", from: "package.json", default: true },
      { repo: "acme/web", shape: "terraform plan *", from: "your Claude settings" },
      { repo: "acme/web", shape: "just seed *", from: "the repository's Claude settings" },
    ] })],
  });
}

async function theme(page: Page, scheme: "light" | "dark") {
  await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), scheme);
}

/** One card, on a screen tall enough that the sticky bars never cover it. */
async function cardShot(page: Page, id: string, name: string, viewport: { width: number; height: number }) {
  if (!DIR) return;
  await page.setViewportSize({ width: viewport.width, height: 3200 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  await partPicture(page, page.getByTestId(id), `${DIR}/${name}.png`);
  await page.setViewportSize(viewport);
}

async function shot(page: Page, name: string) {
  if (!DIR) return;
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${DIR}/${name}.png`, fullPage: true });
}

test("the run page asks, and an answer settles it", async ({ page }) => {
  const s = RUN_STATES["r05-running"];
  const db = await mockLocal(page, { local: s.local, run: runDetail(s.run ?? {}), me: me(s.me ?? {}), asks: ASKS.map((a) => ({ ...a })) });
  await page.goto("/runs/detail?id=run_412");
  const card = page.getByTestId("run-asks");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Asking Dana");
  await expect(card).toContainText("Claude couldn't reach npm.registry.acme.dev");
  const rows = card.getByTestId("ask-row");
  const command = rows.nth(0);
  await expect(command).toHaveAttribute("data-answer", "pending");
  await command.getByTestId("ask-once").click();
  await expect(command).toHaveAttribute("data-answer", "once");
  // A host the sandbox refused: no Allow once, the run already went on.
  const host = rows.nth(1);
  await expect(host.getByTestId("ask-once")).toHaveCount(0);
  await host.getByTestId("ask-always").click();
  await expect(host).toHaveAttribute("data-answer", "always");
  // A command that can't be a rule was allowed once.
  await expect(rows.nth(2)).toContainText("can't be a rule");
  const call = db.calls.find((c) => c.method === "POST" && c.path === "/api/runs/run_412/local/asks/01JASK0001");
  expect(call?.body).toEqual({ answer: "always" });
});

test("a run that asked nothing shows no asks card", async ({ page }) => {
  const s = RUN_STATES["r05-running"];
  await mockLocal(page, { local: s.local, run: runDetail(s.run ?? {}), me: me(s.me ?? {}) });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("local-stages")).toBeVisible();
  await expect(page.getByTestId("run-asks")).toHaveCount(0);
});

test("your machine lists what runs can do, removes a rule and confirms suggestions", async ({ page }) => {
  const db = await mockLocal(page, { me: withRules(), asks: [ask({ learned: true })] });
  await page.goto("/machine");
  const card = page.getByTestId("what-runs-can-do");
  await expect(card).toBeVisible();
  // One row per repo on the machine, each with its state.
  await expect(card.getByTestId("can-do-repo")).toHaveCount(3);
  await expect(card).toContainText("api.staging.acme.dev");
  // The person's own Claude settings: said once, a count until Review.
  const mine = card.getByTestId("can-do-suggestions");
  await expect(mine).toContainText("From your Claude settings: 1 command");
  await mine.getByTestId("can-do-review").click();
  await expect(mine.getByTestId("can-do-suggestion")).toHaveText(["terraform plan"]);
  await mine.getByTestId("can-do-confirm").click();
  const shapes = () => {
    const put = db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").pop();
    const cmds = (put?.body as { allowed_commands?: Record<string, { shape: string }[]> })?.allowed_commands?.dev_mac ?? [];
    return cmds.map((c) => c.shape).sort();
  };
  await expect.poll(shapes).toEqual(["just check *", "terraform plan *"]);
  // The repo's own Claude settings: on its row, confirmed there.
  await card.getByTestId("can-do-confirm-repo").click();
  await expect.poll(shapes).toEqual(["just check *", "just seed *", "terraform plan *"]);
  // A repo script runs by default; removing it saves it turned off.
  const dflt = card.getByTestId("can-do-default").filter({ hasText: "pnpm run db:reset" });
  await dflt.getByRole("button", { name: "Remove pnpm run db:reset *" }).click();
  await expect.poll(() => {
    const put = db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").pop();
    const cmds = (put?.body as { allowed_commands?: Record<string, { shape: string; on: boolean }[]> })?.allowed_commands?.dev_mac ?? [];
    return cmds.find((c) => c.shape === "pnpm run db:reset *")?.on;
  }).toBe(false);
  await card.getByRole("button", { name: "Remove api.staging.acme.dev" }).click();
  await expect.poll(() => {
    const put = db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").pop();
    return (put?.body as { allowed_domains?: Record<string, unknown[]> })?.allowed_domains?.dev_mac?.length;
  }).toBe(0);
});

test("with no team list, every rule says why it is there and nothing is narrowed", async ({ page }) => {
  await mockLocal(page, { me: withRules(), policy: policy({ allowable_commands: [] }) });
  await page.goto("/machine");
  const card = page.getByTestId("what-runs-can-do");
  await expect(card.getByTestId("can-do-team-narrows")).toHaveCount(0);
  await expect(card.getByTestId("can-do-rule").filter({ hasText: "just check" })).toContainText("You said Always on Dec 16, from ACME-399");
  await expect(card.getByTestId("can-do-defaults").filter({ hasText: "pnpm run test:e2e" })).toContainText("From package.json");
  // One short line about what's never allowed, no warning box.
  await expect(card).toContainText("Never allowed: cloud logins, kubectl, production databases, GitHub tokens");
});

test("a team list only narrows, and says so", async ({ page }) => {
  await mockLocal(page, { me: withRules(), policy: policy({ allowable_commands: [{ shape: "make test *", repo: "*", note: "" }] }) });
  await page.goto("/machine");
  const card = page.getByTestId("what-runs-can-do");
  await expect(card.getByTestId("can-do-team-narrows")).toContainText("Your team allows only make test * for good");
  await expect(card.getByTestId("can-do-rule").filter({ hasText: "just check" })).toContainText("Your team's list leaves this out");
});

test("add a command for a repo, and a word runs never get is refused before saving", async ({ page }) => {
  const db = await mockLocal(page, { me: withRules(), policy: policy({ allowable_commands: [] }) });
  await page.goto("/machine");
  const card = page.getByTestId("what-runs-can-do");
  await card.getByRole("button", { name: "Add a command" }).click();
  await card.getByTestId("can-do-add-shape").fill("kubectl get pods");
  await card.getByTestId("can-do-add-save").click();
  await expect(page.getByText("starts with `kubectl`, which runs never get")).toBeVisible();
  expect(db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings")).toHaveLength(0);
  await card.getByTestId("can-do-add-shape").fill("make test-integration *");
  await card.getByTestId("can-do-add-save").click();
  await expect.poll(() => {
    const put = db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").pop();
    const cmds = (put?.body as { allowed_commands?: Record<string, { shape: string; note: string; on: boolean }[]> })?.allowed_commands?.dev_mac ?? [];
    const added = cmds.find((c) => c.shape === "make test-integration *");
    return added ? `${added.on} ${added.note.startsWith("You added it on")}` : "";
  }).toBe("true true");
});

test("the old command toggle card is gone from the machine's settings", async ({ page }) => {
  await mockLocal(page, { me: withRules(), policy: policy({ allowable_commands: [] }) });
  await page.goto("/machine/settings");
  await expect(page.getByTestId("machine-settings-page")).toBeVisible();
  await expect(page.getByText("Commands I allow on this machine")).toHaveCount(0);
  await expect(page.getByText("Your own commands")).toHaveCount(0);
});

test("your machine with nothing added says what runs already do", async ({ page }) => {
  await mockLocal(page, { me: me({ machines: [machine()] }) });
  await page.goto("/machine");
  await expect(page.getByTestId("what-runs-can-do")).toContainText("Runs build, test and lint with each repo");
  await expect(page.getByTestId("can-do-repo").first()).toContainText("Its scripts show after its first run here.");
  await expect(page.getByTestId("can-do-suggestions")).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  for (const [size, viewport] of [["d1440", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
    test(`asks shots ${scheme} ${size}`, async ({ page }) => {
      test.skip(!DIR, "LOCAL_SHOTS_DIR not set");
      test.setTimeout(240_000);
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme: scheme });
      const s = RUN_STATES["r05-running"];
      await mockLocal(page, { local: s.local, run: runDetail(s.run ?? {}), me: withRules(), asks: ASKS.map((a) => ({ ...a })), policy: policy({ allowable_commands: [] }) });
      await page.goto("/runs/detail?id=run_412");
      await expect(page.getByTestId("run-asks")).toBeVisible();
      await theme(page, scheme);
      await shot(page, `run-asks-${scheme}-${size}`);
      await cardShot(page, "run-asks", `run-asks-card-${scheme}-${size}`, viewport);
      await page.goto("/machine");
      await expect(page.getByTestId("what-runs-can-do")).toBeVisible();
      await theme(page, scheme);
      await shot(page, `what-runs-can-do-${scheme}-${size}`);
      await cardShot(page, "what-runs-can-do", `what-runs-can-do-card-${scheme}-${size}`, viewport);
      await mockLocal(page, { me: me({ machines: [machine()] }) });
      await page.goto("/machine");
      await expect(page.getByTestId("what-runs-can-do")).toBeVisible();
      await theme(page, scheme);
      await cardShot(page, "what-runs-can-do", `what-runs-can-do-empty-${scheme}-${size}`, viewport);
    });
  }
}
