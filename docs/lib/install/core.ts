// The install guide's decisions, kept apart from the page so they can be
// tested without a browser (scripts/install-core.test.mjs runs this file
// with Node's type stripping: erasable TypeScript only, no imports).
//
// The guide talks to three places only: the AWS console (a link the person
// opens), GitHub (a form the person submits) and the person's own install
// (its progress file in their S3 bucket, then its /api/setup/status). The
// contract is docs/self-host/setup-checks.md in coderhelm-platform.

export const PUBLIC_BUCKET = 'coderhelm-public';
export const LATEST_URL = `https://${PUBLIC_BUCKET}.s3.amazonaws.com/launch/latest.json`;
export const REPO = 'CoderHelm/coderhelm-platform';
/** Used when launch/latest.json can't be read: GitHub's newest release (its tag_name). */
export const GITHUB_LATEST_URL = `https://api.github.com/repos/${REPO}/releases/latest`;

export type Provider = 'bedrock' | 'anthropic';
export type StepId = 'start' | 'aws' | 'data' | 'domain' | 'address' | 'github' | 'models' | 'jira' | 'ready';
export const STEPS: { id: StepId; label: string }[] = [
  { id: 'aws', label: 'AWS' },
  { id: 'data', label: 'Your data' },
  { id: 'github', label: 'GitHub' },
  { id: 'models', label: 'Models' },
  { id: 'ready', label: 'Ready' },
];

/**
 * The steps for this install: AWS, then Your data (start fresh or move a
 * team from hosted CoderHelm), a Domain step for their own domain, an
 * Address step for a CoderHelm address, and a Jira step before Ready when
 * the Jira site links through CoderHelm's Jira app.
 */
export function stepsFor(s: Pick<InstallState, 'domainChoice'> & Partial<Pick<InstallState, 'jiraChoice'>>): { id: StepId; label: string }[] {
  const [aws, data, ...after] = STEPS;
  const rest = s.jiraChoice === 'hosted' ? [...after.slice(0, -1), { id: 'jira' as const, label: 'Jira' }, after[after.length - 1]] : after;
  if (s.domainChoice === 'own') return [aws, data, { id: 'domain', label: 'Domain' }, ...rest];
  if (s.domainChoice === 'coderhelm') return [aws, data, { id: 'address', label: 'Address' }, ...rest];
  return [aws, data, ...rest];
}

/** How long each step takes, as people should expect it. */
export const STEP_TIME: Record<StepId, string> = {
  start: '1 min',
  aws: 'about 20 min, mostly waiting',
  data: '1 min',
  domain: 'up to 30 min',
  address: 'about 30 min, by itself',
  github: '1 min',
  models: '1 to 15 min',
  jira: '2 min',
  ready: '1 min',
};

// ── Setups: fully private or hybrid ──────────────────────────────────────

export type Setup = 'private' | 'hybrid';

/** The two setups, side by side, with honest trade-offs. */
export const SETUPS: { id: Setup; title: string; tag?: string; gets: string[]; tradeoff: string }[] = [
  {
    id: 'private',
    title: 'Fully private',
    gets: ['The AWS address or your own domain', 'Your own GitHub App, made in one click', 'No GitHub, Jira or app traffic goes through CoderHelm'],
    tradeoff: 'One more step: you create a GitHub App (GitHub asks you to press one button).',
  },
  {
    id: 'hybrid',
    title: 'Hybrid',
    tag: 'Easiest',
    gets: ['yourname.coderhelm.com, set up for you', 'CoderHelm\u2019s GitHub App: install it and you\u2019re done', 'CoderHelm\u2019s Jira app for your Jira site, linked in a minute', 'CoderHelm\u2019s Notion, Confluence, Google Drive and Figma apps: sign in with one click', 'Your code and data still stay in your AWS account'],
    tradeoff: 'GitHub and Jira events pass through CoderHelm on their way to you: checked, re-signed and held only while a forward is retried (at most 24 hours).',
  },
];

// ── Other apps: one choice for the whole install ─────────────────────────

/**
 * Settings, System, Hybrid, Other apps: CoderHelm's app for every tool it has
 * one for (new ones included, with nothing more to choose), or fully private.
 */
export type AppsMode = 'coderhelm' | 'private';

/** The two options under What CoderHelm sets up for you, one line each. */
export const APPS_MODES: { id: AppsMode; title: string; help: string }[] = [
  { id: 'coderhelm', title: 'Use CoderHelm\u2019s apps (easiest)', help: 'Jira, Notion, Confluence, Google Drive, Figma and any app CoderHelm adds later sign in with one click. Nothing passes through CoderHelm until someone connects a tool.' },
  { id: 'private', title: 'Fully private', help: 'No sign-in or tool traffic goes through CoderHelm. Each tool uses your team\u2019s own app, set up on its card in Settings, Integrations.' },
];

/** The tools an install from an earlier release reads per tool (`apps`); it ignores `apps_mode`. */
const LEGACY_APP_TOOLS = ['jira', 'notion', 'confluence', 'google_drive'] as const;

/**
 * The Other apps choice as the install takes it (/api/setup/hybrid/settings):
 * `apps_mode`, and for one release the same choice per tool, which only an
 * install from before `apps_mode` reads.
 */
export function appsBody(s: Partial<Pick<InstallState, 'appsMode'>>): { apps_mode: AppsMode; apps: Record<string, 'coderhelm' | 'own'> } {
  const mode: AppsMode = s.appsMode === 'private' ? 'private' : 'coderhelm';
  return { apps_mode: mode, apps: Object.fromEntries(LEGACY_APP_TOOLS.map((t) => [t, mode === 'coderhelm' ? 'coderhelm' : 'own'])) };
}

/** Does any choice need the install registered with CoderHelm? */
export function wantsHybrid(s: Partial<Pick<InstallState, 'domainChoice' | 'githubChoice' | 'jiraChoice' | 'emailTransport' | 'appsMode'>>): boolean {
  return s.domainChoice === 'coderhelm' || s.githubChoice === 'hosted' || s.jiraChoice === 'hosted' || s.emailTransport === 'coderhelm' || s.appsMode === 'coderhelm';
}

/** The suffix every CoderHelm address has. */
// ── Your data: start fresh, or move a team from hosted CoderHelm ────────

export type DataChoice = 'fresh' | 'move';

export const DATA_CHOICES: { id: DataChoice; title: string; help: string }[] = [
  { id: 'fresh', title: 'Start fresh', help: 'A new, empty CoderHelm. Nothing to fill in.' },
  { id: 'move', title: 'Move my team from CoderHelm (hosted)', help: 'Ask CoderHelm to bring a team you run on app.coderhelm.com to this install. A person sets up the move with you on a support ticket.' },
];

/** What happens after a move request, in order. */
export const MOVE_NEXT_STEPS = [
  'Someone from CoderHelm answers on the support ticket, usually within a working day.',
  'You agree on a time, and both sides confirm the team and the install.',
  'Your team\u2019s settings, history and connections are copied to the install and checked, count by count.',
  'Hosted CoderHelm keeps working the whole time. You switch when you are ready.',
  'People sign in to the install with the same email and password.',
];

export const HOSTED_APP = 'https://app.coderhelm.com';

/**
 * The request page on hosted CoderHelm, where an admin of the team asks for
 * the move after signing in (the team is the one they are signed in to, never
 * typed). Only the install's region, name and address go along: no account
 * id, key, token or email.
 */
export function moveRequestUrl(s: Pick<InstallState, 'region' | 'stage' | 'url'>): string {
  const q = new URLSearchParams();
  q.set('region', s.region);
  q.set('stage', s.stage);
  let address = '';
  try {
    const u = new URL(s.url);
    if (u.protocol === 'https:') address = `https://${u.hostname}`;
  } catch {
    address = '';
  }
  q.set('address', address);
  return `${HOSTED_APP}/support/move/?${q.toString()}`;
}

export const NAME_ZONE = 'coderhelm.com';
/** CoderHelm's API, which the guide asks whether a name is free. */
export const HOSTED_API = 'https://api.coderhelm.com';
export const NAME_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

/** A name as people type it: lowercase, without the suffix. */
export function cleanName(raw: string): string {
  return raw.trim().toLowerCase().replace(/\.coderhelm\.com\.?$/, '').replace(/\s+/g, '-');
}

/** What's wrong with a name before asking CoderHelm (the same rules as the server). */
export function nameProblem(raw: string): string | null {
  const n = cleanName(raw);
  if (!n) return 'Type a name, such as your company\u2019s.';
  if (!/^[a-z0-9-]+$/.test(n)) return 'Use lowercase letters, digits and hyphens only.';
  if (n.length < 3) return 'Use at least 3 characters.';
  if (n.length > 40) return 'Use at most 40 characters.';
  if (n.startsWith('-') || n.endsWith('-')) return 'Start and end with a letter or a digit.';
  if (n.includes('--')) return 'Two hyphens in a row aren\u2019t allowed.';
  return null;
}

export function nameCheckUrl(name: string): string {
  return `${HOSTED_API}/hybrid/names/${encodeURIComponent(cleanName(name))}`;
}

/** What the guide calls on the install itself for hybrid (simple POSTs: the setup key is in the body). */
export function hybridUrl(installUrl: string, path: '' | '/register' | '/name' | '/github/link' | '/settings'): string {
  return `${installUrl.replace(/\/+$/, '')}/api/setup/hybrid${path}`;
}

/**
 * A Jira site address as the install takes it (the same rule as the
 * install's own check): a bare lowercase hostname with a dot, or null.
 */
export function jiraSiteHost(raw: string): string | null {
  const t = raw.trim().toLowerCase().replace(/^https?:\/\//, '');
  const host = t.split(/[/?#]/)[0] ?? '';
  if (!host || host.length > 253 || !host.includes('.')) return null;
  return host.split('.').every((l) => /^[a-z0-9-]+$/.test(l)) ? host : null;
}

/**
 * The install's Settings, Integrations, Jira, opened on Link through
 * CoderHelm with the site filled in (the dashboard reads `link` and `site`).
 */
export function jiraLinkUrl(installUrl: string, site: string): string {
  const host = jiraSiteHost(site);
  const q = new URLSearchParams({ link: 'coderhelm' });
  if (host) q.set('site', host);
  return `${installUrl.replace(/\/+$/, '')}/settings/integrations/jira/?${q.toString()}#link`;
}

/** The Jira step's progress, from the install's checks (hybrid_jira and admin). */
export function jiraRows(setup: SetupStatus | null): DomainRow[] {
  const admin = findCheck(setup, 'admin');
  const j = findCheck(setup, 'hybrid_jira');
  const signedUp = admin?.status === 'pass';
  const at = !j ? -1 : j.status === 'pass' ? 3 : j.code === 'syncing' ? 2 : 1;
  return [
    { id: 'on', label: 'Link through CoderHelm turned on in your install', status: j ? 'pass' : 'active' },
    { id: 'admin', label: 'You signed up as the admin', status: signedUp ? 'pass' : j ? 'active' : 'pending' },
    { id: 'confirmed', label: 'Confirmed on app.coderhelm.com with the code', status: at >= 2 ? 'pass' : signedUp ? 'active' : 'pending' },
    { id: 'synced', label: 'Your install copied the link\u2019s Jira settings', status: at >= 3 ? 'pass' : at === 2 ? 'active' : 'pending' },
  ];
}

/** The monthly AWS cost for a small team (the same lines as the CLI's summary). */
export const COST_LINES: [string, number, number][] = [
  ['Lambda, API Gateway, SQS, DynamoDB, EventBridge', 2, 15],
  ['CloudFront and the dashboard bucket', 1, 5],
  ['KMS keys (4)', 4, 4],
  ['Secrets Manager, SSM', 0.4, 1],
  ['CloudWatch Logs', 1, 10],
  ['Build sandbox (CodeBuild, by the minute)', 3, 25],
  ['Updates and email', 0, 2],
];
export function monthlyCost(provider: Provider | ''): { low: number; high: number; model: string } {
  const low = Math.round(COST_LINES.reduce((a, l) => a + l[1], 0));
  const high = Math.round(COST_LINES.reduce((a, l) => a + l[2], 0));
  return { low, high, model: provider === 'bedrock' ? 'Claude on Bedrock is per token, on this AWS bill' : provider === 'anthropic' ? 'Claude is per token, on each team\u2019s Anthropic bill' : 'Claude is per token, on the bill of the choice you pick' };
}

/**
 * The full account disclosure: every resource and role the Launch Stack
 * creates, what each can do, the risks and how to remove it
 * (content/self-host-site/aws-account.mdx).
 */
export const AWS_ACCOUNT_PAGE = '/self-host/aws-account/';

/** What the stack creates in their account, in plain words. */
export const CREATES: { what: string; why: string }[] = [
  { what: 'A CloudFormation stack', why: 'Runs the installer once, in CodeBuild' },
  { what: 'Lambda functions and an HTTP API', why: 'CoderHelm itself: pay per use, nothing idling' },
  { what: 'DynamoDB tables and an S3 bucket', why: 'Your runs, settings and files, encrypted' },
  { what: 'CloudFront and Cognito', why: 'The web address and sign-in' },
];

/** Regions with Claude on Amazon Bedrock, by the names people know them by. */
export const REGIONS: { id: string; name: string }[] = [
  { id: 'us-east-1', name: 'US East (N. Virginia)' },
  { id: 'us-east-2', name: 'US East (Ohio)' },
  { id: 'us-west-2', name: 'US West (Oregon)' },
  { id: 'ca-central-1', name: 'Canada (Central)' },
  { id: 'eu-west-1', name: 'Europe (Ireland)' },
  { id: 'eu-west-2', name: 'Europe (London)' },
  { id: 'eu-west-3', name: 'Europe (Paris)' },
  { id: 'eu-central-1', name: 'Europe (Frankfurt)' },
  { id: 'eu-north-1', name: 'Europe (Stockholm)' },
  { id: 'ap-northeast-1', name: 'Asia Pacific (Tokyo)' },
  { id: 'ap-northeast-2', name: 'Asia Pacific (Seoul)' },
  { id: 'ap-south-1', name: 'Asia Pacific (Mumbai)' },
  { id: 'ap-southeast-1', name: 'Asia Pacific (Singapore)' },
  { id: 'ap-southeast-2', name: 'Asia Pacific (Sydney)' },
  { id: 'sa-east-1', name: 'South America (São Paulo)' },
];

/** Everything the guide remembers (localStorage). The setup key never goes in the URL. */
export interface InstallState {
  statusId: string;
  /** The key the install reports progress with (to CoderHelm); only this browser reads it back. Never in the URL. */
  statusKey: string;
  setupToken: string;
  region: string;
  stage: string;
  email: string;
  /** '' until the person picks one: never a silent default. */
  provider: Provider | '';
  org: string;
  version: string;
  url: string;
  launchedAt: number | null;
  attempt: number;
  /** The GitHub App's slug, from GitHub's return (the shared status has none). */
  appSlug: string;
  /** The AWS address (default), the person's own domain, or a CoderHelm address. */
  domainChoice: 'aws' | 'own' | 'coderhelm';
  /** Fully private or hybrid. */
  setup: Setup;
  /** The CoderHelm address name (domainChoice 'coderhelm'). */
  coderhelmName: string;
  /** Their own GitHub App, or CoderHelm's through the relay. */
  githubChoice: 'own' | 'hosted';
  /**
   * Their own Jira app (set up later, or none), or their Jira site linked
   * through CoderHelm's Jira app (Settings, Integrations, Jira, "Link
   * through CoderHelm"). Older saved guides have none: their own.
   */
  jiraChoice?: 'own' | 'hosted';
  /**
   * Other apps, for the whole install (Settings, System, Hybrid, Other
   * apps): CoderHelm's apps or fully private. Sent when the install
   * registers. Older saved guides have per-tool `appChoices` instead.
   */
  appsMode?: AppsMode;
  /** The Jira site to link, as typed (example.atlassian.net). */
  jiraSite?: string;
  /** They chose to link the Jira site later, in Settings. */
  jiraSkipped?: boolean;
  /** Your data: start fresh, or ask CoderHelm to move a team from hosted. */
  dataChoice?: DataChoice;
  /** They finished the Your data step (a move request doesn't hold the guide up). */
  dataDone?: boolean;
  /** Share failed-delivery metadata with CoderHelm support (off by default). */
  sharing: boolean;
  /** Their domain, e.g. coderhelm.example.com (only with domainChoice 'own'). */
  hostname: string;
  /** They chose to finish on the AWS address and add the domain later. */
  domainSkipped: boolean;
  /**
   * How the install sends email: its own Amazon SES, or CoderHelm's mail
   * service (hybrid). Empty: not chosen yet, so the stack's default (SES)
   * until an admin picks in Settings, Emails.
   */
  emailTransport: '' | 'ses' | 'coderhelm';
  /** Who sends CoderHelm's email through SES; empty uses their own address. */
  emailFrom: string;
  /**
   * Saved by guides from before open joining was removed: read without
   * error, never offered, never sent. The guide only records the first admin;
   * admins add everyone else in Settings, Team.
   */
  joinDomain?: boolean;
  signupDomain?: string;
  /** Start with two-factor sign-in required for everyone (changed later in Settings, Sign-in). */
  requireTwoFactor?: boolean;
  /** Install new releases by themselves, in the window. */
  autoUpdate: boolean;
  updateWindow: string;
  updateTimezone: string;
  /** The domain part of the progress file, kept so a refresh still shows the records. */
  domainDoc: DomainDoc | null;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** An install's name: no hyphen, so coderhelm-<name>-* never also names another install (the stack's Stage rule). */
export const STAGE_RE = /^[a-z][a-z0-9]{0,19}$/;
export const STATUS_ID_RE = /^[a-z0-9]{16}$/;
export const TAG_RE = /^v\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/;
/** A hostname people type: lowercase labels, a dot, a real top-level domain. */
export const HOST_RE = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const WINDOW_RE = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun|daily) ([01]\d|2[0-3]):00$/;
export const TIMEZONE_RE = /^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+)$/;
export const DEFAULT_WINDOW = 'Sun 03:00';

/** Random lowercase letters and digits from the browser's crypto. */
export function randomId(length: number, alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789'): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export function newState(over: Partial<InstallState> = {}): InstallState {
  return {
    statusId: randomId(16),
    statusKey: randomId(40, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'),
    setupToken: randomId(40, 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'),
    region: 'us-east-1',
    stage: 'prod',
    email: '',
    // Your own Anthropic key by default: it works with no AWS Marketplace step.
    // Bedrock is one click away and says what it needs before Launch.
    provider: 'anthropic',
    org: '',
    version: '',
    url: '',
    launchedAt: null,
    attempt: 1,
    appSlug: '',
    // Hybrid by default: CoderHelm's GitHub App, Jira app and address, so a
    // first install needs no app of its own. Private is one click away.
    domainChoice: 'coderhelm',
    setup: 'hybrid',
    coderhelmName: '',
    githubChoice: 'hosted',
    jiraChoice: 'hosted',
    appsMode: 'coderhelm',
    jiraSite: '',
    jiraSkipped: false,
    dataChoice: 'fresh',
    dataDone: false,
    sharing: false,
    hostname: '',
    domainSkipped: false,
    emailTransport: '',
    emailFrom: '',
    requireTwoFactor: false,
    autoUpdate: false,
    updateWindow: DEFAULT_WINDOW,
    updateTimezone: 'UTC',
    domainDoc: null,
    ...over,
  };
}

/** What someone typed as a domain, as a bare lowercase hostname. */
export function cleanHostname(raw: string): string {
  return raw.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0].replace(/\.$/, '');
}

/** Problems with what the person typed, as one plain sentence each. */
export function validate(s: Pick<InstallState, 'email' | 'stage' | 'region'> & Partial<InstallState>): Record<string, string> {
  const p: Record<string, string> = {};
  if (!EMAIL_RE.test(s.email.trim())) p.email = 'Enter the email you will sign in with.';
  if (!STAGE_RE.test(s.stage)) p.stage = 'Use 1 to 20 lowercase letters or digits, starting with a letter (no hyphens).';
  if (!REGIONS.some((r) => r.id === s.region)) p.region = 'Pick a region from the list.';
  if (s.provider !== undefined && s.provider !== 'anthropic' && s.provider !== 'bedrock') p.provider = 'Pick how CoderHelm calls Claude: your own Anthropic API key, or Claude on Amazon Bedrock in this account.';
  if (s.domainChoice === 'coderhelm') {
    const np = nameProblem(s.coderhelmName ?? '');
    if (np) p.coderhelmName = np;
  }
  if (s.domainChoice === 'own') {
    const h = cleanHostname(s.hostname ?? '');
    if (!HOST_RE.test(h)) p.hostname = 'Enter a hostname such as coderhelm.example.com.';
    else if (/\.(cloudfront\.net|amazonaws\.com)$/.test(h)) p.hostname = 'Enter a domain you own, not an AWS address.';
  }
  if (s.emailTransport !== 'coderhelm' && s.emailFrom && !EMAIL_RE.test(s.emailFrom.trim())) p.emailFrom = 'Enter an email address, or leave it empty to use yours.';
  if (s.autoUpdate && s.updateWindow && !WINDOW_RE.test(s.updateWindow)) p.updateWindow = 'Pick a day and an hour.';
  if (s.autoUpdate && s.updateTimezone && !TIMEZONE_RE.test(s.updateTimezone)) p.updateTimezone = 'Enter a time zone such as Europe/Berlin, or UTC.';
  return p;
}

/** "Sun 03:00" / "daily 02:00" as the stack's UpdateDay and UpdateHour parameters. */
export function windowParams(window: string | undefined): { day: string; hour: string } {
  const m = String(window ?? DEFAULT_WINDOW).trim().toLowerCase().match(/^(mon|tue|wed|thu|fri|sat|sun|daily)[a-z]*\s+(\d{1,2}):00$/);
  if (!m) return { day: 'sun', hour: '3' };
  return { day: m[1], hour: String(Number(m[2])) };
}

/** The release's template in S3 (CloudFormation only opens templates stored in S3). */
export function templateUrl(version: string): string {
  if (!TAG_RE.test(version)) throw new Error(`not a release tag: ${version}`);
  return `https://${PUBLIC_BUCKET}.s3.amazonaws.com/launch/${version}/coderhelm.json`;
}

/** The newest release from launch/latest.json, or null when the file isn't usable. */
export function pickVersion(latest: unknown): string | null {
  const v = (latest as { version?: unknown } | null)?.version;
  return typeof v === 'string' && TAG_RE.test(v) ? v : null;
}

/** The newest release from GitHub's releases/latest answer, or null (no release, or not a tag). */
export function versionFromGithub(release: unknown): string | null {
  const v = (release as { tag_name?: unknown } | null)?.tag_name;
  return typeof v === 'string' && TAG_RE.test(v) ? v : null;
}

/** What the guide says when it has no template to launch (no release yet, or one still publishing). */
export function notPublishedText(version: string | null): string {
  return `CoderHelm${version ? ` ${version}` : ''} isn't published yet. Releases publish automatically after each update; try again in a few minutes.`;
}

/**
 * The stack's name: always coderhelm-<stage>. A failed first launch rolls
 * back and deletes everything it made, so after deleting the failed stack
 * the next attempt takes the same name.
 */
export function stackName(s: Pick<InstallState, 'stage' | 'attempt'>): string {
  return `coderhelm-${s.stage}`;
}

/**
 * The CloudFormation quick-create link: the console opens on the review
 * page with every value filled in. Capabilities can't be pre-ticked, so
 * the person ticks one box and presses Create stack.
 */
export function quickCreateUrl(s: InstallState): string {
  const params: [string, string][] = [
    ['templateURL', templateUrl(s.version)],
    ['stackName', stackName(s)],
    ['param_AdminEmail', s.email.trim().toLowerCase()],
    ['param_Stage', s.stage],
    ['param_ModelProvider', s.provider],
    ['param_StatusId', s.statusId],
    ['param_SetupToken', s.setupToken],
  ];
  // The optional ones only when set, so the link stays short and older templates still open.
  // Progress through CoderHelm only with hybrid: the private guide sends CoderHelm nothing.
  if (s.setup === 'hybrid') params.push(['param_StatusKey', s.statusKey]);
  if (s.domainChoice === 'own' && s.hostname) params.push(['param_Hostname', cleanHostname(s.hostname)]);
  if (s.emailTransport === 'coderhelm') params.push(['param_EmailTransport', 'coderhelm']);
  else if (s.emailFrom?.trim()) params.push(['param_EmailFrom', s.emailFrom.trim().toLowerCase()]);
  if (s.requireTwoFactor) params.push(['param_RequireTwoFactor', 'on']);
  if (s.autoUpdate) {
    params.push(['param_AutoUpdate', 'on']);
    const w = windowParams(s.updateWindow);
    if (w.day !== 'sun') params.push(['param_UpdateDay', w.day]);
    if (w.hour !== '3') params.push(['param_UpdateHour', w.hour]);
    if (s.updateTimezone && s.updateTimezone !== 'UTC') params.push(['param_UpdateTimezone', s.updateTimezone]);
  }
  const q = params.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
  return `https://${s.region}.console.aws.amazon.com/cloudformation/home?region=${s.region}#/stacks/create/review?${q}`;
}

/**
 * An older release's progress file, in a public bucket in the person's own
 * account. Read only when CoderHelm has no report for this id yet (an older
 * release never sends one); a release that reports to CoderHelm has no public file.
 */
export function statusFileUrl(s: Pick<InstallState, 'statusId' | 'region'>): string {
  return `https://coderhelm-setup-${s.statusId}.s3.${s.region}.amazonaws.com/status.json`;
}

/** Where the install reports progress, on hosted CoderHelm (routes::install_progress). */
export const PROGRESS_URL = `${HOSTED_API}/api/install-progress`;

export async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Registers this guide's progress id with its key's hash, before AWS opens:
 * the install then reports with the key, and only a browser with the key
 * reads it back. Nothing in the person's account is public.
 */
export async function registerProgress(s: Pick<InstallState, 'statusId' | 'statusKey' | 'setup'>): Promise<boolean> {
  if (s.setup !== 'hybrid') return false;
  try {
    const r = await fetch(PROGRESS_URL, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: s.statusId, key_hash: await sha256Hex(s.statusKey) }),
    });
    return r.status === 201 || r.status === 409;
  } catch {
    return false;
  }
}

/**
 * The install's latest report from CoderHelm: the document, or null when
 * there is none yet (an older release never reports: read its file instead).
 */
export async function readProgress(s: Pick<InstallState, 'statusId' | 'statusKey'>): Promise<unknown | null> {
  try {
    const r = await fetch(`${PROGRESS_URL}/${s.statusId}/read`, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ key: s.statusKey }),
    });
    if (!r.ok) return null;
    const body = (await r.json()) as { doc?: unknown };
    return body?.doc ?? null;
  } catch {
    return null;
  }
}

/**
 * The progress document: CoderHelm's copy first (hybrid only), an older
 * release's public file only when there is none. The private guide never
 * asks CoderHelm; with a release that has no public file it asks for the
 * address from the stack's Outputs.
 */
export async function progressDoc(s: Pick<InstallState, 'statusId' | 'statusKey' | 'region' | 'setup'>, getJson: (url: string) => Promise<{ ok: boolean; body: unknown }>): Promise<unknown | null> {
  const hosted = s.setup === 'hybrid' ? await readProgress(s) : null;
  if (hosted) return hosted;
  const old = await getJson(statusFileUrl(s));
  return old.ok ? old.body : null;
}

export function stacksConsoleUrl(region: string): string {
  return `https://${region}.console.aws.amazon.com/cloudformation/home?region=${region}#/stacks`;
}

/** An install URL from what someone pasted: https only, origin only. */
export function normalizeUrl(raw: string): string | null {
  let t = raw.trim();
  if (!t) return null;
  if (!/^https?:\/\//i.test(t)) t = `https://${t}`;
  try {
    const u = new URL(t);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'))) return null;
    if (!u.hostname.includes('.') && u.hostname !== 'localhost') return null;
    return u.origin;
  } catch {
    return null;
  }
}

/** Accepts the {"install":"<url>"} the stack's CoderHelm output shows, too. */
export function urlFromPaste(raw: string): string | null {
  const m = raw.match(/"install"\s*:\s*"([^"]+)"/);
  return normalizeUrl(m ? m[1] : raw);
}

// ── GitHub App manifest ──────────────────────────────────────────────────

/** Exactly what CoderHelm uses (same as installer/lib/github-app.mjs in coderhelm-platform). */
export const GITHUB_PERMISSIONS: Record<string, 'read' | 'write'> = {
  contents: 'write',
  pull_requests: 'write',
  issues: 'write',
  checks: 'read',
  actions: 'read',
  statuses: 'read',
  workflows: 'write',
  metadata: 'read',
  email_addresses: 'read',
};

/** Why each permission, in plain words (shown under Details). */
export const PERMISSION_REASONS: Record<string, string> = {
  contents: 'Read code and push branches with its changes',
  pull_requests: 'Open and update pull requests, post reviews',
  issues: 'Read issues it is assigned and comment progress',
  checks: 'Read check results to fix failing CI',
  actions: 'Read workflow runs and their logs',
  statuses: 'Read commit statuses from CI that reports them',
  workflows: 'Change workflow files when a task asks for it',
  metadata: 'List repositories and their basic details',
  email_addresses: 'The email of the person who connects their GitHub account',
};

export const GITHUB_EVENTS = [
  'issues',
  'issue_comment',
  'pull_request',
  'pull_request_review',
  'pull_request_review_comment',
  'pull_request_review_thread',
  'push',
  'check_run',
  'check_suite',
  'workflow_run',
  'repository',
];

/** The manifest GitHub registers the app from; GitHub sends the code to the install itself. */
export function githubManifest(s: Pick<InstallState, 'url' | 'stage' | 'statusId'>) {
  const url = s.url.replace(/\/+$/, '');
  return {
    // App names are unique across GitHub: the progress ID keeps this one unique.
    name: `CoderHelm ${s.stage} ${s.statusId.slice(0, 4)}`,
    url,
    hook_attributes: { url: `${url}/webhooks/github`, active: true },
    redirect_url: `${url}/api/setup/github/callback`,
    callback_urls: [`${url}/auth/github/callback`],
    setup_url: `${url}/settings/github/`,
    setup_on_update: true,
    description: 'CoderHelm in your own AWS account: turns issues into pull requests and reviews them.',
    public: false,
    default_permissions: GITHUB_PERMISSIONS,
    default_events: GITHUB_EVENTS,
  };
}

/** Where the manifest form posts: a personal account or an organization. */
export function newAppUrl(org: string, state: string): string {
  const o = org.trim();
  const base = o ? `https://github.com/organizations/${encodeURIComponent(o)}/settings/apps/new` : 'https://github.com/settings/apps/new';
  return `${base}?state=${encodeURIComponent(state)}`;
}

export function cliGithubCommand(s: Pick<InstallState, 'stage' | 'region'>): string {
  return `npx -y github:${REPO} pull --stage ${s.stage} --region ${s.region} && npx -y github:${REPO} github-app`;
}

// ── Progress and checks ──────────────────────────────────────────────────

export type Phase = 'starting' | 'preparing' | 'deploying' | 'finishing' | 'done' | 'failed';

/** One DNS record to add, as the installer lists it in the progress file. */
export interface DnsRecord {
  purpose: 'certificate' | 'address';
  name: string;
  type: string;
  value: string;
}

/**
 * The domain part of the progress file: the records to add. CoderHelm never
 * changes DNS, so an older install's `mode` is ignored.
 */
export interface DomainDoc {
  hostname: string;
  state: string;
  records: DnsRecord[];
}

/**
 * The part (stack) being deployed, with its resources done so far. Newer
 * installers write it about every 15 seconds while it changes; older ones
 * don't, and the guide shows the part count alone.
 */
export interface PartDoc {
  name: string;
  done: number | null;
  total: number | null;
}

export interface StatusDoc {
  schema: number;
  phase: Phase;
  domain?: DomainDoc | null;
  part?: PartDoc | null;
  message?: string;
  step?: number | null;
  steps?: number | null;
  url?: string | null;
  fix?: string | null;
  logUrl?: string | null;
  updatedAt?: string;
}

export type CheckStatus = 'pass' | 'fail' | 'warn' | 'wait' | 'skip';

export interface Check {
  id: string;
  label?: string;
  status: CheckStatus;
  code: string;
  required?: boolean;
  detail?: Record<string, unknown>;
}

export interface SetupStatus {
  schema: number;
  ready: boolean;
  version?: string | null;
  github_manifest_ready?: boolean;
  checks: Check[];
  /** Someone has signed up (setup_open: false): the install is ready, whatever the guide last saw. */
  closed?: boolean;
}

/** A status file we can use, or null. */
export function parseStatusDoc(v: unknown): StatusDoc | null {
  const d = v as StatusDoc | null;
  if (!d || typeof d !== 'object' || d.schema !== 1) return null;
  if (!['starting', 'preparing', 'deploying', 'finishing', 'done', 'failed'].includes(d.phase)) return null;
  const dom = d.domain as DomainDoc | null | undefined;
  const okDomain = !!dom && typeof dom === 'object' && typeof dom.hostname === 'string' && HOST_RE.test(dom.hostname);
  const records = okDomain && Array.isArray(dom.records)
    ? dom.records.filter((r) => r && typeof r.name === 'string' && typeof r.value === 'string' && HOST_RE.test(r.name.replace(/^_/, 'x')) && /^[a-z0-9._-]+$/i.test(r.value))
    : [];
  return { ...d, domain: okDomain ? { hostname: dom.hostname, state: String(dom.state ?? ''), records } : null, part: parsePart(d.part) };
}

function parsePart(v: unknown): PartDoc | null | undefined {
  if (v === undefined) return undefined;
  const p = v as PartDoc | null;
  if (!p || typeof p !== 'object' || typeof p.name !== 'string' || !/^[A-Za-z0-9 .-]{1,40}$/.test(p.name)) return null;
  const count = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : null);
  const total = count(p.total);
  const done = count(p.done);
  return total && done !== null && done <= total ? { name: p.name, done, total } : { name: p.name, done: null, total: null };
}

/** The part's own progress for people, such as "API: 18 of 41", or null. */
export function partText(doc: StatusDoc | null): string | null {
  const p = doc?.phase === 'deploying' ? doc.part : null;
  if (!p) return null;
  return p.total ? `${p.name}: ${p.done} of ${p.total}` : p.name;
}

/**
 * How far the deploy is, 0 to 1. With a part's resource count, the parts
 * before it plus its share done; from an installer without one, the parts
 * started (as before).
 */
export function deployFraction(doc: StatusDoc | null): number {
  const steps = Math.max(1, doc?.steps ?? 10);
  const step = Math.min(doc?.step ?? 0, steps);
  if (doc?.part === undefined) return step / steps;
  const share = doc.part?.total ? (doc.part.done ?? 0) / doc.part.total : 0;
  return Math.min(1, (Math.max(0, step - 1) + share) / steps);
}

export function findCheck(s: SetupStatus | null, id: string): Check | undefined {
  return s?.checks.find((c) => c.id === id);
}

export type RowStatus = 'pass' | 'fail' | 'active' | 'pending';

/**
 * The install progress rows, from the progress file and whether the install
 * answers. "active" is the row being worked on; "pending" hasn't started.
 */
export function progressRows(doc: StatusDoc | null, answering: boolean, launched: boolean) {
  const order: Phase[] = ['starting', 'preparing', 'deploying', 'finishing', 'done'];
  // A failed install stopped while deploying when it had reached a part, else before.
  const failedAt = doc?.step ? 2 : 0;
  const at = answering ? order.length - 1 : !doc ? -1 : doc.phase === 'failed' ? failedAt : order.indexOf(doc.phase);
  const rows: { id: string; label: string; status: RowStatus }[] = [
    { id: 'stack', label: 'Stack created in your AWS account', status: at >= 0 ? 'pass' : launched ? 'active' : 'pending' },
    { id: 'release', label: 'Release downloaded and its signature checked', status: at >= 2 ? 'pass' : at >= 0 ? 'active' : 'pending' },
    { id: 'deploy', label: 'CoderHelm deployed', status: at >= 4 ? 'pass' : at >= 2 ? 'active' : 'pending' },
    { id: 'answering', label: 'CoderHelm is answering', status: answering ? 'pass' : at >= 4 ? 'active' : 'pending' },
  ];
  if (doc?.phase === 'failed' && !answering) {
    // The failure belongs to the first row that isn't done.
    const i = rows.findIndex((r) => r.status !== 'pass');
    rows.forEach((r, j) => {
      if (j === i) r.status = 'fail';
      else if (j > i) r.status = 'pending';
    });
  }
  return rows;
}

/** Which screen to show, from what is known. The install's own answers win over memory. */
export function deriveStep(s: Pick<InstallState, 'launchedAt' | 'url'> & Partial<Pick<InstallState, 'domainChoice' | 'domainSkipped' | 'githubChoice' | 'jiraChoice' | 'jiraSkipped' | 'dataDone'>>, setup: SetupStatus | null): StepId {
  if (!s.launchedAt && !s.url) return 'start';
  if (!setup) return 'aws';
  // Someone has signed up: the install is ready (its domain or CoderHelm
  // address finishes by itself). Only the Jira link, which needs that admin,
  // can still be under way.
  if (setup.closed) return jiraPending(s, setup) ? 'jira' : 'ready';
  // Your data, once the install answers: start fresh or ask to move a team.
  // Only an explicit false holds the guide here (a guide saved before the
  // step has none and goes on).
  if (s.dataDone === false) return 'data';
  // Their own domain first, so the GitHub App gets the domain's URLs. An
  // install too old to report the domain doesn't hold anyone up.
  const domain = findCheck(setup, 'domain');
  if (s.domainChoice === 'own' && !s.domainSkipped && domain && domain.status !== 'pass' && domain.code !== 'none') return 'domain';
  // A CoderHelm address: registered, claimed and live, all by itself.
  if (s.domainChoice === 'coderhelm' && !s.domainSkipped) {
    const reg = findCheck(setup, 'hybrid_registered');
    const name = findCheck(setup, 'hybrid_name');
    if (!reg || reg.status !== 'pass' || !name || name.status !== 'pass') return 'address';
  }
  const app = findCheck(setup, 'github_app');
  const installed = findCheck(setup, 'github_installed');
  if (app?.status !== 'pass' || (installed && installed.status !== 'pass')) return 'github';
  const models = findCheck(setup, 'models');
  // A failure, or a warning that is still in the way (the subscription being set up).
  if (models && (models.status === 'fail' || (models.status === 'warn' && models.code !== 'ok'))) return 'models';
  return jiraPending(s, setup) ? 'jira' : 'ready';
}

/**
 * The Jira site through CoderHelm's Jira app, until it's linked. Only when
 * the install reports the link (one too old to say so goes to Ready, where
 * Settings, Integrations, Jira is listed).
 */
function jiraPending(s: Partial<Pick<InstallState, 'jiraChoice' | 'jiraSkipped'>>, setup: SetupStatus | null): boolean {
  if (s.jiraChoice !== 'hosted' || s.jiraSkipped) return false;
  const jira = findCheck(setup, 'hybrid_jira');
  return !!jira && jira.status !== 'pass';
}

/** One plain sentence and the fix for each code the install can send. */
export const CHECK_TEXT: Record<string, Record<string, { title: string; fix?: string }>> = {
  github_app: {
    ok: { title: 'GitHub App created' },
    missing: { title: 'No GitHub App yet', fix: 'Create it on GitHub: one click, then press Create GitHub App.' },
    missing_no_setup_key: { title: 'No GitHub App yet', fix: 'This browser no longer has the setup key. Create the app from a terminal with the command below.' },
    secret_unreadable: { title: 'CoderHelm cannot read its own keys', fix: 'Open the installer log in AWS, then press Check again.' },
    hosted_app: { title: 'Using CoderHelm\u2019s GitHub App' },
  },
  github_installed: {
    ok: { title: 'Installed on your repositories' },
    needs_app: { title: 'Install it on your repositories', fix: 'Create the GitHub App first.' },
    not_installed: { title: 'Not installed on any repository yet', fix: 'Install the app and pick the repositories CoderHelm may work on.' },
    app_rejected: { title: 'GitHub does not accept the app’s key', fix: 'The app may have been deleted on GitHub. Create a new one with the terminal command below.' },
    bad_key: { title: 'The stored app key is damaged', fix: 'Create a new GitHub App with the terminal command below.' },
    github_unreachable: { title: 'GitHub did not answer', fix: 'This usually passes on its own. Press Check again in a minute.' },
    not_linked: { title: 'Install CoderHelm\u2019s GitHub App on your repositories', fix: 'Press Install on GitHub, pick the repositories, and sign in to GitHub when it asks.' },
  },
  models: {
    ok: { title: 'Claude on Amazon Bedrock works' },
    anthropic_keys_per_team: { title: 'Anthropic API keys are added per team', fix: 'After you sign in, add your Anthropic key in Settings, AI models.' },
    use_case_required: { title: 'AWS needs a one-time form before Claude can run', fix: 'Open the Anthropic page in Bedrock, fill in the short use case form and submit it. A GitHub profile works as the website.' },
    access_denied: { title: 'This account does not have access to Claude yet', fix: 'Open the Anthropic page in Bedrock and request access. Then press Check again.' },
    subscription_pending: { title: 'AWS is finishing the model subscription', fix: 'This takes up to 15 minutes. This page checks again by itself.' },
    marketplace_failed: { title: 'AWS could not complete the model subscription', fix: 'This is usually a missing or expired payment method. Fix it in AWS Billing, then press Check again.' },
    retention_required: { title: 'This model needs Bedrock data retention turned on', fix: 'Claude Opus 5.6 runs only with 30-day data retention. An AWS admin turns on a Bedrock data retention mode that keeps prompts and responses (such as aws_review), as the model card in the AWS docs says. Then press Check again.' },
    iam_denied: { title: 'CoderHelm is not allowed to call Bedrock', fix: 'Your account has a policy that blocks Bedrock (often an organization rule). Ask your AWS admin to allow bedrock:InvokeModel.' },
    not_available: { title: 'These models are not offered in this region', fix: 'Install in a region that has Claude, such as US East (N. Virginia), or switch to Anthropic API keys.' },
    no_models: { title: 'No models are configured', fix: 'Open Settings, AI models in CoderHelm after you sign in.' },
    no_client: { title: 'Bedrock is not set up in this install', fix: 'Open the installer log in AWS, then press Check again.' },
    unknown: { title: 'Bedrock refused the test call', fix: 'Press Check again. If it keeps failing, open the Anthropic page in Bedrock and check access.' },
  },
  email: {
    ok: { title: 'Email is ready' },
    identity_unverified: { title: 'Confirm the sender address', fix: 'AWS emailed a link to the sender address. Click it to let CoderHelm send email.' },
    sandbox: { title: 'Email only reaches confirmed addresses for now', fix: 'New AWS accounts start in the SES sandbox. Request production access when your team joins.' },
    not_configured: { title: 'No sender address is set', fix: 'Set email.from in your install\u2019s config and deploy, or choose to send through CoderHelm in Settings, Emails.' },
    identity_missing: { title: 'The sender isn\u2019t set up in Amazon SES', fix: 'Create the SES identity for your sender\u2019s domain and add the three DKIM records it shows.' },
    identity_unreadable: { title: 'CoderHelm couldn\u2019t read the sender in SES', fix: 'Send a test email from Settings, Setup. If it keeps happening, deploy again to restore the read permission.' },
    dkim_pending: { title: 'The sender is waiting for its DKIM records', fix: 'Add the three DKIM records SES shows at your DNS provider; SES checks them within an hour.' },
    account_unreadable: { title: 'CoderHelm couldn\u2019t read your SES account', fix: 'Open the SES account dashboard to see whether it is still in the sandbox.' },
    relay_ok: { title: 'Email goes through CoderHelm' },
    relay_not_registered: { title: 'Email is set to go through CoderHelm, but the install isn\u2019t registered', fix: 'Register in Settings, System, Hybrid, or switch Settings, Emails to Amazon SES.' },
    relay_unreachable: { title: 'CoderHelm\u2019s mail service didn\u2019t answer', fix: 'This usually passes on its own. Press Check again in a minute.' },
    relay_unverified: { title: 'CoderHelm sends email once your install is verified', fix: 'Finish verifying in Settings, System, Hybrid.' },
    relay_paused: { title: 'CoderHelm paused email for this install', fix: 'Too many bounces or complaints. Fix the addresses Deliveries lists, then ask CoderHelm support to resume.' },
    unknown: { title: 'Email could not be checked', fix: 'You can check it later in Settings.' },
  },
  domain: {
    ok: { title: 'CoderHelm answers on your domain' },
    none: { title: 'CoderHelm uses its AWS address', fix: 'Add your own domain any time in CoderHelm: Settings, System, Domain.' },
    validating: { title: 'Waiting for the certificate record', fix: 'Add the records below where your domain’s DNS is hosted. New records can take up to an hour to show up; this page checks by itself.' },
    zone_not_delegated: { title: 'Your domain’s name servers don’t match its DNS zone yet', fix: 'At the company you bought the domain from, set the name servers to the ones your DNS host gives you. It can take up to a day.' },
    validation_wrong_value: { title: 'The certificate record has a different value', fix: 'Edit the record and paste the value below exactly, then save.' },
    caa_blocked: { title: 'Your domain doesn’t allow Amazon certificates', fix: 'Add a CAA record with the value 0 issue "amazon.com" next to your existing ones, then press Try again in CoderHelm: Settings, System, Domain.' },
    certificate_failed: { title: 'AWS could not issue the certificate', fix: 'Check the records below, then press Try again in CoderHelm: Settings, System, Domain.' },
    attaching: { title: 'Moving CoderHelm to your domain', fix: 'The certificate is issued. This takes about 10 minutes; this page follows along.' },
    attach_failed: { title: 'Moving to your domain failed', fix: 'Usually the hostname is still on another CloudFront distribution: remove it there, then press Try again in CoderHelm: Settings, System, Domain.' },
    dns_missing: { title: 'Waiting for the address record', fix: 'Add the address record below. New records can take up to an hour to show up; this page checks by itself.' },
    dns_wrong_value: { title: 'Your domain points somewhere else', fix: 'Edit the address record so its value is the CloudFront address below, then save.' },
    cname_at_apex: { title: 'The root of a domain can’t have a CNAME record', fix: 'Use a subdomain such as coderhelm.yourdomain.com instead, or an ALIAS or ANAME record if your DNS provider has one.' },
    https_failed: { title: 'Something else answers on your domain', fix: 'Point the record at the CloudFront address only, with no proxy in front. With Cloudflare, set the record to DNS only.' },
    api_unreachable: { title: 'The page loads but CoderHelm’s API doesn’t answer there', fix: 'Wait a few minutes and press Check again. If it stays, run the doctor command from Check your install.' },
    removing: { title: 'Moving back to the AWS address', fix: 'This takes about 10 minutes; this page follows along.' },
    unknown: { title: 'The domain could not be checked', fix: 'This usually passes on its own. Press Check again in a minute.' },
  },
  hybrid_registered: {
    ok: { title: 'Registered with CoderHelm' },
    not_registered: { title: 'Registering with CoderHelm', fix: 'This page does it by itself as soon as your CoderHelm answers.' },
    proof_failed: { title: 'CoderHelm can\u2019t reach your install yet', fix: 'It restarts after registering. This page tries again by itself; if it stays, check that your CloudFront address opens.' },
  },
  hybrid_name: {
    ok: { title: 'Your CoderHelm address is live' },
    requested: { title: 'Requesting the certificate', fix: 'Your install asks AWS for a certificate in your account. This page follows along.' },
    cert_pending: { title: 'Waiting for AWS to issue the certificate', fix: 'CoderHelm added the records. AWS usually issues it within 30 minutes; nothing to do.' },
    attaching: { title: 'Moving CoderHelm to the address', fix: 'About 10 minutes. It keeps working on its AWS address meanwhile.' },
    taken: { title: 'That name is taken', fix: 'Pick another name below; this page claims it for you.' },
    reserved: { title: 'That name is reserved', fix: 'Pick another name below; this page claims it for you.' },
    unknown: { title: 'The address isn\u2019t working yet', fix: 'Open Settings, System, Domain in CoderHelm for the reason and press Try again.' },
  },
  hybrid_github: {
    ok: { title: 'CoderHelm\u2019s GitHub App is linked' },
    no_link: { title: 'Install CoderHelm\u2019s GitHub App', fix: 'Press Install on GitHub, pick the repositories, and sign in to GitHub when it asks.' },
  },
  hybrid_jira: {
    ok: { title: 'Your Jira site is linked through CoderHelm' },
    no_link: { title: 'Link your Jira site through CoderHelm', fix: 'In CoderHelm, open Settings, Integrations, Jira and press Link. Sign in to CoderHelm as an admin of the team that connected the site, and confirm.' },
    syncing: { title: 'Copying the linked site\u2019s Jira settings', fix: 'CoderHelm linked the site. Your install copies its Jira app settings by itself; this page checks again.' },
  },
  hybrid_access: {
    broker_revoked: { title: 'CoderHelm turned off this install\u2019s access', fix: 'Contact support, or switch to your own GitHub App and domain.' },
  },
  hybrid_relay: {
    signature_mismatch: { title: 'Your install refused CoderHelm\u2019s signature', fix: 'The relay keys differ: register again in CoderHelm, Settings, System, Hybrid.' },
    signature_stale: { title: 'Forwarded events arrived late', fix: 'Usually a slow retry; check your install\u2019s clock if it keeps happening.' },
  },
  updates: {
    ok: { title: 'Automatic updates are on' },
    auto_off: { title: 'Automatic updates', fix: 'Optional: turn them on in CoderHelm, Settings, System, and pick a maintenance window.' },
    unknown: { title: 'Updates could not be checked', fix: 'Open Settings, System in CoderHelm after you sign in.' },
  },
  admin: {
    ok: { title: 'You are signed up' },
    not_signed_up: { title: 'Sign up as the first admin', fix: 'Open CoderHelm and sign up with the email you entered.' },
    unconfirmed: { title: 'Confirm your email', fix: 'Enter the code CoderHelm emailed you to finish signing up.' },
    no_admin_configured: { title: 'No admin email is set', fix: 'Sign up at your CoderHelm. The first person to sign up becomes an admin.' },
    unknown: { title: 'Sign up as the first admin', fix: 'Open CoderHelm and sign up with the email you entered.' },
  },
};

export function checkText(c: Pick<Check, 'id' | 'code' | 'status'> & { label?: string }): { title: string; fix?: string } {
  return CHECK_TEXT[c.id]?.[c.code] ?? { title: c.label || `${c.id.replace(/_/g, ' ')}: ${c.status}` };
}

/** What came back from the GitHub manifest flow (?github=), as one sentence and what to do. */
export const GITHUB_OUTCOMES: Record<string, { ok: boolean; title: string; fix?: string }> = {
  created: { ok: true, title: 'GitHub App created. Its keys went straight to your CoderHelm.' },
  created_restart_needed: { ok: true, title: 'GitHub App created.', fix: 'CoderHelm stored the keys but could not restart itself. In CoderHelm, open Settings, System and press Update to apply them.' },
  exists: { ok: true, title: 'Your CoderHelm already has a GitHub App.' },
  bad_state: { ok: false, title: 'Your CoderHelm did not recognize this request.', fix: 'The setup key in this browser does not match your install. Create the app from a terminal with the command below.' },
  bad_code: { ok: false, title: 'GitHub sent back something unexpected.', fix: 'Press Create GitHub App again.' },
  github_refused: { ok: false, title: 'GitHub did not hand over the app’s keys.', fix: 'The link from GitHub works once, for one hour. Press Create GitHub App again. GitHub may show the first app: delete it in GitHub settings, Developer settings.' },
  github_unreachable: { ok: false, title: 'Your CoderHelm could not reach GitHub.', fix: 'Press Create GitHub App again in a minute.' },
  store_failed: { ok: false, title: 'Your CoderHelm could not save the app’s keys.', fix: 'Open the installer log in AWS, then create the app from a terminal with the command below.' },
};

/** What came back from linking CoderHelm's GitHub App (?hybrid_github=). */
export const HYBRID_GITHUB_OUTCOMES: Record<string, { ok: boolean; title: string; fix?: string }> = {
  linked: { ok: true, title: 'CoderHelm\u2019s GitHub App is linked to your install.' },
  not_yours: { ok: false, title: 'GitHub says that installation isn\u2019t yours.', fix: 'Sign in to GitHub as an owner of the organization you installed the app on, then press Install on GitHub again.' },
  linked_elsewhere: { ok: false, title: 'That installation is already linked to another CoderHelm.', fix: 'Uninstall it there first, or install the app on another organization.' },
  used_by_hosted_team: { ok: false, title: 'That installation belongs to a team on coderhelm.com.', fix: 'Install the app on another organization, or use your own GitHub App.' },
  signin_failed: { ok: false, title: 'GitHub didn\u2019t finish signing you in.', fix: 'Press Install on GitHub again and allow the sign-in.' },
  github_unreachable: { ok: false, title: 'CoderHelm couldn\u2019t reach GitHub.', fix: 'Press Install on GitHub again in a minute.' },
  store_failed: { ok: false, title: 'CoderHelm couldn\u2019t save the link.', fix: 'Press Install on GitHub again in a minute.' },
  no_write_access: { ok: false, title: 'Your GitHub account can\u2019t push to any repository in that installation, so nothing was linked.', fix: 'Ask someone who can push to those repositories to press Install on GitHub, or get write access on GitHub and try again.' },
  declined: { ok: false, title: 'Nothing was linked: you chose Cancel on CoderHelm\u2019s confirmation page.', fix: 'If you meant to link it, press Install on GitHub again and choose Link.' },
  install_off: { ok: false, title: 'CoderHelm doesn\u2019t see your install as verified and active, so nothing was linked.', fix: 'Press Check again. If it stays, open Settings, System, Hybrid in CoderHelm; if access was turned off, contact support.' },
};

/** What the install said when a hybrid call was refused, as one sentence and the fix. */
export const HYBRID_ERRORS: Record<string, { title: string; fix: string }> = {
  taken: { title: 'That name is taken.', fix: 'Pick another name.' },
  reserved: { title: 'That name is reserved.', fix: 'Pick another name.' },
  proof_failed: { title: 'CoderHelm can\u2019t reach your install yet.', fix: 'It restarts after registering: this page tries again in a few seconds.' },
  hosted_unreachable: { title: 'Your install can\u2019t reach CoderHelm.', fix: 'Check that it can open api.coderhelm.com (a firewall or VPC rule), then press Try again.' },
  broker_unreachable: { title: 'Your install can\u2019t reach CoderHelm.', fix: 'Check that it can open api.coderhelm.com, then press Try again.' },
  broker_refused: { title: 'CoderHelm refused the request.', fix: 'Press Try again; if it stays, open Settings, System, Hybrid in CoderHelm.' },
  broker_revoked: { title: 'CoderHelm turned off this install\u2019s access.', fix: 'Contact support, or switch to the fully private setup.' },
  signature_mismatch: { title: 'The keys on the two sides differ.', fix: 'Register again in CoderHelm: Settings, System, Hybrid.' },
  bad_setup_key: { title: 'This browser\u2019s setup key doesn\u2019t match your install.', fix: 'Finish in CoderHelm: Settings, System, Hybrid.' },
  setup_closed: { title: 'Setup is finished.', fix: 'Continue in CoderHelm: Settings, System, Hybrid.' },
  no_cloudfront: { title: 'Your install\u2019s address isn\u2019t known yet.', fix: 'This page tries again by itself.' },
  rate_limited: { title: 'Too many tries.', fix: 'Wait a minute and press Try again.' },
};
export function hybridError(code: string | undefined, fallback: string): { title: string; fix: string } {
  return (code && HYBRID_ERRORS[code]) || { title: fallback, fix: 'Press Try again.' };
}

// ── Remembering (localStorage + URL) ─────────────────────────────────────

export const STORAGE_PREFIX = 'coderhelm-install:';
export const STORAGE_LAST = `${STORAGE_PREFIX}last`;

/** The non-secret part of the state, for the address bar (bookmarkable, shareable with yourself). */
export function stateToQuery(s: InstallState): string {
  const q = new URLSearchParams();
  if (s.launchedAt || s.url) {
    q.set('id', s.statusId);
    q.set('region', s.region);
    q.set('stage', s.stage);
  }
  if (s.url) q.set('url', s.url);
  return q.toString();
}

/** What the address bar says (also the stack's InstallGuide output). */
export function queryToPartial(search: string): Partial<InstallState> & { github?: string; app?: string; hybridGithub?: string } {
  const q = new URLSearchParams(search);
  const out: Partial<InstallState> & { github?: string; app?: string; hybridGithub?: string } = {};
  const hg = q.get('hybrid_github');
  if (hg && /^[a-z_]{2,40}$/.test(hg)) out.hybridGithub = hg;
  const id = q.get('id');
  if (id && STATUS_ID_RE.test(id)) out.statusId = id;
  const region = q.get('region');
  if (region && REGIONS.some((r) => r.id === region)) out.region = region;
  const stage = q.get('stage');
  if (stage && STAGE_RE.test(stage)) out.stage = stage;
  const url = q.get('url');
  if (url) {
    const n = normalizeUrl(url);
    if (n) out.url = n;
  }
  const github = q.get('github');
  if (github && /^[a-z_]{2,40}$/.test(github)) out.github = github;
  const app = q.get('app');
  if (app && /^[A-Za-z0-9-]{1,80}$/.test(app)) out.app = app;
  return out;
}

/** A stored state, if it parses. */
export function parseStored(raw: string | null): InstallState | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v !== 'object' || !STATUS_ID_RE.test(v.statusId)) return null;
    // Saved before the setup choice existed: that guide was fully private
    // (the old default), so the hybrid default never applies to it.
    const before = v.setup !== 'private' && v.setup !== 'hybrid'
      ? { setup: 'private' as const, domainChoice: 'aws' as const, githubChoice: 'own' as const, jiraChoice: 'own' as const, appsMode: 'private' as const }
      : {};
    const s: InstallState = { ...newState(), ...before, ...v };
    // Saved before the Your data step existed: the guide goes on as it was.
    if (typeof v.dataDone !== 'boolean') s.dataDone = true;
    if (v.dataChoice !== 'fresh' && v.dataChoice !== 'move') s.dataChoice = 'fresh';
    // A saved guide keeps the model choice it was saved with; one saved
    // before the choice was asked for, and already launched, ran on Bedrock.
    if (v.provider !== 'anthropic' && v.provider !== 'bedrock') s.provider = v.launchedAt ? 'bedrock' : 'anthropic';
    // Saved before the Jira choice existed: follow the setup it was saved with,
    // so a hybrid install keeps CoderHelm's Jira app on like its GitHub App.
    if (v.jiraChoice !== 'own' && v.jiraChoice !== 'hosted') {
      s.jiraChoice = s.setup === 'hybrid' || s.githubChoice === 'hosted' ? 'hosted' : 'own';
    }
    // Saved before the one Other apps choice: per-tool choices count as
    // CoderHelm's apps when any tool was on (a tool never set was on), as
    // fully private when all were off; none saved follows the setup.
    if (v.appsMode !== 'coderhelm' && v.appsMode !== 'private') {
      const old = v.appChoices && typeof v.appChoices === 'object' ? (v.appChoices as Record<string, unknown>) : null;
      s.appsMode = old
        ? ['notion', 'confluence', 'google_drive'].some((t) => old[t] !== 'own') ? 'coderhelm' : 'private'
        : s.setup === 'hybrid' ? 'coderhelm' : 'private';
    }
    delete (s as { appChoices?: unknown }).appChoices;
    return s;
  } catch {
    return null;
  }
}

/** How long the install has been running, as words. */
export function elapsed(ms: number): string {
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'less than a minute';
  return m === 1 ? '1 minute' : `${m} minutes`;
}

export function bedrockConsoleUrl(region: string): string {
  return `https://${region}.console.aws.amazon.com/bedrock/home?region=${region}#/providers?provider=anthropic`;
}

export function sesConsoleUrl(region: string): string {
  return `https://${region}.console.aws.amazon.com/ses/home?region=${region}#/account`;
}

/** The Bedrock inference profile prefix the Launch Stack picks for a region ("auto"). */
export function bedrockPrefixFor(region: string): string {
  if (/^us-gov-/.test(region)) return 'us-gov.';
  if (/^(us|ca)-/.test(region)) return 'us.';
  if (/^eu-/.test(region)) return 'eu.';
  if (/^ap-/.test(region)) return 'apac.';
  return 'global.';
}

/** The models a new install calls (the release's defaults: primary and light), as Bedrock ids. */
export const DEFAULT_MODELS = ['claude-opus-5-6', 'claude-sonnet-5-6'];
/**
 * Bedrock offers Opus 5.6 and Sonnet 5.6 under the us. and global. profiles
 * only; an install on another prefix calls Opus 5.5 and Sonnet 5.5 in their
 * place (the platform's release_models.json, bedrock_stand_ins).
 */
export const STAND_IN_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5'];
export function defaultBedrockModels(region: string): string[] {
  const p = bedrockPrefixFor(region);
  const models = p === 'us.' || p === 'global.' ? DEFAULT_MODELS : STAND_IN_MODELS;
  return models.map((m) => `${p}anthropic.${m}`);
}

/**
 * The install's public GET /api/setup/status (shared with the CLI's doctor
 * and the dashboard's checklist; contract in docs/self-host/check-your-install.md).
 * It publishes no ids or URLs, so the guide adds its own links here: the
 * Bedrock and SES consoles for the region it launched in, and the models a
 * new install calls.
 */
export function parseSetupStatus(v: unknown, region: string): SetupStatus | null {
  const d = v as { schema?: number; setup_open?: boolean; version?: string; github_manifest_ready?: boolean; checks?: Check[] } | null;
  if (!d || typeof d !== 'object' || d.schema !== 1 || !Array.isArray(d.checks)) return null;
  if (d.setup_open === false) {
    // Someone has signed up: the setup window is closed and the install is
    // ready. The Jira link, made after sign-up, still reports its check.
    const checks: Check[] = ['api', 'github_app', 'github_installed', 'models', 'admin'].map((id): Check => ({ id, status: 'pass', code: 'ok' }));
    const jira = d.checks.find((c) => c && c.id === 'hybrid_jira' && typeof c.status === 'string' && typeof c.code === 'string');
    if (jira) checks.splice(checks.length - 1, 0, { id: jira.id, status: jira.status, code: jira.code, label: jira.label, required: false });
    return { schema: 1, ready: true, version: d.version ?? null, github_manifest_ready: false, checks, closed: true };
  }
  const checks = d.checks
    .filter((c) => c && typeof c.id === 'string' && typeof c.status === 'string')
    .map((c): Check => {
      if (c.id === 'models') {
        const models = c.status === 'pass' || c.status === 'skip' ? [] : defaultBedrockModels(region).map((id) => ({ id, status: 'fail' }));
        return { ...c, detail: { console_url: bedrockConsoleUrl(region), models } };
      }
      if (c.id === 'email') return { ...c, detail: { console_url: sesConsoleUrl(region) } };
      return { ...c };
    });
  return { schema: 1, ready: !!(d as { ready?: boolean }).ready, version: d.version ?? null, github_manifest_ready: d.github_manifest_ready, checks };
}

// ── Your own domain ──────────────────────────────────────────────────────

/** Domains with a two-part public suffix people commonly use (co.uk and the like). */
const TWO_PART_SUFFIXES = ['co.uk', 'org.uk', 'ac.uk', 'com.au', 'net.au', 'org.au', 'co.nz', 'co.jp', 'com.br', 'co.in', 'co.za', 'com.mx', 'com.sg'];

/** The registrable domain of a hostname (example.com for coderhelm.example.com), best effort. */
export function baseDomain(hostname: string): string {
  const labels = hostname.split('.');
  const two = labels.slice(-2).join('.');
  const n = TWO_PART_SUFFIXES.includes(two) ? 3 : 2;
  return labels.slice(-n).join('.');
}

/** What to type in a provider's Name box when it adds the domain itself ("@" for the root). */
export function relativeName(name: string, hostname: string): string {
  const base = baseDomain(hostname);
  if (name === base) return '@';
  return name.endsWith(`.${base}`) ? name.slice(0, -(base.length + 1)) : name;
}

/** Where people add DNS records, for the providers most people use. */
export const DNS_PROVIDERS: { id: string; name: string; where: string; url?: string }[] = [
  { id: 'cloudflare', name: 'Cloudflare', where: 'DNS, Records, Add record. Set Proxy status to DNS only (the grey cloud).', url: 'https://dash.cloudflare.com/' },
  { id: 'godaddy', name: 'GoDaddy', where: 'My Products, your domain, DNS, Add New Record. Type only the short name.', url: 'https://dcc.godaddy.com/control/portfolio' },
  { id: 'namecheap', name: 'Namecheap', where: 'Domain List, Manage, Advanced DNS, Add New Record. The Host is the short name.', url: 'https://ap.www.namecheap.com/domains/list/' },
  { id: 'squarespace', name: 'Squarespace (formerly Google Domains)', where: 'Domains, your domain, DNS, Custom records.', url: 'https://account.squarespace.com/domains' },
  { id: 'porkbun', name: 'Porkbun', where: 'Domain Management, your domain, DNS. The Host is the short name.', url: 'https://porkbun.com/account/domainsSpeedy' },
  { id: 'route53', name: 'Amazon Route 53', where: 'Route 53, Hosted zones, your zone, Create record. Record type CNAME; add both records yourself (CoderHelm never changes your DNS).', url: 'https://console.aws.amazon.com/route53/v2/hostedzones' },
  { id: 'azure', name: 'Azure DNS', where: 'DNS zones, your zone, Record set. Type CNAME.', url: 'https://portal.azure.com/#browse/Microsoft.Network%2FdnsZones' },
  { id: 'other', name: 'Somewhere else', where: 'Open the DNS or zone settings where you bought the domain (or wherever its name servers are run) and add a CNAME record for each line.' },
];

export type DomainRow = { id: string; label: string; status: RowStatus };

/** The domain step's progress, from the install's domain code. */
export function domainRows(code: string | undefined): DomainRow[] {
  const at = (() => {
    switch (code) {
      case 'validating': case 'zone_not_delegated': case 'validation_wrong_value': case 'caa_blocked': case 'certificate_failed': return 0;
      case 'attaching': case 'attach_failed': return 1;
      case 'dns_missing': case 'dns_wrong_value': case 'cname_at_apex': return 2;
      case 'https_failed': case 'api_unreachable': return 3;
      case 'ok': return 4;
      default: return -1;
    }
  })();
  const failed = ['zone_not_delegated', 'validation_wrong_value', 'caa_blocked', 'certificate_failed', 'attach_failed', 'dns_wrong_value', 'cname_at_apex', 'https_failed', 'api_unreachable'].includes(code ?? '');
  const row = (i: number): RowStatus => (at > i ? 'pass' : at === i ? (failed ? 'fail' : 'active') : 'pending');
  const rows: DomainRow[] = [
    { id: 'certificate', label: 'Certificate record found, certificate issued', status: row(0) },
    { id: 'move', label: 'CoderHelm moved to your domain', status: row(1) },
    { id: 'address', label: 'Address record found', status: row(2) },
    { id: 'https', label: 'CoderHelm answers on your domain over HTTPS', status: row(3) },
  ];
  return rows;
}

/** The Address step's progress, from the hybrid checks (and a claim the install refused). */
export function hybridRows(setup: SetupStatus | null, name: string, claimRefused: boolean): DomainRow[] {
  const reg = findCheck(setup, 'hybrid_registered');
  const nm = findCheck(setup, 'hybrid_name');
  const host = `${name || 'yourname'}.${NAME_ZONE}`;
  const r0: RowStatus = reg?.status === 'pass' ? 'pass' : reg?.status === 'fail' && reg.code !== 'not_registered' ? 'fail' : 'active';
  const at = (() => {
    if (!nm) return claimRefused ? -1 : 0;
    switch (nm.code) {
      case 'requested': case 'cert_pending': return 2;
      case 'attaching': return 3;
      case 'ok': return 4;
      default: return nm.status === 'fail' ? 3 : 2;
    }
  })();
  const failed = nm?.status === 'fail';
  const row = (i: number): RowStatus => (r0 !== 'pass' ? 'pending' : at > i ? 'pass' : at === i ? (failed ? 'fail' : 'active') : 'pending');
  return [
    { id: 'registered', label: 'Registered with CoderHelm and verified', status: r0 },
    { id: 'claimed', label: claimRefused ? 'Pick another name' : `${host} reserved for you`, status: r0 !== 'pass' ? 'pending' : claimRefused ? 'fail' : at >= 1 || nm ? 'pass' : 'active' },
    { id: 'certificate', label: 'Certificate issued in your AWS account', status: row(2) },
    { id: 'live', label: `CoderHelm answers on ${host}`, status: row(3) },
  ];
}

/**
 * A finished step as the guide recorded it: every check done and what the
 * step gave. Looking back at a step shows this, without asking the install
 * again (once someone signs up it no longer answers the setup checks).
 */
export interface FinishedStep {
  title: string;
  outcome: string;
  href?: string;
  rows: { id: string; label: string }[];
}

export function finishedStep(step: StepId, s: InstallState): FinishedStep | null {
  const labels = (rows: { id: string; label: string }[]) => rows.map(({ id, label }) => ({ id, label }));
  switch (step) {
    case 'aws':
      return { title: 'CoderHelm is installed in your AWS account', outcome: `It runs in your AWS account, in ${s.region}.`, href: s.url || undefined, rows: labels(progressRows(null, true, true)) };
    case 'data':
      return { title: 'Your data', outcome: s.dataChoice === 'move' ? 'You asked CoderHelm to move your team from app.coderhelm.com.' : 'You started fresh.', rows: [] };
    case 'domain': {
      const host = cleanHostname(s.hostname);
      return { title: `${host || 'Your domain'} is live`, outcome: `CoderHelm answers on ${host || 'your domain'} over HTTPS.`, href: host ? `https://${host}` : undefined, rows: labels(domainRows('ok')) };
    }
    case 'address': {
      const name = cleanName(s.coderhelmName);
      const host = `${name || 'yourname'}.${NAME_ZONE}`;
      return { title: `${host} is live`, outcome: `CoderHelm answers on ${host}.`, href: name ? `https://${host}` : undefined, rows: labels(hybridRows(null, name, false)) };
    }
    case 'github':
      return {
        title: 'GitHub is connected',
        outcome: s.githubChoice === 'hosted' ? 'CoderHelm\u2019s GitHub app is installed on your repositories.' : 'Your GitHub App is installed on your repositories.',
        rows: [
          { id: 'app', label: s.githubChoice === 'hosted' ? 'CoderHelm\u2019s app' : 'GitHub App created' },
          { id: 'installed', label: 'Installed on your repositories' },
        ],
      };
    case 'models':
      return {
        title: 'Claude answers',
        outcome: s.provider === 'anthropic' ? 'CoderHelm calls Claude with an Anthropic API key.' : s.provider === 'bedrock' ? 'CoderHelm calls Claude on Amazon Bedrock in your AWS account.' : 'CoderHelm calls Claude.',
        rows: [{ id: 'models', label: 'Claude answers' }],
      };
    case 'jira': {
      const site = jiraSiteHost(s.jiraSite ?? '');
      return { title: 'Your Jira site is linked', outcome: site ? `${site} sends its events to your install through CoderHelm.` : 'Your Jira site sends its events to your install through CoderHelm.', rows: labels(jiraRows(null)) };
    }
    default:
      return null;
  }
}

/** The install's own address: their domain or its CoderHelm address (null on the AWS address). */
export function customAddress(s: Pick<InstallState, 'domainChoice' | 'hostname' | 'coderhelmName'>): string | null {
  if (s.domainChoice === 'own') {
    const h = cleanHostname(s.hostname);
    return h ? `https://${h}` : null;
  }
  if (s.domainChoice === 'coderhelm') {
    const n = cleanName(s.coderhelmName);
    return n ? `https://${n}.${NAME_ZONE}` : null;
  }
  return null;
}

/**
 * Where the guide follows the install once its own address is live, so every
 * link and mention uses it (and an AWS address in the link never wins).
 * Their domain: once the install's domain check passes (it includes HTTPS).
 * A CoderHelm address: once the install says the name is live and the
 * address itself answers (`probe`). Once someone has signed up the install
 * no longer reports either check, so the address itself is asked. Null:
 * stay where it is.
 */
export function followAddress(s: Pick<InstallState, 'domainChoice' | 'hostname' | 'coderhelmName' | 'url'>, setup: SetupStatus | null): { url: string; probe: boolean } | null {
  const want = customAddress(s);
  if (!want || !setup || s.url.replace(/\/+$/, '') === want) return null;
  const check = findCheck(setup, s.domainChoice === 'own' ? 'domain' : 'hybrid_name');
  if (check?.status === 'pass') return { url: want, probe: s.domainChoice !== 'own' };
  if (setup.closed) return { url: want, probe: true };
  return null;
}

/** Once the domain answers, the guide follows the install there (the GitHub App then gets its URLs). */
export function domainUrl(s: Pick<InstallState, 'domainChoice' | 'hostname' | 'url'>, setup: SetupStatus | null): string | null {
  if (s.domainChoice !== 'own' || !s.hostname) return null;
  if (findCheck(setup, 'domain')?.status !== 'pass') return null;
  const want = `https://${cleanHostname(s.hostname)}`;
  return s.url === want ? null : want;
}

// ── Optional setup (after Ready) ─────────────────────────────────────────

export interface OptionalItem {
  id: string;
  title: string;
  why: string;
  /** done: the install says so; todo: it says not yet; auto: the install did it; unknown: no check before sign-in. */
  state: 'done' | 'todo' | 'auto' | 'unknown';
  /** One primary link, pre-filled where it can be. */
  action?: { label: string; href: string };
  fix?: string;
  doc: string;
}

/** Everything else a person can set up, each with its check (when the install reports one) and one action. */
export function optionalSetup(s: Pick<InstallState, 'url' | 'region' | 'provider' | 'domainChoice'> & Partial<Pick<InstallState, 'emailTransport' | 'jiraChoice' | 'jiraSite'>>, setup: SetupStatus | null): OptionalItem[] {
  const url = s.url.replace(/\/+$/, '');
  const at = (path: string) => (url ? `${url}${path}` : path);
  const check = (id: string) => findCheck(setup, id);
  const state = (id: string): OptionalItem['state'] => {
    const c = check(id);
    if (!c) return 'unknown';
    return c.status === 'pass' ? 'done' : 'todo';
  };
  const email = check('email');
  const items: OptionalItem[] = [];
  const domain = check('domain');
  if (s.domainChoice !== 'coderhelm' && !(s.domainChoice === 'own' && domain?.status === 'pass')) {
    items.push({
      id: 'domain', title: 'Use your own domain', why: 'An address that’s easy to share.',
      state: domain ? (domain.status === 'pass' ? 'done' : 'todo') : 'unknown',
      action: { label: 'Open Settings, System', href: at('/settings/system/#domain') },
      fix: domain && domain.code !== 'none' ? checkText(domain).fix : undefined,
      doc: '/self-host/domains/',
    });
  }
  // Through CoderHelm's mail service there is no SES to set up.
  if (s.emailTransport !== 'coderhelm') {
    items.push({
      id: 'email', title: 'Email reaches your whole team', why: 'So invites and run results reach everyone on your team, not only confirmed addresses.',
      state: email ? (email.status === 'pass' ? 'done' : 'todo') : 'unknown',
      action: email && ['identity_unverified', 'identity_missing', 'dkim_pending'].includes(email.code)
        ? { label: 'Open SES identities', href: `https://${s.region}.console.aws.amazon.com/ses/home?region=${s.region}#/identities` }
        : { label: 'Request production access', href: sesConsoleUrl(s.region) },
      fix: email && email.status !== 'pass' ? checkText(email).fix : undefined,
      doc: '/self-host/email/',
    });
  }
  items.push({
    id: 'optional_emails', title: 'Weekly summary email (off; turn on in Settings)',
    why: 'Optional emails start off on your install; turn on the ones your team wants.',
    state: 'unknown', action: { label: 'Open Settings, Emails', href: at('/settings/emails/') }, doc: '/self-host/email/',
  });
  items.push({
    id: 'invite', title: 'Invite your team', why: 'Only you can sign in until you invite people or allow an email domain.',
    state: 'unknown', action: { label: 'Open Settings, People', href: at('/settings/people/') }, doc: '/self-host/',
  });
  if (s.provider === 'anthropic') {
    items.push({
      id: 'anthropic', title: 'Add your Anthropic API key', why: 'Each team calls Claude with its own key.',
      state: 'unknown', action: { label: 'Open Settings, AI models', href: at('/settings/models/') }, doc: '/self-host/model-providers/',
    });
  }
  items.push({
    id: 'chat', title: 'Slack or Teams notices', why: 'Pull requests, reviews and alerts in the channel your team already reads.',
    state: 'unknown', action: { label: 'Open Settings, Alerts', href: at('/settings/alerts/') }, doc: '/self-host/integrations/',
  });
  const jiraLink = s.jiraChoice === 'hosted' ? check('hybrid_jira') : undefined;
  items.push(jiraLink
    ? {
      id: 'jira', title: 'Link your Jira site through CoderHelm', why: 'Assign a ticket to CoderHelm instead of a GitHub issue; its events come through CoderHelm\u2019s Jira app.',
      state: jiraLink.status === 'pass' ? 'done' : 'todo', fix: CHECK_TEXT.hybrid_jira[jiraLink.code]?.fix,
      action: { label: 'Open Settings, Integrations, Jira', href: s.url ? jiraLinkUrl(s.url, s.jiraSite ?? '') : at('/settings/integrations/jira/') }, doc: '/self-host/hybrid/#jira-through-coderhelm',
    }
    : {
      id: 'jira', title: 'Start work from Jira tickets', why: 'Assign a ticket to CoderHelm instead of a GitHub issue.',
      state: 'unknown', action: { label: 'Open Settings, Integrations', href: at('/settings/integrations/jira/') }, doc: '/self-host/integrations/',
    });
  const updates = check('updates');
  items.push({
    id: 'updates', title: 'Automatic updates', why: 'New releases install by themselves in your maintenance window, health checked and rolled back if unhealthy.',
    state: updates ? (updates.status === 'pass' ? 'done' : 'todo') : 'unknown',
    action: { label: 'Open Settings, System', href: at('/settings/system/') }, doc: '/self-host/updates/',
  });
  items.push({
    id: 'hybrid_apps', title: 'Integrations through CoderHelm\u2019s apps, or your own',
    why: 'One choice for every tool: one-click sign-in through CoderHelm\u2019s apps (Jira, Notion, Confluence, Google Drive, Figma and any added later), or fully private with your own apps.',
    state: 'unknown', action: { label: 'Open Settings, System, Hybrid', href: at('/settings/system/#hybrid') }, doc: '/self-host/hybrid/',
  });
  items.push({
    id: 'deliveries', title: 'See every event in and out',
    why: 'Deliveries lists each webhook, forward, notification and email with what happened and the fix for any failure.',
    state: 'auto', action: { label: 'Open Settings, Deliveries', href: at('/settings/deliveries/') }, doc: '/self-host/deliveries/',
  });
  items.push({
    id: 'backups', title: 'Backups', why: 'Point-in-time recovery (35 days) on every table and a versioned bucket, from the install itself.',
    state: 'auto', doc: '/self-host/backups/',
  });
  return items;
}

/** What the progress file says about the domain, merged into what this browser remembers. */
export function withDomainDoc(s: InstallState, doc: StatusDoc | null): InstallState | null {
  const d = doc?.domain;
  if (!d) return null;
  if (s.domainDoc && JSON.stringify(s.domainDoc) === JSON.stringify(d) && s.domainChoice === 'own' && s.hostname === d.hostname) return null;
  return { ...s, domainChoice: 'own', hostname: d.hostname, domainDoc: d };
}
