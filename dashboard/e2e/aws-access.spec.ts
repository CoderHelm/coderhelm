import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

// An account's AWS access page: a checklist of read-only scopes in plain
// words, named buckets, access added by picking AWS read actions or pasting
// a statement, a hand-made role to adopt, and the update an AWS admin runs
// after reading the exact policy diff. A run that needs a read links here
// with it ticked, and its question is one plain line with a grant button.
//
// The views are the gateway's own (services/common/src/aws_access/page.rs,
// written to e2e/aws-access-fixtures by its `the_pages_fixtures` test with
// AWS_ACCESS_FIXTURES set), so the page is checked against what it serves.

const SHOTS_DIR = process.env.E2E_SHOTS_DIR || path.join("test-results", "shots");
const ACCOUNT = "123456789012";
const FIXTURES = path.join(__dirname, "aws-access-fixtures");
const fixture = (name: string) => JSON.parse(fs.readFileSync(path.join(FIXTURES, `${name}.json`), "utf8"));

interface Backend {
  view: Record<string, unknown>;
  afterSave: Record<string, unknown>;
  afterCheck: Record<string, unknown>;
  saved: Record<string, unknown>[];
  checks: number;
  validations: Record<string, unknown>[];
  answers: Record<string, unknown>[];
}

const json = (r: Route, body: unknown, status = 200) => r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

async function mockApi(page: Page, init: Partial<Backend> = {}): Promise<Backend> {
  const db: Backend = {
    view: fixture("view-fresh"),
    afterSave: fixture("view-first"),
    afterCheck: fixture("view-applied"),
    saved: [],
    checks: 0,
    validations: [],
    answers: [],
    ...init,
  };
  await page.route((url) => url.hostname !== "localhost", (r) => r.abort());
  await page.route((url) => url.hostname === "localhost" && /^\/(api|auth)\//.test(url.pathname), async (r) => {
    const req = r.request();
    const url = new URL(req.url());
    const p = url.pathname;
    if (p === "/api/me") return json(r, { user_id: "u_1", team_id: "t_1", github_login: "pat", email: "pat@example.com", avatar_url: "", role: "owner" });
    if (p === "/api/usage") return json(r, { month: "2026-12", total_tokens: 0, tokens_in: 0, tokens_out: 0, total_runs: 0, max_tokens: 0 });
    if (p === "/api/banners") return json(r, { banners: [] });
    if (p === "/api/teams") return json(r, { teams: [{ team_id: "t_1", org: "your-team", status: "active", current: true }] });
    if (p === "/api/repos") return json(r, { repos: [{ name: "your-team/api", enabled: true, ticket_source: "jira" }] });
    if (p === "/api/plugins/catalog") return json(r, { plugins: [] });
    if (p === "/api/search") return json(r, { q: url.searchParams.get("q"), runs: [], reviews: [], releases: [], plans: [] });
    if (p === `/api/aws-connections/${ACCOUNT}/access` && req.method() === "GET") return json(r, db.view);
    if (p === `/api/aws-connections/${ACCOUNT}/access` && req.method() === "PUT") {
      db.saved.push(req.postDataJSON());
      db.view = db.afterSave;
      return json(r, db.view);
    }
    if (p === `/api/aws-connections/${ACCOUNT}/access/check`) {
      db.checks += 1;
      db.view = db.afterCheck;
      return json(r, { ...db.view, woken: 1 });
    }
    if (p === "/api/aws-access/validate") {
      const body = req.postDataJSON() as { text?: string; actions?: string[] };
      db.validations.push(body);
      if (body.text && body.text.includes("DeleteQueue")) return json(r, fixture("validate-refused"), 400);
      return json(r, fixture("validate-picked"));
    }
    if (p === "/api/aws-access/catalog") {
      if (url.searchParams.get("service") === "sqs") return json(r, fixture("catalog-service-sqs"));
      return json(r, fixture("catalog-search-sqs"));
    }
    const m = p.match(/^\/api\/runs\/([^/]+)(?:\/(.+))?$/);
    if (m) {
      const action = m[2];
      if (!action) return json(r, waitingRun());
      if (action === "answer") {
        db.answers.push(req.postDataJSON());
        return json(r, { status: "continuing", run_id: "01RUNNEXT", posted: true, comment_url: null });
      }
      if (action === "traces") return json(r, { traces: [] });
      if (action === "agent-log") return json(r, { passes: [], live_events: [] });
      if (action === "asks") return json(r, { asks: [] });
      if (action === "openspec") return json(r, {});
    }
    return json(r, { error: `Not mocked: ${p}` }, 404);
  });
  return db;
}

/** A run refused API Gateway and Security Hub reads, as the gateway serves it. */
function waitingRun() {
  const now = Date.now();
  const iso = (m: number) => new Date(now - m * 60_000).toISOString();
  return {
    run_id: "01RUNAWS",
    status: "needs_input",
    ticket_source: "jira",
    ticket_id: "API-42",
    title: "Require auth on the public API routes",
    repo: "your-team/api",
    current_pass: "implement",
    tokens_in: 4200,
    tokens_out: 900,
    cost_usd: 0.6,
    duration_s: 210,
    created_at: iso(20),
    updated_at: iso(12),
    pass_history: [
      { pass: "triage", started_at: iso(20) },
      { pass: "plan", started_at: iso(18) },
      { pass: "implement", started_at: iso(15) },
    ],
    progress_notes: [],
    questions: [
      {
        id: "q1",
        question: `To fix this, CoderHelm needs to read API Gateway and Security Hub findings in account ${ACCOUNT}.`,
        why: "Once an AWS admin of the account applies the update, CoderHelm checks the access again and the run carries on by itself.",
        suggestions: ["Grant API Gateway and Security Hub findings read", "I'll attach an export instead"],
        decision: null,
        evidence: [],
        aws_grant: {
          account: ACCOUNT,
          reads: ["API Gateway", "Security Hub findings"],
          button: "Grant API Gateway and Security Hub findings read",
          path: `/settings/integrations/aws/access/?account=${ACCOUNT}&grant=apigateway%2Csecurityhub`,
        },
      },
    ],
    questions_url: null,
    answers: [],
    answers_url: null,
    continued_run_id: null,
    waiting_on: { action: "Answer CoderHelm's question on the run page", detail: "", questions: 1 },
  };
}

/** Full-page screenshots at 1440 and 390 wide, and a check that nothing scrolls sideways. */
async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${name} at ${width}px scrolls sideways`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: path.join(SHOTS_DIR, `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

test("a run's grant link ticks the reads; saving shows the exact diff and the one-click create", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto(`/settings/integrations/aws/access/?account=${ACCOUNT}&grant=apigateway%2Csecurityhub`);
  await expect(page.getByRole("heading", { name: "AWS access", level: 1 })).toBeVisible();
  await expect(page.getByTestId("access-from-run")).toContainText("API Gateway and Security Hub findings are ticked below");
  await expect(page.getByRole("checkbox", { name: "API Gateway (APIs and routes)" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Security Hub findings" })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Cost Explorer" })).not.toBeChecked();
  await expect(page.getByTestId("scope-apigateway")).toContainText("Not in AWS yet");
  await shot(page, "aws-access-settings");

  await page.getByRole("button", { name: "Save and prepare the update" }).click();
  await expect.poll(() => db.saved.length).toBe(1);
  expect(db.saved[0]).toMatchObject({ scopes: expect.arrayContaining(["apigateway", "securityhub"]) });
  const update = page.getByTestId("access-update");
  await expect(update).toContainText("Adds API Gateway (APIs and routes)");
  await expect(update).toContainText("Adds Security Hub findings");
  await expect(page.getByTestId("access-diff")).toContainText("apigateway:GET");
  await expect(page.getByTestId("access-diff")).toContainText("NeverReadSecretValues");
  const link = page.getByTestId("access-update-link");
  await expect(link).toHaveAttribute("href", /#\/stacks\/quickcreate\?stackName=CoderHelmLogReaderUpdate-AwsAccess-CoderHelmLogReader/);
  await expect(link).toHaveAttribute("href", /param_ApiGateway=on/);
  await expect(link).toHaveAttribute("href", /param_SecurityHub=on/);
  await shot(page, "aws-access-update");
});

test("an existing stack takes one update command, never a second create, and the check carries the runs on", async ({ page }) => {
  const db = await mockApi(page, { view: fixture("view-pending") });
  await page.goto(`/settings/integrations/aws/access/?account=${ACCOUNT}`);
  const update = page.getByTestId("access-update");
  await expect(update).toContainText("Adds API Gateway (APIs and routes)");
  await expect(page.getByTestId("access-update-link")).toHaveAttribute("href", "https://console.aws.amazon.com/cloudshell/home?region=us-east-1");
  await expect(page.getByTestId("access-command")).toContainText("aws cloudformation update-stack --region us-east-1 --stack-name CoderHelmLogReaderUpdate-AwsAccess-CoderHelmLogReader");
  await expect(page.getByTestId("scope-cloudwatch")).toContainText("In AWS");
  await expect(page.getByTestId("access-buckets")).toContainText("exports-example");
  await expect(page.getByTestId("access-added")).toContainText("sqs:GetQueueAttributes, sqs:ListQueues");
  await page.getByRole("button", { name: "Check again" }).click();
  await expect.poll(() => db.checks).toBe(1);
  await expect(page.getByText("In AWS. 1 run that waited for this carries on.")).toBeVisible();
  await expect(page.getByTestId("scope-apigateway")).toContainText("In AWS");
  await expect(page.getByText("AWS holds what is chosen here")).toBeVisible();
});

test("add access: pick from AWS's read actions; a pasted statement is checked and refused with why", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto(`/settings/integrations/aws/access/?account=${ACCOUNT}`);
  await page.getByLabel("Search AWS services and read actions").fill("sqs");
  const results = page.getByTestId("access-pick-results");
  await results.getByRole("button", { name: /^SQS/ }).click();
  const service = page.getByTestId("access-pick-service");
  await expect(service.getByRole("checkbox", { name: /ReceiveMessage/ })).toBeDisabled();
  await expect(service).toContainText("takes messages off a queue");
  await service.getByRole("checkbox", { name: /^ListQueues/ }).check();
  await service.getByRole("checkbox", { name: /^GetQueueAttributes/ }).check();
  await service.getByRole("button", { name: "Add 2 actions" }).click();
  await expect.poll(() => db.validations.length).toBe(1);
  expect(db.validations[0]).toMatchObject({ actions: ["sqs:ListQueues", "sqs:GetQueueAttributes"] });
  await expect(page.getByTestId("access-added")).toContainText("SQS: get queue attributes");

  await page.getByRole("button", { name: "Paste a statement" }).click();
  await page.getByLabel("A policy, a statement, or a list of statements").fill(
    '{"Effect":"Allow","Action":["sqs:ListQueues","sqs:DeleteQueue","secretsmanager:GetSecretValue","s3:GetObject"],"Resource":"*"}',
  );
  await page.getByRole("button", { name: "Check and add" }).click();
  const alert = page.getByRole("alert").filter({ hasText: "Not added" });
  await expect(alert).toContainText("sqs:DeleteQueue");
  await expect(alert).toContainText("secret's value");
  await expect(alert).toContainText("name the bucket");
  await shot(page, "aws-access-add");
});

test("a hand-made role is adopted as it is: its trust policy and External ID carry over", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto(`/settings/integrations/aws/access/?account=${ACCOUNT}`);
  const offer = page.getByTestId("access-adopt");
  await expect(offer).toContainText("CoderhelmReadOnly was made by hand. Orders database reads through it.");
  await expect(offer).toContainText("trust policy and External ID carry over unchanged");
  await offer.getByRole("button", { name: "Adopt CoderhelmReadOnly" }).click();
  await expect(page.getByTestId("access-adopted")).toContainText("This access goes on CoderhelmReadOnly");
  await page.getByRole("button", { name: "Save and prepare the update" }).click();
  await expect.poll(() => db.saved.length).toBe(1);
  expect(db.saved[0]).toMatchObject({ role: "CoderhelmReadOnly" });
});

test("a run refused AWS reads asks one plain question with a grant button", async ({ page }) => {
  const db = await mockApi(page);
  await page.goto("/runs/detail?id=01RUNAWS");
  const q = page.getByTestId("aws-grant-question");
  await expect(q.getByTestId("aws-grant-text")).toHaveText(
    `To fix this, CoderHelm needs to read API Gateway and Security Hub findings in account ${ACCOUNT}.`,
  );
  await expect(q).not.toContainText("apigateway:GET");
  await expect(q).toContainText("carries on by itself");
  const grant = q.getByTestId("aws-grant-button");
  await expect(grant).toHaveText("Grant API Gateway and Security Hub findings read");
  await expect(grant).toHaveAttribute("href", `/settings/integrations/aws/access/?account=${ACCOUNT}&grant=apigateway%2Csecurityhub`);
  await shot(page, "aws-run-question");

  await q.getByTestId("aws-grant-export").click();
  await page.getByLabel("Where is the export? (optional)").fill("Attached to the Jira ticket as routes.json");
  await page.getByRole("button", { name: "Send and continue" }).click();
  await expect.poll(() => db.answers.length).toBe(1);
  expect(db.answers[0]).toEqual({
    answers: [{ question_id: "q1", answer: "I'll attach an export instead: Attached to the Jira ticket as routes.json" }],
  });

  // The grant button opens the access page with both ticked.
  await page.goto(`/settings/integrations/aws/access/?account=${ACCOUNT}&grant=apigateway%2Csecurityhub`);
  await expect(page.getByRole("checkbox", { name: "Security Hub findings" })).toBeChecked();
});
