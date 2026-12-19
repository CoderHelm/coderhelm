// "How this repo runs on your machine": the gateway's types
// (coderhelm-platform, services/runner-api/src/project.rs) and the words
// Your machine and the run page show for them.
//
// The runner finds the person's own clone of each repo (by its GitHub
// remote), the gitignored local files a run may want (names only), the
// setup and check commands that fit, the monorepo folders, the person's
// shell and the repo's ports. The person confirms or edits; nothing is
// used until they save. A run then works on a separate copy made from their
// clone (a git worktree, at the latest base on GitHub), never their own files.

import type { AllowableCommand, AllowedCommand } from "./local-runs";

export type CopyFrom = "your_clone" | "own_copy";
export type ShellChoice = "login" | "runner";
export type FileKind = "env" | "config" | "cert" | "registry" | "claude" | "listed";

/** The person's choices for one repo on one machine (`RepoProject`). */
export interface RepoProject {
  confirmed?: boolean;
  /** `~/code/web`. */
  clone?: string;
  copy?: CopyFrom;
  files?: string[];
  setup?: string;
  workdir?: string;
  shell?: ShellChoice;
  port_var?: string;
}

export interface CloneFound {
  path: string;
  branch?: string;
  uncommitted?: number;
  lfs?: boolean;
  submodules?: boolean;
  /** In Documents, Desktop or Downloads: macOS asks before the runner reads it. */
  protected?: boolean;
  /** Not there any more, or another repo now. */
  gone?: boolean;
}

export interface LocalFile {
  path: string;
  kind: FileKind;
  bytes?: number;
  dir?: boolean;
  too_big?: boolean;
}

export interface ShellFound {
  shell?: string;
  ok?: boolean;
  note?: string;
  managers?: string[];
  direnv?: boolean;
  path_dirs?: number;
  versions?: string[];
}

export interface PortFound {
  port: number;
  from: string;
  in_use?: boolean;
}

/** What the runner found for one repo (`ProjectFound`). */
export interface ProjectFound {
  repo: string;
  clones: CloneFound[];
  files: LocalFile[];
  setup: string[];
  checks: string[];
  workdirs: string[];
  shell: ShellFound;
  hooks?: string;
  ports: PortFound[];
  port_var?: string;
  encrypted?: string;
  case_clashes?: number;
  from?: string[];
}

export interface ProjectInventory {
  repos: ProjectFound[];
  copies?: number;
  disk_mb?: number;
}

/** What a round used (`setup_used.project`). */
export interface ProjectUsed {
  copy: CopyFrom;
  clone?: string;
  base?: string;
  files?: string[];
  files_missing?: string[];
  setup?: { command: string; ok: boolean; seconds?: number; note?: string } | null;
  shell: ShellChoice;
  shell_note?: string;
  managers?: string[];
  workdir?: string;
  port_var?: string;
  port?: number;
  fetched?: string[];
  notes?: string[];
}

/** The repos' own suggestions, before the person saved anything. */
export function suggested(f: ProjectFound): RepoProject {
  const clone = f.clones.find((c) => !c.gone);
  return {
    confirmed: false,
    clone: clone?.path ?? "",
    copy: clone ? "your_clone" : "own_copy",
    files: f.files.filter((x) => !x.too_big && x.kind !== "claude").map((x) => x.path),
    setup: f.setup[0] ?? "",
    workdir: "",
    shell: "login",
    port_var: f.port_var ?? "",
  };
}

/** What is shown and edited: the saved choice, else the suggestion. */
export function current(f: ProjectFound | undefined, saved: RepoProject | undefined): RepoProject {
  if (saved?.confirmed) return { copy: "your_clone", shell: "login", files: [], ...saved };
  return f ? suggested(f) : { confirmed: false, copy: "own_copy", shell: "login", files: [] };
}

/** Whether the team's list lets a command through (`make test *` covers `make test unit`). */
export function teamAllows(cmd: string, allowable: AllowableCommand[], repo: string): boolean {
  const c = cmd.trim().split(/\s+/).join(" ");
  return allowable.some((a) => {
    if (a.repo && a.repo !== "*" && a.repo !== repo) return false;
    const s = a.shape.trim();
    if (s === c) return true;
    if (s.endsWith(" *")) {
      const head = s.slice(0, -2);
      return c === head || c.startsWith(`${head} `);
    }
    return false;
  });
}

/** The person's allowed commands with `cmd` on or off for `repo`. */
export function withCommand(list: AllowedCommand[], repo: string, cmd: string, on: boolean, note: string): AllowedCommand[] {
  const shape = cmd.trim().split(/\s+/).join(" ");
  const at = list.findIndex((c) => c.repo === repo && c.shape === shape);
  if (at >= 0) return list.map((c, i) => (i === at ? { ...c, on } : c));
  return on ? [...list, { shape, repo, note, on: true }] : list;
}

export function isOn(list: AllowedCommand[], repo: string, cmd: string): boolean {
  const shape = cmd.trim().split(/\s+/).join(" ");
  return list.some((c) => c.repo === repo && c.shape === shape && c.on);
}

const KIND_WORD: Record<FileKind, string> = {
  env: "env file",
  config: "local config",
  cert: "certificate",
  registry: "package registry",
  claude: "Claude local settings",
  listed: "in .worktreeinclude",
};

export function kindWord(k: FileKind): string {
  return KIND_WORD[k] ?? "local file";
}

export function size(bytes = 0): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** The shell line: "Your zsh login shell · mise, Homebrew · node 22.11.0". */
export function shellLine(sh: ShellFound | undefined, choice: ShellChoice | undefined): string {
  if (choice === "runner") return "The runner's own PATH, set when it was installed";
  if (!sh || !sh.shell) return "Your login shell, read the next time the runner checks in";
  if (sh.ok === false) return sh.note || `Your ${sh.shell} didn't answer`;
  const parts = [`Your ${sh.shell} login shell`];
  if (sh.managers?.length) parts.push(sh.managers.join(", "));
  if (sh.direnv) parts.push("direnv");
  if (sh.versions?.length) parts.push(sh.versions.join(", "));
  return parts.join(" · ");
}

/** The run page's "Works in" line. */
export function worksIn(u: ProjectUsed | null | undefined, repo: string): { main: string; sub: string } {
  if (!u || u.copy === "own_copy") {
    return { main: `CoderHelm's own copy of ${repo}`, sub: u?.notes?.find((n) => n.includes("own copy")) ?? "Downloaded fresh from GitHub, kept on this machine" };
  }
  const at = u.base ? ` at ${u.base.slice(0, 7)}` : "";
  return {
    main: `A separate copy of ${u.clone || "your copy"}`,
    sub: `From the latest code on GitHub${at}${u.workdir ? `, working in ${u.workdir}` : ""}`,
  };
}

/** The run page's "Your files" line. */
export function yourFiles(u: ProjectUsed | null | undefined): { main: string; sub: string } {
  if (!u || u.copy === "own_copy") {
    const n = u?.files?.length ?? 0;
    return {
      main: "Not touched",
      sub: n ? `${n} local file${n === 1 ? "" : "s"} copied in: ${u?.files?.join(", ")}` : "Nothing of yours was copied in",
    };
  }
  const n = u.files?.length ?? 0;
  return {
    main: "Not touched",
    sub: `Your branch and changes stay as they are${n ? `. Copied in, never uploaded: ${u.files?.join(", ")}` : ""}`,
  };
}

/** The other lines the run page gives for the project. */
export function usedLines(u: ProjectUsed | null | undefined): string[] {
  if (!u) return [];
  const out: string[] = [];
  if (u.setup) out.push(u.setup.ok ? `Setup ${u.setup.command} passed${u.setup.seconds ? ` in ${u.setup.seconds} s` : ""}` : `Setup ${u.setup.command} didn't pass: ${u.setup.note || "it failed"}`);
  out.push(u.shell === "login" ? `Your login shell${u.managers?.length ? ` (${u.managers.join(", ")})` : ""}` : u.shell_note || "The runner's own PATH");
  if (u.port && u.port_var) out.push(`${u.port_var}=${u.port}, a free port for this run`);
  if (u.files_missing?.length) out.push(`Not copied: ${u.files_missing.join(", ")}`);
  if (u.fetched?.length) out.push(`Fetched with your git: ${u.fetched.join(", ")}`);
  for (const n of u.notes ?? []) if (!n.includes("own copy")) out.push(n);
  return out;
}
