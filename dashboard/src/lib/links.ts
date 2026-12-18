// The one place a link to GitHub, Jira or another page of this dashboard is
// built. Components call these and never join a URL themselves
// (`scripts/no-hand-built-links.mjs` fails the lint when one does).
//
// A builder returns null when what it was given can't name a place: a repo
// that isn't `owner/name` (some runs carry "/"), a number that isn't a
// positive whole number (a ticket run's issue number is 0), an empty path.
// Callers show plain text for a null instead of a link that 404s.

export interface LinkContext {
  /** The GitHub host, `github.com` unless the install uses another. */
  githubHost?: string;
  /** The team's Jira site: `https://acme.atlassian.net` or `acme.atlassian.net`. */
  jiraSite?: string | null;
}

let ambient: LinkContext = {};

/** The host and Jira site the page learned from the team's connections. */
export function setLinkContext(next: LinkContext): void {
  ambient = { ...ambient, ...next };
}

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/** `owner/name`, or null when it isn't one. */
export function validRepo(repo: string | null | undefined): string | null {
  const r = (repo ?? "").trim();
  return REPO.test(r) ? r : null;
}

function positive(n: number | string | null | undefined): number | null {
  const v = typeof n === "string" ? Number(n) : n;
  return typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null;
}

function base(ctx?: LinkContext): string {
  const host = (ctx?.githubHost ?? ambient.githubHost ?? "github.com").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return `https://${host}`;
}

function repoBase(repo: string | null | undefined, ctx?: LinkContext): string | null {
  const r = validRepo(repo);
  return r ? `${base(ctx)}/${r.split("/").map(encodeURIComponent).join("/")}` : null;
}

const seg = (s: string) => s.split("/").filter(Boolean).map(encodeURIComponent).join("/");

export function repoUrl(repo: string | null | undefined, ctx?: LinkContext): string | null {
  return repoBase(repo, ctx);
}

function numbered(kind: "pull" | "issues", repo: string | null | undefined, number: number | string | null | undefined, ctx?: LinkContext): string | null {
  const b = repoBase(repo, ctx);
  const n = positive(number);
  return b && n ? `${b}/${kind}/${n}` : null;
}

export function prUrl(repo: string | null | undefined, number: number | string | null | undefined, ctx?: LinkContext): string | null {
  return numbered("pull", repo, number, ctx);
}

export function issueUrl(repo: string | null | undefined, number: number | string | null | undefined, ctx?: LinkContext): string | null {
  return numbered("issues", repo, number, ctx);
}

export function commitUrl(repo: string | null | undefined, sha: string | null | undefined, ctx?: LinkContext): string | null {
  const b = repoBase(repo, ctx);
  const s = (sha ?? "").trim();
  return b && /^[0-9a-f]{4,64}$/i.test(s) ? `${b}/commit/${s}` : null;
}

export function compareUrl(repo: string | null | undefined, from: string, to: string, ctx?: LinkContext): string | null {
  const b = repoBase(repo, ctx);
  return b && from && to ? `${b}/compare/${encodeURIComponent(from)}...${encodeURIComponent(to)}` : null;
}

/** A file at a commit (or `HEAD`), with the line when there is one. */
export function fileUrl(repo: string | null | undefined, ref: string | null | undefined, path: string | null | undefined, line?: number | null, ctx?: LinkContext): string | null {
  const b = repoBase(repo, ctx);
  const p = seg(path ?? "");
  if (!b || !p) return null;
  const l = positive(line);
  return `${b}/blob/${seg(ref || "HEAD")}/${p}${l ? `#L${l}` : ""}`;
}

export function userUrl(login: string | null | undefined, ctx?: LinkContext): string | null {
  const l = (login ?? "").trim();
  return /^[A-Za-z0-9][A-Za-z0-9-]*(\[bot\])?$/.test(l) ? `${base(ctx)}/${encodeURIComponent(l)}` : null;
}

/** GitHub's own settings pages (the account's security page and the like). */
export function githubSettingsUrl(path: string, ctx?: LinkContext): string {
  return `${base(ctx)}/settings/${seg(path)}`;
}

/** A repo's PR or issue named in text: `owner/repo#42`, `owner/repo/pull/42` or a full URL. */
export function parseRepoRef(text: string): { repo: string; number: number } | null {
  const m = /(?:^|[\s(])(?:https?:\/\/[^/\s]+\/)?([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:#|\/(?:pull|issues)\/)(\d+)\b/.exec(text);
  return m ? { repo: m[1], number: Number(m[2]) } : null;
}

/** The Jira site as `https://host`, or null when none is known. */
export function jiraBase(site?: string | null): string | null {
  const s = (site ?? ambient.jiraSite ?? "").trim().replace(/\/+$/, "");
  if (!s) return null;
  const host = s.replace(/^https?:\/\//, "");
  return /^[A-Za-z0-9.-]+(:\d+)?$/.test(host) ? `https://${host}` : null;
}

/** A Jira ticket: `https://acme.atlassian.net/browse/ACME-12`. */
export function ticketUrl(key: string | null | undefined, site?: string | null): string | null {
  const b = jiraBase(site);
  const k = (key ?? "").trim();
  return b && /^[A-Z][A-Z0-9_]*-\d+$/.test(k) ? `${b}/browse/${k}` : null;
}

// ---- This dashboard's own pages (static export: every page takes its subject in the query) ----

/** A run's page. */
export function runHref(runId: string | null | undefined, extra?: { tab?: string; output?: string }): string {
  const q = new URLSearchParams({ id: runId ?? "" });
  if (extra?.tab) q.set("tab", extra.tab);
  if (extra?.output) q.set("output", extra.output);
  return `/runs/detail?${q.toString()}${extra?.output ? "#outputs" : ""}`;
}

/** A code review session's page. */
export function reviewSessionHref(sessionId: string | null | undefined): string {
  return `/reviewer/session?id=${encodeURIComponent(sessionId ?? "")}`;
}

/** The PR list with one pull request's panel open (keeps the scope's query). */
export function prPanelHref(repo: string, number: number, scope?: URLSearchParams | string): string | null {
  const r = validRepo(repo);
  const n = positive(number);
  if (!r || !n) return null;
  const q = new URLSearchParams(scope ?? "");
  q.set("pr", `${r}#${n}`);
  return `/prs?${q.toString()}`;
}

/** For pages that only exist for a real review: the PR, else its repo, else the host. */
export function prUrlOrRepo(repo: string | null | undefined, number: number | string | null | undefined, ctx?: LinkContext): string {
  return prUrl(repo, number, ctx) ?? repoUrl(repo, ctx) ?? base(ctx);
}

/** True for an address on the install's GitHub host. */
export function isGithubUrl(url: string | null | undefined, ctx?: LinkContext): url is string {
  return !!url && url.startsWith(`${base(ctx)}/`);
}

/** The target of a link written in an answer or a document: this dashboard's own pages open in place, everything else in a new tab. */
export function markdownLinkProps(href: string | null | undefined): { target?: string; rel?: string } {
  return href && href.startsWith("/") && !href.startsWith("//") ? {} : { target: "_blank", rel: "noopener noreferrer" };
}

/** One AWS account's access page: what CoderHelm may read there. */
export function awsAccessHref(account: string): string {
  return `/settings/integrations/aws/access/?account=${encodeURIComponent(account)}`;
}
