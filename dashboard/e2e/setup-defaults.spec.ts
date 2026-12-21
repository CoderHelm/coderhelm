import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { mockSetup } from "./setup-mock";

// A repo's features with CoderHelm's defaults: auto-merge on, what the repo
// supports on with its reason, and off only with a specific reason. "Yours"
// only for a value a person chose, with who and when. Made-up team only.

const SHOTS = process.env.E2E_SHOTS_DIR;
const REPO = "acme/mobile-app";
const rc = (s: string) => `/reviewer/config?section=${s}&repo=${encodeURIComponent(REPO)}`;

type F = Record<string, unknown>;
const f = (over: F): F => ({
  counted: true,
  matches: true,
  mark: "recommended",
  evidence: [],
  switch_on: null,
  needs: null,
  settings: [],
  short: "",
  value_text: "",
  ...over,
});

function view(features: F[], run: boolean): F {
  const counted = features.filter((x) => x.counted);
  const n = (s: string) => counted.filter((x) => x.state === s).length;
  return {
    repo: REPO,
    counts: { on: n("on"), previews: n("preview"), off: n("off"), not_used: n("not_used"), total: n("on") + n("preview") + n("off") },
    summary: "",
    run_id: run ? "run_auto" : null,
    run_at: run ? new Date(Date.now() - 3600_000).toISOString() : null,
    team_repo_count: 6,
    features,
  };
}

const always = [
  f({ feature: "agent_file", title: "Agent file", state: "on", counted: false, mark: null, matches: null, value_text: "On, refreshes by itself", why: "Always on: CoderHelm refreshes the repo's agent file by itself after merges.", settings_href: "/settings/instructions" }),
];

/** What the page showed before: a repo Setup never read, values saved whole read as someone's choice. */
export const BEFORE = view(
  [
    f({ feature: "reviewer", title: "Code review", state: "on", value_text: "Reviews pull requests labelled ch-review", why: "On.", mark: null, matches: null, settings_href: rc("reviews") }),
    f({ feature: "tests", title: "Tests", state: "off", mark: "yours", matches: null, short: "yours", why: "Off: Setup hasn't read this repo yet, so there's no recommendation for it.", settings_href: rc("tests") }),
    f({ feature: "ci_labels", title: "CI labels", state: "off", mark: "yours", matches: null, short: "yours", why: "Off: Setup hasn't read this repo yet, so there's no recommendation for it.", settings_href: rc("labels") }),
    f({ feature: "auto_merge", title: "Auto-merge", state: "off", mark: "yours", matches: null, short: "yours", why: "Off by default: it acts on its own, so Setup leaves it to you.", settings_href: rc("merge") }),
    f({ feature: "tags", title: "Release tags", state: "off", mark: "yours", matches: null, short: "yours", why: "Off by default: CoderHelm pushes release tags only when you ask it to.", settings_href: rc("after-merge") }),
    f({ feature: "release_notes", title: "Release notes", state: "off", mark: "yours", matches: null, short: "yours", why: "Off by default: notes are posted for each release tag, so Setup leaves them to you.", settings_href: rc("release-notes") }),
    f({ feature: "reminders", title: "Review reminders", state: "off", mark: "yours", matches: null, short: "yours", why: "Off by default: reminders post in your team's chat channel, so Setup leaves them to you.", settings_href: rc("reminders") }),
    f({ feature: "security", title: "Security fixes", state: "off", mark: null, matches: null, short: "not set up", why: "Off: Setup hasn't read this repo yet, so there's no recommendation for it.", settings_href: "/security/policy" }),
    f({ feature: "code_graph", title: "Code graph", state: "on", mark: null, matches: null, value_text: "Kept up to date for the agents", why: "On.", settings_href: "/graph" }),
    ...always,
  ],
  false,
);

/** The same repo now: read by Setup on its own, defaults on, one real choice kept. */
export const AFTER = view(
  [
    f({ feature: "reviewer", title: "Code review", state: "on", value_text: "Reviews pull requests labelled ch-review", why: "On, as recommended: label ch-review exists, used on 18 of the last 30 merged pull requests.", settings_href: rc("reviews") }),
    f({ feature: "tests", title: "Tests", state: "on", value_text: "Checks tests in reviews, reads test results from CI", why: "On, as recommended: jest runs this repo's tests (package.json).", settings_href: rc("tests") }),
    f({ feature: "ci_labels", title: "CI labels", state: "on", value_text: "Adds E2E:IOS, E2E:ANDROID", why: "On, as recommended: workflow .github/workflows/e2e.yml runs on label E2E:IOS.", settings_href: rc("labels") }),
    f({
      feature: "auto_merge",
      title: "Auto-merge",
      state: "on",
      value_text: "Squash, once the branch's rules are met; people's pull requests also wait for a person's approval",
      why: "On, as recommended: CoderHelm merges its own pull requests once the repo's own rules are met: the approvals the branch requires and every check green. It never bypasses branch protection or required reviews; when the repo needs a person's approval, it waits for it.",
      settings_href: rc("merge"),
    }),
    f({
      feature: "tags",
      title: "Release tags",
      state: "off",
      short: "a workflow uses tags",
      why: "Off: Workflow .github/workflows/release.yml runs on every new tag, so a tag from CoderHelm would start it. Turn it on if a tag from CoderHelm should do that.",
      settings_href: rc("after-merge"),
    }),
    f({ feature: "release_notes", title: "Release notes", state: "on", value_text: "Notes for every release tag", why: "On, as recommended: 9 of the last 10 tags look like v2.4.1: each release tag gets its notes.", settings_href: rc("release-notes") }),
    f({ feature: "reminders", title: "Review reminders", state: "off", mark: null, matches: null, short: "no chat channel", why: "Off: no Slack or Teams channel is connected for this repo's reminders. It starts once one is connected.", settings_href: rc("reminders") }),
    f({ feature: "security", title: "Security fixes", state: "on", value_text: "Watches dependencies and opens fix pull requests", why: "On, as recommended: npm lockfile package-lock.json.", settings_href: "/security/policy" }),
    f({
      feature: "stale_prs",
      title: "Stale pull requests",
      state: "off",
      mark: "yours",
      matches: false,
      short: "yours",
      why: "Off: chosen by dana@fernway.test on 2026-12-10, and Setup keeps it. Recommended on: over the last 14 days this would have marked 2 and closed 1 of the 6 open pull requests.",
      chosen: { by: "dana@fernway.test", at: "2026-12-10T17:37:09Z", how: "person" },
      settings_href: "/reviewer/stale?view=settings",
    }),
    f({ feature: "code_graph", title: "Code graph", state: "on", value_text: "Kept up to date for the agents", why: "On, as recommended.", settings_href: "/graph" }),
    ...always,
  ],
  true,
);

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.waitForTimeout(300);
  await page.locator(`[data-testid="repo-features"][data-repo="${REPO}"]`).screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

async function open(page: Page, width: number, which: F) {
  await page.setViewportSize({ width, height: 1000 });
  await mockSetup(page, { repoViews: { [REPO]: which } });
  await page.goto("/setup");
  const sel = width < 640 ? "setup-repo-card" : "setup-repo-row";
  await page.locator(`[data-testid="${sel}"][data-repo="${REPO}"]`).getByTestId("repo-expand").click();
  const panel = page.locator(`[data-testid="repo-features"][data-repo="${REPO}"]`);
  await expect(panel.getByTestId("features-header")).toBeVisible();
  return panel;
}

for (const width of [1440, 390]) {
  test(`before: the repo features as the page showed them (${width})`, async ({ page }) => {
    test.skip(!process.env.E2E_BEFORE, "Pictures of the page before the change only.");
    await open(page, width, BEFORE);
    await shot(page, `before-features-${width}`);
  });

  test(`the defaults: auto-merge on, supported features on, off only with a specific reason (${width})`, async ({ page }) => {
    test.skip(!!process.env.E2E_BEFORE, "The new page only.");
    const panel = await open(page, width, AFTER);
    const row = (id: string) => panel.locator(`[data-testid="feature-row"][data-feature="${id}"]`);
    // Setup read the repo by itself: the reasons come from its run.
    await expect(panel).toContainText("Reasons from the Setup run of");
    await expect(panel).not.toContainText("hasn't read this repo");
    await expect(panel).not.toContainText("leaves it to you");

    await expect(row("auto_merge").getByTestId("feature-state")).toHaveText("On");
    await expect(row("auto_merge").getByTestId("feature-why")).toContainText("It never bypasses branch protection or required reviews; when the repo needs a person's approval, it waits for it.");
    for (const id of ["tests", "ci_labels", "security", "release_notes"]) {
      await expect(row(id).getByTestId("feature-state")).toHaveText("On");
      await expect(row(id).getByTestId("feature-mark")).toHaveText("Recommended");
    }
    // Off, each with its own reason, and none marked as someone's choice.
    await expect(row("tags").getByTestId("feature-why")).toContainText("runs on every new tag");
    await expect(row("reminders").getByTestId("feature-why")).toContainText("no Slack or Teams channel is connected");
    await expect(row("reminders").getByTestId("feature-mark")).toHaveCount(0);
    await expect(row("tags").getByTestId("feature-mark")).toHaveText("Recommended");
    // A person's real choice stays "Yours", and says who and when.
    const yours = row("stale_prs").getByTestId("feature-mark");
    await expect(yours).toHaveText("Yours");
    await expect(yours.locator("[title]")).toHaveAttribute("title", /^dana@fernway\.test chose this on Dec 10, 2026/);
    await expect(panel.locator('[data-mark="yours"]')).toHaveCount(1);

    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    await shot(page, `after-features-${width}`);
  });
}
