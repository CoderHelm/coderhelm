// A repository's cloud environment: what its commands run in when CoderHelm
// works in the cloud. The rules are the server's (GET /api/cloud-env).

import { request } from "./api";

export type ServiceKind = "postgres" | "mysql" | "redis";
export interface EnvService {
  kind: ServiceKind;
  version: string;
  user: string;
  password: string;
  database: string;
  host: string;
  port: number;
}
export interface EnvStep {
  name: string;
  run: string;
  dir: string;
  secrets: string[];
}
export type EnvSize = "small" | "medium" | "large";
export interface CloudEnv {
  tools: Record<string, string>;
  packages: string[];
  services: EnvService[];
  steps: EnvStep[];
  env: Record<string, string>;
  size: EnvSize | null;
  checks: string[];
}
export interface EnvVersion {
  env: CloudEnv;
  version: number;
  off: boolean;
  by: string;
  at: string;
  note: string;
}
export interface BuildPart {
  name: string;
  check: boolean;
  ok: boolean;
  seconds: number;
  last: string[];
}
export interface EnvBuild {
  id: string;
  trial: boolean;
  stage: "waiting" | "running" | "ready" | "checks_failed" | "failed";
  over: boolean;
  parts: BuildPart[];
  why: string;
  commit: string;
  by: string;
  at: string;
  ended_at: string;
}
export interface EnvSecret {
  name: string;
  by: string;
  at: string;
  /** Saved for the whole team, not for this repository. */
  team: boolean;
}
export interface CloudEnvView {
  /** "" for the team's default. */
  repo: string;
  saved: EnvVersion | null;
  version: number;
  secrets: EnvSecret[];
  default?: CloudEnv | null;
  in_use?: { env: CloudEnv; commit: string; at: string; bytes: number } | null;
  builds?: EnvBuild[];
}
export interface EnvReason {
  what: string;
  from: string;
}
export interface EnvProposal {
  env: CloudEnv;
  reasons: EnvReason[];
  left_out: EnvReason[];
  secrets_seen: string[];
}

export const EMPTY_ENV: CloudEnv = { tools: {}, packages: [], services: [], steps: [], env: {}, size: null, checks: [] };

const of = (repo: string, more: Record<string, string> = {}) => new URLSearchParams({ ...(repo ? { repo } : {}), ...more }).toString();
const send = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

export const cloudEnvApi = {
  get: (repo: string) => request<CloudEnvView>(`/api/cloud-env?${of(repo)}`),
  save: (repo: string, env: CloudEnv, version: number) => request<CloudEnvView>("/api/cloud-env", send("PUT", { repo, env, version })),
  remove: (repo: string, version: number) => request<CloudEnvView>(`/api/cloud-env?${of(repo, { id: String(version) })}`, { method: "DELETE" }),
  history: (repo: string) => request<{ versions: EnvVersion[] }>(`/api/cloud-env/history?${of(repo)}`),
  restore: (repo: string, to: number, version: number) => request<CloudEnvView>("/api/cloud-env/restore", send("POST", { repo, to, version })),
  tryIt: (repo: string, env: CloudEnv) => request<{ build: EnvBuild }>("/api/cloud-env/try", send("POST", { repo, env })),
  build: (repo: string, id: string) => request<{ build: EnvBuild }>(`/api/cloud-env/build?${of(repo, { id })}`),
  proposal: (repo: string) => request<{ proposal: EnvProposal; branch: string }>(`/api/cloud-env/proposal?${of(repo)}`),
  putSecret: (repo: string, name: string, value: string) => request<CloudEnvView>("/api/cloud-env/secrets", send("PUT", { repo, name, value })),
  deleteSecret: (repo: string, name: string) => request<CloudEnvView>(`/api/cloud-env/secrets?${of(repo, { name })}`, { method: "DELETE" }),
};

export const isEmpty = (e: CloudEnv) =>
  !Object.keys(e.tools).length && !e.packages.length && !e.services.length && !e.steps.length && !Object.keys(e.env).length && !e.size && !e.checks.length;

const LANGUAGE_NAMES: Record<string, string> = { bun: "Bun", deno: "Deno", go: "Go", java: "Java", node: "Node", python: "Python", ruby: "Ruby", rust: "Rust" };
export const languages = Object.entries(LANGUAGE_NAMES).map(([value, label]) => ({ value, label }));
export const SERVICE_NAMES: Record<ServiceKind, string> = { postgres: "Postgres", mysql: "MySQL", redis: "Redis" };
export const SIZES: { value: EnvSize; label: string }[] = [
  { value: "small", label: "Small: 2 processors, 4 GB" },
  { value: "medium", label: "Medium: 4 processors, 8 GB" },
  { value: "large", label: "Large: 8 processors, 16 GB" },
];

/** The list in one line: "Node 22, Postgres 16, 2 setup steps". */
export function envSummary(e: CloudEnv): string {
  const count = (n: number, one: string, many: string) => (n ? [`${n} ${n === 1 ? one : many}`] : []);
  return [
    ...Object.entries(e.tools).map(([k, v]) => `${LANGUAGE_NAMES[k] ?? k} ${v}`),
    ...e.services.map((s) => `${SERVICE_NAMES[s.kind]}${s.version ? ` ${s.version}` : ""}`),
    ...count(e.packages.length, "system package", "system packages"),
    ...count(e.steps.length, "setup step", "setup steps"),
    ...count(Object.keys(e.env).length, "value", "values"),
    ...(e.size ? [`${e.size} machine`] : []),
    ...count(e.checks.length, "check", "checks"),
  ].join(", ");
}

/** A line of what was read, with a language's own name: "node 22" is "Node 22". */
export const reasonText = (what: string) => what.replace(/^(\w+)(?= [\d.]+$)/, (w) => LANGUAGE_NAMES[w] ?? w);
