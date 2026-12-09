import { expect, test, type Page } from "@playwright/test";
import { overview, PEOPLE } from "./prs-overview-data";
import { mockOverview } from "./prs-overview-mock";

// The Pull requests overview (/prs/overview): the summary written from
// facts, the stage strip and its drill-down into the list, the aging chart,
// the repo table and one repo's page, the five panels, CoderHelm's slice,
// the "not enough history yet" and backfill states, the empty, error,
// loading and older-backend states, no person's name outside an item's
// owner, and the phone layout. Every API call is answered by the mock.

async function open(page: Page, scenario: Parameters<typeof mockOverview>[1] = "normal", url = "/prs/overview?org=acme") {
  const db = await mockOverview(page, scenario);
  await page.goto(url);
  await expect(page.getByTestId("overview-summary")).toBeVisible();
  return db;
}

test("the Pull requests menu lands on the Overview tab, and List is beside it", async ({ page }) => {
  await mockOverview(page, "normal");
  await page.goto("/prs/overview");
  const tabs = page.getByTestId("section-tabs");
  await expect(tabs.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("link", { name: "List" })).toHaveAttribute("href", /^\/prs\/?$/);
});

test("the summary: a verdict, three fixed tiles, ranked items with owners, and the stability and CoderHelm lines", async ({ page }) => {
  await open(page, "bad");
  const s = page.getByTestId("overview-summary");
  await expect(s).toHaveAttribute("data-verdict", "slipping");
  await expect(page.getByTestId("summary-verdict-word")).toHaveText(/Slipping/);
  // The sentence starts with the reason, not the chip's word again.
  await expect(page.getByTestId("summary-verdict")).not.toContainText("Slipping.");
  const tiles = page.getByTestId("summary-tile");
  await expect(tiles).toHaveCount(3);
  await expect(tiles.nth(0)).toHaveAttribute("data-tile", "stale");
  await expect(tiles.nth(1)).toHaveAttribute("data-tile", "failures");
  await expect(tiles.nth(2)).toHaveAttribute("data-tile", "reviewed");
  const items = page.getByTestId("summary-item");
  expect(await items.count()).toBeLessThanOrEqual(5);
  await expect(items.first()).toContainText("past SLA");
  // A line with no owner says why.
  await expect(page.getByTestId("summary-owner").filter({ hasText: "no reviewer was requested" })).toBeVisible();
  await expect(page.getByTestId("summary-stability")).toBeVisible();
  await expect(page.getByTestId("summary-coderhelm")).toContainText("blocked on the red main");
  await expect(page.getByTestId("summary-window")).toContainText(/computed (Mon|Tue|Wed|Thu|Fri|Sat|Sun) [A-Z][a-z]{2} \d+, \d\d:\d\d/);
  await page.getByTestId("summary-source-toggle").click();
  await expect(page.getByTestId("summary-rule")).toContainText("Slipping: any obligation breached");
});

test("every number in the summary links to what produced it", async ({ page }) => {
  await open(page, "normal");
  const nums = page.getByTestId("summary-number");
  expect(await nums.count()).toBeGreaterThan(4);
  for (const n of await nums.all()) {
    await expect(n).toHaveAttribute("data-fact", /.+/);
    await expect(n).toHaveAttribute("href", /.+/);
  }
  // The text between them carries no bare count: digits sit inside a fact's link, a PR reference or a time.
  const verdict = (await page.getByTestId("summary-verdict").innerText()).replace(/\s+/g, " ");
  const linked = (await page.getByTestId("summary-verdict").getByTestId("summary-number").allInnerTexts()).join(" ");
  for (const d of verdict.match(/\d+(\.\d+)?[hd%]?/g) ?? []) expect(`${linked} 11h`).toContain(d);
});

test("the five example weeks each read as their own verdict", async ({ page }) => {
  for (const [kind, state, words] of [
    ["normal", "healthy", "38"],
    ["bad", "slipping", "critical security fixes"],
    ["quiet", "quiet", "6"],
    ["coderhelm_waiting", "at_risk", "Work is done but not landing"],
    ["unstable", "at_risk", "flaky"],
  ] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await open(page, kind);
    await expect(page.getByTestId("overview-summary")).toHaveAttribute("data-verdict", state);
    await expect(page.getByTestId("summary-verdict")).toContainText(words);
  }
  await expect(page.getByTestId("summary-coderhelm")).toContainText("rerun");
});

test("a quiet week says what was checked", async ({ page }) => {
  await open(page, "quiet");
  await expect(page.getByTestId("summary-quiet")).toContainText("Checked 14 repos and 9 open PRs");
  await expect(page.getByTestId("summary-item")).toHaveCount(0);
});

test("a strip cell opens the list filtered to its stage, and the list shows the filter", async ({ page }) => {
  const db = await open(page, "normal");
  await page.locator('[data-testid="strip-cell"][data-stage="first_review"]').first().click();
  await expect(page).toHaveURL(/\/prs\/?\?org=acme&stage=first_review/, { timeout: 60_000 });
  await expect(page.getByTestId("prs-filter-chip")).toContainText("Stage: Waiting for first review");
  await expect.poll(() => db.calls.some((c) => c.startsWith("GET /api/prs?") && c.includes("stage=first_review"))).toBe(true);
  await page.getByTestId("prs-filter-chip").click();
  await expect(page).not.toHaveURL(/stage=/);
});

test("past-usual counts open the list filtered to past p85", async ({ page }) => {
  await open(page, "bad");
  await page.getByTestId("panel-stale").getByTestId("stale-past-usual").click();
  await expect(page).toHaveURL(/past=p85/, { timeout: 60_000 });
  await expect(page.getByTestId("prs-filter-chip")).toContainText("Open past the p85");
});

test("the aging chart: one mark per PR, a shape per author, the percentile lines, and a click opens the PR", async ({ page }) => {
  await open(page, "bad");
  const o = overview("bad");
  const dots = page.getByTestId("aging-dot");
  await expect(dots).toHaveCount(o.aging.dots.length);
  await expect(page.locator('[data-testid="aging-dot"][data-shape="hexagon"]').first()).toBeAttached();
  await expect(page.locator('[data-testid="aging-dot"][data-shape="circle"]').first()).toBeAttached();
  await expect(page.locator('[data-testid="aging-dot"][data-idle="true"]').first()).toBeAttached();
  await expect(page.locator('[data-testid="aging-dot"][data-main-blocked="true"]').first()).toBeAttached();
  for (const l of ["p50", "p85", "p95"]) await expect(page.getByTestId(`aging-line-${l}`)).toBeAttached();
  // Every mark is named in words, never only by colour.
  await expect(dots.first()).toHaveAttribute("aria-label", /open .*(person's|CoderHelm's|bot's) pull request/);
  await page.getByTestId("aging-select-past").click();
  await expect(page.getByTestId("aging-bubble")).not.toBeEmpty();
  const key = o.aging.dots[0].key;
  // A real pointer click at the mark's own spot (the chart hit-tests by distance, so stacked marks can't steal it).
  const dot = page.locator(`[data-testid="aging-dot"][href*="${encodeURIComponent(key)}"]`).first();
  await page.getByTestId("aging-select-past").click();
  await page.getByTestId("aging-select-past").click();
  const box = (await dot.locator("path, circle, rect, polygon").first().boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId("aging-tip")).toContainText("Click or press Enter");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(new RegExp(`/prs/?\\?.*pr=${encodeURIComponent(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`), { timeout: 60_000 });
});

test("the repo table: health words with their rule, new columns, and a row opens that repo's overview", async ({ page }) => {
  const db = await open(page, "bad");
  const rows = page.getByTestId("repo-row");
  await expect(rows.first()).toHaveAttribute("data-health", "slipping");
  await expect(page.getByTestId("rollup-rule")).toBeHidden();
  await page.getByText("How health is decided").click();
  await expect(page.getByTestId("rollup-rule")).toContainText("The org takes the worst state");
  await expect(page.getByTestId("repo-flags").first()).not.toBeEmpty();
  await page.getByTestId("repo-link").first().click();
  await expect(page).toHaveURL(/\/prs\/overview\/?\?org=acme&repo=acme%2F/, { timeout: 60_000 });
  await expect(page.locator('[data-testid="overview-trends"]:visible')).toBeVisible();
  await expect.poll(() => db.calls.some((c) => c.includes("/api/prs/overview?") && c.includes("repo=acme"))).toBe(true);
});

test("the five panels render, and the Stale tile equals the Stale panel's headline", async ({ page }) => {
  for (const kind of ["normal", "bad"] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await open(page, kind);
    for (const p of ["stale", "failures", "review", "security", "events"]) await expect(page.getByTestId(`panel-${p}`)).toBeVisible();
    const tile = (await page.locator('[data-testid="summary-tile"][data-tile="stale"] [data-fact="stale"]').innerText()).trim();
    const panel = (await page.getByTestId("stale-headline").innerText()).trim();
    expect(panel.startsWith(tile)).toBe(true);
    expect(tile).toBe(String(overview(kind).stale.stale));
  }
  await expect(page.getByTestId("coverage-bar")).toBeVisible();
  await expect(page.getByTestId("review-funnel")).toContainText("Verified fixed");
  await expect(page.getByTestId("security-past-sla")).toHaveText("2");
  await expect(page.getByTestId("failure-suspects")).toContainText("suspect");
  await expect(page.getByTestId("event-rows").locator("li")).toHaveCount(6);
});

test("CoderHelm's panel reports outcomes and runs in one end state each, with no line counts", async ({ page }) => {
  await open(page, "unstable");
  const ch = page.getByTestId("overview-coderhelm");
  await expect(ch.getByTestId("ch-runs")).toContainText("Green only on a rerun");
  await expect(ch.getByTestId("ch-runs").getByTestId("bar-row").filter({ hasText: "Green only on a rerun" }).getByTestId("bar-count")).toHaveText("6");
  await expect(ch).not.toContainText(/lines? (of code|written)/i);
});

test("an org with no CoderHelm pull requests still gets the whole overview", async ({ page }) => {
  await open(page, "people_only");
  await expect(page.getByTestId("aging-dot").first()).toBeAttached();
  await expect(page.getByTestId("repo-row").first()).toBeVisible();
  await expect(page.getByTestId("panel-review")).toBeVisible();
  await expect(page.locator('[data-testid="aging-dot"][data-shape="hexagon"]')).toHaveCount(0);
  await expect(page.getByTestId("summary-coderhelm")).toContainText("No PRs from CoderHelm in this window");
});

test("not enough history yet: young data says so instead of a zero", async ({ page }) => {
  await open(page, "young");
  await expect(page.getByTestId("history-note")).toContainText("1 week");
  await expect(page.getByTestId("not-yet").first()).toBeVisible();
  // The org has percentile lines of its own, so no external benchmark is drawn.
  await expect(page.getByTestId("aging-line-p85")).toBeAttached();
  await expect(page.getByTestId("aging-band")).toHaveCount(0);
});

test("without lines of its own, an external benchmark is one thin dashed line, labeled as external", async ({ page }) => {
  await open(page, () => {
    const o = overview("young");
    o.thresholds = { ...o.thresholds, cycle: null, external: true };
    return o;
  });
  await expect(page.getByTestId("aging-external")).toContainText("external benchmarks");
  const band = page.getByTestId("aging-band").first();
  await expect(band).toBeAttached();
  await expect(band.locator("line")).toHaveAttribute("stroke-width", "1");
  await expect(band.locator("line")).toHaveAttribute("stroke-dasharray", "3 3");
});

test("a tooltip shows on hover or focus only, and the legend names only what is drawn", async ({ page }) => {
  await open(page, "normal");
  await expect(page.locator('[role="tooltip"]')).toHaveCount(0);
  const dot = page.getByTestId("aging-dot").first();
  await dot.focus();
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.getByTestId("aging-select-past").focus();
  await expect(page.locator('[role="tooltip"]')).toHaveCount(0);
  // The normal week has no main blocked: its key isn't in the legend.
  await expect(page.getByTestId("aging-legend").locator('[data-mark="blocked"]')).toHaveCount(0);
  await expect(page.getByTestId("aging-legend").locator('[data-mark="person"]')).toBeVisible();
});

test("a backfill in progress shows how far it has read", async ({ page }) => {
  await open(page, "backfilling");
  await expect(page.getByTestId("history-backfill")).toContainText("12 of 40 repos read");
});

test("no person's name appears outside an item's owner", async ({ page }) => {
  for (const kind of ["bad", "coderhelm_waiting", "people_only"] as const) {
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await open(page, kind);
    await expect(page.getByTestId("panel-events")).toBeVisible();
    const text = await page.getByTestId("prs-overview").evaluate((root) => {
      const clone = root.cloneNode(true) as HTMLElement;
      clone.querySelectorAll('[data-testid="summary-owner"]').forEach((n) => n.remove());
      return clone.innerText + " " + Array.from(clone.querySelectorAll("[aria-label],[title]")).map((n) => `${n.getAttribute("aria-label") ?? ""} ${n.getAttribute("title") ?? ""}`).join(" ");
    });
    for (const p of PEOPLE) expect(text.toLowerCase(), `${p} in ${kind}`).not.toMatch(new RegExp(`(^|[^a-z0-9-])@?${p}([^a-z0-9-]|$)`));
  }
});

test("an older backend's 404 explains and points at the list", async ({ page }) => {
  await mockOverview(page, () => 404);
  await page.goto("/prs/overview");
  await expect(page.getByTestId("overview-not-served")).toBeVisible();
  await expect(page.getByTestId("overview-not-served").getByRole("link", { name: "list" })).toHaveAttribute("href", /^\/prs\/?$/);
});

test("a failed read shows the error with a retry that reads again", async ({ page }) => {
  let fail = true;
  await mockOverview(page, (url) => (fail ? 500 : overview("normal", url.searchParams.get("repo") ?? undefined)));
  await page.goto("/prs/overview");
  await expect(page.getByTestId("list-error")).toBeVisible({ timeout: 45_000 });
  fail = false;
  await page.getByTestId("list-error").getByRole("button").first().click();
  await expect(page.getByTestId("overview-summary")).toBeVisible();
});

test("while it reads, the page shows its outline, and with nothing yet it says so", async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await mockOverview(page, "empty");
  await page.route("**/api/prs/overview**", async (route) => {
    await gate;
    await route.fallback();
  });
  await page.goto("/prs/overview");
  await expect(page.getByTestId("overview-loading")).toBeVisible();
  release();
  await expect(page.getByTestId("overview-empty")).toBeVisible();
});

for (const width of [320, 375]) {
  test(`the phone layout at ${width}: priority order and no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, "bad");
    await expect(page.getByTestId("overview-phone")).toBeVisible();
    await expect(page.getByTestId("overview-past-usual")).toBeVisible();
    await page.getByTestId("phone-stale").click();
    await expect(page.getByTestId("overview-phone").getByTestId("panel-stale")).toBeVisible();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  });
}

test("the Security panel counts open alerts with no pull request and says code scanning needs its permission", async ({ page }) => {
  await open(page, "bad");
  const sec = page.getByTestId("panel-security");
  await expect(sec.getByTestId("security-alerts").getByTestId("bar-count")).toHaveText(["1", "2", "4", "0"]);
  await expect(sec.getByTestId("security-code-scanning")).toHaveText("Code scanning alerts need the security events permission.");
});

test("settings: the digest and nudges start off, sensitive paths save per repo, and an email digest needs an address", async ({ page }) => {
  const db = await mockOverview(page, "normal", ["view", "view_team", "agent_settings"]);
  await page.goto("/prs/overview?org=acme");
  await page.getByTestId("overview-settings-link").click();
  await expect(page.getByTestId("prs-settings")).toBeVisible();
  await expect(page.getByTestId("prs-settings-digest")).toHaveAttribute("aria-checked", "false");
  await expect(page.getByTestId("prs-settings-nudges")).toHaveAttribute("aria-checked", "false");
  await page.getByTestId("prs-settings-sensitive").fill("acme/checkout: cart/rounding/**, *.pem");
  await page.getByTestId("prs-settings-digest").click();
  await page.getByRole("combobox", { name: "Send it to" }).click();
  await page.getByRole("option", { name: "Email" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByTestId("save-bar")).toContainText("needs between 1 and 20");
  await page.getByTestId("prs-settings-digest-to").fill("octocat@example.com");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(() => db.settings.updated_by).toBe("octocat");
  expect(db.settings.sensitive).toEqual({ "acme/checkout": ["cart/rounding/**", "*.pem"] });
  expect(db.settings.digest).toEqual({ enabled: true, channel: "email", to: ["octocat@example.com"] });
  expect(db.settings.nudges.enabled).toBe(false);
});

test("settings: without agent settings they can be read but not changed", async ({ page }) => {
  await mockOverview(page, "normal", ["view", "view_team"]);
  await page.goto("/prs/overview/settings");
  await expect(page.getByTestId("prs-settings-sensitive")).toBeDisabled();
  await expect(page.getByTestId("prs-settings-nudges")).toBeDisabled();
});

test("the trends: open PRs by stage over 12 weeks and every merge's cycle time, on the org page, with a card per day or point", async ({ page }) => {
  await open(page, "normal");
  const flow = page.locator('[data-testid="stage-trend"]:visible');
  const cycle = page.locator('[data-testid="cycle-trend"]:visible');
  await expect(flow).toBeVisible();
  await expect(cycle).toBeVisible();
  await expect(page.locator('[data-testid="cycle-point"]:visible')).toHaveCount(overview("normal").trends!.merged.length);
  await expect(page.locator('[data-testid="cycle-rolling-p85"]:visible, [data-testid="cycle-line-p85"]:visible').first()).toBeAttached();
  await expect(page.locator('[role="tooltip"]')).toHaveCount(0);
  const box = (await flow.boundingBox())!;
  await flow.hover({ position: { x: box.width * 0.6, y: box.height / 2 } });
  await expect(page.getByTestId("stage-trend-tip")).toContainText("open");
  await page.mouse.move(0, 0);
  await expect(page.locator('[role="tooltip"]')).toHaveCount(0);
  await cycle.focus();
  await expect(page.getByTestId("cycle-trend-tip")).toBeVisible();
});

test("a young org's stage split starts where the change log does, labeled, with totals before it", async ({ page }) => {
  await open(page, "young");
  await expect(page.locator('[data-testid="stage-trend-split"]:visible')).toContainText("Stages from");
  await expect(page.locator('[data-testid="stage-trend-total"]:visible')).toBeAttached();
});

test("a recorded number with too few events says so, not that history is missing", async ({ page }) => {
  await open(page, () => {
    const o = overview("normal");
    o.strip = o.strip.map((c) => (c.stage === "first_review" ? { ...c, delta: null } : c));
    o.missing = [...o.missing, { path: "strip.first_review.delta", reason: "few", text: "Too few yet: the change needs 10 or more pull requests in the stage." }];
    return o;
  });
  const cell = page.locator('[data-testid="strip-cell"][data-stage="first_review"]:visible');
  await expect(cell.getByTestId("not-yet")).toHaveText("Too few to rate yet");
  await expect(cell.getByTestId("not-yet")).toHaveAttribute("title", /needs 10 or more/);
  await expect(page.locator('[data-testid="strip-cell"][data-stage="draft"]:visible').getByTestId("not-yet")).toHaveCount(0);
});

test("security alerts that can't be read keep their row and its words, never 'no alerts'", async ({ page }) => {
  await open(page, () => {
    const o = overview("normal");
    o.security.alerts = { ...o.security.alerts!, dependabot: "no_permission", open_without_pr: { critical: 0, high: 0, medium: 0, low: 0 }, text: "Dependabot alerts need the vulnerability alerts permission." };
    return o;
  });
  const sec = page.getByTestId("panel-security");
  await expect(sec.getByTestId("security-alerts")).toHaveText("Not read");
  await expect(sec.getByTestId("security-alerts-text")).toHaveText("Dependabot alerts need the vulnerability alerts permission.");
  await expect(sec).not.toContainText("security alerts without a PR");
});

test("a stage split date after the last day draws totals only, no stage layers", async ({ page }) => {
  await open(page, () => {
    const o = overview("normal");
    o.trends = { ...o.trends!, split_from: "2999-01-01" };
    return o;
  });
  const flow = page.locator('[data-testid="stage-trend"]:visible');
  await expect(flow).toBeVisible();
  await expect(flow.getByTestId("stage-trend-total")).toBeAttached();
  await expect(flow.getByTestId("stage-trend-layer")).toHaveCount(0);
  await expect(flow.getByTestId("stage-trend-split")).toHaveCount(0);
});
