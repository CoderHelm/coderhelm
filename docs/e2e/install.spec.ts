// The browser install guide (/self-host/install/) end to end, with the AWS
// progress file, the install's own endpoints and GitHub mocked: the happy
// path, every failure with its fix, and resume. E2E_SHOTS=<dir> also saves
// a screenshot of every screen at 1440 and 390 wide.
import { expect, test, type Page, type Route } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const INSTALL = 'https://d111test.cloudfront.net';
const DOMAIN = 'https://coderhelm.example.com';
const SITE = `http://localhost:${process.env.E2E_PORT ?? 3460}`;
const SHOTS = process.env.E2E_SHOTS;
const CORS = { 'access-control-allow-origin': '*' };
const ID = 'abcd1234efgh5678';
const TOKEN = 'Tk'.repeat(20);

type Json = Record<string, unknown>;
interface Mock {
  status: Json | null;
  setup: Json | number | null;
  /** The install's answer on the person's own domain, once it is live there (default: the same). */
  domainSetup?: Json | number | null;
  posted?: string;
  requests: string[];
  /** launch/latest.json: readable (default) or not (403, as the bucket answers for a missing key). */
  latest?: 'ok' | 'unreadable';
  /** GitHub's releases/latest tag, or null for "no release" (404). */
  githubTag?: string | null;
  /** Release templates in the bucket (default: v0.7.0's). */
  templates?: string[];
  /** CoderHelm's copy of the progress (hybrid): undefined or null = no report yet, as for an older release. */
  hosted?: Json | null;
  /** Bodies the guide sent to CoderHelm's progress routes. */
  progressCalls?: { path: string; body: Json }[];
}

/**
 * The install's GET /api/setup/status in its exact shape
 * (docs/self-host/check-your-install.md): no ids or URLs, the guide makes
 * its own links. Overrides are per check id.
 */
const LABELS: Record<string, string> = {
  api: 'CoderHelm answers', github_app: 'GitHub App created', github_installed: 'GitHub App installed on your repositories',
  models: 'Claude access', email: 'Email', admin: 'First admin signed up',
  domain: 'Your domain', updates: 'Automatic updates',
};
/** The optional checks a newer install adds after email (domain, Google sign-in, updates). */
function withOptional(doc: Json, domain: Json = { status: 'skip', code: 'none' }, more: Record<string, Json> = {}) {
  const checks = [...(doc.checks as Json[])];
  const at = checks.findIndex((c) => c.id === 'admin');
  const add = [
    { id: 'domain', label: LABELS.domain, required: false, ...domain },
    { id: 'updates', label: LABELS.updates, status: 'skip', code: 'auto_off', required: false, ...(more.updates ?? {}) },
  ];
  checks.splice(at, 0, ...add);
  return { ...doc, checks };
}
const RECORDS = [
  { purpose: 'certificate', name: '_a1b2c3.coderhelm.example.com', type: 'CNAME', value: '_d4e5f6.xyz.acm-validations.aws' },
  { purpose: 'address', name: 'coderhelm.example.com', type: 'CNAME', value: 'd111test.cloudfront.net' },
];
const EXTERNAL = { hostname: 'coderhelm.example.com', mode: 'external', state: 'validating', records: RECORDS };
function setupDoc(over: Record<string, Json> = {}, extra: Json = {}) {
  const base: Json[] = [
    { id: 'api', status: 'pass', code: 'ok' },
    { id: 'github_app', status: 'pass', code: 'ok' },
    { id: 'github_installed', status: 'pass', code: 'ok' },
    { id: 'models', status: 'pass', code: 'ok' },
    { id: 'email', status: 'warn', code: 'sandbox', required: false },
    { id: 'admin', status: 'wait', code: 'not_signed_up' },
  ];
  const checks = base.map((c) => {
    const o = { ...(over[c.id as string] ?? {}) };
    delete o.detail;
    return { id: c.id, label: LABELS[c.id as string], ...c, ...o };
  });
  const manifest = (over.github_app?.status ?? 'pass') !== 'pass' && over.github_app?.code !== 'missing_no_setup_key';
  return { schema: 1, service: 'coderhelm', self_hosted: true, setup_open: true, version: 'v0.7.0', checked_at: '2026-10-25T12:00:00Z', ready: false, github_manifest_ready: manifest, checks, ...extra };
}
const CLOSED = { schema: 1, service: 'coderhelm', self_hosted: true, setup_open: false, version: 'v0.7.0', ready: true, github_manifest_ready: false, checks: [{ id: 'admin', label: 'First admin signed up', status: 'pass', code: 'ok' }] };
const NO_APP = { github_app: { status: 'fail', code: 'missing' }, github_installed: { status: 'wait', code: 'needs_app' } };

/** Picks how CoderHelm calls Claude, which the guide asks before Launch (no default). */
async function pickModels(page: Page, id: 'bedrock' | 'anthropic' = 'bedrock') {
  const r = page.locator(`[data-provider="${id}"] input`);
  if ((await r.count()) && !(await r.isChecked())) await r.check();
}

async function mock(page: Page, m: Mock) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__CH_POLL_MS = 150;
    w.__CH_NO_SIGN_MS = 1200;
    w.__CH_NOT_ANSWERING_MS = 1200;
    w.__opened = [];
    window.open = ((u: string) => {
      (w.__opened as string[]).push(u);
      return null;
    }) as typeof window.open;
  });
  page.on('request', (r) => m.requests.push(r.url()));
  await page.route('https://coderhelm-public.s3.amazonaws.com/launch/latest.json', (r) =>
    m.latest === 'unreadable'
      ? r.fulfill({ status: 403, body: 'AccessDenied', headers: CORS })
      : r.fulfill({ json: { version: 'v0.7.0', templateUrl: 'https://coderhelm-public.s3.amazonaws.com/launch/v0.7.0/coderhelm.json' }, headers: CORS }),
  );
  // The bucket answers 403 for a key that isn't there.
  await page.route(/^https:\/\/coderhelm-public\.s3\.amazonaws\.com\/launch\/(v[^/]+)\/coderhelm\.json$/, (r) => {
    const v = /\/launch\/(v[^/]+)\//.exec(r.request().url())![1];
    return (m.templates ?? ['v0.7.0']).includes(v)
      ? r.fulfill({ status: 200, contentType: 'text/yaml', body: 'AWSTemplateFormatVersion: 2010-09-09\n', headers: CORS })
      : r.fulfill({ status: 403, body: 'AccessDenied', headers: CORS });
  });
  await page.route('https://api.github.com/repos/CoderHelm/coderhelm-platform/releases/latest', (r) =>
    m.githubTag
      ? r.fulfill({ json: { tag_name: m.githubTag }, headers: CORS })
      : r.fulfill({ status: 404, json: { message: 'Not Found' }, headers: CORS }),
  );
  await page.route(/^https:\/\/coderhelm-setup-[a-z0-9]{16}\.s3\.[a-z0-9-]+\.amazonaws\.com\/status\.json/, (r) =>
    m.status ? r.fulfill({ json: m.status, headers: CORS }) : r.fulfill({ status: 403, body: 'AccessDenied', headers: CORS }),
  );
  // CoderHelm's progress routes (routes::install_progress in coderhelm-platform).
  await page.route(/^https:\/\/api\.coderhelm\.com\/api\/install-progress(\/.*)?$/, (r) => {
    const path = new URL(r.request().url()).pathname;
    (m.progressCalls ??= []).push({ path, body: JSON.parse(r.request().postData() ?? '{}') });
    if (path.endsWith('/read')) return r.fulfill({ json: { doc: m.hosted ?? null }, headers: CORS });
    return r.fulfill({ status: 201, body: '', headers: CORS });
  });
  await page.route(`${INSTALL}/api/setup/status**`, (r) => {
    if (m.setup === null) return r.abort('connectionrefused');
    if (typeof m.setup === 'number') return r.fulfill({ status: m.setup, body: '', headers: CORS });
    return r.fulfill({ json: m.setup, headers: CORS });
  });
  await page.route(`${DOMAIN}/api/setup/status**`, (r) => {
    const v = m.domainSetup === undefined ? m.setup : m.domainSetup;
    if (v === null) return r.abort('connectionrefused');
    if (typeof v === 'number') return r.fulfill({ status: v, body: '', headers: CORS });
    return r.fulfill({ json: v, headers: CORS });
  });
  // GitHub's manifest flow: the form post, then GitHub's redirect to the
  // install, then the install's redirect back to the guide.
  await page.route('https://github.com/settings/apps/new**', async (r: Route) => {
    m.posted = r.request().postData() ?? '';
    const state = new URL(r.request().url()).searchParams.get('state');
    // (A page that moves on, rather than a 302: redirects the browser follows skip page.route.)
    const next = `${INSTALL}/api/setup/github/callback?code=abc123def456&state=${state}`;
    await r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(next)})</script>` });
  });
  await page.route(`${INSTALL}/api/setup/github/callback**`, (r) => {
    m.setup = setupDoc({ github_installed: { status: 'wait', code: 'not_installed' } });
    const back = `${SITE}/self-host/install/?github=created&app=coderhelm-prod-abcd`;
    return r.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(back)})</script>` });
  });
}

/** Opens the guide already launched (as if this browser had started an install). */
async function seeded(page: Page, m: Mock, over: Json = {}) {
  await mock(page, m);
  const state = {
    statusId: ID, setupToken: TOKEN, region: 'us-east-1', stage: 'prod', email: 'ada@example.com', provider: 'bedrock', org: '',
    version: 'v0.7.0', url: '', launchedAt: Date.now() - 6 * 60_000, attempt: 1, ...over,
  };
  await page.addInitScript((s) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem(`coderhelm-install:${s.statusId}`, JSON.stringify(s));
      localStorage.setItem('coderhelm-install:last', s.statusId);
      sessionStorage.setItem('seeded', '1');
    }
  }, state);
  await page.goto('/self-host/install/');
}

const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: string[] }).__opened);
const newMock = (over: Partial<Mock> = {}): Mock => ({ status: null, setup: null, requests: [], ...over });

/** Only AWS, GitHub, the install and this site: never CoderHelm's hosted servers. */
function assertPrivate(m: Mock) {
  for (const u of m.requests) {
    const h = new URL(u).hostname;
    // CoderHelm only for the hybrid guide's progress, never anything else.
    if (h === 'api.coderhelm.com' && new URL(u).pathname.startsWith('/api/install-progress')) continue;
    const ok = h === 'localhost' || h.endsWith('.amazonaws.com') || h === 'github.com' || h === 'api.github.com' || h === new URL(INSTALL).hostname || h === new URL(DOMAIN).hostname;
    expect(ok, `unexpected request to ${u}`).toBe(true);
  }
}

async function shot(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
}

test('happy path: launch, follow the install, GitHub, models, ready', async ({ page }) => {
  const m = newMock();
  await mock(page, m);
  await page.goto('/self-host/install/');
  // A new guide starts on hybrid; this test follows the fully private guide.
  await page.locator('[data-setup="private"]').click();
  await expect(page.getByTestId('step-title')).toHaveText('Install CoderHelm in your AWS account');
  await expect(page.getByTestId('privacy')).toContainText('Nothing you type and nothing about your install is sent to CoderHelm or Google.');

  // Validation speaks plainly, then the console opens with everything filled in.
  await pickModels(page);
  await page.getByTestId('launch').click();
  await expect(page.getByText('Enter the email you will sign in with.')).toBeVisible();
  await page.getByLabel('Your email').fill('ada@example.com');
  await page.getByLabel('AWS region').selectOption('eu-west-1');
  await pickModels(page);
  await page.getByTestId('launch').click();
  const [link] = await opened(page);
  const u = new URL(link);
  expect(u.hostname).toBe('eu-west-1.console.aws.amazon.com');
  const q = new URLSearchParams(u.hash.split('?')[1]);
  expect(u.hash).toContain('#/stacks/create/review?');
  expect(q.get('templateURL')).toBe('https://coderhelm-public.s3.amazonaws.com/launch/v0.7.0/coderhelm.json');
  expect(q.get('param_AdminEmail')).toBe('ada@example.com');
  expect(q.get('param_StatusId')).toMatch(/^[a-z0-9]{16}$/);
  expect(q.get('param_SetupToken')).toMatch(/^[A-Za-z0-9]{40}$/);

  // Waiting for the person to press Create stack.
  await expect(page.getByTestId('step-title')).toHaveText('Waiting for AWS');
  await expect(page.getByText('I acknowledge that AWS CloudFormation might create IAM resources')).toBeVisible();
  // The address bar can resume this install, and holds no secret.
  expect(page.url()).toContain(`id=${q.get('param_StatusId')}`);
  expect(page.url()).not.toContain(q.get('param_SetupToken')!);

  m.status = { schema: 1, phase: 'starting', message: 'Starting the installer' };
  await expect(page.getByTestId('step-title')).toHaveText('Creating your CoderHelm');
  await expect(page.locator('[data-row-status]').nth(0)).toHaveAttribute('data-row-status', 'pass');
  m.status = { schema: 1, phase: 'deploying', step: 3, steps: 10 };
  await expect(page.getByText('Part 3 of 10')).toBeVisible();
  m.status = { schema: 1, phase: 'done', url: INSTALL, step: 10, steps: 10 };
  m.setup = setupDoc(NO_APP);

  // Your data: start fresh by default, nothing to fill in.
  await expect(page.getByTestId('screen-data')).toBeVisible();
  await expect(page.getByTestId('data-fresh')).toBeChecked();
  await expect(page.getByTestId('data-move-panel')).toHaveCount(0);
  // Moving a team: a link to hosted CoderHelm's request page with only the install's details.
  await page.getByTestId('data-move').click();
  await expect(page.getByTestId('data-no-secrets')).toBeVisible();
  const ask = new URL((await page.getByTestId('data-open-request').getAttribute('href'))!);
  expect(ask.origin + ask.pathname).toBe('https://app.coderhelm.com/support/move/');
  expect([...ask.searchParams.keys()].sort()).toEqual(['address', 'region', 'stage']);
  expect(ask.searchParams.get('address')).toBe(new URL(INSTALL).origin);
  expect(ask.toString()).not.toContain('ada');
  await expect(page.getByTestId('data-next').locator('li')).toHaveCount(5);
  // The guide goes on without waiting for the request.
  await page.getByTestId('data-fresh').click();
  await page.getByTestId('data-continue').click();

  // GitHub: the manifest goes to GitHub; GitHub's code goes to the install.
  await expect(page.getByTestId('screen-github')).toBeVisible();
  await expect(page.getByTestId('step-title')).toHaveText('Connect GitHub');
  await page.getByTestId('create-app').click();
  await expect(page.getByText('GitHub App created. Its keys went straight to your CoderHelm.')).toBeVisible();
  const manifest = JSON.parse(new URLSearchParams(m.posted!).get('manifest')!);
  expect(manifest.redirect_url).toBe(`${INSTALL}/api/setup/github/callback`);
  expect(manifest.hook_attributes.url).toBe(`${INSTALL}/webhooks/github`);
  expect(manifest.default_permissions.workflows).toBe('write');
  await expect(page.getByTestId('step-title')).toHaveText('Install the app on your repositories');
  await expect(page.getByTestId('install-app')).toHaveAttribute('href', 'https://github.com/apps/coderhelm-prod-abcd/installations/new');

  // Installed; Bedrock needs the one-time form.
  m.setup = setupDoc({
    models: { status: 'fail', code: 'use_case_required', detail: { provider: 'bedrock', region: 'eu-west-1', console_url: 'https://eu-west-1.console.aws.amazon.com/bedrock/home?region=eu-west-1#/providers?provider=anthropic',
      models: [{ id: 'eu.anthropic.claude-sonnet-4-5-20250929-v1:0', status: 'fail', code: 'use_case_required' }] } },
  });
  await expect(page.getByTestId('screen-models')).toBeVisible();
  await expect(page.getByTestId('models-status')).toContainText('AWS needs a one-time form');
  await expect(page.getByTestId('models-status')).toHaveAttribute('data-tone', 'todo');
  await expect(page.getByTestId('models-status')).toContainText('eu.anthropic.claude-opus-5-5');
  await expect(page.getByTestId('open-bedrock')).toHaveAttribute('href', /bedrock\/home\?region=eu-west-1/);

  // Access granted: ready, with the first sign-in.
  m.setup = setupDoc();
  await expect(page.getByTestId('step-title')).toHaveText('Your CoderHelm is ready');
  await expect(page.getByTestId('admin-email')).toHaveText('ada@example.com');
  await expect(page.getByTestId('open-coderhelm')).toHaveAttribute('href', `${INSTALL}/?signup=1`);
  await expect(page.getByTestId('optional-setup').locator('[data-optional="email"]')).toHaveAttribute('data-state', 'todo');
  await expect(page.getByTestId('waiting-signup')).toBeVisible();
  m.setup = setupDoc({ admin: { status: 'pass', code: 'ok' } });
  await expect(page.getByTestId('complete')).toContainText('Setup is complete.');
  assertPrivate(m);
});

test('a long part shows its resources done, and the guide reads at once when the tab comes back', async ({ page }) => {
  const m = newMock({ status: { schema: 1, phase: 'deploying', step: 3, steps: 10, part: { name: 'API', done: 18, total: 41 } } });
  // Slow polling (kept over mock()'s fast one): only coming back to the tab can show the next count in time.
  await page.addInitScript(() => {
    Object.defineProperty(window, '__CH_POLL_MS', { get: () => 600_000, set: () => {}, configurable: true });
  });
  await seeded(page, m);
  await expect(page.getByText('Part 3 of 10')).toBeVisible();
  await expect(page.getByTestId('part-progress')).toHaveText('· API: 18 of 41');
  m.status = { schema: 1, phase: 'deploying', step: 3, steps: 10, part: { name: 'API', done: 33, total: 41 } };
  await page.waitForTimeout(500);
  await expect(page.getByTestId('part-progress')).toHaveText('· API: 18 of 41');
  const reads = m.requests.filter((u) => u.includes('/status.json')).length;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByTestId('part-progress')).toHaveText('· API: 33 of 41', { timeout: 2000 });
  expect(m.requests.filter((u) => u.includes('/status.json')).length).toBeGreaterThan(reads);
  // An older installer (no part): the part count alone.
  m.status = { schema: 1, phase: 'deploying', step: 4, steps: 10 };
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('Part 4 of 10')).toBeVisible();
  await expect(page.getByTestId('part-progress')).toHaveCount(0);
});

test('every control shows the hand cursor; a switched-off one shows not-allowed', async ({ page }) => {
  const cursor = (l: ReturnType<Page['getByTestId']>) => l.evaluate((el) => getComputedStyle(el).cursor);
  // Before launch: the Launch Stack (AWS) button, off while the release is checked, then on.
  const m = newMock();
  await mock(page, m);
  await page.goto('/self-host/install/');
  await pickModels(page);
  await expect(page.getByTestId('launch')).toBeEnabled();
  expect(await cursor(page.getByTestId('launch'))).toBe('pointer');
  await page.getByTestId('launch').evaluate((el) => el.setAttribute('disabled', ''));
  expect(await cursor(page.getByTestId('launch'))).toBe('not-allowed');
  for (const el of await page.locator('summary, a[role="button"]').all()) expect(await el.evaluate((e) => getComputedStyle(e).cursor)).toBe('pointer');

  // While it deploys: "I have my install's address" and Start over.
  const w = newMock({ status: { schema: 1, phase: 'deploying', step: 3, steps: 10 } });
  const p2 = await page.context().newPage();
  await seeded(p2, w);
  await expect(p2.getByText('Part 3 of 10')).toBeVisible();
  for (const id of ['paste-toggle', 'start-over-waiting']) expect(await cursor(p2.getByTestId(id)), id).toBe('pointer');
  await p2.close();

  // No progress file: Start over in the notice.
  const n = newMock();
  const p4 = await page.context().newPage();
  await seeded(p4, n, { launchedAt: Date.now() });
  await expect(p4.getByTestId('no-sign')).toBeVisible();
  expect(await cursor(p4.getByTestId('start-over-no-sign'))).toBe('pointer');
  await p4.close();

  // The domain step: Check again and "Use the AWS address for now".
  const d = newMock({ status: { schema: 1, phase: 'done', url: INSTALL, domain: EXTERNAL } });
  d.setup = withOptional(setupDoc(), { status: 'wait', code: 'validating' });
  const p3 = await page.context().newPage();
  await seeded(p3, d, { domainChoice: 'own', hostname: 'coderhelm.example.com' });
  await expect(p3.getByTestId('screen-domain')).toBeVisible();
  for (const id of ['check-again', 'skip-domain']) expect(await cursor(p3.getByTestId(id)), id).toBe('pointer');
  for (const el of await p3.locator('button:visible').all()) {
    const want = (await el.isDisabled()) ? 'not-allowed' : 'pointer';
    expect(await el.evaluate((e) => getComputedStyle(e).cursor), await el.innerText()).toBe(want);
  }
  await p3.close();
});

test('a failed install shows why, with the fix, and launches again under the same name once the stack is deleted', async ({ page }) => {
  const m = newMock({ status: { schema: 1, phase: 'failed', step: 4, steps: 10, message: 'Something with the same name is already in this account.', fix: 'Launch again with a different install name.', logUrl: 'https://us-east-1.console.aws.amazon.com/cloudwatch/home' } });
  await seeded(page, m);
  await expect(page.getByTestId('step-title')).toHaveText('The install stopped');
  await expect(page.getByTestId('failure')).toContainText('Something with the same name');
  await expect(page.getByTestId('failure')).toContainText('Launch again with a different install name.');
  await expect(page.getByTestId('delete-failed')).toContainText('Delete the stack coderhelm-prod');
  await expect(page.locator('[data-row-status="fail"]')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Open the log' })).toHaveAttribute('href', /cloudwatch/);
  await page.getByTestId('relaunch').click();
  const [link] = await opened(page);
  const q = new URLSearchParams(new URL(link).hash.split('?')[1]);
  expect(q.get('stackName')).toBe('coderhelm-prod');
  expect(q.get('param_StatusId')).not.toBe(ID);
  expect(q.get('param_SetupToken')).not.toBe(TOKEN);
});

test('no progress file (private by account policy): paste the URL and carry on', async ({ page }) => {
  const m = newMock();
  await seeded(page, m, { launchedAt: Date.now() });
  await expect(page.getByTestId('no-sign')).toBeVisible();
  await expect(page.getByTestId('no-sign')).toContainText('S3 Block Public Access');
  await page.getByLabel('Your install’s address').fill('not a url');
  await page.getByTestId('paste-use').click();
  await expect(page.getByText('doesn’t look like a web address')).toBeVisible();
  m.setup = setupDoc(NO_APP);
  await page.getByLabel('Your install’s address').fill(`{"install":"${INSTALL}"}`);
  await page.getByTestId('paste-use').click();
  await expect(page.getByTestId('screen-github')).toBeVisible();
});

test('a stuck install can be started over from where it waits', async ({ page }) => {
  const m = newMock();
  await seeded(page, m, { launchedAt: Date.now() });
  await expect(page.getByTestId('no-sign')).toBeVisible();
  page.once('dialog', (d) => void d.accept());
  await page.getByTestId('start-over-no-sign').click();
  await expect(page.getByTestId('screen-start')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('id')).not.toBe(ID);
  const kept = await page.evaluate((id) => [localStorage.getItem(`coderhelm-install:${id}`), localStorage.getItem('coderhelm-install:last')], ID);
  expect(kept[0]).toBeNull();
  expect(kept[1]).not.toBe(ID);
});

test('while waiting for AWS, Start over is next to Open AWS again', async ({ page }) => {
  const m = newMock();
  await seeded(page, m, { launchedAt: Date.now() });
  await expect(page.getByTestId('start-over-waiting')).toBeVisible();
});

test('deployed but not answering: keeps trying, then moves on', async ({ page }) => {
  const m = newMock({ status: { schema: 1, phase: 'done', url: INSTALL }, setup: 503 });
  await seeded(page, m);
  await expect(page.getByTestId('not-answering')).toBeVisible();
  await expect(page.locator('[data-row-status]').nth(3)).toHaveAttribute('data-row-status', 'active');
  // The page keeps asking; once the install answers it moves on by itself.
  m.setup = setupDoc(NO_APP);
  await expect(page.getByTestId('screen-github')).toBeVisible();
});

test('GitHub failures: a refused key, no setup key, a rejected app', async ({ page }) => {
  const m = newMock({ setup: setupDoc(NO_APP) });
  await seeded(page, m, { url: INSTALL });
  await page.goto('/self-host/install/?github=bad_state');
  await expect(page.getByTestId('github-outcome')).toContainText('did not recognize this request');

  // No setup key on the install: the terminal command, ready to copy.
  m.setup = setupDoc({ github_app: { status: 'fail', code: 'missing_no_setup_key' } }, { github_manifest_ready: false });
  await page.getByTestId('check-again').or(page.getByTestId('create-app')).first().waitFor();
  await page.reload();
  await expect(page.getByTestId('github-cli')).toBeVisible();
  await expect(page.getByTestId('cli-command')).toHaveText('npx -y github:CoderHelm/coderhelm-platform pull --stage prod --region us-east-1 && npx -y github:CoderHelm/coderhelm-platform github-app');

  // The app exists but GitHub rejects its key.
  m.setup = setupDoc({ github_installed: { status: 'fail', code: 'app_rejected' } });
  await page.getByTestId('check-again').click();
  await expect(page.locator('[data-row-status="fail"]')).toContainText('GitHub does not accept');
});

test('model failures each get their own fix', async ({ page }) => {
  const m = newMock({ setup: setupDoc({ models: { status: 'warn', code: 'subscription_pending', detail: { console_url: 'https://x.console.aws.amazon.com/bedrock/', models: [] } } }) });
  await seeded(page, m, { url: INSTALL });
  await expect(page.getByTestId('models-status')).toContainText('up to 15 minutes');
  await expect(page.getByTestId('open-bedrock')).toHaveCount(0);
  m.setup = setupDoc({ models: { status: 'fail', code: 'marketplace_failed', detail: { console_url: 'https://x.console.aws.amazon.com/bedrock/', models: [] } } });
  await page.getByTestId('check-again').click();
  await expect(page.getByTestId('models-status')).toContainText('payment method');
  await expect(page.getByTestId('models-status')).toHaveAttribute('data-tone', 'fail');
  m.setup = setupDoc({ models: { status: 'fail', code: 'not_available', detail: { models: [] } } });
  await page.getByTestId('check-again').click();
  await expect(page.getByTestId('models-status')).toContainText('not offered in this region');
});

test('resume: a refresh keeps the place; another device resumes from the link and the install', async ({ page, browser }) => {
  const m = newMock({ status: { schema: 1, phase: 'deploying', step: 5, steps: 10 } });
  await seeded(page, m);
  await expect(page.getByText('Part 5 of 10')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Part 5 of 10')).toBeVisible();
  expect(page.url()).toContain(`id=${ID}`);

  // The stack's InstallGuide output, opened on another device (no local memory).
  const other = await browser.newPage();
  const m2 = newMock({ status: { schema: 1, phase: 'done', url: INSTALL }, setup: setupDoc(NO_APP, { github_manifest_ready: true }) });
  await mock(other, m2);
  await other.goto(`/self-host/install/?id=${ID}&region=us-east-1&stage=prod`);
  await expect(other.getByTestId('screen-github')).toBeVisible();
  // Without this browser's setup key, the terminal command is offered instead.
  await expect(other.getByTestId('github-cli')).toBeVisible();
  await other.close();
});

test('before launch: what the stack creates in the AWS account, the risks behind a fold, and the full page', async ({ page }) => {
  const m = newMock();
  await mock(page, m);
  await page.goto('/self-host/install/');
  const panel = page.getByTestId('account-disclosure');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'What this creates in your AWS account' })).toBeVisible();
  // Above the button that opens AWS, so it is read first.
  const panelBox = await panel.boundingBox();
  const launchBox = await page.getByTestId('launch').boundingBox();
  expect(panelBox && launchBox && panelBox.y + panelBox.height <= launchBox.y).toBeTruthy();
  await expect(panel).toContainText('One CloudFormation stack, coderhelm-prod, that holds the whole install as nested stacks.');
  // What a one-stack release ships: a boundary, a release bucket checked against the template, a helper, no standing deploy role.
  await expect(panel.getByTestId('disclosure-boundary')).toContainText('A permissions boundary, coderhelm-prod-boundary-stack, on every role CoderHelm creates.');
  await expect(panel.getByTestId('disclosure-boundary')).toContainText('Roles can only be created with it, and it can\'t be removed.');
  await expect(panel.getByTestId('disclosure-release')).toContainText('checked against the SHA-256 written in the signed template');
  await expect(panel.getByTestId('disclosure-helper')).toContainText('its code inside the template');
  await expect(panel.getByTestId('disclosure-deploy-role')).toContainText('One deploy role, and no installer build or CDK bootstrap.');
  await expect(panel.getByTestId('disclosure-deploy-role')).toContainText('coderhelm-prod-deploy-stack');
  await expect(panel).not.toContainText('CodeBuild');
  // Nothing on the install page claims the old admin installer.
  expect(await page.locator('body').textContent()).not.toContain('AdministratorAccess');
  await expect(panel).toContainText('No progress bucket and nothing public');
  await expect(panel).toContainText('No access for CoderHelm the company.');
  // The risks are folded until asked for, then name each one.
  const risks = panel.getByTestId('disclosure-risks');
  await expect(risks).toBeHidden();
  await panel.getByText('Risks and how to reduce them').click();
  await expect(risks).toBeVisible();
  for (const t of [
    'CoderHelm can act within its boundary.',
    'A malicious release could change CoderHelm.',
    'Deleting the stack keeps your data unless you say otherwise.',
    'Nothing in your account is public.',
    'The AWS link holds your one-time setup key.',
  ]) await expect(risks).toContainText(t);
  await expect(risks).toContainText('Automatic updates are off unless you turn them on in More options.');
  await expect(risks).toContainText('public progress bucket is deleted on the first update');
  // The full page, with every resource, role, risk and how to remove it.
  const link = panel.getByTestId('disclosure-page');
  await expect(link).toHaveAttribute('href', '/self-host/aws-account/');
  await link.click();
  await expect(page).toHaveURL(/\/self-host\/aws-account\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('What CoderHelm does in your AWS account');
  expect(await page.locator('body').textContent()).not.toContain('AdministratorAccess');
  for (const h of ['What gets created', 'What CoderHelm the company can do', 'Risks and how to reduce them', 'Remove everything', 'Installed before one-stack releases']) {
    await expect(page.getByRole('heading', { level: 2, name: h })).toBeVisible();
  }
});

test('the account panel fits a phone and says hybrid adds no AWS access', async ({ page }) => {
  const m = newMock();
  const h = newHybrid();
  await mock(page, m);
  await mockHybrid(page, h);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto('/self-host/install/');
  await page.locator('[data-setup="hybrid"]').click();
  const panel = page.getByTestId('account-disclosure');
  await expect(panel).toContainText('Hybrid adds no AWS access either');
  await expect(panel.getByRole('link', { name: 'what CoderHelm sees' })).toHaveAttribute('href', '/self-host/hybrid/#trust-model');
  await panel.getByText('Risks and how to reduce them').click();
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(360);
  const box = await panel.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 360).toBeTruthy();
});

test('once someone has signed up (setup window closed), the guide shows the install as ready', async ({ page }) => {
  const m = newMock({ setup: setupDoc(NO_APP) });
  await seeded(page, m, { url: INSTALL });
  await expect(page.getByTestId('screen-github')).toBeVisible();
  m.setup = CLOSED;
  await expect(page.getByTestId('step-title')).toHaveText('Your CoderHelm is ready');
});

test('more options: the name in your AWS account is explained, checked in one sentence and named in the stack', async ({ page }) => {
  const m = newMock();
  await mock(page, m);
  await page.goto('/self-host/install/');
  // A new guide starts on hybrid; this test follows the fully private guide.
  await page.locator('[data-setup="private"]').click();
  await page.getByLabel('Your email').fill('ada@example.com');
  await page.getByRole('button', { name: 'More options' }).click();
  const name = page.getByLabel('Name in your AWS account');
  await expect(name).toHaveValue('prod');
  await expect(page.getByText('Names the AWS resources this install creates, so you can find them in the AWS console. Keep it unless this AWS account already has a CoderHelm; each install in one account needs its own name.')).toBeVisible();
  await expect(page.getByText('Install name')).toHaveCount(0);
  await name.fill('2nd_install');
  await pickModels(page);
  await page.getByTestId('launch').click();
  await expect(page.getByText('Use 1 to 20 lowercase letters or digits, starting with a letter (no hyphens).')).toBeVisible();
  expect(await opened(page)).toEqual([]);
  await name.fill('helmtwo');
  await page.getByText('What happens in AWS').click();
  await expect(page.getByText('Everything it creates is named after the name in your AWS account, helmtwo: the stack is coderhelm-helmtwo')).toBeVisible();
  await pickModels(page);
  await page.getByTestId('launch').click();
  const [link] = await opened(page);
  expect(new URLSearchParams(new URL(link).hash.split('?')[1]).get('param_Stage')).toBe('helmtwo');
  await page.getByText('What is happening').click();
  await expect(page.getByText('Stack name: coderhelm-helmtwo (from the name in your AWS account, helmtwo)')).toBeVisible();
});

test('more options: domain, sender, sign-up and updates go to AWS; a bad hostname opens More options with the sentence', async ({ page }) => {
  const m = newMock();
  await mock(page, m);
  await page.goto('/self-host/install/');
  await page.getByLabel('Your email').fill('ada@example.com');
  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByLabel('My own domain').check();
  await page.getByLabel('Your domain').fill('coderhelm');
  await page.getByRole('button', { name: 'Fewer options' }).click();
  await pickModels(page);
  await page.getByTestId('launch').click();
  // The problem is inside More options: it opens, with the sentence.
  await expect(page.getByText('Enter a hostname such as coderhelm.example.com.')).toBeVisible();
  expect(await opened(page)).toEqual([]);
  await page.getByLabel('Your domain').fill('https://CoderHelm.example.com/');
  await page.getByLabel('Send email from').fill('helm@example.com');
  // One organization: the first admin adds everyone else in Team. Open joining isn't offered.
  const join = page.getByTestId('who-may-join');
  await expect(join).toContainText('nobody can sign up on their own');
  await expect(join).toContainText('add everyone else in Settings, Team');
  await expect(page.getByLabel('Anyone with an email at')).toHaveCount(0);
  await expect(page.getByLabel('Company email domain')).toHaveCount(0);
  await page.getByTestId('require-two-factor').check();
  await page.getByTestId('auto-update').check();
  await page.getByLabel('Day', { exact: true }).selectOption('daily');
  await page.getByLabel('Hour', { exact: true }).selectOption('02:00');
  await page.getByLabel('Time zone').fill('Europe/Berlin');
  await pickModels(page);
  await page.getByTestId('launch').click();
  const [link] = await opened(page);
  const q = new URLSearchParams(new URL(link).hash.split('?')[1]);
  expect(q.get('param_Hostname')).toBe('coderhelm.example.com');
  expect(q.get('param_EmailFrom')).toBe('helm@example.com');
  expect(q.get('param_SignupDomain')).toBeNull();
  expect(q.get('param_RequireTwoFactor')).toBe('on');
  expect(q.get('param_AutoUpdate')).toBe('on');
  expect(q.get('param_UpdateDay')).toBe('daily');
  expect(q.get('param_UpdateHour')).toBe('2');
  expect(q.get('param_UpdateTimezone')).toBe('Europe/Berlin');
  expect(q.get('param_EmailTransport')).toBeNull();
  // The steps now include the domain.
  await expect(page.getByRole('list', { name: 'Install steps' })).toContainText('Domain');
});

test('another DNS provider: the records to copy, a hint for the provider, each failure\'s fix, then the guide follows CoderHelm to the domain', async ({ page }) => {
  const m = newMock({ status: { schema: 1, phase: 'done', url: INSTALL, domain: EXTERNAL } });
  m.setup = withOptional(setupDoc(NO_APP), { status: 'wait', code: 'validating' });
  await seeded(page, m, { domainChoice: 'own', hostname: 'coderhelm.example.com' });
  await expect(page.getByTestId('screen-domain')).toBeVisible();
  await expect(page.getByTestId('step-title')).toHaveText('Point your domain at CoderHelm');
  await expect(page.getByTestId('domain-status')).toContainText('Waiting for the certificate record');
  await expect(page.getByTestId('record-certificate-name')).toHaveText('_a1b2c3.coderhelm.example.com');
  await expect(page.getByTestId('record-certificate-value')).toHaveText('_d4e5f6.xyz.acm-validations.aws');
  await expect(page.getByTestId('record-address-value')).toHaveText('d111test.cloudfront.net');
  await expect(page.getByTestId('record-certificate')).toContainText('_a1b2c3.coderhelm');
  await expect(page.locator('[data-testid="domain-progress"] [data-row-status]').first()).toHaveAttribute('data-row-status', 'active');
  // Where to add them, for the provider they pick.
  await page.getByTestId('dns-provider').selectOption('cloudflare');
  await expect(page.getByText('Set Proxy status to DNS only')).toBeVisible();
  await expect(page.getByTestId('open-provider')).toHaveAttribute('href', 'https://dash.cloudflare.com/');

  // A record with the wrong value, then CAA, each with its own fix.
  m.setup = withOptional(setupDoc(NO_APP), { status: 'fail', code: 'validation_wrong_value' });
  await page.getByTestId('check-again').click();
  await expect(page.getByTestId('domain-status')).toContainText('The certificate record has a different value');
  await expect(page.getByTestId('domain-status')).toHaveAttribute('data-tone', 'fail');
  await expect(page.locator('[data-testid="domain-progress"] [data-row-status="fail"]')).toHaveCount(1);
  m.setup = withOptional(setupDoc(NO_APP), { status: 'fail', code: 'caa_blocked' });
  await page.getByTestId('check-again').click();
  await expect(page.getByTestId('domain-status')).toContainText('0 issue "amazon.com"');
  m.setup = withOptional(setupDoc(NO_APP), { status: 'fail', code: 'cname_at_apex' });
  await page.getByTestId('check-again').click();
  await expect(page.getByTestId('domain-status')).toContainText('ALIAS or ANAME');

  // Issued, moving, then waiting for the address record.
  m.setup = withOptional(setupDoc(NO_APP), { status: 'wait', code: 'attaching' });
  await expect(page.getByTestId('domain-status')).toContainText('Moving CoderHelm to your domain');
  m.setup = withOptional(setupDoc(NO_APP), { status: 'wait', code: 'dns_missing' });
  await expect(page.getByTestId('domain-status')).toContainText('Waiting for the address record');
  // A refresh keeps the records (this browser remembers them).
  await page.reload();
  await expect(page.getByTestId('record-address-value')).toHaveText('d111test.cloudfront.net');

  // Live: the guide moves to the domain, and the GitHub App gets its URLs.
  m.setup = withOptional(setupDoc(NO_APP), { status: 'pass', code: 'ok' });
  await expect(page.getByTestId('screen-github')).toBeVisible();
  await expect.poll(() => page.url()).toContain(encodeURIComponent(DOMAIN));
  await page.getByTestId('create-app').click();
  const manifest = JSON.parse(new URLSearchParams(m.posted!).get('manifest')!);
  expect(manifest.hook_attributes.url).toBe(`${DOMAIN}/webhooks/github`);
  expect(manifest.redirect_url).toBe(`${DOMAIN}/api/setup/github/callback`);
  assertPrivate(m);
});

test('an older install that says route53: never claims CoderHelm adds records, shows where to find them', async ({ page }) => {
  const m = newMock({ status: { schema: 1, phase: 'done', url: DOMAIN, domain: { hostname: 'coderhelm.example.com', mode: 'route53', state: 'live', records: [] } } });
  m.setup = withOptional(setupDoc(NO_APP), { status: 'wait', code: 'dns_missing' });
  await seeded(page, m, { domainChoice: 'own', hostname: 'coderhelm.example.com' });
  await expect(page.getByTestId('step-title')).toHaveText('Point your domain at CoderHelm');
  await expect(page.getByTestId('screen-domain')).toContainText('CoderHelm never changes your DNS');
  await expect(page.getByTestId('domain-progress')).not.toContainText('Route 53');
  await expect(page.getByTestId('domain-no-records')).toBeVisible();
  m.setup = withOptional(setupDoc(NO_APP), { status: 'pass', code: 'ok' });
  await expect(page.getByTestId('screen-github')).toBeVisible();
});

test('skip the domain: finish on the AWS address, with the way back', async ({ page }) => {
  const m = newMock({ status: { schema: 1, phase: 'done', url: INSTALL, domain: EXTERNAL } });
  m.setup = withOptional(setupDoc(), { status: 'wait', code: 'validating' });
  await seeded(page, m, { domainChoice: 'own', hostname: 'coderhelm.example.com' });
  await expect(page.getByTestId('screen-domain')).toBeVisible();
  await page.getByTestId('skip-domain').click();
  await expect(page.getByTestId('screen-ready')).toBeVisible();
  await expect(page.getByTestId('domain-later')).toContainText('coderhelm.example.com');
  await page.getByTestId('back-to-domain').click();
  await expect(page.getByTestId('screen-domain')).toBeVisible();
});

test('a private progress file: the domain step says where the records are', async ({ page }) => {
  const m = newMock({ status: null });
  m.setup = withOptional(setupDoc(NO_APP), { status: 'wait', code: 'validating' });
  await seeded(page, m, { domainChoice: 'own', hostname: 'coderhelm.example.com', url: INSTALL });
  await expect(page.getByTestId('domain-no-records')).toContainText('Settings, System, Domain');
});

test('ready: the optional setup list, each with its check and one action', async ({ page }) => {
  const m = newMock({ setup: withOptional(setupDoc(), { status: 'skip', code: 'none' }, { updates: { status: 'pass', code: 'ok' } }) });
  await seeded(page, m, { url: INSTALL, region: 'eu-west-1' });
  await expect(page.getByTestId('screen-ready')).toBeVisible();
  const list = page.getByTestId('optional-setup');
  await expect(list.locator('[data-optional]')).toHaveCount(10);
  await expect(list.locator('[data-optional="optional_emails"]')).toContainText('Weekly summary email (off; turn on in Settings)');
  await expect(page.getByTestId('optional-optional_emails-action')).toHaveAttribute('href', `${INSTALL}/settings/emails/`);
  await expect(list.locator('[data-optional="domain"]')).toHaveAttribute('data-state', 'todo');
  await expect(page.getByTestId('optional-domain-action')).toHaveAttribute('href', `${INSTALL}/settings/system/#domain`);
  await expect(list.locator('[data-optional="email"]')).toHaveAttribute('data-state', 'todo');
  await expect(list.locator('[data-optional="email"]')).toContainText('Request production access');
  await expect(page.getByTestId('optional-email-action')).toHaveAttribute('href', 'https://eu-west-1.console.aws.amazon.com/ses/home?region=eu-west-1#/account');
  await expect(list.locator('[data-optional="updates"]')).toHaveAttribute('data-state', 'done');
  await expect(list.locator('[data-optional="backups"]')).toContainText('Done by the install');
  await expect(page.getByTestId('optional-invite-action')).toHaveAttribute('href', `${INSTALL}/settings/people/`);
  // Teams moving from the hosted service: a person helps, by email to support.
  const moving = page.getByTestId('screen-ready').getByTestId('moving-note');
  await expect(moving).toHaveText("Moving from CoderHelm cloud? Talk to us and we'll help move your data.");
  await expect(moving.getByRole('link', { name: 'Talk to us' })).toHaveAttribute('href', 'mailto:support@coderhelm.com?subject=Moving%20to%20self-hosted%20CoderHelm');
  assertPrivate(m);
});

test('screenshots of every screen at 1440 and 390', async ({ page }) => {
  test.skip(!SHOTS, 'set E2E_SHOTS=<dir> to save screenshots');
  test.setTimeout(120_000);
  for (const [w, h] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    const at = (n: string) => shot(page, `${w}-${n}`);
    const m = newMock();
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.context().clearCookies();
    await mock(page, m);
    await page.goto('/self-host/install/');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/self-host/install/');
    await at('01-start');
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByLabel('Your email').fill('ada@example.com');
    await at('02-start-more-options');
    await pickModels(page);
    await page.getByTestId('launch').click();
    await expect(page.getByTestId('step-title')).toHaveText('Waiting for AWS');
    await at('03-waiting-for-aws');
    m.status = { schema: 1, phase: 'deploying', step: 4, steps: 10 };
    await expect(page.getByText('Part 4 of 10')).toBeVisible();
    await at('04-deploying');
    m.status = { schema: 1, phase: 'failed', step: 4, steps: 10, message: 'Something with the same name is already in this account, probably from an earlier install with this install name.', fix: 'Launch again with a different install name, or delete the old CoderHelm stacks in CloudFormation first.', logUrl: 'https://x' };
    await expect(page.getByTestId('failure')).toBeVisible();
    await at('05-failed');
    m.status = { schema: 1, phase: 'done', url: INSTALL };
    m.setup = 503;
    await page.evaluate(() => localStorage.clear());
    await page.goto('/self-host/install/');
    await page.getByLabel('Your email').fill('ada@example.com');
    await pickModels(page);
    await page.getByTestId('launch').click();
    await expect(page.getByTestId('not-answering')).toBeVisible();
    await at('06-not-answering');
    m.setup = setupDoc(NO_APP);
    await expect(page.getByTestId('screen-github')).toBeVisible();
    await at('07-github');
    await page.getByTestId('create-app').click();
    await expect(page.getByTestId('install-app')).toBeVisible();
    await at('08-github-install-app');
    m.setup = setupDoc({ models: { status: 'fail', code: 'use_case_required', detail: { console_url: 'https://x', models: [{ id: 'us.anthropic.claude-sonnet-4-5-20250929-v1:0', status: 'fail' }, { id: 'us.anthropic.claude-haiku-4-5-20251001-v1:0', status: 'fail' }] } } });
    await expect(page.getByTestId('screen-models')).toBeVisible();
    await at('09-models');
    m.setup = setupDoc();
    await expect(page.getByTestId('screen-ready')).toBeVisible();
    await at('10-ready');
    m.setup = setupDoc(NO_APP, { github_manifest_ready: false });
    await page.goto('/self-host/install/?github=github_refused');
    await expect(page.getByTestId('github-outcome')).toBeVisible();
    await at('11-github-error-cli');
    // No progress file: the paste fallback.
    m.status = null;
    m.setup = null;
    await page.evaluate(() => localStorage.clear());
    await page.goto('/self-host/install/');
    await page.getByLabel('Your email').fill('ada@example.com');
    await pickModels(page);
    await page.getByTestId('launch').click();
    await expect(page.getByTestId('no-sign')).toBeVisible();
    await at('12-no-sign-paste');
    // Your own domain: the options, the records, a failure, an older install, optional setup.
    await page.evaluate(() => localStorage.clear());
    await page.goto('/self-host/install/');
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByLabel('My own domain').check();
    await page.getByLabel('Your domain').fill('coderhelm.example.com');
    await page.getByTestId('auto-update').check();
    await at('14-start-domain-options');
    await page.getByLabel('Your email').fill('ada@example.com');
    m.status = { schema: 1, phase: 'done', url: INSTALL, domain: EXTERNAL };
    m.setup = withOptional(setupDoc(NO_APP), { status: 'wait', code: 'validating' });
    await pickModels(page);
    await page.getByTestId('launch').click();
    await expect(page.getByTestId('screen-domain')).toBeVisible();
    await page.getByTestId('dns-provider').selectOption('godaddy');
    await at('15-domain-records');
    m.setup = withOptional(setupDoc(NO_APP), { status: 'fail', code: 'dns_wrong_value' });
    await page.getByTestId('check-again').click();
    await expect(page.getByTestId('domain-status')).toHaveAttribute('data-tone', 'fail');
    await at('16-domain-wrong-value');
    m.status = { schema: 1, phase: 'done', url: DOMAIN, domain: { hostname: 'coderhelm.example.com', mode: 'route53', state: 'live', records: [] } };
    m.setup = withOptional(setupDoc(NO_APP), { status: 'wait', code: 'attaching' });
    await page.evaluate(() => localStorage.clear());
    await page.goto('/self-host/install/');
    await page.getByRole('button', { name: 'More options' }).click();
    await page.getByLabel('My own domain').check();
    await page.getByLabel('Your domain').fill('coderhelm.example.com');
    await page.getByLabel('Your email').fill('ada@example.com');
    await pickModels(page);
    await page.getByTestId('launch').click();
    await expect(page.getByTestId('step-title')).toHaveText('Point your domain at CoderHelm');
    await at('17-domain-older-install');
    m.setup = withOptional(setupDoc(), { status: 'pass', code: 'ok' }, { updates: { status: 'pass', code: 'ok' } });
    await expect(page.getByTestId('screen-ready')).toBeVisible();
    await at('18-ready-optional-setup');
    // Back to the no-sign screen for the light-mode shots below.
    m.status = null;
    m.setup = null;
    await page.evaluate(() => localStorage.clear());
    await page.goto('/self-host/install/');
    await page.getByLabel('Your email').fill('ada@example.com');
    await pickModels(page);
    await page.getByTestId('launch').click();
    await expect(page.getByTestId('no-sign')).toBeVisible();
  }
  // Light mode: the status colors and the primary button keep their contrast.
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => localStorage.setItem('theme', 'light'));
  for (const [w, h] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.reload();
    await expect(page.getByTestId('no-sign')).toBeVisible();
    await shot(page, `${w}-13-light`);
  }
});

// ── Hybrid: a CoderHelm address and CoderHelm's GitHub App ───────────────

interface Hybrid {
  calls: { path: string; body: Json }[];
  /** Per path, a refusal to answer with ({status, code}), else ok. */
  refuse: Record<string, { status: number; code: string; error?: string } | undefined>;
}
const newHybrid = (): Hybrid => ({ calls: [], refuse: {} });
const REG_OK = { id: 'hybrid_registered', label: 'Registered with CoderHelm', status: 'pass', code: 'ok', required: false };
const nameCheck = (status: string, code: string) => ({ id: 'hybrid_name', label: 'Your CoderHelm address', status, code, required: false });
const HOSTED_GH = { github_app: { status: 'pass', code: 'hosted_app' }, github_installed: { status: 'fail', code: 'not_linked' } };
function withHybrid(doc: Json, ...checks: Json[]) {
  const list = [...(doc.checks as Json[])];
  list.splice(list.findIndex((c) => c.id === 'admin'), 0, ...checks);
  return { ...doc, checks: list };
}

async function mockHybrid(page: Page, h: Hybrid) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__CH_HYBRID_RETRY_MS = 50;
    w.__CH_NAME_DEBOUNCE_MS = 20;
  });
  await page.route('https://api.coderhelm.com/hybrid/names/**', (r) => {
    const name = decodeURIComponent(new URL(r.request().url()).pathname.split('/').pop() ?? '');
    if (name === 'admin') return r.fulfill({ json: { name, available: false, code: 'reserved', error: 'That name is reserved. Try another one.' }, headers: CORS });
    if (name === 'taken-co') return r.fulfill({ json: { name, available: false, code: 'taken', error: 'That name is taken. Try another one.' }, headers: CORS });
    return r.fulfill({ json: { name, hostname: `${name}.coderhelm.com`, available: true, code: 'ok', error: null }, headers: CORS });
  });
  await page.route(`${INSTALL}/api/setup/hybrid**`, (r) => {
    const p = new URL(r.request().url()).pathname.replace('/api/setup/hybrid', '');
    const body = JSON.parse(r.request().postData() ?? '{}');
    h.calls.push({ path: p, body });
    const no = h.refuse[p];
    if (no) return r.fulfill({ status: no.status, json: { code: no.code, error: no.error ?? 'Refused.' }, headers: CORS });
    if (p === '/github/link') return r.fulfill({ json: { state: 'hyb_x', install_url: 'https://github.com/apps/coderhelm/installations/new?state=hyb_x' }, headers: CORS });
    return r.fulfill({ json: { registered: true }, headers: CORS });
  });
}

const HYBRID_STATE = { setup: 'hybrid', domainChoice: 'coderhelm', coderhelmName: 'example-co', githubChoice: 'hosted', sharing: false, url: INSTALL };

test('hybrid: pick the setup, the name is checked as you type, and AWS opens with no domain to set up', async ({ page }) => {
  const m = newMock();
  const h = newHybrid();
  await mock(page, m);
  await mockHybrid(page, h);
  await page.goto('/self-host/install/');
  await expect(page.getByTestId('setup-choice')).toBeVisible();
  await page.locator('[data-setup="hybrid"]').click();
  await expect(page.getByTestId('hybrid-options')).toBeVisible();
  await expect(page.getByTestId('hosted-github')).toBeChecked();
  await expect(page.getByTestId('share-deliveries')).not.toBeChecked();
  const input = page.getByLabel('Your CoderHelm address name');
  await input.fill('ab');
  await expect(page.getByTestId('name-picker-status')).toHaveText('Not allowed: Use at least 3 characters.');
  await input.fill('admin');
  await expect(page.getByTestId('name-picker-status')).toHaveText('Reserved: That name is reserved. Try another one.');
  await expect(page.getByTestId('name-picker')).toHaveAttribute('data-name-state', 'reserved');
  await input.fill('taken-co');
  await expect(page.getByTestId('name-picker')).toHaveAttribute('data-name-state', 'taken');
  await expect(page.getByTestId('name-picker-status')).toHaveText('Taken: That name is taken. Try another one.');
  await input.fill('example-co');
  await expect(page.getByTestId('name-picker-status')).toHaveText('Available: example-co.coderhelm.com is free. It’s claimed for you once your install answers.');
  await expect(page.getByTestId('summary')).toContainText('example-co.coderhelm.com');
  await expect(page.getByTestId('summary')).toContainText('CoderHelm’s app');
  await expect(page.getByTestId('summary').getByTestId('moving-note').getByRole('link', { name: 'Talk to us' })).toHaveAttribute('href', /^mailto:support@coderhelm\.com\?subject=Moving/);
  await page.getByLabel('Your email').fill('ada@example.com');
  await pickModels(page);
  await page.getByTestId('launch').click();
  await expect(page.getByTestId('step-title')).toHaveText('Waiting for AWS');
  const [u] = await opened(page);
  const q = new URLSearchParams(new URL(u).hash.split('?')[1]);
  expect(q.get('param_Hostname')).toBeNull();
  // The steps for a CoderHelm address, with CoderHelm's Jira app (on by default).
  await expect(page.locator('[aria-label="Install steps"] > li')).toHaveCount(7);
  await expect(page.getByTestId('trust')).toContainText('GitHub and Jira events pass through CoderHelm');
});

test('hybrid: an empty or bad name stops the launch with the reason', async ({ page }) => {
  const m = newMock();
  await mock(page, m);
  await mockHybrid(page, newHybrid());
  await page.goto('/self-host/install/');
  await page.locator('[data-setup="hybrid"]').click();
  await page.getByLabel('Your email').fill('ada@example.com');
  await pickModels(page);
  await page.getByTestId('launch').click();
  await expect(page.getByTestId('name-picker-status')).toHaveText('Type a name, such as your company’s.');
  expect(await opened(page)).toHaveLength(0);
});

test('hybrid: "couldn’t check" only when the check really fails', async ({ page }) => {
  await mock(page, newMock());
  await mockHybrid(page, newHybrid());
  // A failed request (no answer), then an answer that isn't one: both "couldn't check".
  await page.route('https://api.coderhelm.com/hybrid/names/down-co', (r) => r.abort('connectionrefused'));
  await page.route('https://api.coderhelm.com/hybrid/names/odd-co', (r) => r.fulfill({ status: 502, body: 'Bad Gateway', headers: CORS }));
  await page.goto('/self-host/install/');
  await page.locator('[data-setup="hybrid"]').click();
  const input = page.getByLabel('Your CoderHelm address name');
  for (const name of ['down-co', 'odd-co']) {
    await input.fill(name);
    await expect(page.getByTestId('name-picker')).toHaveAttribute('data-name-state', 'offline');
    await expect(page.getByTestId('name-picker-status')).toContainText('Couldn’t check right now');
  }
  // A real answer is never "couldn't check".
  await input.fill('example-co');
  await expect(page.getByTestId('name-picker-verdict')).toHaveText('Available:');
  await expect(page.getByTestId('name-picker-status')).not.toContainText('Couldn’t check');
});

test('hybrid: registers, sends the choices and claims the name by itself, then follows the certificate', async ({ page }) => {
  const m = newMock({ setup: setupDoc(NO_APP) });
  const h = newHybrid();
  await mockHybrid(page, h);
  await seeded(page, m, HYBRID_STATE);
  await expect(page.getByTestId('screen-address')).toBeVisible();
  await expect(page.getByTestId('step-title')).toHaveText('Setting up example-co.coderhelm.com');
  await expect.poll(() => h.calls.map((c) => c.path)).toContain('/register');
  expect(h.calls[0].body.setup_token).toBe(TOKEN);
  m.setup = withHybrid(setupDoc(NO_APP), REG_OK);
  await expect.poll(() => h.calls.map((c) => c.path)).toContain('/name');
  const settings = h.calls.find((c) => c.path === '/settings')!;
  expect(settings.body).toMatchObject({ github_mode: 'hosted', sharing: { enabled: false, payloads: false } });
  // Every Other apps tool on CoderHelm's app, as the guide defaults them.
  expect(settings.body.apps).toEqual({ jira: 'coderhelm', notion: 'coderhelm', confluence: 'coderhelm', google_drive: 'coderhelm' });
  expect(h.calls.find((c) => c.path === '/name')!.body.name).toBe('example-co');
  m.setup = withHybrid(setupDoc(HOSTED_GH), REG_OK, nameCheck('wait', 'cert_pending'));
  await expect(page.getByTestId('address-status')).toContainText('Waiting for AWS to issue the certificate');
  await expect(page.getByTestId('address-progress').locator('[data-row-status]')).toHaveText([/Registered/, /reserved for you/, /Certificate issued/, /answers on example-co\.coderhelm\.com/]);
  await expect(page.getByTestId('address-progress').locator('[data-row-status="active"]')).toHaveCount(1);
  m.setup = withHybrid(setupDoc(HOSTED_GH), REG_OK, nameCheck('wait', 'attaching'));
  await expect(page.getByTestId('address-status')).toContainText('Moving CoderHelm to the address');
  m.setup = withHybrid(setupDoc(HOSTED_GH), REG_OK, nameCheck('pass', 'ok'));
  await expect(page.getByTestId('screen-github')).toBeVisible();
  await expect(page.getByTestId('step-title')).toHaveText('Install CoderHelm’s GitHub App');
});

test('hybrid: a taken name is picked again right on the page', async ({ page }) => {
  const m = newMock({ setup: withHybrid(setupDoc(NO_APP), REG_OK) });
  const h = newHybrid();
  h.refuse['/name'] = { status: 409, code: 'taken', error: 'That name is taken. Try another one.' };
  await mockHybrid(page, h);
  await seeded(page, m, HYBRID_STATE);
  await expect(page.getByTestId('rename')).toBeVisible();
  await expect(page.getByTestId('address-status')).toContainText('That name can’t be used');
  h.refuse['/name'] = undefined;
  await page.getByLabel('Another name').fill('example-two');
  await expect(page.getByTestId('rename-status')).toContainText('is free');
  await page.getByTestId('claim-name').click();
  await expect.poll(() => h.calls.filter((c) => c.path === '/name').map((c) => c.body.name)).toContain('example-two');
});

test('hybrid failures each say what to do: unreachable install, unreachable CoderHelm, a refused registration', async ({ page }) => {
  const m = newMock({ setup: withHybrid(setupDoc(NO_APP), { id: 'hybrid_registered', label: 'x', status: 'fail', code: 'proof_failed', required: false }) });
  const h = newHybrid();
  await mockHybrid(page, h);
  await seeded(page, m, HYBRID_STATE);
  await expect(page.getByTestId('address-status')).toContainText('CoderHelm can’t reach your install yet');
  await expect(page.getByTestId('address-progress').locator('[data-row-status="fail"]')).toHaveCount(1);
  // Asking again re-checks (the install proves itself on the next try).
  await expect.poll(() => h.calls.filter((c) => c.path === '').length).toBeGreaterThan(0);
  m.setup = setupDoc(NO_APP);
  h.refuse['/register'] = { status: 502, code: 'hosted_unreachable', error: 'CoderHelm’s servers didn’t answer.' };
  await page.getByTestId('check-again').click();
  await expect(page.getByTestId('hybrid-error')).toContainText('Your install can’t reach CoderHelm.');
  await expect(page.getByTestId('hybrid-error')).toContainText('api.coderhelm.com');
  // "Check again" and "Use the AWS address for now" show the hand cursor.
  for (const id of ['check-again', 'skip-address']) expect(await page.getByTestId(id).evaluate((e) => getComputedStyle(e).cursor), id).toBe('pointer');
  await page.getByTestId('skip-address').click();
  await expect(page.getByTestId('screen-github')).toBeVisible();
});

test('hybrid GitHub: install CoderHelm’s app and come back linked; refusals read plainly', async ({ page }) => {
  const m = newMock({ setup: withHybrid(setupDoc(HOSTED_GH), REG_OK, nameCheck('pass', 'ok')) });
  const h = newHybrid();
  await mockHybrid(page, h);
  let githubOpened = '';
  await page.route('https://github.com/apps/**', (r) => {
    githubOpened = r.request().url();
    return r.fulfill({ contentType: 'text/html', body: '<p>GitHub</p>' });
  });
  await seeded(page, m, HYBRID_STATE);
  await expect(page.getByTestId('github-hosted-progress').locator('[data-row-status]').first()).toHaveAttribute('data-row-status', 'pass');
  // A refused link says why.
  h.refuse['/github/link'] = { status: 502, code: 'broker_refused' };
  await page.getByTestId('install-hosted-app').click();
  await expect(page.getByTestId('hybrid-error')).toContainText('CoderHelm refused the request.');
  h.refuse['/github/link'] = { status: 401, code: 'signature_mismatch' };
  await page.getByTestId('install-hosted-app').click();
  await expect(page.getByTestId('hybrid-error')).toContainText('The keys on the two sides differ.');
  h.refuse['/github/link'] = undefined;
  await page.getByTestId('install-hosted-app').click();
  await page.waitForURL(/github\.com\/apps\/coderhelm\/installations\/new/);
  expect(githubOpened).toContain('github.com/apps/coderhelm/installations/new');
  const link = h.calls.filter((c) => c.path === '/github/link').pop()!;
  expect(String(link.body.return_url)).toContain('/self-host/install/?');
  expect(link.body.setup_token).toBe(TOKEN);
  // Back from GitHub: refused, then linked.
  await page.goto('/self-host/install/?hybrid_github=not_yours');
  await expect(page.getByTestId('hybrid-github-outcome')).toContainText('GitHub says that installation isn’t yours.');
  m.setup = withHybrid(setupDoc({ github_app: { status: 'pass', code: 'hosted_app' } }), REG_OK, nameCheck('pass', 'ok'));
  await page.goto('/self-host/install/?hybrid_github=linked');
  await expect(page.getByTestId('screen-ready')).toBeVisible();
});

for (const [label, viewport] of [['1440', { width: 1440, height: 1000 }], ['390', { width: 390, height: 844 }]] as const) {
  test(`hybrid GitHub at ${label}: the confirmation step is named, and the new refusals say what to do`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const m = newMock({ setup: withHybrid(setupDoc(HOSTED_GH), REG_OK, nameCheck('pass', 'ok')) });
    const h = newHybrid();
    await mockHybrid(page, h);
    await seeded(page, m, HYBRID_STATE);
    await expect(page.getByTestId('screen-github')).toContainText('check the address and press Link');
    for (const [outcome, title, fix] of [
      ['no_write_access', 'can\u2019t push to any repository in that installation', 'get write access on GitHub'],
      ['declined', 'you chose Cancel on CoderHelm\u2019s confirmation page', 'choose Link'],
      ['install_off', 'verified and active, so nothing was linked', 'Press Check again'],
    ] as const) {
      await page.goto(`/self-host/install/?hybrid_github=${outcome}`);
      const box = page.getByTestId('hybrid-github-outcome');
      await expect(box).toContainText(title);
      await expect(box).toContainText(fix);
      expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
}

test('hybrid GitHub: switching back to your own app is one click', async ({ page }) => {
  const m = newMock({ setup: withHybrid(setupDoc(HOSTED_GH), REG_OK, nameCheck('pass', 'ok')) });
  const h = newHybrid();
  await mockHybrid(page, h);
  await seeded(page, m, HYBRID_STATE);
  await page.getByTestId('use-own-app').click();
  await expect.poll(() => h.calls.filter((c) => c.path === '/settings').map((c) => c.body.github_mode)).toContain('own');
});

test('hybrid screenshots at 1440 and 390', async ({ page }) => {
  test.skip(!SHOTS, 'set E2E_SHOTS=<dir> to save screenshots');
  test.setTimeout(120_000);
  for (const [w, hgt] of [[1440, 900], [390, 844]] as const) {
    await page.setViewportSize({ width: w, height: hgt });
    const at = (n: string) => shot(page, `${w}-${n}`);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    const m = newMock();
    const h = newHybrid();
    await mock(page, m);
    await mockHybrid(page, h);
    await page.goto('/self-host/install/');
    await page.evaluate(() => localStorage.clear());
    await page.goto('/self-host/install/');
    await page.locator('[data-setup="hybrid"]').click();
    await page.getByLabel('Your CoderHelm address name').fill('example-co');
    await expect(page.getByTestId('name-picker-status')).toContainText('is free');
    await page.getByLabel('Your email').fill('ada@example.com');
    await at('19-start-hybrid');
    await page.getByLabel('Your CoderHelm address name').fill('taken-co');
    await expect(page.getByTestId('name-picker')).toHaveAttribute('data-name-state', 'taken');
    await at('20-start-name-taken');
    await page.getByLabel('Your CoderHelm address name').fill('example-co');
    m.status = { schema: 1, phase: 'deploying', step: 6, steps: 10 };
    await pickModels(page);
    await page.getByTestId('launch').click();
    await expect(page.getByText('Part 6 of 10')).toBeVisible();
    await at('21-hybrid-deploying');
    m.status = { schema: 1, phase: 'done', url: INSTALL };
    m.setup = withHybrid(setupDoc(HOSTED_GH), REG_OK, nameCheck('wait', 'cert_pending'));
    await expect(page.getByTestId('screen-address')).toBeVisible();
    await expect(page.getByTestId('address-status')).toContainText('certificate');
    await at('22-address-cert-pending');
    m.setup = withHybrid(setupDoc(NO_APP), { id: 'hybrid_registered', label: 'x', status: 'fail', code: 'proof_failed', required: false });
    await expect(page.getByTestId('address-status')).toContainText('reach your install');
    await at('23-address-unreachable');
    m.setup = withHybrid(setupDoc(HOSTED_GH), REG_OK, nameCheck('pass', 'ok'));
    await expect(page.getByTestId('screen-github')).toBeVisible();
    await at('24-github-hosted');
    h.refuse['/github/link'] = { status: 502, code: 'broker_refused' };
    await page.getByTestId('install-hosted-app').click();
    await expect(page.getByTestId('hybrid-error')).toBeVisible();
    await at('25-github-hosted-refused');
  }
});


// ── Hybrid: CoderHelm's Jira app ─────────────────────────────────────────

const JIRA_STATE = { ...HYBRID_STATE, jiraChoice: 'hosted' };
const jiraCheck = (status: string, code: string) => ({ id: 'hybrid_jira', label: 'Jira through CoderHelm', status, code, required: false });
const LINKED_GH = { github_app: { status: 'pass', code: 'hosted_app' } };
/** The install after sign-up: setup closed, the Jira check still reported (or not, by an older install). */
const closedWith = (...checks: Json[]) => ({ ...CLOSED, checks: [...checks, ...CLOSED.checks] });
const cursorOf = (l: ReturnType<Page['getByTestId']>) => l.evaluate((el) => getComputedStyle(el).cursor);

test('hybrid Jira: the toggle sits next to GitHub, on by default, can be turned off, and comes back with GitHub', async ({ page }) => {
  await mock(page, newMock());
  await mockHybrid(page, newHybrid());
  await page.goto('/self-host/install/');
  // A new guide starts on hybrid, with CoderHelm's GitHub App, Jira app and address.
  const jira = page.getByTestId('hosted-jira');
  await expect(jira).toBeChecked();
  await expect(page.getByTestId('hosted-github')).toBeChecked();
  await expect(page.locator('[data-setup="hybrid"] input[type="radio"]')).toBeChecked();
  // Fully private hides both; picking hybrid again brings them back on.
  await page.locator('[data-setup="private"]').click();
  await expect(page.getByTestId('hosted-jira')).toHaveCount(0);
  await page.locator('[data-setup="hybrid"]').click();
  const options = page.getByTestId('hybrid-options');
  await expect(jira).toBeChecked();
  await expect(options.locator('label')).toHaveText([/Use CoderHelm’s GitHub App/, /Use CoderHelm’s Jira app/, /Use CoderHelm’s apps \(easiest\)/, /Fully private/, /Share delivery data/]);
  await expect(options.locator('label').nth(1)).toContainText('your install never holds the app’s secret');
  await expect(options.locator('label').nth(1)).toContainText('Events come through CoderHelm, checked and re-signed');
  // The whole row is the control, with the hand cursor.
  expect(await options.locator('label').nth(1).evaluate((e) => getComputedStyle(e).cursor)).toBe('pointer');
  const steps = page.locator('[aria-label="Install steps"] > li');
  await expect(steps).toHaveCount(7);
  await expect(steps.nth(5)).toContainText('Jira');
  await options.locator('label').nth(1).click();
  await expect(jira).not.toBeChecked();
  await expect(steps).toHaveCount(6);
  await expect(page.getByTestId('trust')).toContainText('Hybrid: GitHub events pass through CoderHelm');
  // GitHub off leaves Jira as it is; GitHub on again turns Jira back on.
  await options.locator('label').nth(0).click();
  await expect(page.getByTestId('hosted-github')).not.toBeChecked();
  await expect(jira).not.toBeChecked();
  await options.locator('label').nth(0).click();
  await expect(jira).toBeChecked();
  // Fully private: no Jira app through CoderHelm.
  await page.locator('[data-setup="private"]').click();
  await expect(page.getByTestId('hosted-jira')).toHaveCount(0);
  await page.locator('[data-setup="hybrid"]').click();
  await expect(page.getByTestId('hosted-jira')).toBeChecked();
});

test('hybrid other apps: one choice, CoderHelm\u2019s apps by default, covering every tool and any added later', async ({ page }) => {
  await mock(page, newMock());
  await mockHybrid(page, newHybrid());
  await page.goto('/self-host/install/');
  const apps = page.getByTestId('apps-mode');
  await expect(page.getByTestId('apps-mode-coderhelm')).toBeChecked();
  await expect(page.getByTestId('apps-mode-private')).not.toBeChecked();
  // One line per option; the tools are named once, Figma among them.
  await expect(apps.locator('label').nth(0)).toContainText('Jira, Notion, Confluence, Google Drive, Figma and any app CoderHelm adds later');
  await expect(apps.locator('label').nth(1)).toContainText('No sign-in or tool traffic goes through CoderHelm');
  // No per-tool toggles any more.
  for (const id of ['notion', 'confluence', 'google_drive', 'figma']) await expect(page.getByTestId(`hosted-${id}`)).toHaveCount(0);
  // Fully private hides the Jira link too; CoderHelm's apps brings it back (off).
  await page.getByTestId('apps-mode-private').check();
  await expect(page.getByTestId('hosted-jira')).toHaveCount(0);
  await page.getByTestId('apps-mode-coderhelm').check();
  await expect(page.getByTestId('hosted-jira')).not.toBeChecked();
  // The private setup hides the whole block; hybrid again starts on CoderHelm's apps.
  await page.locator('[data-setup="private"]').click();
  await expect(apps).toHaveCount(0);
  await page.locator('[data-setup="hybrid"]').click();
  await expect(page.getByTestId('apps-mode-coderhelm')).toBeChecked();
});

test('hybrid other apps: the choice is applied as the install registers, with the per-tool copy for an older install', async ({ page, browser }) => {
  const m = newMock({ setup: withHybrid(setupDoc(NO_APP), REG_OK) });
  const h = newHybrid();
  await mockHybrid(page, h);
  await seeded(page, m, { ...JIRA_STATE, appsMode: 'private' });
  await expect.poll(() => h.calls.find((c) => c.path === '/settings')?.body).toMatchObject({ apps_mode: 'private', apps: { jira: 'own', notion: 'own', confluence: 'own', google_drive: 'own' } });
  expect(h.calls.find((c) => c.path === '/settings')!.body.jira_link).toBeUndefined();

  // A guide saved with the per-tool choices: any tool on means CoderHelm's apps.
  const p2 = await browser.newPage();
  const m2 = newMock({ setup: withHybrid(setupDoc(NO_APP), REG_OK) });
  const h2 = newHybrid();
  await mockHybrid(p2, h2);
  await seeded(p2, m2, { ...JIRA_STATE, jiraChoice: 'own', appChoices: { notion: 'hosted', confluence: 'own', google_drive: 'own' } });
  await expect.poll(() => h2.calls.find((c) => c.path === '/settings')?.body).toMatchObject({ apps_mode: 'coderhelm', apps: { jira: 'coderhelm', notion: 'coderhelm', confluence: 'coderhelm', google_drive: 'coderhelm' } });
  await p2.close();

  // All off: fully private.
  const p3 = await browser.newPage();
  const m3 = newMock({ setup: withHybrid(setupDoc(NO_APP), REG_OK) });
  const h3 = newHybrid();
  await mockHybrid(p3, h3);
  await seeded(p3, m3, { ...JIRA_STATE, jiraChoice: 'own', appChoices: { notion: 'own', confluence: 'own', google_drive: 'own' } });
  await expect.poll(() => h3.calls.find((c) => c.path === '/settings')?.body?.apps_mode).toBe('private');
  await p3.close();
});

test('hybrid Jira: the guide turns on Link through CoderHelm with the setup key, and only when chosen', async ({ page, browser }) => {
  const m = newMock({ setup: withHybrid(setupDoc(NO_APP), REG_OK) });
  const h = newHybrid();
  await mockHybrid(page, h);
  await seeded(page, m, JIRA_STATE);
  await expect.poll(() => h.calls.find((c) => c.path === '/settings')?.body).toMatchObject({ setup_token: TOKEN, github_mode: 'hosted', jira_link: true });

  const p2 = await browser.newPage();
  const m2 = newMock({ setup: withHybrid(setupDoc(NO_APP), REG_OK) });
  const h2 = newHybrid();
  await mockHybrid(p2, h2);
  await seeded(p2, m2, { ...JIRA_STATE, jiraChoice: 'own' });
  await expect.poll(() => h2.calls.some((c) => c.path === '/settings')).toBe(true);
  expect(h2.calls.find((c) => c.path === '/settings')!.body.jira_link).toBeUndefined();
  await p2.close();
});

test('hybrid Jira: the link step asks for the site, deep-links to Settings, explains the code, and follows hybrid_jira to ok', async ({ page }) => {
  const m = newMock({ setup: withHybrid(setupDoc(LINKED_GH), REG_OK, nameCheck('pass', 'ok'), jiraCheck('todo', 'no_link')) });
  await mockHybrid(page, newHybrid());
  await seeded(page, m, JIRA_STATE);
  await expect(page.getByTestId('screen-jira')).toBeVisible();
  await expect(page.getByTestId('step-title')).toHaveText('Link your Jira site');
  // Before sign-up: sign up first (linking needs an install admin).
  await expect(page.getByTestId('jira-status')).toContainText('Sign up first');
  await expect(page.getByTestId('jira-open-signup')).toHaveAttribute('href', `${INSTALL}/?signup=1`);
  const rows = page.getByTestId('jira-progress').locator('[data-row-status]');
  await expect(rows).toHaveText([/Link through CoderHelm turned on/, /signed up as the admin/, /Confirmed on app\.coderhelm\.com/, /copied the link’s Jira settings/]);
  await expect(rows.nth(0)).toHaveAttribute('data-row-status', 'pass');
  await expect(rows.nth(1)).toHaveAttribute('data-row-status', 'active');
  // The rail shows the same rows.
  await expect(page.locator('[aria-label="Install steps"]')).toContainText('Jira');

  // The site: a bad one says why and keeps the button off.
  const open = page.getByTestId('jira-open-settings');
  await expect(open).toBeDisabled();
  expect(await cursorOf(open)).toBe('not-allowed');
  await page.getByLabel('Your Jira site').fill('not a site');
  await expect(page.getByTestId('jira-link-form')).toContainText('Enter your Jira site’s address, such as example.atlassian.net.');
  await expect(open).toBeDisabled();
  await page.getByLabel('Your Jira site').fill('https://Example.Atlassian.net/jira');
  await expect(open).toHaveAttribute('href', `${INSTALL}/settings/integrations/jira/?link=coderhelm&site=example.atlassian.net#link`);
  await expect(open).toHaveAttribute('target', '_blank');
  for (const id of ['jira-open-settings', 'jira-open-signup', 'check-again', 'skip-jira']) expect(await cursorOf(page.getByTestId(id)), id).toBe('pointer');
  // The code and who confirms it.
  const how = page.getByTestId('jira-how');
  await expect(how).toContainText('example.atlassian.net is filled in');
  await expect(how).toContainText('8-character confirmation code');
  await expect(how).toContainText('admin of the team that runs CoderHelm’s Jira app on that site');
  // The site is remembered.
  await page.reload();
  await expect(page.getByLabel('Your Jira site')).toHaveValue('https://Example.Atlassian.net/jira');

  // Signed up (the setup window closes): the Jira check stays and the step follows it.
  m.setup = closedWith(jiraCheck('todo', 'no_link'));
  await expect(page.getByTestId('jira-status')).toContainText('Link your Jira site in your CoderHelm');
  await expect(page.getByTestId('jira-open-signup')).toHaveCount(0);
  await expect(rows.nth(1)).toHaveAttribute('data-row-status', 'pass');
  await expect(rows.nth(2)).toHaveAttribute('data-row-status', 'active');
  m.setup = closedWith(jiraCheck('wait', 'syncing'));
  await expect(page.getByTestId('jira-status')).toContainText('Copying the linked site’s Jira settings');
  await expect(rows.nth(2)).toHaveAttribute('data-row-status', 'pass');
  await expect(rows.nth(3)).toHaveAttribute('data-row-status', 'active');
  m.setup = closedWith(jiraCheck('pass', 'ok'));
  await expect(page.getByTestId('screen-ready')).toBeVisible();
  await expect(page.getByTestId('optional-setup').locator('[data-optional="jira"]')).toHaveAttribute('data-state', 'done');
  await expect(page.getByTestId('jira-later')).toHaveCount(0);
});

test('hybrid Jira: Link later in Settings finishes on Ready with the deep link and the way back', async ({ page }) => {
  const m = newMock({ setup: closedWith(jiraCheck('todo', 'no_link')) });
  await mockHybrid(page, newHybrid());
  await seeded(page, m, { ...JIRA_STATE, jiraSite: 'example.atlassian.net' });
  await expect(page.getByTestId('screen-jira')).toBeVisible();
  await page.getByTestId('skip-jira').click();
  await expect(page.getByTestId('screen-ready')).toBeVisible();
  await expect(page.getByTestId('jira-later')).toContainText('Settings, Integrations, Jira, Link through CoderHelm');
  const item = page.getByTestId('optional-setup').locator('[data-optional="jira"]');
  await expect(item).toHaveAttribute('data-state', 'todo');
  await expect(item).toContainText('Link your Jira site through CoderHelm');
  await expect(page.getByTestId('optional-jira-action')).toHaveAttribute('href', `${INSTALL}/settings/integrations/jira/?link=coderhelm&site=example.atlassian.net#link`);
  expect(await cursorOf(page.getByTestId('back-to-jira'))).toBe('pointer');
  await page.getByTestId('back-to-jira').click();
  await expect(page.getByTestId('screen-jira')).toBeVisible();
});

test('hybrid Jira: an install that doesn’t report the link after sign-up goes straight to Ready', async ({ page }) => {
  const m = newMock({ setup: CLOSED });
  await mockHybrid(page, newHybrid());
  await seeded(page, m, JIRA_STATE);
  await expect(page.getByTestId('screen-ready')).toBeVisible();
  await expect(page.getByTestId('optional-setup').locator('[data-optional="jira"]')).toContainText('Start work from Jira tickets');
});

for (const [w, hgt] of [[1440, 900], [375, 812]] as const) {
  test(`hybrid Jira screenshots: the toggle and the link step at ${w}`, async ({ page }) => {
    test.skip(!SHOTS, 'set E2E_SHOTS=<dir> to save screenshots');
    await page.setViewportSize({ width: w, height: hgt });
    await mock(page, newMock());
    await mockHybrid(page, newHybrid());
    await page.goto('/self-host/install/');
    await page.locator('[data-setup="hybrid"]').click();
    await page.getByLabel('Your CoderHelm address name').fill('example-co');
    await expect(page.getByTestId('name-picker-status')).toContainText('is free');
    await page.getByTestId('hybrid-options').scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    fs.mkdirSync(SHOTS!, { recursive: true });
    await page.getByTestId('hybrid-options').screenshot({ path: path.join(SHOTS!, `jira-toggle-${w}.png`) });
    await shot(page, `jira-start-${w}`);
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test(`hybrid Jira screenshots: the link step at ${w}`, async ({ page }) => {
    test.skip(!SHOTS, 'set E2E_SHOTS=<dir> to save screenshots');
    await page.setViewportSize({ width: w, height: hgt });
    const m = newMock({ setup: closedWith(jiraCheck('todo', 'no_link')) });
    await mockHybrid(page, newHybrid());
    await seeded(page, m, { ...JIRA_STATE, jiraSite: 'example.atlassian.net' });
    await expect(page.getByTestId('screen-jira')).toBeVisible();
    await shot(page, `jira-step-${w}`);
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= window.innerWidth)).toBe(true);
    m.setup = closedWith(jiraCheck('wait', 'syncing'));
    await expect(page.getByTestId('jira-status')).toContainText('Copying');
    await shot(page, `jira-step-syncing-${w}`);
  });
}

test('email: through CoderHelm only when picked, and then no From address', async ({ page }) => {
  const m = newMock();
  await mock(page, m);
  await page.goto('/self-host/install/');
  // A new guide starts on hybrid; this test follows the fully private guide.
  await page.locator('[data-setup="private"]').click();
  await page.getByLabel('Your email').fill('ada@example.com');
  await page.getByRole('button', { name: 'More options' }).click();
  const choice = page.getByTestId('email-choice');
  // Neither is picked for you.
  await expect(choice.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(choice).toContainText('Not chosen');
  await expect(choice).toContainText('weekly summary start off');
  await expect(page.getByLabel('Send email from')).toBeVisible();
  await choice.getByLabel('Send email through CoderHelm (easiest)').check();
  await expect(page.getByLabel('Send email from')).toHaveCount(0);
  await expect(choice).toContainText('keeps only delivery records');
  await pickModels(page);
  await page.getByTestId('launch').click();
  const [link] = await opened(page);
  const q = new URLSearchParams(new URL(link).hash.split('?')[1]);
  expect(q.get('param_EmailTransport')).toBe('coderhelm');
  expect(q.get('param_EmailFrom')).toBeNull();
});


// ── The release to launch: never a hard-coded version, never a missing template ──

test('release: latest.json unreadable falls back to GitHub’s latest release, and launches it', async ({ page }) => {
  const m = newMock({ latest: 'unreadable', githubTag: 'v0.9.2', templates: ['v0.9.2'] });
  await mock(page, m);
  await page.goto('/self-host/install/');
  // A new guide starts on hybrid; this test follows the fully private guide.
  await page.locator('[data-setup="private"]').click();
  await page.getByLabel('Your email').fill('ada@example.com');
  await pickModels(page);
  await expect(page.getByTestId('launch')).toBeEnabled();
  await expect(page.getByTestId('release-missing')).toHaveCount(0);
  await pickModels(page);
  await page.getByTestId('launch').click();
  const [link] = await opened(page);
  const q = new URLSearchParams(new URL(link).hash.split('?')[1]);
  expect(q.get('templateURL')).toBe('https://coderhelm-public.s3.amazonaws.com/launch/v0.9.2/coderhelm.json');
  expect(q.get('param_Version')).toBe(null);
  expect(m.requests).toContain('https://api.github.com/repos/CoderHelm/coderhelm-platform/releases/latest');
  expect(m.requests.some((u) => u.includes('/launch/v0.7.0/'))).toBe(false);
  assertPrivate(m);
});

test('release: a template that isn’t published shows the message and no launch, then Try again launches once it is', async ({ page }) => {
  const m = newMock({ templates: [] });
  await mock(page, m);
  await page.goto('/self-host/install/');
  // A new guide starts on hybrid; this test follows the fully private guide.
  await page.locator('[data-setup="private"]').click();
  await page.getByLabel('Your email').fill('ada@example.com');
  const missing = page.getByTestId('release-missing');
  await expect(missing).toContainText("CoderHelm v0.7.0 isn't published yet. Releases publish automatically after each update; try again in a few minutes.");
  await expect(page.getByTestId('launch')).toHaveCount(0);
  expect(await opened(page)).toEqual([]);
  // Published a few minutes later: Try again checks again and the launch comes back.
  m.templates = ['v0.7.0'];
  await page.getByTestId('release-retry').click();
  await expect(missing).toHaveCount(0);
  await pickModels(page);
  await expect(page.getByTestId('launch')).toBeEnabled();
  await pickModels(page);
  await page.getByTestId('launch').click();
  const [link] = await opened(page);
  expect(new URLSearchParams(new URL(link).hash.split('?')[1]).get('templateURL')).toBe('https://coderhelm-public.s3.amazonaws.com/launch/v0.7.0/coderhelm.json');
});

test('release: no release anywhere shows the same message instead of a broken launch link', async ({ page }) => {
  const m = newMock({ latest: 'unreadable', githubTag: null });
  await mock(page, m);
  await page.goto('/self-host/install/');
  await expect(page.getByTestId('release-missing')).toContainText("CoderHelm isn't published yet. Releases publish automatically after each update; try again in a few minutes.");
  await expect(page.getByTestId('launch')).toHaveCount(0);
  await expect(page.getByTestId('release-retry')).toBeVisible();
  // No template is asked for: there is no version to ask about.
  expect(m.requests.some((u) => /\/launch\/v[^/]+\/coderhelm\.json$/.test(u))).toBe(false);
});

test('models: your own Anthropic key by default; Bedrock says what it needs', async ({ page }) => {
  const m = newMock();
  await mock(page, m);
  await page.goto('/self-host/install/');
  await page.locator('[data-setup="private"]').click();
  await page.getByLabel('Your email').fill('ada@example.org');
  await expect(page.locator('[data-provider="anthropic"] input')).toBeChecked();
  await expect(page.getByTestId('bedrock-terms')).toHaveCount(0);
  await expect(page.getByTestId('launch')).toBeEnabled();
  await page.locator('[data-provider="bedrock"] input').check();
  await expect(page.getByTestId('bedrock-terms')).toContainText('AWS Marketplace');
});

test('looking back at a finished step after sign-up: done, with its outcome, no spinner, no buttons, no calls', async ({ page }) => {
  // The install is closed (someone signed up) and the Jira link waits for its code.
  const m = newMock({ setup: closedWith(jiraCheck('todo', 'no_link')) });
  const h = newHybrid();
  await mockHybrid(page, h);
  await seeded(page, m, JIRA_STATE);
  await expect(page.getByTestId('screen-jira')).toBeVisible();
  const rail = page.getByRole('list', { name: 'Install steps' });
  for (const [label, id] of [['Address', 'address'], ['GitHub', 'github'], ['Models', 'models'], ['AWS', 'aws'], ['Your data', 'data']] as const) {
    await rail.getByRole('button', { name: new RegExp(`^\\d?\\s*${label}`) }).click();
    const screen = page.getByTestId(`screen-${id}-done`);
    await expect(screen).toBeVisible();
    await expect(page.getByTestId('step-done')).toBeVisible();
    await expect(screen.locator('[data-testid="check-again"], [data-testid="skip-address"], button')).toHaveCount(0);
    await expect(page.locator('[data-rail-status]:not([data-rail-status="pass"])')).toHaveCount(0);
    if (id === 'address') {
      await expect(page.getByTestId('step-title')).toHaveText('example-co.coderhelm.com is live');
      await expect(page.getByTestId('step-done-link')).toHaveAttribute('href', 'https://example-co.coderhelm.com');
      await expect(page.getByTestId('step-done-rows').locator('li')).toHaveCount(4);
      await expect(page.getByTestId('hybrid-error')).toHaveCount(0);
    }
    await shot(page, `finished-${id}`);
  }
  await page.getByRole('button', { name: 'Back to where you are' }).click();
  await expect(page.getByTestId('screen-jira')).toBeVisible();
  // A closed install answers no setup calls: the guide sends none.
  await page.waitForTimeout(400);
  expect(h.calls).toEqual([]);
});

const ADDRESS = 'https://example-co.coderhelm.com';

test('once the CoderHelm address is live, every link and mention uses it, and the AWS address in the link never wins', async ({ page }) => {
  // Someone signed up (setup closed) and the guide was opened from a link that names the AWS address.
  const m = newMock({ setup: CLOSED });
  await mockHybrid(page, newHybrid());
  let asked = 0;
  await page.route(`${ADDRESS}/api/setup/status**`, (r) => {
    asked += 1;
    return r.fulfill({ json: CLOSED, headers: CORS });
  });
  await seeded(page, m, HYBRID_STATE);
  await expect(page.getByTestId('step-title')).toHaveText('Your CoderHelm is ready');
  await expect(page.getByTestId('open-coderhelm')).toHaveAttribute('href', `${ADDRESS}/?signup=1`);
  await expect(page.getByRole('link', { name: 'example-co.coderhelm.com' }).first()).toHaveAttribute('href', ADDRESS);
  expect(asked).toBeGreaterThan(0);
  // No mention or link of the AWS address is left on the page, and the address bar carries the live one.
  await expect.poll(() => page.evaluate(() => document.body.innerHTML.includes('d111test.cloudfront.net'))).toBe(false);
  await expect.poll(() => new URL(page.url()).searchParams.get('url')).toBe(ADDRESS);
  // Its optional setup links go there too.
  const hrefs = await page.locator('[data-testid^="optional-"][href^="https://"]').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  for (const h of hrefs) {
    const u = new URL(h!);
    expect(u.origin === ADDRESS || !u.hostname.endsWith('.cloudfront.net'), h!).toBe(true);
  }
  // A reload from the old link (the AWS address in it) comes back to the live address.
  await page.goto(`/self-host/install/?id=${ID}&region=us-east-1&stage=prod&url=${encodeURIComponent(INSTALL)}`);
  await expect(page.getByTestId('open-coderhelm')).toHaveAttribute('href', `${ADDRESS}/?signup=1`);
});

test('a CoderHelm address that does not answer yet: the guide stays on the AWS address, saying only what is true', async ({ page }) => {
  const m = newMock({ setup: CLOSED });
  await mockHybrid(page, newHybrid());
  await page.route(`${ADDRESS}/api/setup/status**`, (r) => r.abort('connectionrefused'));
  await seeded(page, m, HYBRID_STATE);
  await expect(page.getByTestId('step-title')).toHaveText('Your CoderHelm is ready');
  await expect(page.getByTestId('open-coderhelm')).toHaveAttribute('href', `${INSTALL}/?signup=1`);
});

test('the install says its CoderHelm address is live: the guide follows it before sign-up too', async ({ page }) => {
  const live = withHybrid(setupDoc(LINKED_GH), REG_OK, nameCheck('pass', 'ok'));
  const m = newMock({ setup: live });
  await mockHybrid(page, newHybrid());
  let asked = 0;
  await page.route(`${ADDRESS}/api/setup/status**`, (r) => {
    asked += 1;
    return r.fulfill({ json: live, headers: CORS });
  });
  await seeded(page, m, HYBRID_STATE);
  await expect.poll(() => new URL(page.url()).searchParams.get('url')).toBe(ADDRESS);
  await expect.poll(() => asked).toBeGreaterThan(0);
});

test('progress goes through CoderHelm with a key only this browser has; nothing is read from the account', async ({ page }) => {
  const KEY = 'K'.repeat(40);
  const m = newMock({ status: null, hosted: { schema: 1, phase: 'deploying', step: 2, steps: 10, part: { name: 'API', done: 5, total: 41 } } });
  await seeded(page, m, { setup: 'hybrid', statusKey: KEY, domainChoice: 'aws', githubChoice: 'own', jiraChoice: 'own' });
  await expect(page.getByTestId('part-progress')).toHaveText('· API: 5 of 41');
  const read = m.progressCalls!.find((c) => c.path === `/api/install-progress/${ID}/read`)!;
  expect(read.body).toEqual({ key: KEY });
  expect(m.requests.some((u) => u.includes('/status.json'))).toBe(false);
  expect(m.requests.some((u) => u.includes(KEY))).toBe(false);
  // No report yet (an older release): the old public file is read as before.
  m.hosted = null;
  m.status = { schema: 1, phase: 'deploying', step: 3, steps: 10 };
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByText('Part 3 of 10')).toBeVisible();
  expect(m.requests.some((u) => u.includes('/status.json'))).toBe(true);
});

test('the private guide sends CoderHelm nothing: no key in the AWS link, no progress calls', async ({ page }) => {
  const m = newMock({ status: null });
  await mock(page, m);
  await page.goto('/self-host/install/');
  await page.locator('[data-setup="private"]').click();
  await page.getByLabel('Your email').fill('ada@example.com');
  await pickModels(page);
  await page.getByTestId('launch').click();
  const [link] = await opened(page);
  expect(link).not.toContain('param_StatusKey');
  await page.waitForTimeout(600);
  expect(m.progressCalls ?? []).toEqual([]);
  assertPrivate(m);
  expect(m.requests.some((u) => new URL(u).hostname === 'api.coderhelm.com')).toBe(false);
});
