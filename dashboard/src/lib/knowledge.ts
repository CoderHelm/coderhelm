// Knowledge: knowledge bases, the apps they stay in sync with, and the
// words the pages use for where each one is. Uploads reuse the signed-upload
// helpers in ./brain.

import { ApiError, request } from "./api";
import type { BaseInput, KnowledgeFile, KnowledgeLimits, SignedUpload } from "./brain";
import { suggestBaseName } from "./kb-name";

export { fileSize, uploadProblem, uploadToSignedUrl } from "./brain";
export type { BaseInput, KnowledgeLimits, SignedUpload } from "./brain";

/** The apps a knowledge base can hold pages from, and imports (an S3 bucket, an archive). */
export type SourceKind = "notion" | "confluence" | "sanity" | "google_drive" | "github" | "web" | "s3" | "archive";
/**
 * What the add flow starts from: an app, an import, uploads, a Bedrock
 * knowledge base or a search tool (MCP) connected in place, or importing
 * what a Bedrock knowledge base was built from.
 */
export type AddKind = SourceKind | "upload" | "bedrock_kb" | "mcp" | "bedrock_import";

/** Sources that are imports (an S3 bucket, an archive): read once and kept in sync like the apps. */
export const IMPORT_KINDS: readonly string[] = ["s3", "archive"];

/** Where a base's passages are: kept here, or connected in place and searched live where it lives. */
export type Backend =
  | { kind: "local" }
  | {
      kind: "remote";
      provider: "bedrock_kb";
      /** "Bedrock knowledge base". */
      label: string;
      /** The knowledge base's ARN. */
      target: string;
      region: string;
      account: string;
      /** `install`: this install's own role; `account`: the team's role in that account. */
      access: "install" | "account";
      /** Bedrock's hybrid search is used (the vector store supports it). */
      hybrid: boolean;
    }
  | {
      kind: "remote";
      provider: "mcp";
      /** "Search tool (MCP)". */
      label: string;
      /** The Connected apps server's id. */
      target: string;
      server_name: string;
      /** `team`: the team's connection; `per_person`: each person's own sign-in. */
      access: "team" | "per_person";
      per_person: boolean;
      search_tool: string;
      fetch_tool: string | null;
    };

/** A remote MCP server on Connected apps that can be searched in place. */
export interface SearchToolServer {
  id: string;
  name: string;
  url: string;
  sharing: "shared" | "personal";
  /** The team's connection works (shared), or yours does (personal). */
  connected: boolean;
  /** CoderHelm's best guess at the tool that searches. */
  search_tool: string | null;
  fetch_tool: string | null;
  tools: { name: string; description: string }[];
}

/** One data source of a Bedrock knowledge base, for importing what it was built from. */
export interface BedrockDataSource {
  id: string;
  name: string;
  /** `S3`, `CONFLUENCE`, `SHAREPOINT`, `WEB`, `SALESFORCE`, `CUSTOM`, ... */
  type: string;
  status: string;
  bucket: string;
  prefixes: string[];
  /** The account the bucket is in. */
  bucket_account: string;
  importable: boolean;
  /** A CoderHelm connector that reads the originals instead. */
  use_instead: "confluence" | "web" | "";
  note: string;
}

export interface BedrockImport {
  name: string;
  account: string;
  region: string;
  data_sources: BedrockDataSource[];
}

/** A Bedrock knowledge base found in a self-hosted install's own account. */
export interface BedrockListed {
  arn: string;
  id: string;
  name: string;
  description: string;
  status: string;
  updated_at: string;
}

/** What connecting a Bedrock knowledge base starts from. */
export interface BedrockStart {
  /** A self-hosted install, which lists its own account's knowledge bases. */
  install: boolean;
  install_account: string;
  region: string;
  /** Null when not listed (hosted, or the list failed: see list_error). */
  bases: BedrockListed[] | null;
  list_error: { message: string; fix: string; code: string } | null;
  /** The team's connected AWS accounts. */
  accounts: { account: string; region: string }[];
  /** ARNs already connected by this team. */
  connected: string[];
}

/** What connecting a search tool starts from. */
export interface SearchToolsStart {
  servers: SearchToolServer[];
  /** Server ids already connected as a knowledge base. */
  connected: string[];
}

/** Why connecting failed, with what to do and (when the role only lacks the permission) the update that grants it. */
export interface ConnectProblem {
  message: string;
  fix: string;
  code: string;
  grant: { url: string; stack_name: string; account: string } | null;
}

/** A failed connect, read from the gateway's answer. */
export function connectProblem(e: unknown, fallback: string): ConnectProblem {
  const body = e instanceof ApiError ? e.body : undefined;
  const grant = body?.grant as ConnectProblem["grant"] | undefined;
  return {
    message: e instanceof Error && e.message ? e.message : fallback,
    fix: typeof body?.fix === "string" ? body.fix : "",
    code: typeof body?.code === "string" ? body.code : "",
    grant: grant && typeof grant.url === "string" && grant.url.startsWith("https://console.aws.amazon.com/") ? grant : null,
  };
}

/** A Bedrock knowledge base ARN, as the gateway accepts it. */
export const KB_ARN = /^arn:aws:bedrock:[a-z0-9-]+:\d{12}:knowledge-base\/[A-Z0-9]{10}$/;

/** `approval`: a large first sync waits for an admin to start it. */
export type SourceStatus = "queued" | "syncing" | "ready" | "error" | "approval";

export interface Selected {
  id: string;
  title: string;
  kind: string;
  path: string[];
  include_children: boolean;
}

export interface SourceError {
  message: string;
  fix: string;
  /** `reconnect`, `sign_in`, `edit`, `retry`, or empty. */
  action: string;
  at: string;
}

/** How a source reads its app: `sign_in` (a member's own sign-in) or the team's connection (empty). */
export type SourceConnection = "sign_in" | "";

/** Whose sign-in a source syncs with. */
export interface SourceSignIn {
  name: string;
  email: string;
  /** The account in the app ("Connected as"), when the app says. */
  account: string;
}

export interface Source {
  id: string;
  kind: SourceKind;
  label: string;
  name: string;
  selection: Selected[];
  options: Record<string, unknown>;
  paused: boolean;
  status: SourceStatus;
  error: SourceError | null;
  /** The last sync stopped for a passing reason (the app or its sign-in server briefly unavailable): nothing to do, the next sync tries again (newer gateways). */
  retrying?: SourceError | null;
  /** When a stopped source tries again by itself: a passing stop after its backoff, a budget stop at its next look for room (newer gateways). */
  retry_at?: string;
  /** Syncs in a row that stopped, and since when (newer gateways). */
  stops?: number;
  stopped_since?: string;
  /** `fetching` counts what this sync brings in (it can span several runs); `waiting`: the app asked us to slow down. */
  progress: { phase: "listing" | "fetching" | "removing" | "waiting" | string; done: number; total: number } | null;
  /** Documents searchable now (kept up to date while a sync runs). */
  items: number;
  failed_items: number;
  /** Items refused for a passing reason (a rate limit), read again on their own (newer gateways). */
  waiting_items?: number;
  /** When the first of them is tried again. */
  next_retry_at?: string;
  /** The selection covers more than `item_limit`. */
  truncated: boolean;
  /** How many items the selection really covers; null when not listed yet or the app can't count past the limit. */
  total?: number | null;
  /** Items kept from the latest listing (never more than `item_limit`). */
  listed?: number;
  /** The most this source keeps now. */
  item_limit?: number;
  /** Why it is truncated: the team's per-source limit, or the knowledge base's own cap. */
  limit_reason?: "" | "source" | "base";
  /** What embedding a large first sync costs, shown before an admin starts it. */
  estimate?: SyncEstimate | null;
  last_sync_at: string;
  last_success_at: string;
  next_sync_at: string;
  live_updates: boolean;
  created_at: string;
  created_by: string;
  connection?: SourceConnection;
  signin?: SourceSignIn | null;
}

export interface SyncEstimate {
  items: number;
  tokens: number;
  usd: number;
  /** Tokens left under the team's monthly token limit; null when there is no limit. */
  token_left: number | null;
}

/** The team's sync limits (GET /api/knowledge/settings). */
export interface SyncSettings {
  items_per_source: number;
  default_items_per_source: number;
  min_items_per_source: number;
  max_items_per_source: number;
  items_per_base: number;
  large_sync_items: number;
  embedding: { model: string; usd_per_million_tokens: number; tokens_per_item: number };
  token_budget: { limit: number; used: number; left: number } | null;
  can_edit: boolean;
  updated_at?: string;
  updated_by?: string;
}

export interface SourceSummary {
  id: string;
  kind: SourceKind;
  name: string;
  status: SourceStatus;
  paused: boolean;
  items: number;
  last_success_at: string;
}

export interface Base {
  id: string;
  name: string;
  description: string;
  read_role: "viewer" | "member" | "admin";
  attach_team: boolean;
  agents: string[];
  authoritative: boolean;
  created_at: string;
  updated_at: string;
  files: number;
  ready: number;
  processing: number;
  failed: number;
  uploads: number;
  synced: number;
  kinds: AddKind[];
  sources: SourceSummary[];
  /** Absent from an older gateway: kept here. */
  backend?: Backend;
  /** Only these people (`user:<email>`) or roles (`role:<key>`) read it; empty: the read role decides. */
  readers?: string[];
  /** Said when agents search it: who gets its results through them. */
  agent_access_note?: string;
}

/** The base is connected in place (searched live where it lives, nothing copied). */
export function connectedInPlace(b: Pick<Base, "backend"> | null | undefined): b is Base & { backend: Extract<Backend, { kind: "remote" }> } {
  return b?.backend?.kind === "remote";
}

export interface Item extends KnowledgeFile {
  source_id?: string;
  url?: string | null;
  path?: string;
}

export interface Connector {
  kind: SourceKind;
  label: string;
  blurb: string;
  connected: boolean;
  via: "oauth" | "sign_in" | "saved_key" | "github_app" | "public" | "";
  can_sign_in: boolean;
  reconnect_reason: string;
  connected_by: string;
  hint: string;
  live_updates: boolean;
  picker: "tree" | "address" | "s3" | "archive";
  /** You can sign in with your own account for this app, nothing to set up. */
  member_sign_in?: boolean;
  /** You have such a sign-in now. */
  signed_in?: boolean;
  /** The account you're signed in as (or your email when the app doesn't say). */
  signed_in_as?: string;
  /** The team also has an API token saved for it. */
  has_saved_key?: boolean;
  /** It can also connect with a token pasted in the add flow (Notion, Confluence). */
  token_path?: boolean;
}

/** What the add flow sends to connect with a token. Confluence needs all three. */
export interface TokenInput {
  token: string;
  site?: string;
  email?: string;
}

/** How a new source connects: your own sign-in, or the team's saved token or sign-in. */
export type Via = "sign_in" | "team";

export interface PickerNode {
  id: string;
  title: string;
  kind: string;
  has_children: boolean;
  selectable: boolean;
  url: string;
  updated_at: string;
  detail: string;
  /** The provider's icon: an emoji, or an https image address. Absent when it has none. */
  icon?: string;
  /** Entries directly inside it, when the provider says. */
  child_count?: number;
  /** Items picking it brings in (itself and everything inside), when known. */
  item_count?: number;
  /** A file's size in bytes, when the provider reports one. */
  bytes?: number;
  /** Titles above it, top first: given for search results. */
  path?: string[];
}

export interface SourceInput {
  kind: SourceKind;
  name?: string;
  selection: Selected[];
  options?: Record<string, unknown>;
  /** `sign_in`: sync through your own sign-in (Sanity). */
  via?: "sign_in";
}

export interface WebhookSetup {
  url: string;
  secret: string;
  dataset: string;
}

/** What the browser does with an archive: PUT it to `upload`, then say it arrived. */
export interface ArchiveStart {
  source: Source;
  upload: SignedUpload;
  note: string;
}

/** Where an S3 import reads from. */
export interface S3Place {
  account: string;
  bucket: string;
  region: string;
}

/** What a base is connected to in place, as the create call sends it. */
export type ConnectInput =
  | { provider: "bedrock_kb"; target: string }
  | { provider: "mcp"; target: string; search_tool?: string; fetch_tool?: string };

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });
const put = (body: unknown): RequestInit => ({ method: "PUT", body: JSON.stringify(body) });
const e = encodeURIComponent;

/**
 * The App map as a source on the Knowledge page (`app_map` on
 * `GET /api/knowledge`). Not split into passages: runs and Chat look things
 * up in it directly.
 */
export interface AppMapSource {
  state: "built" | "building" | "rebuilding" | "failed" | "not_built";
  /** When the map there now was built (unix seconds; 0 when there is none). */
  built_at: number;
  /** With a map there, the last update didn't finish (the map is the one before it). */
  last_failed: boolean;
  /** Why a build stopped. */
  note: string;
  repos: number;
  /** What the map covers; null when it hasn't been counted yet. */
  coverage: { screens: Record<string, number>; outside_services: number; cloud_links: number; repos: number; journeys: number } | null;
  href: string;
  /** Admins build it again (one build at a time). */
  can_rebuild: boolean;
  embedded: false;
  explain: string;
}

export const knowledge = {
  list: () => request<{ bases: Base[]; can_manage: boolean; limits: KnowledgeLimits; app_map?: AppMapSource }>("/api/knowledge"),
  get: (id: string) =>
    request<{ base: Base; files: Item[]; sources: Source[]; can_manage: boolean; limits: KnowledgeLimits; visibility_note: string }>(
      `/api/knowledge/${e(id)}`,
    ),
  create: (input: BaseInput & { source?: SourceInput; connect?: ConnectInput }) =>
    request<{ base: Base; source: Source | null; setup: WebhookSetup | null }>("/api/knowledge", post(input)),
  update: (id: string, input: BaseInput) => request<{ base: Base }>(`/api/knowledge/${e(id)}`, put(input)),
  remove: (id: string) => request<{ ok: boolean }>(`/api/knowledge/${e(id)}`, { method: "DELETE" }),
  startUpload: (id: string, file: { name: string; size: number; replace?: string }) =>
    request<{ file: Item; upload: SignedUpload }>(`/api/knowledge/${e(id)}/files`, post(file)),
  finishUpload: (id: string, fileId: string) =>
    request<{ file: Item }>(`/api/knowledge/${e(id)}/files/${e(fileId)}/uploaded`, { method: "POST" }),
  removeFile: (id: string, fileId: string) => request<{ ok: boolean }>(`/api/knowledge/${e(id)}/files/${e(fileId)}`, { method: "DELETE" }),

  /** One test search of a base connected in place, now. */
  check: (id: string) => request<{ ok: boolean; hybrid: boolean; checked_at: string }>(`/api/knowledge/${e(id)}/check`, { method: "POST" }),
  /** Connecting a Bedrock knowledge base: the install's own list (self-hosted) and the team's AWS accounts. */
  bedrock: () => request<BedrockStart>("/api/knowledge/bedrock"),
  /** What a Bedrock knowledge base was built from, to import it here. */
  bedrockImport: (arn: string) => request<BedrockImport>(`/api/knowledge/bedrock/import?arn=${e(arn)}`),
  /** The team's Connected apps servers that can be searched in place. */
  searchTools: () => request<SearchToolsStart>("/api/knowledge/search-tools"),
  /** One level of an S3 bucket (the top without `parent`). */
  browseS3: (place: S3Place, parent: string | null, q = "") => {
    const qs = new URLSearchParams({ account: place.account, bucket: place.bucket, region: place.region });
    if (parent) qs.set("parent", parent);
    if (q) qs.set("q", q);
    return request<{ nodes: PickerNode[] }>(`/api/knowledge/connectors/s3/browse?${qs.toString()}`);
  },
  /** Starts an archive import (or a newer export of one): the source and where to upload the .zip. */
  startArchive: (kbId: string, file: { name: string; size: number; replace?: string }) =>
    request<ArchiveStart>(`/api/knowledge/${e(kbId)}/archives`, post(file)),
  /** The archive is uploaded: the import starts. */
  finishArchive: (kbId: string, sourceId: string) =>
    request<{ source: Source }>(`/api/knowledge/${e(kbId)}/archives/${e(sourceId)}/uploaded`, { method: "POST" }),
  connectors: () => request<{ connectors: Connector[]; visibility_note: string }>("/api/knowledge/connectors"),
  /** Starts the team's sign-in; the API keeps this page as where the callback returns to. */
  connect: (kind: SourceKind) =>
    request<{ authorize_url: string; server_id?: string; expires_in?: number }>(`/api/knowledge/connectors/${e(kind)}/connect`, {
      method: "POST",
      body: JSON.stringify({ return_to: herePath() }),
    }),
  /** Your own sign-in for an app (Sanity): already signed in, or where to send the sign-in window. */
  signIn: (kind: SourceKind) =>
    request<{ signed_in: boolean; authorize_url?: string }>(`/api/knowledge/connectors/${e(kind)}/signin`, { method: "POST", body: JSON.stringify({ return_to: herePath() }) }),
  /** Checks a pasted token with the app and saves it the way Integrations does (admins and owners). */
  saveToken: (kind: SourceKind, input: TokenInput) =>
    request<{ connected: boolean; shared: number | null; warning: string }>(`/api/knowledge/connectors/${e(kind)}/token`, post(input)),
  disconnect: (kind: SourceKind) => request<{ ok: boolean }>(`/api/knowledge/connectors/${e(kind)}`, { method: "DELETE" }),
  browse: (kind: SourceKind, parent: string | null, q: string, via: Via = "team") => {
    const qs = new URLSearchParams();
    if (parent) qs.set("parent", parent);
    if (q) qs.set("q", q);
    if (via === "sign_in") qs.set("via", "sign_in");
    const s = qs.toString();
    return request<{ nodes: PickerNode[]; options: Record<string, unknown> }>(`/api/knowledge/connectors/${e(kind)}/browse${s ? `?${s}` : ""}`);
  },

  addSource: (kbId: string, input: SourceInput) =>
    request<{ source: Source; setup: WebhookSetup | null; visibility_note: string }>(`/api/knowledge/${e(kbId)}/sources`, post(input)),
  updateSource: (kbId: string, id: string, patch: { name?: string; selection?: Selected[]; options?: Record<string, unknown>; paused?: boolean }) =>
    request<{ source: Source }>(`/api/knowledge/${e(kbId)}/sources/${e(id)}`, put(patch)),
  /** Starts a large first sync that waits for an admin (admins and owners). */
  approveSource: (kbId: string, id: string) => request<{ source: Source }>(`/api/knowledge/${e(kbId)}/sources/${e(id)}/approve`, { method: "POST" }),
  syncSettings: () => request<SyncSettings>("/api/knowledge/settings"),
  saveSyncSettings: (input: { items_per_source: number }) => request<SyncSettings>("/api/knowledge/settings", put(input)),
  syncSource: (kbId: string, id: string) => request<{ source: Source }>(`/api/knowledge/${e(kbId)}/sources/${e(id)}/sync`, { method: "POST" }),
  /** "Sign in again": switches the source to your sign-in, or answers where to send the sign-in window first. */
  signInSource: (kbId: string, id: string) =>
    request<{ source?: Source; authorize_url?: string }>(`/api/knowledge/${e(kbId)}/sources/${e(id)}/signin`, { method: "POST" }),
  removeSource: (kbId: string, id: string) => request<{ ok: boolean; removed: number }>(`/api/knowledge/${e(kbId)}/sources/${e(id)}`, { method: "DELETE" }),
};

// ── Words ────────────────────────────────────────────────────────────

export const KIND_LABEL: Record<AddKind, string> = {
  notion: "Notion",
  confluence: "Confluence",
  sanity: "Sanity",
  google_drive: "Google Drive",
  github: "GitHub",
  web: "Website",
  s3: "Amazon S3",
  archive: "Archive upload",
  upload: "Files",
  bedrock_kb: "Bedrock knowledge base",
  mcp: "Search tool (MCP)",
  bedrock_import: "Import a Bedrock knowledge base",
};

/** Where a cited passage came from (a hit's `source_kind`), in words. */
export function sourceKindLabel(key: string | undefined | null): string {
  if (!key) return "Uploaded file";
  return (KIND_LABEL as Record<string, string>)[key] ?? key;
}

/**
 * The line a source shows when it covers more than it keeps: plain numbers,
 * never silent. `limit_reason` "base" is the knowledge base's own cap across
 * its sources; anything else is the team's per-source limit.
 */
export function truncatedLine(
  s: Pick<Source, "kind" | "items"> & Partial<Pick<Source, "total" | "listed" | "item_limit" | "limit_reason">>,
  limits?: Pick<KnowledgeLimits, "max_items_per_source" | "max_items_per_import" | "items_per_base"> | null,
): string {
  const fallback = IMPORT_KINDS.includes(s.kind) ? limits?.max_items_per_import : limits?.max_items_per_source;
  const limit = s.item_limit || s.listed || fallback || s.items;
  const noun = itemWord(s.kind, 2).replace(/^2 /, "");
  const n = limit.toLocaleString();
  const head =
    s.total && s.total > limit
      ? `Holds ${n} of ${s.total.toLocaleString()} ${noun}; the rest aren't searchable.`
      : `Holds ${n} ${noun}; there are more than ${n}, and the rest aren't searchable.`;
  if (s.limit_reason === "base") {
    const cap = limits?.items_per_base ? ` of ${limits.items_per_base.toLocaleString()} synced items` : "";
    return `${head} This knowledge base is at its own cap${cap} across its sources.`;
  }
  return `${head} That is your team's limit per source.`;
}

/** A reader entry from what a person typed: an email is a person, anything else a role. */
export function readerEntry(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  if (/^(user|role):/.test(t)) return t.length > 3 ? t : null;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return `user:${t.toLowerCase()}`;
  if (/^[a-z0-9_-]{1,64}$/i.test(t)) return `role:${t.toLowerCase()}`;
  return null;
}

/** A reader entry as the page shows it. */
export function readerWords(entry: string): string {
  if (entry.startsWith("user:")) return entry.slice(5);
  if (entry.startsWith("role:")) return `Role: ${entry.slice(5)}`;
  return entry;
}

/** At most this many reader entries on one base. */
export const MAX_READERS = 50;

/** What one item of a kind is called: "page", "document", "file". */
export function itemWord(kind: AddKind | string, n: number): string {
  const one = kind === "sanity" || kind === "s3" ? "document" : kind === "upload" || kind === "google_drive" || kind === "github" ? "file" : "page";
  return `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;
}

/** Who can read a base, as one plain sentence. */
export const READ_SENTENCE: Record<string, string> = {
  viewer: "Everyone on your team can read this.",
  member: "Members, admins and owners can read this.",
  admin: "Only admins and owners can read this.",
};

/** The short form for lists. */
export const READ_SHORT: Record<string, string> = {
  viewer: "Whole team",
  member: "Members",
  admin: "Admins",
};

export type Health = { tone: "live" | "queued" | "success" | "attention" | "muted"; words: string };

function ago(iso: string, now: number): string {
  const t = new Date(iso).getTime();
  if (!iso || Number.isNaN(t)) return "";
  const m = Math.max(0, Math.floor((now - t) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** Short token counts: "3.9M", "250K", "900". */
export function shortTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n % 1_000 === 0 || n >= 100_000 ? 0 : 1)}K`;
  return `${Math.round(n)}`;
}

/** Dollars for an estimate: "$0.08", "under $0.01". */
export function usd(n: number): string {
  if (n > 0 && n < 0.01) return "under $0.01";
  return `$${n.toFixed(n >= 100 ? 0 : 2)}`;
}

type Counted = Pick<Source, "status" | "progress" | "items" | "last_success_at"> & Partial<Pick<Source, "total" | "listed">>;

/**
 * How far a running sync is, as numbers people can check: on a first sync,
 * documents searchable of all the selection covers ("265 of 4,812"); later,
 * the changes brought in so far ("3 of 12"). Never the limit as a total.
 */
export function syncCount(s: Counted): { done: number; total: number; first: boolean } | null {
  if (s.status !== "syncing") return null;
  const p = s.progress;
  const fetching = p && p.phase === "fetching" && p.total > 0;
  if (!s.last_success_at) {
    const total = s.total || s.listed || 0;
    if (total > 0) return { done: Math.min(s.items, total), total, first: true };
    if (fetching) return { done: Math.min(p.done, p.total), total: p.total, first: true };
    return null;
  }
  if (fetching) return { done: Math.min(p.done, p.total), total: p.total, first: false };
  return null;
}

/** The sync button while a sync runs: the same numbers as the card, or a plain "Syncing…". */
export function syncingLabel(s: Counted): string {
  const c = syncCount(s);
  return c ? `Syncing (${c.done.toLocaleString()} of ${c.total.toLocaleString()})` : "Syncing…";
}

/** The estimate a large first sync waits on, in one sentence. */
export function estimateLine(kind: string, e: SyncEstimate): string {
  const left = e.token_left === null || e.token_left === undefined ? "" : ` ${shortTokens(Math.max(0, e.token_left))} tokens are left this month.`;
  return `About ${itemWord(kind, e.items)} to embed: about ${shortTokens(e.tokens)} tokens (about ${usd(e.usd)}). This counts against your team's monthly token limit.${left}`;
}

/** Where a source is, in one plain line. */
/** Several syncs in a row that stopped, said once: "3 syncs in a row since 9:33 AM." Empty for one. */
export function stopsLine(s: Partial<Pick<Source, "stops" | "stopped_since">>): string {
  const n = s.stops ?? 0;
  if (n < 2) return "";
  const t = s.stopped_since ? new Date(s.stopped_since) : null;
  const since = t && !Number.isNaN(t.getTime()) ? ` since ${t.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : "";
  return `${n} syncs in a row${since}.`;
}

/** When a stopped source tries again by itself: "Retrying at 3:40 PM", or the day when it isn't today. */
export function retryAtWords(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  if (t <= now + 30_000) return "Retrying in a moment.";
  const d = new Date(t);
  const clock = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === new Date(now).toDateString()) return `Retrying at ${clock}.`;
  return `Retrying ${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${clock}.`;
}

/** Where the settings for the team's monthly token limit are. */
export const TOKEN_LIMIT_HREF = "/settings/budget/#limits";

/** A Retry pressed on the page: running until the sync it started ends, then how it went. */
export type RetryState =
  /** `error`: the problem it was pressed on, still shown while the sync runs. */
  | { state: "running"; before: string; at: number; error?: SourceError | null }
  | { state: "done"; ok: boolean; words: string };

/**
 * How a retry went, once the sync it started has ended (`null` while it
 * runs): the source's own words, never a guess.
 */
export function retryOutcome(
  before: string,
  s: Pick<Source, "status" | "last_sync_at" | "error" | "retrying" | "retry_at">,
  now = Date.now(),
): { ok: boolean; words: string } | null {
  if (s.status === "syncing" || s.status === "queued" || s.status === "approval" || s.last_sync_at === before) return null;
  if (s.status === "error") {
    const when = s.error?.action === "budget" ? "" : ` ${retryAtWords(s.retry_at, now)}`;
    return { ok: false, words: `Still stopped: ${s.error?.message || "it stopped again."}${when}`.trim() };
  }
  if (s.retrying) return { ok: false, words: `Not yet: ${s.retrying.message} ${retryAtWords(s.retry_at, now)}`.trim() };
  return { ok: true, words: "Synced. It's up to date." };
}

export function sourceHealth(
  s: Pick<Source, "status" | "paused" | "progress" | "last_success_at" | "error" | "kind"> &
    Partial<Pick<Source, "items" | "total" | "listed" | "estimate" | "retrying" | "stops" | "stopped_since" | "retry_at">>,
  now = Date.now(),
): Health {
  const label = KIND_LABEL[s.kind] ?? "the app";
  const stops = stopsLine(s);
  if (s.status === "error") {
    const fix = s.error?.fix || `Reconnect ${label} to keep it up to date.`;
    return { tone: "attention", words: stops ? `${fix} Stopped ${stops}` : fix };
  }
  if (s.status === "approval") {
    return { tone: "queued", words: s.estimate ? estimateLine(s.kind, s.estimate) : "A large first sync is waiting for an admin to start it." };
  }
  if (s.status === "syncing") {
    const p = s.progress;
    if (p && p.phase === "waiting") return { tone: "live", words: `${label} asked us to slow down. Continuing in a moment.` };
    if (p && p.phase === "removing") return { tone: "live", words: "Removing pages that were deleted" };
    const c = syncCount({ status: s.status, progress: p, items: s.items ?? 0, total: s.total, listed: s.listed, last_success_at: s.last_success_at });
    if (c) {
      const n = `${c.done.toLocaleString()} of ${c.total.toLocaleString()}`;
      return { tone: "live", words: c.first ? `Syncing (${n})` : `Bringing in ${n} change${c.total === 1 ? "" : "s"}` };
    }
    return { tone: "live", words: s.last_success_at ? "Checking for changes" : "Getting started" };
  }
  if (s.paused) return { tone: "muted", words: `Paused. Changes in ${label} aren't brought in.` };
  // A passing stop: the cause once, nothing for anyone to do.
  if (s.retrying) return { tone: "queued", words: [s.retrying.message, retryAtWords(s.retry_at, now), stops].filter(Boolean).join(" ") };
  if (s.status === "queued") return { tone: "queued", words: "Starting in a moment" };
  const when = ago(s.last_success_at, now);
  return { tone: "success", words: when ? `Up to date, checked ${when}` : "Up to date" };
}

/** A base's overall health, from its sources. */
export function baseHealth(b: Pick<Base, "sources" | "processing" | "failed">, now = Date.now()): Health | null {
  const srcs = b.sources ?? [];
  const broken = srcs.find((s) => s.status === "error");
  if (broken) return { tone: "attention", words: `${KIND_LABEL[broken.kind]} needs attention` };
  if (srcs.some((s) => s.status === "syncing" || s.status === "queued") || b.processing > 0) return { tone: "live", words: "Bringing in new pages" };
  if (!srcs.length) return null;
  // One state with the Problems list: pages that couldn't be read are a
  // problem there, so never "Up to date" here.
  if (b.failed > 0) return { tone: "attention", words: `${b.failed.toLocaleString()} page${b.failed === 1 ? "" : "s"} couldn't be read` };
  if (srcs.every((s) => s.paused)) return { tone: "muted", words: "Paused" };
  const last = srcs
    .map((s) => s.last_success_at)
    .filter(Boolean)
    .sort()
    .reverse()[0];
  const when = last ? ago(last, now) : "";
  return { tone: "success", words: when ? `Up to date, checked ${when}` : "Up to date" };
}

/** The button that fixes a source's error. */
export function fixLabel(s: Pick<Source, "error" | "kind">): string | null {
  const label = KIND_LABEL[s.kind];
  switch (s.error?.action) {
    case "reconnect":
      return `Reconnect ${label}`;
    case "sign_in":
      return "Sign in again";
    case "edit":
      return s.kind === "archive" ? "Upload a newer export" : "Choose pages again";
    // Every stop has its own Retry next to the fix; a passing one needs
    // nothing else.
    case "retry":
      return null;
    // The team's monthly token limit is reached: the fix says when it goes
    // on by itself, and the page links to the limit for admins.
    case "budget":
      return null;
    default:
      return null;
  }
}

/** A name for a knowledge base from what was picked (see lib/kb-name.ts for the alternatives). */
export function suggestName(
  kind: AddKind,
  picked: { title: string; kind?: string; path?: string[] }[],
  files: { name: string }[] = [],
  taken: string[] = [],
): string {
  return suggestBaseName({ kind, label: KIND_LABEL[kind], picked, files, taken });
}

// ── Coming back from a sign-in ───────────────────────────────────────

/** This page's path and query, which a sign-in started here returns to. */
export function herePath(): string {
  if (typeof window === "undefined") return "";
  return `${window.location.pathname}${window.location.search}`;
}

const RETURN_KEY = "knowledge-return";

export interface FlowReturn {
  /** The page to come back to (with its query). */
  path: string;
  kind: SourceKind;
  /** Adding to a base, or creating one. */
  kbId?: string;
}

/** Remembers where the add flow was before a sign-in leaves the page. */
export function rememberReturn(r: FlowReturn) {
  try {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify(r));
  } catch {
    // Private windows: the person lands on Knowledge and picks again.
  }
}

/** Where to go after a knowledge sign-in finishes (and forget it). */
export function takeReturn(): FlowReturn | null {
  try {
    const raw = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return raw ? (JSON.parse(raw) as FlowReturn) : null;
  } catch {
    return null;
  }
}

/** The address a finished sign-in returns to, reopening the flow at the picker. */
export function returnAddress(r: FlowReturn | null, kind: string): string {
  const base = r?.path && r.path.startsWith("/knowledge") ? r.path : "/knowledge/";
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}connected=${encodeURIComponent(r?.kind ?? kind)}`;
}

// ── Signing in without leaving the page ──────────────────────────────

/** What the sign-in callback page posts to the window that opened it. */
export const SIGNED_IN_MESSAGE = "coderhelm:mcp-connected";

/**
 * Opens an app's sign-in in a small window and waits for it: resolves true
 * once the callback page says it finished, false when the window is closed
 * first. `start` gets the sign-in address; it runs after the window opens,
 * inside the click, so popup blockers allow it.
 */
export function signInWindow(start: () => Promise<string | null>): Promise<boolean> {
  const w = window.open("about:blank", "coderhelm-sign-in", "width=520,height=720");
  return new Promise<boolean>((resolve, reject) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.removeEventListener("message", onMessage);
      clearInterval(poll);
      resolve(ok);
    };
    const onMessage = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      const d = ev.data as { type?: string } | null;
      if (d?.type === SIGNED_IN_MESSAGE) finish(true);
    };
    window.addEventListener("message", onMessage);
    const poll = setInterval(() => {
      if (w && w.closed) finish(false);
    }, 500);
    start()
      .then((url) => {
        if (!url) {
          w?.close();
          finish(true);
          return;
        }
        if (w) w.location.href = url;
        else {
          // No window (blocked): sign in in this tab and come back.
          window.location.assign(url);
        }
      })
      .catch((e) => {
        w?.close();
        done = true;
        window.removeEventListener("message", onMessage);
        clearInterval(poll);
        reject(e);
      });
  });
}
