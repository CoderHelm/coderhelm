"use client";

import Link from "next/link";
import { Switch } from "@/components/settings/switch";
import { Callout } from "@/components/callout";
import { useCan } from "@/hooks/use-can";
import { ANY_CHANGE } from "@/lib/capabilities";
import { Suspense, useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { api, ApiError, type CodegenVar, type PreviewAccess, type Repo, type StagingCms } from "@/lib/api";
import { githubAppUrl, githubConnectUrl } from "@/lib/runtime-config";
import { RoleGuard } from "@/components/role-guard";
import { StagingCmsForm, stagingSummary } from "@/components/staging-cms-dialog";
import { PreviewAccessForm, previewSummary } from "@/components/preview-access-dialog";
import { CodegenEnvForm } from "@/components/codegen-env-form";
import { SidePanel, modalActions } from "@/components/modal";
import { ChevronRightIcon } from "@/components/icons";
import { useToast } from "@/components/toast";
import { Page, PageHeader } from "@/components/page";
import { buttonClass, focusRing, secondaryButton } from "@/components/ui";
import { Select } from "@/components/select";
import { StatusDot, StatusText } from "@/components/list";
import {
  List,
  ListEmpty,
  ListError,
  ListSkeleton,
  ListToolbar,
  LoadMore,
  useListParams,
  type StatusLook,
} from "@/components/list";

/** Rows shown at first, and added by each "Load more". */
const PAGE_SIZE = 25;

/** Why CoderHelm couldn't read a repository, in a sentence, and whether Try again can help. */
function readProblem(raw: string | undefined): { text: string; fixInGitHub: boolean } {
  const lower = (raw ?? "").toLowerCase();
  if (lower.includes("404")) return { text: "CoderHelm can't see this repository in GitHub.", fixInGitHub: true };
  if (lower.includes("rate limit")) return { text: "GitHub is limiting how fast CoderHelm can read. It tries again by itself.", fixInGitHub: false };
  if (lower.includes("timeout")) return { text: "Reading this repository took too long.", fixInGitHub: false };
  return { text: "Couldn't read this repository.", fixInGitHub: false };
}

/** The row's dot: off, being read, ready, or failed. */
function repoLook(repo: Repo): StatusLook {
  if (!repo.enabled) return { label: "Off", tone: "muted" };
  if (repo.onboard_status === "pending") return { label: "Reading…", tone: "live", live: true };
  if (repo.onboard_status === "failed") return { label: "Couldn't read", tone: "danger" };
  if (repo.onboard_status === "needs_model_key") return { label: "Needs a model key", tone: "waiting" };
  if (repo.onboard_status === "ready") return { label: "Ready", tone: "success" };
  return { label: "On", tone: "success" };
}

export default function ReposPageGuarded() {
  return (
    <RoleGuard need={ANY_CHANGE}>
      <Suspense fallback={<Page><PageHeader title="Repositories" /><div className="mt-6"><ListSkeleton /></div></Page>}>
        <ReposPage />
      </Suspense>
    </RoleGuard>
  );
}

/** What each repository type is called; the type decides which tickets go to it. */
const ROLE_NAMES: Record<string, string> = {
  web: "Website",
  backend: "Server",
  mobile: "Mobile app",
  cms: "Content site",
  infra: "Infrastructure",
  data: "Data",
};

/** Said once, on the first page of a team just made for another GitHub account. */
function NewTeamNotice() {
  const [org, setOrg] = useState<string | null>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("new_team") !== "1") return;
    window.history.replaceState({}, "", "/settings/repos/");
    api.listTeams().then((r) => setOrg(r.teams.find((t) => t.current)?.org ?? null)).catch(() => {});
  }, []);
  if (!org) return null;
  return (
    <div className="mt-6">
    <Callout variant="success" title={`You're in ${org} now`}>
      Turn on the repositories CoderHelm should work in. Switch back any time with the team menu.
    </Callout>
    </div>
  );
}

function ReposPage() {
  const [repos, setRepos] = useState<Repo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [shownCount, setShownCount] = useState(PAGE_SIZE);
  const [toggling, setToggling] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [savingRole, setSavingRole] = useState<string | null>(null);
  // Turning repos on or off, syncing and routing roles need `repos`.
  const { ready, can } = useCan();
  const canManage = can("repos");
  const { toast } = useToast();
  const [params, setParams] = useListParams({ q: "", status: "all", repo: "" });
  // The repository whose panel is open (in the address, so a link opens it).
  const openRepo = repos.find((r) => r.name === params.repo) ?? null;
  const opener = useRef<HTMLElement | null>(null);
  const openPanel = (name: string, from?: HTMLElement | null) => {
    opener.current = from ?? null;
    setParams({ repo: name });
  };
  const q = params.q.trim().toLowerCase();
  const status = params.status === "on" || params.status === "off" ? params.status : "all";

  const load = useCallback(() => {
    setLoading(true);
    setError(false);
    api
      .listRepos()
      .then((data) => setRepos(data.repos))
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Poll while any repo is pending
  useEffect(() => {
    if (!repos.some((r) => r.onboard_status === "pending")) return;
    const timer = setInterval(() => {
      api.listRepos().then((data) => setRepos(data.repos)).catch(() => {});
    }, 5000);
    return () => clearInterval(timer);
  }, [repos]);

  // Back to the first rows when the filters change.
  useEffect(() => setShownCount(PAGE_SIZE), [q, status]);

  const handleToggle = async (repo: Repo, undo = true) => {
    const on = !repo.enabled;
    setToggling(repo.name);
    try {
      await api.toggleRepo(repo.name, on);
      setRepos((prev) => prev.map((r) => r.name === repo.name ? { ...r, enabled: on, onboard_status: on ? "pending" : undefined } : r));
      toast(
        on ? `CoderHelm can work on ${repo.name}` : `${repo.name} turned off`,
        "success",
        undo ? { action: { label: "Undo", onClick: () => void handleToggle({ ...repo, enabled: on }, false) } } : undefined,
      );
    } catch {
      toast(`Couldn't turn ${repo.name} ${on ? "on" : "off"}. Try again.`, "error");
    }
    setToggling(null);
  };

  const handleRoleChange = async (repo: Repo, role: string) => {
    setSavingRole(repo.name);
    const prevRole = repo.role;
    // Optimistic update; revert on failure (e.g. non-admin gets 403).
    setRepos((prev) => prev.map((r) => r.name === repo.name ? { ...r, role: role || undefined } : r));
    try {
      await api.setRepoRole(repo.name, role);
      toast("Saved");
    } catch {
      setRepos((prev) => prev.map((r) => r.name === repo.name ? { ...r, role: prevRole } : r));
      toast("Couldn't change the type. Try again.", "error");
    }
    setSavingRole(null);
  };

  const retry = (repo: Repo) => {
    setToggling(repo.name);
    api.toggleRepo(repo.name, true)
      .then(() => setRepos((prev) => prev.map((r) => r.name === repo.name ? { ...r, onboard_status: "pending", onboard_error: undefined } : r)))
      .catch(() => {})
      .finally(() => setToggling(null));
  };

  const sync = async () => {
    setSyncing(true);
    try {
      await api.syncRepos();
      const data = await api.listRepos();
      setRepos(data.repos);
      if (data.repos.length === 0) toast("GitHub lists no repositories for CoderHelm. Choose some in the app's settings on GitHub.", "error");
    } catch (e) {
      // No installation on this team yet: connect it, which brings them in.
      if (e instanceof ApiError && e.status === 404) {
        window.location.assign(githubConnectUrl());
        return;
      }
      toast("Couldn't read your repositories from GitHub. Try again.", "error");
    }
    setSyncing(false);
  };

  const searched = repos.filter((r) => !q || r.name?.toLowerCase().includes(q));
  const onCount = searched.filter((r) => r.enabled).length;
  const filtered = searched.filter((r) => status === "all" || (status === "on") === r.enabled);
  const paged = filtered.slice(0, shownCount);
  const anyFilter = !!(q || status !== "all");
  const clear = () => setParams({ q: "", status: "all" });
  // One org for every repo: rows show the short name.
  const orgs = new Set(repos.map((r) => r.name.split("/")[0]));
  const shortName = (name: string) => (orgs.size === 1 && name.includes("/") ? name.slice(name.indexOf("/") + 1) : name);

  return (
    <Page>
      <PageHeader
        title="Repositories"
        lead="Turn on the code projects CoderHelm should work in. Give each one a type (website, server, mobile app…) so new tickets go to the right place; with no type, CoderHelm picks."
      />
      <NewTeamNotice />
      {ready && !canManage && (
        <div className="mt-6" data-testid="repos-read-only">
          <Callout live={false}>
            <p>Your role can see these repos but not change them. Ask an admin or owner to turn a repo on or off.</p>
          </Callout>
        </div>
      )}

      {!loading && !error && repos.length > 0 && (
        <ListToolbar
          className="mt-6 mb-4"
          search={{
            value: params.q,
            onChange: (v) => setParams({ q: v }, { replace: true }),
            placeholder: "Search repos",
          }}
          status={{
            label: "Show repos",
            value: status,
            onChange: (v) => setParams({ status: v }),
            options: [
              { value: "all", label: "All", count: searched.length },
              { value: "on", label: "On", count: onCount, tone: "success" },
              { value: "off", label: "Off", count: searched.length - onCount, tone: "muted" },
            ],
          }}
          actions={
            canManage ? (
              <button type="button" onClick={sync} disabled={syncing} className={secondaryButton}>
                {syncing ? "Refreshing…" : "Refresh from GitHub"}
              </button>
            ) : undefined
          }
          onClear={anyFilter ? clear : undefined}
          summary={q ? `${filtered.length} repo${filtered.length !== 1 ? "s" : ""} matching "${params.q.trim()}"` : undefined}
        />
      )}

      <div className={!loading && !error && repos.length > 0 ? "" : "mt-6"}>
        {loading ? (
          <ListSkeleton rows={3} label="Loading repos" />
        ) : error ? (
          <ListError title="Couldn't load your repositories" onRetry={load}>
            Nothing has changed. Check your connection and try again.
          </ListError>
        ) : repos.length === 0 ? (
          <ListEmpty
            title="No repositories connected yet"
            action={
              <>
                <a href={githubAppUrl()} className={secondaryButton}>
                  Install the GitHub App
                </a>
                {canManage && (
                  <button type="button" onClick={sync} disabled={syncing} className={secondaryButton}>
                    {syncing ? "Refreshing…" : "Refresh from GitHub"}
                  </button>
                )}
              </>
            }
          >
            Install the app and choose its repositories. Already installed it? Refresh brings them in.
          </ListEmpty>
        ) : filtered.length === 0 ? (
          <ListEmpty title="No repos match" onClear={clear} />
        ) : (
          <List label="Repositories">
            {paged.map((repo) => (
              <RepoRow key={repo.name} repo={repo} short={shortName(repo.name)} canManage={canManage} onOpen={(el) => openPanel(repo.name, el)} />
            ))}
          </List>
        )}
        <LoadMore hasMore={!loading && filtered.length > shownCount} loading={false} onClick={() => setShownCount((n) => n + PAGE_SIZE)} />
      </div>
      {openRepo && (
        <RepoPanel
          key={openRepo.name}
          repo={openRepo}
          short={shortName(openRepo.name)}
          canManage={canManage}
          toggling={toggling === openRepo.name}
          savingRole={savingRole === openRepo.name}
          onToggle={() => handleToggle(openRepo)}
          onRole={(role) => handleRoleChange(openRepo, role)}
          onRetry={() => retry(openRepo)}
          onClose={() => {
            setParams({ repo: "" });
            const el = opener.current;
            window.setTimeout(() => el?.isConnected && el.focus(), 0);
          }}
        />
      )}
    </Page>
  );
}

/** One line per repository: its status dot and name, its type, its status in words, and a way in. */
function RepoRow({ repo, short, canManage, onOpen }: { repo: Repo; short: string; canManage: boolean; onOpen: (el: HTMLElement) => void }) {
  const look = repoLook(repo);
  const type = repo.enabled && repo.role ? ROLE_NAMES[repo.role] ?? repo.role : null;
  return (
    <li data-testid="repo-row" data-repo={repo.name} data-enabled={String(repo.enabled)}>
      <button
        type="button"
        onClick={(e) => onOpen(e.currentTarget)}
        aria-label={`${repo.name}: ${look.label}${type ? `, ${type}` : ""}. Open its settings`}
        className={`flex w-full min-w-0 items-center gap-3 px-4 py-3 text-left hover:bg-hover ${focusRing}`}
      >
        <StatusDot tone={look.tone} live={look.live} />
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className={`truncate text-sm font-medium ${repo.enabled ? "text-fg" : "text-fg-muted"}`}>
            {short}
          </span>
          {type && (
            <span className="shrink-0 rounded-sm border border-line bg-inset px-1.5 text-xs text-fg-secondary" data-testid="repo-type">
              {type}
            </span>
          )}
        </span>
        {!repo.enabled && canManage ? (
          <span className="shrink-0 text-xs font-medium text-fg-secondary">Set up</span>
        ) : (
          <span className="hidden shrink-0 sm:inline">
            <StatusText look={look} />
          </span>
        )}
        <span className="shrink-0 text-fg-muted" aria-hidden="true">
          <ChevronRightIcon />
        </span>
      </button>
    </li>
  );
}

/** A titled part of the repository panel, with its one-line reason. */
function PanelSection({ title, help, children, action, testId }: { title: string; help: ReactNode; children?: ReactNode; action?: ReactNode; testId?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="border-b border-line py-4 first:pt-0 last:border-b-0" data-testid={testId}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 id={id} className="text-sm font-semibold text-fg">
            {title}
          </h3>
          <p className="mt-0.5 text-xs text-fg-muted">{help}</p>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children && <div className="mt-3">{children}</div>}
    </section>
  );
}

type PanelView = "main" | "staging" | "preview" | "codegen";

/**
 * Everything about one repository in the right-side panel: on or off, its
 * type, and the connections a run may need (staging content, preview access,
 * codegen values). Each connection opens its form in the same panel, with
 * Cancel and Save pinned at the bottom.
 */
function RepoPanel({
  repo,
  short,
  canManage,
  toggling,
  savingRole,
  onToggle,
  onRole,
  onRetry,
  onClose,
}: {
  repo: Repo;
  short: string;
  canManage: boolean;
  toggling: boolean;
  savingRole: boolean;
  onToggle: () => void;
  onRole: (role: string) => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const [view, setView] = useState<PanelView>("main");
  const [dirty, setDirty] = useState(false);
  const [staging, setStaging] = useState<StagingCms | null>(null);
  const [preview, setPreview] = useState<PreviewAccess | null>(null);
  const [codegen, setCodegen] = useState<CodegenVar[] | null>(null);
  const switchId = useId();
  const look = repoLook(repo);
  const showSetup = repo.enabled && canManage;

  // What each connection holds, for its line in the overview.
  useEffect(() => {
    if (!showSetup) return;
    api.getStagingCms(repo.name).then(setStaging).catch(() => {});
    api.getPreviewAccess(repo.name).then(setPreview).catch(() => {});
    api.getCodegenEnv(repo.name).then((r) => setCodegen(r.vars ?? [])).catch(() => {});
  }, [repo.name, showSetup]);

  const back = () => {
    setDirty(false);
    setView("main");
  };
  const done = (what: string) => {
    toast(`${what} saved`);
    back();
  };
  const problem = repo.enabled && repo.onboard_status === "failed" ? readProblem(repo.onboard_error) : null;

  const setupButton = (configured: boolean, label: string, to: PanelView) => (
    <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setView(to)} aria-label={`${configured ? "Change" : "Set up"} ${label.toLowerCase()} for ${repo.name}`}>
      {configured ? "Change" : "Set up"}
    </button>
  );

  const titles: Record<PanelView, string> = {
    main: short,
    staging: "Staging content",
    preview: "Preview access",
    codegen: "Codegen environment",
  };

  return (
    <SidePanel
      open
      onOpenChange={(o) => !o && onClose()}
      title={titles[view]}
      description={view === "main" ? repo.name : `For ${repo.name}`}
      testId="repo-panel"
      dirty={dirty}
      focusBody={view !== "main"}
      footer={
        view === "main" ? (
          <div className={modalActions}>
            <button type="button" className={secondaryButton} onClick={onClose}>
              Done
            </button>
          </div>
        ) : undefined
      }
    >
      {view !== "main" && (
        <button type="button" onClick={back} className={`mb-4 inline-flex items-center gap-1 rounded-md text-sm text-fg-secondary hover:text-fg ${focusRing}`} data-testid="repo-panel-back">
          <span className="inline-flex rotate-180" aria-hidden="true">
            <ChevronRightIcon />
          </span>
          All settings for {short}
        </button>
      )}
      {view === "staging" && (
        <StagingCmsForm
          repo={repo.name}
          onDirtyChange={setDirty}
          onCancel={back}
          onDone={(c) => {
            setStaging(c);
            done("Staging content");
          }}
        />
      )}
      {view === "preview" && (
        <PreviewAccessForm
          repo={repo.name}
          onDirtyChange={setDirty}
          onCancel={back}
          onDone={(a) => {
            setPreview(a);
            done("Preview access");
          }}
        />
      )}
      {view === "codegen" && (
        <div className="space-y-4">
          <p className="text-sm text-fg-muted">
            Public values this repository&apos;s code generators read when CoderHelm regenerates generated files (types from a
            CMS schema, a GraphQL client) in its sandbox.
          </p>
          <CodegenEnvForm
            repo={repo.name}
            inPanel
            onDirtyChange={setDirty}
            onCancel={back}
            onSaved={(vars) => {
              setCodegen(vars);
              done("Codegen environment");
            }}
          />
        </div>
      )}
      {view === "main" && (
        <div>
          <PanelSection
            title="CoderHelm works here"
            help="When on, CoderHelm reads the code and can open pull requests in this repository."
            testId="repo-on"
            action={
              <Switch
                id={switchId}
                checked={repo.enabled}
                label={`Let CoderHelm work on ${repo.name}`}
                onChange={onToggle}
                disabled={!canManage || toggling}
              />
            }
          >
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <StatusText look={look} />
              {problem && <span className="text-xs text-bad">{problem.text}</span>}
              {problem &&
                canManage &&
                (problem.fixInGitHub ? (
                  <a href={githubAppUrl()} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
                    Fix access in GitHub
                  </a>
                ) : (
                  <button type="button" onClick={onRetry} disabled={toggling} className={buttonClass("secondary", "sm")}>
                    Try again
                  </button>
                ))}
            </div>
            {repo.enabled && repo.onboard_status === "needs_model_key" && (
              <p className="mt-2 text-sm text-fg-muted" data-testid="repo-needs-key">
                CoderHelm reads the code with your team&apos;s own model key, and none is connected yet. It reads this repository by itself once one is.{" "}
                <Link href="/settings/models" className="text-accent underline-offset-2 hover:underline">Connect a key in Settings, AI models</Link>
              </p>
            )}
            {!repo.enabled && (
              <p className="mt-2 text-xs text-fg-muted">Turn it on to give it a type and the connections its runs may need.</p>
            )}
          </PanelSection>
          {repo.enabled && (
            <PanelSection title="Type" help="Decides which tickets go to this repository. With no type, CoderHelm picks." testId="repo-type-section">
              {canManage ? (
                <Select
                  aria-label={`Role of ${repo.name}`}
                  value={repo.role || ""}
                  onChange={(v) => onRole(v)}
                  disabled={savingRole}
                  options={[{ value: "", label: "No type (CoderHelm picks)" }, ...Object.entries(ROLE_NAMES).map(([value, label]) => ({ value, label }))]}
                />
              ) : (
                <p className="text-sm text-fg">{repo.role ? ROLE_NAMES[repo.role] ?? repo.role : "No type (CoderHelm picks)"}</p>
              )}
            </PanelSection>
          )}
          {showSetup && (
            <>
              <PanelSection
                title="Staging content"
                help="Lets CoderHelm update the staging CMS content your end-to-end tests read. Never production."
                action={setupButton(!!staging?.configured, "Staging content", "staging")}
                testId="repo-staging"
              >
                <p className="text-xs text-fg-secondary">{staging ? stagingSummary(staging) : "Loading…"}</p>
              </PanelSection>
              <PanelSection
                title="Preview access"
                help="The preview's address when nothing publishes it, and the secret a protected preview takes."
                action={setupButton(!!preview?.configured, "Preview access", "preview")}
                testId="repo-preview"
              >
                <p className="text-xs text-fg-secondary">{preview ? previewSummary(preview) : "Loading…"}</p>
              </PanelSection>
              <PanelSection
                title="Codegen environment"
                help="Public values its code generators need in the sandbox, such as a CMS project id."
                action={setupButton(!!codegen?.length, "Codegen environment", "codegen")}
                testId="repo-codegen"
              >
                <p className="text-xs text-fg-secondary">
                  {codegen === null
                    ? "Loading…"
                    : codegen.length === 0
                      ? "None set."
                      : `${codegen.length} ${codegen.length === 1 ? "value" : "values"}: ${codegen.map((v) => v.name).join(", ")}`}
                </p>
              </PanelSection>
            </>
          )}
        </div>
      )}
    </SidePanel>
  );
}
