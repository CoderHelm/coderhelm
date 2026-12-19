// Infrastructure vulnerabilities: what a team runs on AWS (AMIs, node groups,
// databases, caches, Fargate services, Lambda functions) matched by version
// against AWS's bulletins and the Amazon Linux and Bottlerocket advisories.
// The gateway keeps the rules (coderhelm-platform, /api/security/infrastructure*);
// this file is the dashboard's half of that contract.

import type { Tone } from "@/components/list/status";
import { ApiError, httpErrorMessage, request } from "./api";
import { apiBase } from "./runtime-config";
import { SHAPE_ERROR, type Tier } from "./security";
import { fileUrl } from "@/lib/links";

export type InfraKind =
  | "auto_scaling_group"
  | "ec2_instance"
  | "eks_nodegroup"
  | "eks_cluster"
  | "ecs_fargate_service"
  | "lambda_function"
  | "rds_cluster"
  | "rds_instance"
  | "elasticache_group"
  | "opensearch_domain"
  | "container_image";

export type FixKind = "pr" | "apply" | "runbook" | "aws";
export type InfraStatus = "open" | "fixing" | "pr_open" | "fixed" | "aws_managed" | "dismissed" | "removed" | "merged";

/** When to apply a pending action in AWS. */
export type ApplyWhen = "next-maintenance" | "immediate";

/** How CoderHelm applies a pending action once a person approves it. */
export interface InfraApplyPlan {
  /** AWS's name for the action: os-upgrade, system-update, db-upgrade, ... */
  action: string;
  arns: string[];
  /** The IAM action the role needs. */
  permission: string;
  default_opt_in: ApplyWhen;
  /** What applying it does to the database, in a line. */
  effect: string;
}

/**
 * Where an approved action stands, from what AWS answered and what a later
 * read saw, never from the approval alone:
 * - waiting: approved, its turn has not come (the note says why);
 * - blocked_on_access: AWS refused because the role may not apply it; the
 *   approval stays and CoderHelm sends it again once the role may;
 * - refused: AWS refused for another reason (the note says it);
 * - sent: AWS accepted it; the next read confirms it;
 * - applied: a read after AWS accepted it no longer lists it.
 */
export type ApplyStage = "waiting" | "blocked_on_access" | "refused" | "sent" | "applied";

/** A person's approval, and what AWS answered. */
export interface InfraApplyState {
  opt_in: ApplyWhen;
  approved_by: string;
  approved_at: string;
  /** When AWS accepted the request (not yet confirmed by a read). */
  applied_at?: string;
  applied?: string[];
  note?: string;
  /** The IAM action the role lacks, when AWS refused for that. */
  missing_permission?: string;
  /** When AWS last refused it. */
  refused_at?: string;
  /** The server's word on where it stands (older servers leave it out: {@link applyStage}). */
  stage?: ApplyStage;
}

export type InfraConfidence = "high" | "medium" | "low";

/** The line a version change edits, and where its value lives. */
export interface InfraEdit {
  file: string;
  line?: number;
  attribute: string;
  value?: string;
  /** resource, module_input, tfvars, variable_default, local, template, parameter, construct, add */
  via: string;
  shared?: string;
}

export interface InfraLocation {
  repo: string;
  file: string;
  address: string;
  line: number;
  /** How it was found: cloudformation_tag, cloudformation_lookup, cdk_logical_id, terraform_name, ... */
  how: string;
  tool?: string;
  confidence?: InfraConfidence;
  /** What matched, and what makes it unsure. */
  evidence?: string[];
  edit?: InfraEdit | null;
  environment?: string;
  stack?: string;
  /** The other places that could define it, when unsure. */
  candidates?: string[];
}

export interface InfraExposure {
  public: boolean;
  why: string;
}

export interface InfraSource {
  id: string;
  kind: "bulletin" | "alas" | "bottlerocket" | "runtime" | "maintenance" | "inspector" | string;
  url: string;
  severity: string;
}

/** One thing to do or check in a runbook, with its command when there is one. */
export interface InfraStep {
  text: string;
  cli?: string;
}

/** A page a fact came from, and the day the server last read it. */
export interface InfraCited {
  url: string;
  reviewed_on: string;
  stale?: boolean;
}

/** The whole runbook for an update a person applies in AWS. */
export interface InfraRunbook {
  scope: string[];
  what: string[];
  interruption: string[];
  prerequisites: string[];
  prechecks: InfraStep[];
  backup: InfraStep[];
  console: string[];
  steps: InfraStep[];
  validation: InfraStep[];
  rollback: InfraStep[];
  apply_by: string;
  if_nothing: string[];
  notes: string[];
  sources: InfraCited[];
  stale: boolean;
}

/** What a pull request for a code change says and checks. */
export interface InfraPrNotes {
  attribute: string[];
  takes_effect: string[];
  interruption: string[];
  replacement: string[];
  never_change: string[];
  prechecks: InfraStep[];
  backup: InfraStep[];
  rollback: string[];
  traps: string[];
  plan: string[];
  pipeline: string[];
  order: string[];
  validation: InfraStep[];
  sources: InfraCited[];
  stale: boolean;
}

export interface InfraFix {
  kind: FixKind;
  summary: string;
  location: InfraLocation | null;
  from: string;
  to: string;
  cli: string[];
  console: string;
  apply_by: string;
  reason: string;
  /** Why this is a pull request, or why it is a runbook. */
  decision?: string;
  /** What a pending action means: os_update, engine_patch, engine_upgrade, ... */
  meaning?: string | null;
  runbook?: InfraRunbook | null;
  notes?: InfraPrNotes | null;
  /** What to do in the code once it is applied in AWS. */
  code_note?: string;
  /** Its place among related work, and non-production first. */
  order?: string[];
  after?: string[];
  /** Why no CVE is named, or that an advisory is only related. */
  advisory_note?: string;
  /** What CoderHelm applies after one approval (kind "apply"). */
  apply?: InfraApplyPlan | null;
}

export interface InfraFinding {
  id: string;
  account: string;
  region: string;
  kind: InfraKind;
  name: string;
  group: string;
  resources: string[];
  count: number;
  title: string;
  cves: string[];
  sources: InfraSource[];
  severity: string;
  kev: boolean;
  exposure: InfraExposure;
  tier: Tier | null;
  fix: InfraFix;
  status: InfraStatus;
  pr: {
    number: number;
    url: string;
    state: "open" | "merged" | "closed" | "draft";
    /** Closed without merging: when, and who closed it (a GitHub login, or the person who closed its run). Absent while open, and on older servers. */
    closed_at?: string;
    closed_by?: string;
    /** False when CoderHelm closed it itself. */
    closed_by_person?: boolean;
  } | null;
  inspector?: { exploit_available: boolean; reachable: boolean | null; findings?: number } | null;
  first_seen_at: string;
  updated_at: string;
  fixed_at?: string | null;
  /** When a full read of the account stopped listing the resource. */
  removed_at?: string | null;
  /** A person's approval of the action CoderHelm applies, and AWS's answer. */
  apply?: InfraApplyState | null;
  /** False once the finding is closed: nothing to open, follow or approve. */
  actionable?: boolean;
  environment?: string;
  /** The lines of a fix run's change that would have replaced or destroyed a data resource. */
  refused?: string[];
  /** The change was refused twice: the pull request is a draft and the row is a runbook. */
  drafted?: boolean;
  /** What is happening with the row, in the server's words. */
  note?: string;
}

export interface InfraReadError {
  call: string;
  why: string;
  permission: string | null;
}

export interface InfraAccount {
  account: string;
  region: string;
  on: boolean;
  available: boolean | null;
  missing: string[];
  update_url: string | null;
  read: { read_at: string; resources: number; errors: InfraReadError[] } | null;
  /** Whether the role may apply approved maintenance (null until checked). */
  apply_maintenance?: boolean | null;
  /** An approved action here was refused for the permission: the account's update stack with database maintenance already on, for an AWS admin of the account. */
  apply_access_url?: string | null;
}

export interface InfraOverview {
  enabled: boolean;
  dry_run: boolean;
  counts: {
    open: number;
    p0: number;
    p1: number;
    p2: number;
    p3: number;
    prs: number;
    runbooks: number;
    aws_managed: number;
    fixed_30d: number;
    removed_30d?: number;
    applies?: number;
  };
  accounts: InfraAccount[];
  findings: InfraFinding[];
  read_at: string | null;
  /** The oldest of the accounts' latest reads: how old the list can be. */
  oldest_read_at: string | null;
  /** Opening the page started a fresh read of the accounts. */
  refreshing: boolean;
}

/** Fixed or removed: closed by a read of the account. */
export function isClosed(f: Pick<InfraFinding, "status">): boolean {
  return f.status === "fixed" || f.status === "removed";
}

/** A step in AWS: a runbook, or an action CoderHelm applies after approval. */
export function inAws(f: Pick<InfraFinding, "fix">): boolean {
  return f.fix.kind === "runbook" || f.fix.kind === "apply";
}

export interface InfraPending {
  kind: string;
  name: string;
  description: string;
  apply_by: string;
  auto_applied_after: string;
  status: string;
}

export interface InfraResource {
  id: string;
  kind: InfraKind;
  name: string;
  account: string;
  region: string;
  group: string;
  count: number;
  source: "aws" | "iac";
  versions: {
    ami_id?: string;
    ami_name?: string;
    ami?: { os: string; flavor: string; release: string; date: string; kernel_line: string } | null;
    kernel?: string;
    image?: string;
    image_digest?: string;
    node_release?: string;
    k8s_version?: string;
    ami_type?: string;
    launch_type?: string;
    oldest_task_started?: string;
    platform_version?: string;
    engine?: string;
    engine_version?: string;
    runtime?: string;
    package_type?: string;
  };
  exposure: InfraExposure;
  tags: Record<string, string>;
  pending: InfraPending[];
  defined_in: InfraLocation | null;
  seen_at: string;
  findings: string[];
}

export interface InfraFeed {
  feed: string;
  name: string;
  read_at: string | null;
  count: number;
  fresh: boolean;
  error: string | null;
  error_at: string | null;
}

export interface InfraInsights {
  open: number;
  by_tier: Record<Tier, number>;
  opened_30d: number;
  fixed_30d: number;
  median_days_to_fix: number | null;
  prs_opened_30d: number;
  runbooks_open: number;
  aws_managed: number;
}

export type HealthMode = "off" | "api" | "eventbridge";

export interface InfraConfigReply {
  config: { inspector: boolean; health: HealthMode };
  /** "About $1.25 per instance a month, ..." as the server words it. */
  inspector_cost: string;
  /** Which AWS support plan the Health API needs. */
  health_plan: string;
}

// A reply missing the parts a page reads is an error the page shows, never a crash.
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fail = (): never => {
  throw new Error(SHAPE_ERROR);
};

export function checkInfraOverview(r: unknown): InfraOverview {
  if (!isObj(r) || !isObj(r.counts) || !Array.isArray(r.findings)) fail();
  const o = r as Record<string, unknown>;
  const findings = (o.findings as unknown[]).map((f) => {
    if (!isObj(f) || typeof f.id !== "string" || !isObj(f.fix) || typeof f.title !== "string") fail();
    const x = f as unknown as InfraFinding;
    return { ...x, cves: x.cves ?? [], sources: x.sources ?? [], fix: { ...x.fix, cli: x.fix.cli ?? [] } };
  });
  return {
    ...(o as unknown as InfraOverview),
    enabled: o.enabled !== false,
    dry_run: o.dry_run === true,
    accounts: Array.isArray(o.accounts) ? (o.accounts as InfraAccount[]) : [],
    findings: findings.filter((f) => f.status !== "merged"),
    read_at: typeof o.read_at === "string" ? o.read_at : null,
    oldest_read_at: typeof o.oldest_read_at === "string" ? o.oldest_read_at : typeof o.read_at === "string" ? o.read_at : null,
    refreshing: o.refreshing === true,
  };
}

export function checkResources(r: unknown): { accounts: InfraAccount[]; resources: InfraResource[] } {
  if (!isObj(r) || !Array.isArray(r.resources)) fail();
  const o = r as Record<string, unknown>;
  return {
    accounts: Array.isArray(o.accounts) ? (o.accounts as InfraAccount[]) : [],
    resources: (o.resources as InfraResource[]).map((x) => ({ ...x, pending: x.pending ?? [], findings: x.findings ?? [], tags: x.tags ?? {}, versions: x.versions ?? {} })),
  };
}

const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export const infraApi = {
  overview: () => request<unknown>("/api/security/infrastructure").then(checkInfraOverview),
  resources: () => request<unknown>("/api/security/infrastructure/resources").then(checkResources),
  sources: () =>
    request<unknown>("/api/security/infrastructure/sources").then((r) => {
      if (!isObj(r) || !Array.isArray(r.feeds)) fail();
      return (r as { feeds: InfraFeed[] }).feeds;
    }),
  insights: () =>
    request<unknown>("/api/security/infrastructure/insights").then((r) => {
      if (!isObj(r) || typeof r.open !== "number") fail();
      return r as unknown as InfraInsights;
    }),
  config: () =>
    request<unknown>("/api/security/infrastructure/config").then((r) => {
      if (!isObj(r) || !isObj(r.config)) fail();
      const o = r as Record<string, unknown>;
      const c = o.config as Record<string, unknown>;
      const health: HealthMode = c.health === "api" || c.health === "eventbridge" ? c.health : "off";
      return {
        config: { inspector: c.inspector === true, health },
        inspector_cost: typeof o.inspector_cost === "string" ? o.inspector_cost : "",
        health_plan: typeof o.health_plan === "string" ? o.health_plan : "",
      } satisfies InfraConfigReply;
    }),
  saveConfig: (config: InfraConfigReply["config"]) => request<unknown>("/api/security/infrastructure/config", json("PUT", config)),
  /** The EventBridge rule template for AWS Health, as YAML. */
  healthTemplate: async () => {
    const res = await fetch(`${apiBase()}/api/security/infrastructure/health-template`, { credentials: "include", cache: "no-store" });
    if (!res.ok) throw new ApiError(httpErrorMessage(res.status), res.status);
    return res.text();
  },
  check: () => request<{ status: string }>("/api/security/infrastructure/check", json("POST")),
  fix: (id: string, where?: string) =>
    request<{ status: "started" | "queued" | "skipped"; reason: string | null }>(`/api/security/infrastructure/findings/${encodeURIComponent(id)}/fix`, json("POST", where ? { where } : {})),
  /** Approve a pending action CoderHelm applies in AWS. */
  apply: (id: string, when: ApplyWhen) =>
    request<{ status: "queued" | "skipped"; reason?: string | null; when?: ApplyWhen }>(
      `/api/security/infrastructure/findings/${encodeURIComponent(id)}/apply`,
      json("POST", { when }),
    ),
};

// ── Words ───────────────────────────────────────────────────────────────

export const KIND_LABEL: Record<InfraKind, string> = {
  auto_scaling_group: "Auto Scaling group",
  ec2_instance: "EC2 instance",
  eks_nodegroup: "EKS node group",
  eks_cluster: "EKS cluster",
  ecs_fargate_service: "ECS service on Fargate",
  lambda_function: "Lambda function",
  rds_cluster: "Aurora cluster",
  rds_instance: "RDS instance",
  elasticache_group: "ElastiCache cluster",
  opensearch_domain: "OpenSearch domain",
  container_image: "Container image",
};

/** What a row covers: "3 instances", "4 nodes", "1 task". */
export function countWords(kind: InfraKind, n: number): string {
  const unit =
    kind === "auto_scaling_group" || kind === "ec2_instance"
      ? "instance"
      : kind === "eks_nodegroup"
        ? "node"
        : kind === "ecs_fargate_service"
          ? "task"
          : kind === "rds_cluster"
            ? "database instance"
            : kind === "lambda_function"
              ? "function"
              : "resource";
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

export const FIX_LOOK: Record<FixKind, { label: string; tone: Tone; hover: string }> = {
  pr: { label: "Fix PR", tone: "info", hover: "A pull request in the code that defines it." },
  // What it takes, never a claim that it happened: once approved, the row shows the stage instead.
  apply: { label: "Needs approval", tone: "info", hover: "A step in AWS with no code change. CoderHelm applies it after one approval, non-production first, and calls it applied only once a later read no longer lists it." },
  runbook: { label: "Runbook", tone: "attention", hover: "A step to apply in AWS. CoderHelm shows it; it never runs it." },
  aws: { label: "AWS-managed", tone: "muted", hover: "AWS patches it. Nothing to do." },
};

export const INFRA_STATUS_LOOK: Record<InfraStatus, { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "attention" },
  fixing: { label: "Fix run started", tone: "live" },
  pr_open: { label: "PR open", tone: "info" },
  fixed: { label: "Fixed", tone: "success" },
  aws_managed: { label: "AWS-managed", tone: "muted" },
  dismissed: { label: "Dismissed", tone: "muted" },
  removed: { label: "Removed", tone: "muted" },
  merged: { label: "Merged", tone: "muted" },
};

/** Where an approved action stands; null before anyone approved it. */
export function applyStage(f: Pick<InfraFinding, "apply" | "status">): ApplyStage | null {
  const a = f.apply;
  if (!a) return null;
  if (a.stage) return a.stage;
  if (a.applied_at) return f.status === "fixed" ? "applied" : "sent";
  if (a.missing_permission) return "blocked_on_access";
  if (a.refused_at) return "refused";
  return "waiting";
}

export const APPLY_STAGE_LOOK: Record<ApplyStage, { label: string; tone: Tone; hover: string }> = {
  waiting: { label: "Approved · waiting its turn", tone: "info", hover: "Approved. CoderHelm sends it to AWS when its turn comes; the line below says what it waits for." },
  blocked_on_access: {
    label: "Approved · waiting for access",
    tone: "attention",
    hover: "Approved, and AWS refused because CoderHelm's role in this account may not apply database maintenance yet. The approval is kept; CoderHelm sends it again by itself once an AWS admin allows it.",
  },
  refused: { label: "Approved · AWS refused", tone: "danger", hover: "Approved, and AWS refused it. The line below has AWS's answer." },
  sent: { label: "Sent to AWS · confirming", tone: "info", hover: "AWS accepted the request. It counts as applied once CoderHelm reads the database again and AWS no longer lists it as pending." },
  applied: { label: "Applied, confirmed", tone: "success", hover: "AWS accepted it and a later read of the database no longer lists it as pending." },
};

/** The ability a permission check calls applying approved maintenance. */
export const MAINTENANCE_ABILITY = "maintenance";

/**
 * What the row's reference says: the first CVE; for a pending action with
 * none, AWS's own description and its date; otherwise the kind of advisory.
 * Never a bare bulletin number.
 */
export function referenceWords(f: Pick<InfraFinding, "cves" | "sources" | "fix">, day: (d: string) => string): string | null {
  if (f.cves.length > 0) return f.cves[0];
  if (f.sources.some((s) => s.kind === "maintenance") && f.fix.reason) {
    return `${f.fix.reason.replace(/\.$/, "")} · ${f.fix.apply_by ? `AWS's date ${day(f.fix.apply_by)}` : "no date from AWS"}`;
  }
  const s = f.sources[0];
  if (!s) return null;
  switch (s.kind) {
    case "bulletin":
      return "AWS security bulletin";
    case "alas":
      return "Amazon Linux advisory";
    case "bottlerocket":
      return "Bottlerocket advisory";
    case "inspector":
      return "Amazon Inspector";
    case "runtime":
      return "Lambda runtime end of support";
    default:
      return null;
  }
}

/** A GitHub link to where the resource is defined, when the location names a file. */
export function locationHref(l: InfraLocation | null | undefined): string | null {
  if (!l || !l.repo || !l.file) return null;
  return fileUrl(l.repo, "HEAD", l.file, l.line);
}

/** "acme/infra · envs/prod/main.tf:3 · aws_launch_template.web" */
export function locationWords(l: InfraLocation | null | undefined): string | null {
  if (!l) return null;
  if (!l.repo && !l.file) return l.address || null;
  return [l.repo, l.file ? `${l.file}${l.line ? `:${l.line}` : ""}` : "", l.address].filter(Boolean).join(" · ");
}

/** How a location was found, in words. */
export function howWords(how: string): string {
  switch (how) {
    case "cloudformation_tag":
      return "its CloudFormation stack tags";
    case "cloudformation_lookup":
      return "CloudFormation's record of the stack that owns it";
    case "cdk_logical_id":
      return "its CloudFormation logical id, matched to a CDK construct";
    case "terraform_name":
      return "its identifier in Terraform";
    case "terraform_generated_name":
      return "its Terraform-generated name's prefix and its settings";
    case "terraform_attributes":
      return "its type and settings in Terraform";
    case "terraform_module":
      return "a Terraform module call and its inputs";
    case "repo_tag":
    case "tag":
      return "its repository tag";
    case "cloudformation":
      return "its CloudFormation stack";
    default:
      return "its name in the code";
  }
}

export const CONFIDENCE_LOOK: Record<InfraConfidence, { label: string; tone: Tone; hover: string }> = {
  high: { label: "Sure", tone: "success", hover: "AWS's own stack records name it, or the code writes its identifier." },
  medium: { label: "Likely", tone: "info", hover: "One place fits, without the identifier itself being written there." },
  low: { label: "Not sure", tone: "attention", hover: "More than one place could define it, or only weak signs point here. CoderHelm opens no pull request on a guess." },
};

/** Where the edit's value lives, in words: "a module call's input". */
export function viaWords(via: string): string {
  switch (via) {
    case "module_input":
      return "a module call's input";
    case "tfvars":
      return "a variable file";
    case "variable_default":
      return "a variable's default";
    case "local":
      return "a local value";
    case "parameter":
      return "a template parameter's default";
    case "template":
      return "the template";
    case "construct":
      return "the construct's props";
    case "add":
      return "nothing sets it yet";
    default:
      return "the resource block";
  }
}

/** The resource's main version in one phrase: "AMI 2023.12.20261020", "aurora-postgresql 16.4". */
export function versionWords(r: InfraResource): string {
  const v = r.versions;
  if (v.ami?.release) return `${v.ami.flavor === "eks" ? "EKS AMI" : v.ami.flavor === "bottlerocket" ? "Bottlerocket" : "AMI"} ${v.ami.release}`;
  if (v.node_release) return `release ${v.node_release}`;
  if (v.engine) return `${v.engine} ${v.engine_version ?? ""}`.trim();
  if (v.runtime) return `${v.runtime}${v.package_type && v.package_type !== "Zip" ? ` (${v.package_type})` : ""}`;
  if (v.launch_type) return `${v.launch_type === "FARGATE" ? "Fargate" : v.launch_type}${v.platform_version ? ` ${v.platform_version}` : ""}`;
  if (v.image) return v.image;
  if (v.k8s_version) return `Kubernetes ${v.k8s_version}`;
  return "";
}

/** The Security page's link to one finding. */
export function findingHref(id: string): string {
  return `/security/infrastructure?finding=${encodeURIComponent(id)}`;
}
