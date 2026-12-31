"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCan } from "@/hooks/use-can";
import { api, type Integration, type Repo } from "@/lib/api";
import { githubAnotherUrl, githubAppUrl, githubConnectUrl, githubInstalledUrl, isSelfHosted } from "@/lib/runtime-config";
import { findCard, INTEGRATION_STATUS } from "@/lib/integration-status";
import { Skeleton } from "@/components/skeleton";
import { RoleGuard } from "@/components/role-guard";
import { Page, PageHeader } from "@/components/page";
import { Callout } from "@/components/callout";
import { StatusPill } from "@/components/status-pill";
import { StatusText } from "@/components/list";
import { SettingsSection } from "@/components/settings";
import { EmptyState } from "@/components/empty-state";
import { Problem } from "@/components/problem";
import { HybridAppChoice } from "@/components/hybrid-app-choice";
import { OpeningTeam, SecondTeamDialog } from "@/components/second-team";
import { ExternalLinkIcon, GitHubIcon } from "@/components/icons";
import { buttonClass, linkButton } from "@/components/ui";

/** `url` when it is an http(s) address, else null. */
function safeHttpUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Why connecting GitHub didn't finish (?github_link=), as the API reports it. */
const NOT_LINKED: Record<string, string> = {
  not_admin: "GitHub is connected to your account, but only a team owner or admin can connect the app. Ask one of them to open this page and press Connect.",
  owned_elsewhere: "That GitHub account already belongs to another CoderHelm team. Ask an admin of that GitHub account to invite you to it.",
  own_sign_in: "Another of your teams had that GitHub account. That team has its own sign-in or its own CoderHelm, so the account can't be connected from here. Ask an owner of that team to connect it again.",
  not_yours: "Connecting an organization takes a member who is an admin of every repository the CoderHelm app can use there. Ask an owner of that GitHub organization to connect it.",
  other_account: "This team already works with another GitHub account. Press Connect another account to give yours a team of its own.",
  none_visible: "GitHub shows no CoderHelm app on your account or organizations. Install it, or ask an owner of the GitHub organization to.",
  signin: "Your session had ended. Press Connect again.",
  expired: "It took too long, or your session ended on the way. Press Connect again.",
  cancelled: "You left GitHub before it finished. Press Connect again.",
  provider: "GitHub didn't answer as expected. Press Connect again.",
  server: "Something failed on our side and nothing changed. Press Connect again.",
  not_set_up: "This CoderHelm can't sign people in with GitHub yet. An admin needs to finish setting up its GitHub App.",
};

/** What the page says once GitHub is connected, by how many repositories are listed. */
function connectedText(org: string | null | undefined, count: number): string {
  const to = `Connected to ${org || "GitHub"}.`;
  if (count === 0) return `${to} GitHub lists no repositories for CoderHelm yet: pick some with Choose repositories on GitHub.`;
  return `${to} ${count} ${count === 1 ? "repository" : "repositories"} found. Turn on the ones CoderHelm should work in.`;
}

export default function GitHubSettingsPageGuarded() {
  return (
    <RoleGuard need="view_integrations">
      <GitHubSettingsPage />
    </RoleGuard>
  );
}

type InstallStatus = "not_connected" | "connected" | "linking";

const REPO_STATUS: Record<string, { label: string; tone: "success" | "waiting" | "danger" }> = {
  ready: { label: "Ready", tone: "success" },
  pending: { label: "Reading the code…", tone: "waiting" },
  failed: { label: "Couldn't read it", tone: "danger" },
  needs_model_key: { label: "Needs a model key", tone: "waiting" },
};

/**
 * Whether the app is installed. The Integrations overview card decides, so
 * this page and the overview always agree; the older installation-status
 * answer and the team's active repos are the fallbacks. A team with active
 * repos is never shown as "Not installed".
 */
function installedFrom(card: Integration | undefined, installStatus: string | undefined, activeRepos: number): boolean {
  if (card) return card.status === "connected" || activeRepos > 0;
  return installStatus === "connected" || installStatus === "active" || activeRepos > 0;
}

function GitHubSettingsPage() {
  const searchParams = useSearchParams();
  const { can } = useCan();
  const [login, setLogin] = useState<string | null>(null);
  const [repos, setRepos] = useState<Repo[]>([]);
  const [card, setCard] = useState<Integration | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState<string | null>(null);
  const [status, setStatus] = useState<InstallStatus>("not_connected");
  const [githubOrg, setGithubOrg] = useState<string | null>(null);
  const [installationId, setInstallationId] = useState<number | null>(null);
  const [error, setError] = useState<{ title: string; body: string; details?: string } | null>(null);
  const [linkResult, setLinkResult] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  useEffect(() => {
    if (!opening) return;
    // Back brings this page out of the browser's memory: it opens nothing any more.
    const shown = () => setOpening(null);
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, [opening]);

  // Answers the team's installation, so a return from GitHub knows it.
  const loadStatus = useCallback(async (): Promise<number | null> => {
    setLoadFailed(null);
    try {
      const [me, repoData, installStatus, integrations] = await Promise.all([
        api.me(),
        api.listRepos(),
        api.getInstallationStatus().catch(() => undefined),
        api.getIntegrations().catch(() => undefined),
      ]);
      setLogin(me.github_login);
      setRepos(repoData.repos);
      const c = findCard(integrations?.items, "github");
      setCard(c);
      const active = repoData.repos.filter((r) => r.enabled).length;
      if (installedFrom(c, installStatus?.status, active)) {
        setStatus("connected");
        const cardOrg = typeof c?.detail?.org === "string" && c.detail.org ? (c.detail.org as string) : null;
        setGithubOrg(installStatus?.github_org ?? cardOrg);
        setInstallationId(installStatus?.installation_id ?? null);
      } else {
        setStatus("not_connected");
      }
      return installStatus?.status === "connected" ? installStatus.installation_id ?? null : null;
    } catch (e) {
      setLoadFailed(e instanceof Error ? e.message : "");
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  // Connected: say how many repositories came with it. When none are listed
  // yet, they are read from GitHub first.
  const sayConnected = async (org: string | null | undefined) => {
    setError(null);
    setLinkResult(`Connected to ${org || "GitHub"}. Reading its repositories…`);
    try {
      let { repos: listed } = await api.listRepos();
      if (listed.length === 0) {
        await api.syncRepos();
        listed = (await api.listRepos()).repos;
      }
      setRepos(listed);
      setLinkResult(connectedText(org, listed.length));
    } catch (e) {
      setLinkResult(null);
      setError({
        title: "Connected, but the repositories couldn't be read",
        body: "Open Repositories and press Refresh from GitHub.",
        details: e instanceof Error ? e.message : undefined,
      });
    }
  };

  // On mount: load the status, then finish whatever GitHub sent us back from.
  // Once: React runs effects twice in development.
  const handled = useRef(false);
  useEffect(() => {
    if (handled.current) return;
    handled.current = true;
    loadStatus().then(async (current) => {
      const installationParam = searchParams.get("installation_id");
      const setupAction = searchParams.get("setup_action");
      const linkOutcome = searchParams.get("github_link");
      // A self-hosted install's GitHub link: the shell passes it on to the
      // install (lib/hybrid.ts). It is never linked to this team.
      if (!linkOutcome && searchParams.get("state")?.startsWith("hyb_")) return;
      if (!linkOutcome && !installationParam && setupAction !== "request") return;
      window.history.replaceState({}, "", "/settings/integrations/github/");

      // Back from Connect: the API says what it did.
      if (linkOutcome) {
        if (linkOutcome === "linked" || linkOutcome === "linked_empty") {
          const now = await api.getInstallationStatus().catch(() => undefined);
          return sayConnected(now?.github_org);
        }
        // An account this team doesn't use: a team of its own.
        if (linkOutcome === "choose_team") {
          setChoosing(true);
          return;
        }
        const why = NOT_LINKED[linkOutcome];
        if (why) setError({ title: "GitHub wasn't connected", body: why });
        return;
      }

      // Asked an organization owner to approve the app: GitHub comes back
      // without an installation, and nothing is connected yet.
      if (setupAction === "request") {
        setLinkResult("Request sent. An owner of your GitHub organization needs to approve the CoderHelm app. Once they have, come back here and press Connect.");
        return;
      }

      const id = Number(installationParam);
      // Changed which repositories the connected app can use.
      if (setupAction === "update" && id === current) {
        setLinkResult("Repository access updated on GitHub.");
        api.listRepos().then((r) => setRepos(r.repos)).catch(() => {});
        return;
      }

      // Installed, from whichever button or page. The id in the address
      // proves nothing, and nothing is linked on its word: a new one is
      // connected only once GitHub confirms, with the person's own sign-in,
      // that they can reach it.
      if (!Number.isSafeInteger(id) || id <= 0) {
        setError({ title: "GitHub wasn't connected", body: "Press Connect to finish." });
        return;
      }
      setStatus("linking");
      // This team's, another of their teams', or a new one: the server says,
      // once GitHub has.
      if (!isSelfHosted() && id !== current) {
        window.location.assign(githubInstalledUrl(id, searchParams.get("state") === "another"));
        return;
      }
      try {
        const result = await api.linkGithubInstallation(id);
        const signIn = result.code === "github_auth_required" ? safeHttpUrl(result.auth_url) : null;
        if (signIn) {
          setLinkResult(`One more step: GitHub confirms that you can access ${result.github_org ?? "this installation"}. Taking you there now.`);
          window.location.assign(signIn);
          return;
        }
        if (result.error) {
          setError({ title: "GitHub wasn't connected", body: result.error });
          setStatus(current ? "connected" : "not_connected");
          return;
        }
        setStatus("connected");
        setGithubOrg(result.github_org ?? null);
        setInstallationId(id);
        await sayConnected(result.github_org);
      } catch (e) {
        setError({ title: "GitHub wasn't connected", body: "Press Connect to try again.", details: e instanceof Error ? e.message : undefined });
        setStatus(current ? "connected" : "not_connected");
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const header = (
    <PageHeader title="GitHub" lead="CoderHelm reads your code, opens pull requests and follows CI through the CoderHelm GitHub App." />
  );

  if (loading) {
    return (
      <Page>
        <div className="mb-6">{header}</div>
        <Skeleton className="h-24 w-full" />
      </Page>
    );
  }

  if (loadFailed !== null) {
    return (
      <Page>
        <div className="mb-6">{header}</div>
        <Problem title="Couldn't load the GitHub connection" onRetry={loadStatus} details={loadFailed || undefined}>
          Nothing has changed. Check your connection and try again.
        </Problem>
      </Page>
    );
  }

  const enabledRepos = repos.filter((r) => r.enabled);
  const canConnect = can("integrations");
  // The overview's words for a problem it found (needs reconnecting, not working).
  const cardProblem = card && card.status !== "connected" && card.status !== "not_connected" ? card : undefined;

  return (
    <Page>
      <div className="mb-6">{header}</div>

      {choosing && (
        <SecondTeamDialog
          onClose={() => setChoosing(false)}
          onOpen={async (team, created) => {
            await api.switchTeam(team.team_id);
            setChoosing(false);
            setOpening(team.org);
            window.location.assign(created ? "/settings/repos/?new_team=1" : "/");
          }}
        />
      )}
      {opening && <OpeningTeam name={opening} />}

      <div className="space-y-4">
        <HybridAppChoice id="github" name="GitHub" />
        {error && (
          <Problem title={error.title} details={error.details}>
            {error.body}
          </Problem>
        )}
        {linkResult && !error && <Callout variant="success">{linkResult}</Callout>}
        {cardProblem && (
          <Callout variant={INTEGRATION_STATUS[cardProblem.status].tone === "error" ? "error" : "warning"} title={INTEGRATION_STATUS[cardProblem.status].label}>
            {cardProblem.reason ? <p className="[overflow-wrap:anywhere]">{cardProblem.reason}</p> : null}
          </Callout>
        )}

        {/* The app */}
        <section aria-labelledby="gh-app-heading" className="rounded-lg border border-line bg-surface p-4 sm:p-5" data-testid="github-app">
          <div className="flex min-w-0 flex-wrap items-center gap-4">
            <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-control text-fg">
              <GitHubIcon />
            </span>
            <div className="min-w-0 flex-1 basis-48">
              <h2 id="gh-app-heading" className="text-sm text-fg-muted">
                GitHub App
              </h2>
              <p className="mt-0.5 text-base font-semibold text-fg [overflow-wrap:anywhere]">
                {status === "connected" ? githubOrg ?? login ?? "Installed" : status === "linking" ? "Connecting to GitHub…" : "Not connected"}
              </p>
              {status === "connected" && login && githubOrg && login !== githubOrg && (
                <p className="mt-0.5 text-sm text-fg-muted">
                  You&apos;re signed in as <span className="[overflow-wrap:anywhere]">{login}</span>
                </p>
              )}
              {status === "not_connected" && (
                <p className="mt-0.5 text-sm text-fg-muted">
                  {canConnect ? "Install the app and choose its repositories. Already installed it? Press Connect." : "Ask an admin on your team to install the app."}
                </p>
              )}
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {status === "connected" ? (
                <>
                  <StatusPill tone="success">Connected</StatusPill>
                  {installationId && (
                    <a
                      href={githubAppUrl({ installationId })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${buttonClass("secondary", "sm")} gap-1.5`}
                    >
                      Choose repositories on GitHub
                      <ExternalLinkIcon />
                      <span className="sr-only"> (opens in a new tab)</span>
                    </a>
                  )}
                </>
              ) : status === "linking" ? (
                <StatusPill>Connecting…</StatusPill>
              ) : canConnect ? (
                <>
                  <a href={githubConnectUrl()} className={buttonClass("secondary")}>
                    Connect
                  </a>
                  <a href={githubAppUrl()} className={`${buttonClass("primary")} gap-1.5`}>
                    Install on GitHub
                    <ExternalLinkIcon />
                  </a>
                </>
              ) : (
                <StatusPill>Not installed</StatusPill>
              )}
            </div>
          </div>
          {status === "connected" && !isSelfHosted() && (
            <div className="mt-4 flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line pt-4">
              <p className="min-w-0 flex-1 basis-64 text-sm text-fg-muted">
                Have another GitHub account or organization? It gets its own team, so its repositories stay apart from this one.
              </p>
              <a href={githubAnotherUrl()} className={`${buttonClass("secondary", "sm")} gap-1.5`}>
                Connect another account
                <ExternalLinkIcon />
              </a>
            </div>
          )}
        </section>

        <SettingsSection
          id="github-repos"
          title={`Repositories (${enabledRepos.length} active)`}
          description={
            <>
              Turn repositories on or off in{" "}
              <Link href="/settings/repos" className={linkButton}>
                Repositories
              </Link>
              .
            </>
          }
        >
          {enabledRepos.length === 0 ? (
            <EmptyState compact title="No repositories turned on yet">
              {status === "connected" ? "Turn one on in Repositories and CoderHelm starts reading its code." : "Install the app first, then turn repositories on."}
            </EmptyState>
          ) : (
            <ul aria-label="Active repositories" className="divide-y divide-line">
              {enabledRepos.map((repo) => {
                const st = repo.onboard_status ? REPO_STATUS[repo.onboard_status] : undefined;
                return (
                  <li key={repo.name} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                    <span className="min-w-0 text-sm text-fg [overflow-wrap:anywhere]">{repo.name}</span>
                    {st && <StatusText look={{ label: st.label, tone: st.tone, live: repo.onboard_status === "pending" }} />}
                    {repo.onboard_status === "failed" && (
                      <p className="basis-full text-sm text-fg-muted">
                        CoderHelm couldn&apos;t read this repository. Check the app has access to it on GitHub, then try again from{" "}
                        <Link href="/settings/repos" className={linkButton}>
                          Repositories
                        </Link>
                        .
                      </p>
                    )}
                    {repo.onboard_status === "needs_model_key" && (
                      <p className="basis-full text-sm text-fg-muted">
                        CoderHelm reads the code with your team&apos;s own model key, and none is connected yet. Connect one in{" "}
                        <Link href="/settings/models" className={linkButton}>
                          Settings, AI models
                        </Link>
                        ; it reads this repository by itself then.
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </SettingsSection>
      </div>
    </Page>
  );
}
