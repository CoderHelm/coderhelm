import { test, expect, type Page } from "@playwright/test";
import { iso, machine, LINUX, me, mockLocal, policy, progress, runDetail, runLocal } from "./local-runs-mock";
import { renameCompany } from "./shot-colors";
import { bothThemes } from "./theme-shots";

bothThemes();

// "How this repo runs on your machine" on Your machine, and the run page's
// "Works in" and "Your files" lines, with the API mocked. Invented data:
// team acme, Dana Ortiz, acme/web. With PROJECT_SHOTS_DIR set, each screen
// is also saved at 1440 and 390 wide, light and dark.

const SHOTS = process.env.PROJECT_SHOTS_DIR;

const FOUND = {
  repos: [
    {
      repo: "acme/web",
      clones: [{ path: "~/code/web", branch: "feature/cart-notes", uncommitted: 3 }],
      files: [
        { path: ".env.local", kind: "env", bytes: 412 },
        { path: "config/app.local.json", kind: "config", bytes: 96 },
        { path: ".npmrc", kind: "registry", bytes: 88 },
        { path: ".claude/settings.local.json", kind: "claude", bytes: 140 },
        { path: "certs/", kind: "cert", bytes: 9_400_000, dir: true, too_big: true },
      ],
      setup: ["pnpm install --frozen-lockfile", "make setup"],
      checks: ["pnpm run test", "pnpm run lint", "pnpm run typecheck", "git hook run --ignore-missing pre-commit"],
      workdirs: ["apps/web", "apps/admin", "packages/ui"],
      shell: { shell: "zsh", ok: true, managers: ["mise", "Homebrew"], direnv: true, path_dirs: 14, versions: ["node 22.11.0", "python3 3.12.7"] },
      hooks: "husky",
      ports: [{ port: 3000, from: "Next.js", in_use: true }, { port: 5432, from: "docker-compose.yml", in_use: true }],
      port_var: "PORT",
      from: [".worktreeinclude", "package.json", "Makefile"],
    },
    {
      repo: "acme/api",
      clones: [{ path: "~/Documents/github/api", branch: "main", uncommitted: 0, protected: true }],
      files: [],
      setup: ["uv sync"],
      checks: ["uv run pytest"],
      workdirs: [],
      shell: { shell: "zsh", ok: false, note: "Your zsh didn't answer within 15 seconds. A prompt or a slow startup file can do that." },
      ports: [],
      encrypted: "sops",
      case_clashes: 2,
    },
  ],
  copies: 3,
  disk_mb: 2410,
};

async function shot(page: Page, name: string, testId = "project-section") {
  if (!SHOTS) return;
  for (const scheme of ["light", "dark"] as const) {
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), scheme);
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 1000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      const box = await page.getByTestId(testId).boundingBox();
      if (!box) continue;
      const pad = 16;
      await page.screenshot({
        path: `${SHOTS}/${name}-${width}-${scheme}.png`,
        fullPage: true,
        clip: { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: Math.min(width, box.width + 2 * pad), height: box.height + 2 * pad },
      });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
}

async function open(page: Page, over: { projects?: unknown; settings?: Record<string, unknown>; policy?: Record<string, unknown> } = {}) {
  const m = machine({ projects: over.projects === undefined ? FOUND : over.projects });
  const base = me();
  const db = await mockLocal(page, {
    me: me({ machines: [m, LINUX], settings: { ...(base.settings as object), ...(over.settings ?? {}) } }),
    policy: policy({ allowable_commands: [{ shape: "pnpm run *", repo: "*", note: "" }, { shape: "pnpm install --frozen-lockfile", repo: "*", note: "" }], ...(over.policy ?? {}) }),
  });
  await page.goto("/machine/settings?id=dev_mac");
  await expect(page.getByTestId("project-section")).toBeVisible();
  return db;
}

const lastSettings = (db: { calls: { method: string; path: string; body: unknown }[] }) =>
  db.calls.filter((c) => c.method === "PUT" && c.path === "/api/local-runs/me/settings").at(-1)?.body as Record<string, any>;

test.describe("How this repo runs on your machine", () => {
  test("pre-fills from what the runner found and saves it as one choice", async ({ page }) => {
    const db = await open(page);
    const sec = page.getByTestId("project-section");
    await expect(sec.getByRole("heading", { name: "How this repo runs on your Mac" })).toBeVisible();
    await expect(page.getByTestId("project-unconfirmed")).toContainText("Found on this Mac. Check it and save.");
    await expect(page.getByTestId("project-clone")).toContainText("~/code/web · on feature/cart-notes · 3 uncommitted");
    const files = page.getByTestId("project-files");
    await expect(files.getByRole("checkbox", { name: /\.env\.local/ })).toBeChecked();
    await expect(files.getByRole("checkbox", { name: /settings\.local\.json/ })).not.toBeChecked();
    await expect(files.getByRole("checkbox", { name: /certs/ })).toBeDisabled();
    await expect(files).toContainText("too big to bring");
    await expect(page.getByTestId("project-setup").getByRole("textbox")).toHaveValue("pnpm install --frozen-lockfile");
    await expect(page.getByTestId("project-checks")).toContainText("your husky hooks, in the sandbox");
    await expect(page.getByTestId("project-checks")).toContainText("waiting for your team to allow it");
    await expect(page.getByTestId("project-shell")).toContainText("Your zsh login shell · mise, Homebrew · direnv · node 22.11.0, python3 3.12.7");
    await expect(page.getByTestId("project-port")).toContainText("3000 (Next.js, in use now)");
    await expect(page.getByTestId("project-disk")).toContainText("3 run copies here, 2410 MB");
    await shot(page, "project-found");

    // A monorepo folder, one file left out, then save.
    await page.getByTestId("project-workdir").getByRole("combobox").click();
    await page.getByRole("option", { name: "apps/web" }).click();
    await files.getByRole("checkbox", { name: /\.npmrc/ }).uncheck();
    await page.getByTestId("project-save").click();
    await expect.poll(() => lastSettings(db)?.projects?.dev_mac?.["acme/web"]).toEqual({
      confirmed: true,
      clone: "~/code/web",
      copy: "your_clone",
      files: [".env.local", "config/app.local.json"],
      setup: "pnpm install --frozen-lockfile",
      workdir: "apps/web",
      shell: "login",
      port_var: "PORT",
    });
    // The checks and setup went into the machine's allowed commands, the one list.
    const allowed = lastSettings(db).allowed_commands.dev_mac as { shape: string; repo: string; on: boolean }[];
    expect(allowed.filter((c) => c.repo === "acme/web" && c.on).map((c) => c.shape)).toEqual([
      "pnpm run test",
      "pnpm run lint",
      "pnpm run typecheck",
      "git hook run --ignore-missing pre-commit",
      "pnpm install --frozen-lockfile",
    ]);
    // Only this machine changed.
    expect(lastSettings(db).projects.dev_linux).toBeUndefined();
  });

  test("CoderHelm's own copy, the runner's PATH and no port", async ({ page }) => {
    const db = await open(page, { settings: { projects: { dev_mac: { "acme/web": { confirmed: true, clone: "~/code/web", copy: "your_clone", files: [".env.local"], setup: "", shell: "login", port_var: "PORT" } } } } });
    await expect(page.getByTestId("project-unconfirmed")).toHaveCount(0);
    await page.getByTestId("project-clone").getByRole("combobox").click();
    await page.getByRole("option", { name: "CoderHelm's own copy" }).click();
    await page.getByTestId("project-shell").getByRole("switch").click();
    await page.getByTestId("project-port").getByRole("switch").click();
    await page.getByTestId("project-save").click();
    await expect.poll(() => lastSettings(db)?.projects?.dev_mac?.["acme/web"]?.copy).toBe("own_copy");
    expect(lastSettings(db).projects.dev_mac["acme/web"].shell).toBe("runner");
    expect(lastSettings(db).projects.dev_mac["acme/web"].port_var).toBe("");
  });

  test("a clone macOS guards, a shell that didn't answer, and sops", async ({ page }) => {
    await open(page);
    await page.getByTestId("project-section").getByRole("combobox", { name: "Repo" }).click();
    await page.getByRole("option", { name: "acme/api" }).click();
    // A clone in Documents: no guess from the path. Nothing until the runner says it was refused.
    await expect(page.getByTestId("project-folder-access")).toHaveCount(0);
    await expect(page.getByTestId("project-clone")).toContainText("Your copy at ~/Documents/github/api. CoderHelm works on a separate copy, so your branch and unsaved changes are never touched.");
    await expect(page.getByTestId("project-files")).toContainText("No gitignored local files found");
    await expect(page.getByTestId("project-shell-note")).toContainText("didn't answer within 15 seconds");
    await expect(page.getByTestId("project-notes")).toContainText("sops files stay encrypted");
    await expect(page.getByTestId("project-notes")).toContainText("2 file names differ only by case");
    await expect(page.getByTestId("project-setup-team")).toContainText("hasn’t allowed this command yet");
    await shot(page, "project-edge");
  });

  test("a clone in Documents the runner was refused: one line that says what to run, and nothing when it may read it", async ({ page }) => {
    const db = await mockLocal(page, {
      me: me({ machines: [machine({ projects: FOUND, folder_access: [{ folder: "Documents", granted: false }] }), LINUX] }),
      policy: policy(),
    });
    void db;
    await page.goto("/machine/settings?id=dev_mac");
    await page.getByTestId("project-section").getByRole("combobox", { name: "Repo" }).click();
    await page.getByRole("option", { name: "acme/api" }).click();
    await expect(page.getByTestId("project-folder-access")).toHaveText("Allow CoderHelm to read Documents: run coderhelm fix");
    await expect(page.getByText("macOS asks first")).toHaveCount(0);
  });

  test("before the runner has looked", async ({ page }) => {
    await open(page, { projects: null });
    await expect(page.getByTestId("project-waiting")).toContainText("within 10 minutes. Only names are sent");
    await shot(page, "project-waiting");
  });
});

function evidence(items: Record<string, unknown>[]) {
  return [{ round: 1, items: items.map((item) => ({ item: { produced_by: "runner", ...item }, trust: "recorded_by_runner", received_at: iso(1), content_sha256: "x" })) }];
}

const USED_BASE = { skills: [], agents: [], mcp: [], private_hosts: [], claude_md: false, auto_memory: false, toolchain_install: false, dropped: [] };

async function openRun(page: Page, project: unknown) {
  await mockLocal(page, {
    local: runLocal({ state: "pushed", progress: progress(5, null, 9), trust: "verified_on_coderhelm", evidence: project === undefined ? [] : evidence([{ kind: "setup_used", id: "ev_su1", setup_used: { ...USED_BASE, project } }]) }),
    run: runDetail({ status: "completed", pr_number: 1287, pr_url: "https://github.com/acme/web/pull/1287" }),
  });
  await page.goto("/runs/detail?id=run_412");
  await expect(page.getByTestId("local-side-where")).toBeVisible();
}

test.describe("the run page says where it worked", () => {
  test("a separate copy of the person's clone, files copied in and never uploaded", async ({ page }) => {
    await openRun(page, {
      copy: "your_clone",
      clone: "~/code/web",
      base: "4f2a9c1d0b7e",
      files: [".env.local", "config/app.local.json"],
      setup: { command: "pnpm install --frozen-lockfile", ok: true, seconds: 41 },
      shell: "login",
      managers: ["mise", "Homebrew"],
      workdir: "apps/web",
      port_var: "PORT",
      port: 51734,
      fetched: ["submodules"],
    });
    await expect(page.getByTestId("local-works-in")).toContainText("A separate copy of ~/code/web");
    await expect(page.getByTestId("local-works-in")).toContainText("From the latest code on GitHub at 4f2a9c1, working in apps/web");
    await expect(page.getByTestId("local-your-files")).toContainText("Copied in, never uploaded: .env.local, config/app.local.json");
    const lines = page.getByTestId("local-project-lines");
    await expect(lines).toContainText("Setup pnpm install --frozen-lockfile passed in 41 s");
    await expect(lines).toContainText("Your login shell (mise, Homebrew)");
    await expect(lines).toContainText("PORT=51734, a free port for this run");
    await shot(page, "project-run-where", "local-side-where");
  });

  test("a clone that went: CoderHelm's own copy, and it says why", async ({ page }) => {
    await openRun(page, { copy: "own_copy", shell: "runner", notes: ["Your clone at ~/code/web wasn't there or points at another repo now; this run used CoderHelm's own copy."] });
    await expect(page.getByTestId("local-works-in")).toContainText("CoderHelm's own copy of acme/web");
    await expect(page.getByTestId("local-works-in")).toContainText("wasn't there");
  });

  test("an older run with nothing recorded keeps the plain lines", async ({ page }) => {
    await openRun(page, undefined);
    await expect(page.getByTestId("local-works-in")).toContainText("CoderHelm's own copy of acme/web");
    await expect(page.getByTestId("local-your-files")).toContainText("Nothing of yours was copied in");
  });
});

test.describe("while the run is going", () => {
  test("the runner's summary before Claude started says where it works", async ({ page }) => {
    const p = progress(1, 2);
    p.splice(1, 0, {
      seq: 99,
      at: iso(16),
      kind: "project",
      used: { copy: "your_clone", clone: "~/code/web", base: "4f2a9c1d0b7e", files: [".env.local", "config/app.local.json"], shell: "login", managers: ["mise"], setup: { command: "pnpm install --frozen-lockfile", ok: true, seconds: 38 }, port_var: "PORT", port: 51734 },
    });
    await mockLocal(page, { local: runLocal({ progress: p }) });
    await page.goto("/runs/detail?id=run_412");
    await expect(page.getByTestId("local-works-in")).toContainText("A separate copy of ~/code/web");
    await expect(page.getByText("Claude Code works in a separate copy of ~/code/web, on Dana's Claude plan.")).toBeVisible();
    await expect(page.getByText("Working in a separate copy of ~/code/web, with 2 local files copied in")).toBeVisible();
    if (SHOTS) {
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/docs-run-page.png`, fullPage: true });
    }
  });

  test("the docs picture of Your machine", async ({ page }) => {
    test.skip(!SHOTS, "PROJECT_SHOTS_DIR not set");
    await open(page);
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
    await page.setViewportSize({ width: 1440, height: 1000 });
    await renameCompany(page);
    await page.waitForTimeout(400);
    const box = (await page.getByTestId("project-section").boundingBox())!;
    await page.screenshot({ path: `${SHOTS}/docs-your-machine-project.png`, fullPage: true, clip: { x: box.x - 16, y: box.y - 16, width: box.width + 32, height: box.height + 32 } });
  });
});
