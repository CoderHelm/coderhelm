I'll analyze the differences between the three versions:

1. **main branch changes**: Added `phoneBar`, `PhoneBar`, `PhoneBarItem` imports; changed sidebar comment to reference "bottom bar" and "phone-bar.tsx"; updated `PhoneBar` usage in the shell layout.

2. **feature branch changes**: Added `PullRequestIcon` import; added `prs: <PullRequestIcon />` to `NAV_ICONS`; kept original sidebar comment about "drawer opened from a top bar".

Since both sides changed the icons import line and NAV_ICONS, I need to merge them. The feature branch adds `PullRequestIcon` and `prs` key. The main branch adds `phoneBar`, `PhoneBar`, `PhoneBarItem`. I'll include all changes from both sides, preferring feature branch when they conflict on the same lines.

"use client";

import { can } from "@/lib/capabilities";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { api, ApiError, TEAM_MOVED, TWO_FACTOR_REQUIRED, movedUrl, type SignInSenders, type UsageInfo, type Banner, type TeamInfo } from "@/lib/api";
import { pushToDataLayer } from "@/lib/gtm";
import { formatTokens, formatWhenLocal, limitName, reachedLimit, USAGE_CHANGED, usageBreakdown, usageLimits, warnBannerId, warnedLimit } from "@/lib/usage";
import { TokenMeters } from "@/components/token-meters";
import { usePluginsFlag } from "@/hooks/use-plugins-flag";
import { ToastProvider } from "./toast";
import { SupportViewBanner } from "./support-access";
import { ScrollFade } from "./scroll-fade";
import { ConfirmProvider } from "./confirm-dialog";
import { CommandPaletteProvider, type PalettePage } from "./command-palette";
import { Logo, TopBar, TopBarProvider } from "./top-bar";
import { tabTitle as routeTabTitle } from "@/lib/routes";
import { focusRing } from "./ui";
import { helpHref, helpTargetFromUrl } from "@/lib/support";
import { BookIcon, ChatIcon, GearIcon, LifeBuoyIcon, MapIcon, PlanIcon, PlayIcon, PullRequestIcon, ReviewerIcon, ShieldCheckIcon, ShieldIcon, SlidersIcon, TemplateIcon, TrendingUpIcon } from "./icons";
import { ADMIN_SECTIONS, NAV_SECTIONS, phoneBar, sectionFor, visiblePages, type NavIconKey, type NavSection } from "@/lib/nav";
import { PhoneBar, type PhoneBarItem } from "./phone-bar";
import { SETTINGS_ITEMS, offered } from "./settings-items";
import { isSelfHosted } from "@/lib/runtime-config";
import { hybridGithubSetupTarget, hybridOAuthHandoff, maybeHybridOAuthCallback } from "@/lib/hybrid";
import { Menu } from "./menu";
import { SectionTabs } from "./section-tabs";
import { inSettings, SettingsPageTabs, SettingsSidebarNav } from "./settings-nav";
import { ChatSidebarNav, inChat, useChatShortcut } from "./chat-nav";
import { useSettingsStatus } from "@/app/settings/use-settings-status";
import { buttonClass } from "./ui";
import { AlertCircleIcon, InfoIcon, LogFindingsIcon, WarningIcon, XIcon } from "./icons";
import { apiBase, githubAppUrl, runtimeConfig, siteUrl } from "@/lib/runtime-config";
import { SetupBanner } from "@/components/setup-banner";
import { UpdateReady } from "@/components/update-ready";
import { CopyButton } from "./copy-button";
import { MicrosoftMark, OktaMark } from "./brand-icons";
import { openInChromeHref, signInProblem, SSO_NAMES, type SignInProblem, type SsoProvider } from "@/lib/sign-in-errors";
import { consentReturnTo, rememberConsentReturn, takeConsentReturn } from "@/lib/connected-apps";
import { TwoFactorSetup } from "./two-factor-setup";
import { useSignInMethods } from "@/hooks/use-sign-in-methods";
import type { MyTwoFactor } from "@/lib/api";
import { securityApi } from "@/lib/security";
import { SETUP_CHANGED, badgeCount, badgeText, setupApi } from "@/lib/setup";

/** Sign out everywhere the same way: end the session, then the sign-in screen. */
async function signOut() {
  try {
    await api.logout();
  } catch {
    // The session may already be gone; the sign-in screen shows either way.
  }
  window.location.href = "/";
}



interface User {
  /** Set by /api/me in a read-only support view. */
  support_view?: { team_id: string; until: number } | null;
  user_id: string;
  team_id: string;
  github_login: string | null;
  email: string;
  avatar_url: string;
  role: string;
  status?: string;
  /** The capability keys this person holds (lib/capabilities.ts). */
  capabilities?: string[];
  /** An admin of the whole install (the server's PLATFORM_ADMIN_EMAILS). */
  platform_admin?: boolean;
}

/** Who sees the platform admin pages. The server checks again on every call. */
function isPlatformAdmin(user: User | null): boolean {
  if (typeof user?.platform_admin === "boolean") return user.platform_admin;
  // A gateway from before the field: the hosted admin, on the hosted dashboard only.
  return !isSelfHosted() && user?.email === "admin@coderhelm.com";
}

const NAV_ICONS: Record<NavIconKey, ReactNode> = {
  runs: <PlayIcon />,
  prs: <PullRequestIcon />,
  plans: <PlanIcon />,
  reviews: <ReviewerIcon />,
  logs: <LogFindingsIcon />,
  chat: <ChatIcon />,
  knowledge: <BookIcon />,
  map: <MapIcon />,
  insights: <TrendingUpIcon />,
  settings: <GearIcon />,
  admin: <ShieldIcon />,
  queue: <LifeBuoyIcon />,
  plugins: <TemplateIcon />,
  security: <ShieldCheckIcon />,
  setup: <SlidersIcon />,
};

/** A page's capability check, for this person. */
function allowedFor(user: User | null) {
  return (need?: string) => !need || can(user, need);
}

/** The destinations this person can open, each with the first page they can open. */
function visibleSections(user: User | null, pluginsOn = false): { section: NavSection; href: string }[] {
  const allowed = allowedFor(user);
  const admin = isPlatformAdmin(user);
  return [...NAV_SECTIONS, ...ADMIN_SECTIONS]
    .filter((sec) => !sec.superAdminOnly || admin)
    .filter((sec) => sec.flag !== "plugins" || pluginsOn)
    .map((section) => ({ section, href: visiblePages(section, allowed)[0]?.href }))
    .filter((x): x is { section: NavSection; href: string } => !!x.href);
}

/** Every page someone can reach from the menu, for the ⌘K palette. */
function palettePages(user: User | null, pluginsOn = false): PalettePage[] {
  const allowed = allowedFor(user);
  const admin = isPlatformAdmin(user);
  const pages: PalettePage[] = [];
  for (const section of [...NAV_SECTIONS, ...ADMIN_SECTIONS]) {
    if (section.superAdminOnly && !admin) continue;
    if (section.flag === "plugins" && !pluginsOn) continue;
    for (const p of visiblePages(section, allowed)) pages.push({ href: p.href, label: p.label, section: section.label });
  }
  for (const item of SETTINGS_ITEMS) {
    if (!can(user, item.view) || !offered(item, isSelfHosted(), user?.platform_admin === true)) continue;
    if (!pages.some((p) => p.href === item.href)) pages.push({ href: item.href, label: item.title, section: "Settings" });
  }
  return pages;
}

export function ClientShell({ children }: { children: React.ReactNode }) {
  // ⌘J opens Chat from anywhere.
  useChatShortcut();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const pluginsOn = usePluginsFlag() === "on";
  const [usage, setUsage] = useState<UsageInfo | null>(null);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [teams, setTeams] = useState<TeamInfo[]>([]);
  const [dismissedBanners, setDismissedBanners] = useState<Set<string>>(new Set());
  // The app has started: the inline loading screen (lib/boot-recovery.ts)
  // stops offering Reload, however long sign-in takes.
  useEffect(() => {
    document.documentElement.setAttribute("data-ch-mounted", "");
  }, []);
  // A dismissed banner stays dismissed: by its id, never reset by the month
  // (a banner that matters again is posted with a new id).
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem("dismissedBanners") || "{}");
      if (Array.isArray(stored.ids)) setDismissedBanners(new Set<string>(stored.ids));
    } catch { /* ignore */ }
  }, []);
  const dismissBanner = (id: string) => {
    setDismissedBanners((prev) => {
      const next = new Set(prev).add(id);
      try {
        localStorage.setItem("dismissedBanners", JSON.stringify({ ids: [...next].slice(-200) }));
      } catch { /* ignore */ }
      return next;
    });
  };
  const [authChecked, setAuthChecked] = useState(false);
  // A team (a self-hosted install: the organization) that requires
  // two-factor sign-in: a session without a second factor sees only the
  // setup screen. A self-hosted install asks up front, as before; hosted
  // learns it from the server's answer (`two_factor_required`) to the first
  // request it holds, so a session that isn't held pays for no extra call.
  const [twoFactor, setTwoFactor] = useState<MyTwoFactor | null>(null);
  const fetchTwoFactor = () => api.myTwoFactor().then(setTwoFactor, () => setTwoFactor(null));
  const loadTwoFactor = () => {
    if (isSelfHosted()) return fetchTwoFactor();
    return api.getUsage().then(setUsage, (e) =>
      e instanceof ApiError && e.code === "two_factor_required" ? fetchTwoFactor() : undefined,
    );
  };
  // The team moved to its own install: hosted refuses its sessions, and
  // the shell shows where it signs in now (and the person's other teams).
  const [moved, setMoved] = useState<{ url: string | null } | null>(null);
  const showMoved = (url: string | null) => {
    setMoved({ url });
    api.listTeams().then((r) => setTeams(r.teams)).catch(() => {});
  };
  useEffect(() => {
    const onMoved = (e: Event) => showMoved(movedUrl((e as CustomEvent).detail));
    window.addEventListener(TEAM_MOVED, onMoved);
    return () => window.removeEventListener(TEAM_MOVED, onMoved);
  }, []);
  useEffect(() => {
    const held = () => {
      fetchTwoFactor();
    };
    window.addEventListener(TWO_FACTOR_REQUIRED, held);
    return () => window.removeEventListener(TWO_FACTOR_REQUIRED, held);
  }, []);
  // A self-hosted install's callback from CoderHelm's GitHub App or an OAuth
  // sign-in (lib/hybrid.ts): passed on before sign-in, since the person here
  // usually has no hosted account.
  const [handoff, setHandoff] = useState<"" | "github" | "oauth">("");
  useEffect(() => {
    const github = hybridGithubSetupTarget(window.location);
    if (github) {
      setHandoff("github");
      window.location.replace(github);
      return;
    }
    if (maybeHybridOAuthCallback(window.location)) {
      setHandoff("oauth");
      hybridOAuthHandoff().then((moved) => {
        if (!moved) setHandoff("");
      });
    }
  }, []);

  // Small screens: the sidebar is a drawer opened from a top bar. From md up
  // the wrapper is `display: contents`, so the desktop layout is untouched.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  // A link to the page you are already on does not change the path, so close on any link click too.
  // A native listener: links rendered into the menu through a portal (the chat list) don't
  // bubble through this element in React's tree.
  useEffect(() => {
    const el = drawerRef.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement | null)?.closest("a")) setMenuOpen(false);
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
    // Attached when the menu opens: the element exists only once signed in.
  }, [menuOpen]);
  const menuWasOpen = useRef(false);

  // Close on navigation.
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  useEffect(() => {
    if (!menuOpen) {
      // Hand focus back to the button that opened the menu.
      if (menuWasOpen.current) menuButtonRef.current?.focus();
      menuWasOpen.current = false;
      return;
    }
    menuWasOpen.current = true;
    const drawer = drawerRef.current;
    const focusable = () =>
      Array.from(drawer?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])") ?? [])
        .filter((el) => el.offsetParent !== null);
    focusable()[0]?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setMenuOpen(false);
        return;
      }
      if (e.key !== "Tab") return;
      // Keep focus inside the open menu.
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !drawer?.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !drawer?.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);

    // The drawer only exists below md. If the window grows, close it.
    const wide = window.matchMedia("(min-width: 768px)");
    const onWide = () => { if (wide.matches) setMenuOpen(false); };
    wide.addEventListener("change", onWide);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      wide.removeEventListener("change", onWide);
    };
  }, [menuOpen]);

  useEffect(() => {
    api.me()
      .then(async (u) => {
        // Signed in by Google or GitHub on the way to an app's consent page.
        const back = takeConsentReturn(window.location);
        if (back) {
          window.location.replace(back);
          return;
        }
        setUser(u);
        pushToDataLayer({ event: "identify", user_id: u.user_id, team_id: u.team_id });
        await loadTwoFactor();
        setAuthChecked(true);
        // Hosted read the usage already, on the way.
        if (isSelfHosted()) api.getUsage().then(setUsage).catch(() => {});
        api.getBanners().then((r) => setBanners(r.banners)).catch(() => {});
        api.listTeams().then((r) => setTeams(r.teams)).catch(() => {});
      })
      .catch((e) => {
        if (e instanceof ApiError && e.code === "team_moved") showMoved(movedUrl(e.url));
        // An app's consent page, signed out: back to it after signing in.
        rememberConsentReturn(window.location);
        setAuthChecked(true);
      });
  }, []);

  // Refresh usage on route changes so token count stays current
  useEffect(() => {
    if (user) {
      api.getUsage().then(setUsage).catch(() => {});
    }
  }, [pathname, user]);

  // ...and right after someone changes the limit.
  useEffect(() => {
    const refresh = () => api.getUsage().then(setUsage).catch(() => {});
    window.addEventListener(USAGE_CHANGED, refresh);
    return () => window.removeEventListener(USAGE_CHANGED, refresh);
  }, []);

  // Name the tab after the page (the top bar does it once a page shows; this
  // covers the screens before it). React hoists <title> into the head.
  const tabName = routeTabTitle(pathname);
  const tabTitle = <title>{tabName ? `${tabName} · CoderHelm` : "CoderHelm"}</title>;

  if (handoff) {
    return (
      <div className="ch-boot" role="status" data-testid="hybrid-handoff" data-kind={handoff}>
        {tabTitle}
        <div className="ch-boot-inner">
          <div className="ch-boot-spinner" aria-hidden="true" />
          <span>{handoff === "github" ? "Linking your install…" : "Finishing the sign-in…"}</span>
        </div>
      </div>
    );
  }

  if (!authChecked) {
    return (
      // Styled by the inline BOOT_STYLE, not Tailwind: this markup is in the
      // static HTML and must look right even when the stylesheet failed.
      <div className="ch-boot" role="status">
        {tabTitle}
        <div className="ch-boot-inner">
          <div className="ch-boot-spinner" aria-hidden="true" />
          <span>Loading...</span>
          <button type="button" className="ch-boot-reload" data-ch-reload>Reload</button>
        </div>
      </div>
    );
  }

  if (moved) {
    return (
      <>
        <title>Team moved · CoderHelm</title>
        <TeamMovedNotice url={moved.url} teams={teams} />
      </>
    );
  }

  if (!user) {
    return <><title>Sign in · CoderHelm</title><AuthScreen onAuth={async (u) => {
      const back = takeConsentReturn(window.location);
      if (back) {
        window.location.replace(back);
        return;
      }
      await loadTwoFactor();
      setUser(u);
      pushToDataLayer({ event: "identify", user_id: u.user_id, team_id: u.team_id });
      if (isSelfHosted()) api.getUsage().then(setUsage).catch(() => {});
      api.getBanners().then((r) => setBanners(r.banners)).catch(() => {});
      api.listTeams().then((r) => setTeams(r.teams)).catch(() => {});
      setAuthChecked(true);
    }} /></>;
  }

  if (twoFactor && !twoFactor.verified) {
    return (
      <>
        <title>Two-factor authentication · CoderHelm</title>
        <TwoFactorSetup
          twoFactor={twoFactor}
          onDone={() => fetchTwoFactor().then(() => setAuthChecked(true))}
          onSignOut={signOut}
        />
      </>
    );
  }

  return <AuthedShell
    user={user}
    usage={usage}
    banners={banners}
    teams={teams}
    dismissedBanners={dismissedBanners}
    dismissBanner={dismissBanner}
    pluginsOn={pluginsOn}
    menuOpen={menuOpen}
    setMenuOpen={setMenuOpen}
    menuButtonRef={menuButtonRef}
    drawerRef={drawerRef}
    onSignOut={async () => { await signOut(); }}
  >{children}</AuthedShell>;
}

// ─── Authed shell ────────────────────────────────────────────────────────────

interface AuthedShellProps {
  user: User;
  usage: UsageInfo | null;
  banners: Banner[];
  teams: TeamInfo[];
  dismissedBanners: Set<string>;
  dismissBanner: (id: string) => void;
  pluginsOn: boolean;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
  menuButtonRef: React.RefObject<HTMLButtonElement>;
  drawerRef: React.RefObject<HTMLDivElement>;
  onSignOut: () => Promise<void>;
  children: React.ReactNode;
}

function AuthedShell({
  user,
  usage,
  banners,
  teams,
  dismissedBanners,
  dismissBanner,
  pluginsOn,
  menuOpen,
  setMenuOpen,
  menuButtonRef,
  drawerRef,
  onSignOut,
  children,
}: AuthedShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const sections = visibleSections(user, pluginsOn);
  const currentSection = sectionFor(pathname, sections.map((s) => s.section));
  const palette = palettePages(user, pluginsOn);

  const settingsStatus = useSettingsStatus();
  const setupStatus = setupApi.useStatus();
  const secStatus = securityApi.useStatus();

  const inSettingsPage = inSettings(pathname);
  const inChatPage = inChat(pathname);

  const phoneBarItems: PhoneBarItem[] = phoneBar(sections, NAV_ICONS, currentSection, setupStatus, secStatus);

  const activeBanners = banners.filter((b) => !dismissedBanners.has(b.id));
  const limits = usageLimits(usage);
  const breakdown = usageBreakdown(usage);
  const warnId = warnBannerId(usage);
  const warned = warnedLimit(usage);
  const reached = reachedLimit(usage);

  // Warn banners from usage: show if not dismissed and not already shown as a system banner.
  const usageWarnings: Banner[] = [];
  if (warned && warnId && !dismissedBanners.has(warnId) && !activeBanners.some((b) => b.id === warnId)) {
    usageWarnings.push({
      id: warnId,
      kind: reached ? "error" : "warning",
      message: reached
        ? `You have reached your ${limitName(reached)} limit.`
        : `You are approaching your ${limitName(warned)} limit.`,
    });
  }

  const allBanners = [...activeBanners, ...usageWarnings];

  return (
    <TopBarProvider>
      <ToastProvider>
        <ConfirmProvider>
          <CommandPaletteProvider pages={palette}>
            {user.support_view && <SupportViewBanner view={user.support_view} />}
            <div className="ch-layout">
              {/* Mobile: backdrop */}
              {menuOpen && (
                <div
                  className="ch-drawer-backdrop"
                  aria-hidden="true"
                  onClick={() => setMenuOpen(false)}
                />
              )}

              {/* Sidebar / mobile drawer */}
              <div
                ref={drawerRef}
                className={`ch-sidebar${menuOpen ? " ch-sidebar--open" : ""}`}
                id="ch-nav"
                aria-label="Main navigation"
              >
                <ScrollFade className="ch-sidebar-scroll">
                  <div className="ch-sidebar-inner">
                    <div className="ch-sidebar-logo">
                      <Logo />
                    </div>

                    <Menu
                      sections={sections}
                      icons={NAV_ICONS}
                      currentSection={currentSection}
                      setupStatus={setupStatus}
                      securityStatus={secStatus}
                      user={{
                        name: user.github_login ?? user.email,
                        avatarUrl: user.avatar_url,
                        role: user.role,
                        teamId: user.team_id,
                      }}
                      teams={teams}
                      onSignOut={onSignOut}
                    />

                    {usage && (
                      <div className="ch-sidebar-usage">
                        <TokenMeters usage={usage} limits={limits} breakdown={breakdown} />
                      </div>
                    )}
                  </div>
                </ScrollFade>
              </div>

              {/* Main content area */}
              <div className="ch-main">
                <TopBar
                  user={{
                    name: user.github_login ?? user.email,
                    avatarUrl: user.avatar_url,
                    role: user.role,
                    teamId: user.team_id,
                  }}
                  teams={teams}
                  menuOpen={menuOpen}
                  onMenuToggle={() => setMenuOpen(!menuOpen)}
                  menuButtonRef={menuButtonRef}
                  onSignOut={onSignOut}
                />

                {/* Banners */}
                {allBanners.length > 0 && (
                  <div className="ch-banners" role="region" aria-label="Notifications">
                    {allBanners.map((banner) => (
                      <BannerBar
                        key={banner.id}
                        banner={banner}
                        onDismiss={() => dismissBanner(banner.id)}
                      />
                    ))}
                  </div>
                )}

                <SetupBanner />
                <UpdateReady />

                <div className="ch-page">
                  {inSettingsPage ? (
                    <>
                      <SettingsSidebarNav status={settingsStatus} />
                      <div className="ch-page-content">
                        <SettingsPageTabs />
                        {children}
                      </div>
                    </>
                  ) : inChatPage ? (
                    <>
                      <ChatSidebarNav />
                      <div className="ch-page-content">{children}</div>
                    </>
                  ) : (
                    <div className="ch-page-content">
                      <SectionTabs
                        section={currentSection}
                        allowed={allowedFor(user)}
                      />
                      {children}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Mobile bottom bar */}
            <PhoneBar
              items={phoneBarItems}
              onMenuOpen={() => setMenuOpen(true)}
            />
          </CommandPaletteProvider>
        </ConfirmProvider>
      </ToastProvider>
    </TopBarProvider>
  );
}

// ─── Banner bar ──────────────────────────────────────────────────────────────

function BannerBar({ banner, onDismiss }: { banner: Banner; onDismiss: () => void }) {
  const icon =
    banner.kind === "error" ? <AlertCircleIcon className="ch-banner-icon" /> :
    banner.kind === "warning" ? <WarningIcon className="ch-banner-icon" /> :
    <InfoIcon className="ch-banner-icon" />;

  return (
    <div className={`ch-banner ch-banner--${banner.kind ?? "info"}`} role="alert">
      {icon}
      <span className="ch-banner-message">
        {banner.message}
        {banner.href && (
          <> <a href={banner.href} className="ch-banner-link" target={helpTargetFromUrl(banner.href)}>{banner.cta ?? "Learn more"}</a></>
        )}
      </span>
      <button
        type="button"
        className={`ch-banner-dismiss ${focusRing}`}
        aria-label="Dismiss"
        onClick={onDismiss}
      >
        <XIcon />
      </button>
    </div>
  );
}

// ─── Team moved ──────────────────────────────────────────────────────────────

function TeamMovedNotice({ url, teams }: { url: string | null; teams: TeamInfo[] }) {
  return (
    <div className="ch-auth-outer">
      <div className="ch-auth-card">
        <Logo />
        <h1 className="ch-auth-heading">Your team has moved</h1>
        {url ? (
          <p className="ch-auth-body">
            Your team now has its own CoderHelm install.{" "}
            <a href={url} className="ch-link">Sign in at {url}</a>
          </p>
        ) : (
          <p className="ch-auth-body">Your team now has its own CoderHelm install.</p>
        )}
        {teams.length > 1 && (
          <>
            <p className="ch-auth-body">You are also a member of:</p>
            <ul className="ch-auth-team-list">
              {teams.filter((t) => !url || !t.url?.startsWith(url)).map((t) => (
                <li key={t.team_id}>
                  {t.url ? <a href={t.url} className="ch-link">{t.name}</a> : t.name}
                </li>
              ))}
            </ul>
          </>
        )}
        <button type="button" className={buttonClass({ intent: "ghost", size: "sm" })} onClick={signOut}>
          Sign out
        </button>
      </div>
    </div>
  );
}

// ─── Auth screen ─────────────────────────────────────────────────────────────

type AuthView =
  | { kind: "choose" }
  | { kind: "email"; senders: SignInSenders }
  | { kind: "magic"; email: string; resendAt: Date | null }
  | { kind: "password"; email: string }
  | { kind: "sso"; provider: SsoProvider; email: string };

function AuthScreen({ onAuth }: { onAuth: (u: User) => void }) {
  const router = useRouter();
  const [view, setView] = useState<AuthView>({ kind: "choose" });
  const [problem, setProblem] = useState<SignInProblem | null>(null);

  useEffect(() => {
    const p = signInProblem(window.location);
    if (p) setProblem(p);
  }, []);

  // Consent return: a connected app that just redirected here.
  const returnTo = consentReturnTo(typeof window !== "undefined" ? window.location : null);

  if (view.kind === "email" || view.kind === "magic" || view.kind === "password" || view.kind === "sso") {
    return (
      <EmailSignIn
        initialView={view}
        onBack={() => setView({ kind: "choose" })}
        onAuth={onAuth}
        returnTo={returnTo}
      />
    );
  }

  return (
    <ChooseSignIn
      onEmail={(senders) => setView({ kind: "email", senders })}
      onAuth={onAuth}
      problem={problem}
      returnTo={returnTo}
    />
  );
}

function ChooseSignIn({
  onEmail,
  onAuth,
  problem,
  returnTo,
}: {
  onEmail: (senders: SignInSenders) => void;
  onAuth: (u: User) => void;
  problem: SignInProblem | null;
  returnTo: string | null;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const githubHref = (() => {
    const u = new URL(`${apiBase()}/auth/github`);
    if (returnTo) u.searchParams.set("return_to", returnTo);
    return u.toString();
  })();

  const googleHref = (() => {
    const u = new URL(`${apiBase()}/auth/google`);
    if (returnTo) u.searchParams.set("return_to", returnTo);
    return u.toString();
  })();

  const handleEmail = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await api.signInSenders();
      onEmail(r);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const selfHosted = isSelfHosted();
  const cfg = runtimeConfig();

  return (
    <div className="ch-auth-outer">
      <div className="ch-auth-card">
        <Logo />
        <h1 className="ch-auth-heading">{returnTo ? "Sign in to continue" : "Sign in to CoderHelm"}</h1>

        {problem && <SignInProblemNotice problem={problem} />}

        <div className="ch-auth-actions">
          {!selfHosted && (
            <>
              <a href={githubHref} className={buttonClass({ intent: "secondary", size: "md", full: true })}>
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor">
                  <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
                </svg>
                Continue with GitHub
              </a>
              <a href={googleHref} className={buttonClass({ intent: "secondary", size: "md", full: true })}>
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
                </svg>
                Continue with Google
              </a>
            </>
          )}

          {cfg?.sso_providers?.map((provider: SsoProvider) => (
            <SsoButton key={provider.id} provider={provider} returnTo={returnTo} />
          ))}

          <button
            type="button"
            className={buttonClass({ intent: "secondary", size: "md", full: true })}
            onClick={handleEmail}
            disabled={loading}
          >
            Continue with email
          </button>
        </div>

        {error && <p className="ch-auth-error">{error}</p>}

        {!selfHosted && (
          <p className="ch-auth-terms">
            By signing in, you agree to our{" "}
            <a href={`${siteUrl()}/terms`} className="ch-link" target="_blank" rel="noopener noreferrer">Terms of Service</a>
            {" "}and{" "}
            <a href={`${siteUrl()}/privacy`} className="ch-link" target="_blank" rel="noopener noreferrer">Privacy Policy</a>.
          </p>
        )}
      </div>
    </div>
  );
}

function SsoButton({ provider, returnTo }: { provider: SsoProvider; returnTo: string | null }) {
  const href = (() => {
    const u = new URL(`${apiBase()}/auth/sso/${provider.id}`);
    if (returnTo) u.searchParams.set("return_to", returnTo);
    return u.toString();
  })();

  const mark = provider.kind === "microsoft" ? <MicrosoftMark /> : provider.kind === "okta" ? <OktaMark /> : null;
  const name = SSO_NAMES[provider.kind] ?? provider.kind;

  return (
    <a href={href} className={buttonClass({ intent: "secondary", size: "md", full: true })}>
      {mark}
      Continue with {name}
    </a>
  );
}

function SignInProblemNotice({ problem }: { problem: SignInProblem }) {
  const chromeHref = openInChromeHref(window.location.href);
  return (
    <div className="ch-auth-problem" role="alert">
      {problem === "third_party_cookies" ? (
        <>
          <p>Your browser is blocking the sign-in. This can happen in some in-app browsers.</p>
          {chromeHref && (
            <a href={chromeHref} className="ch-link">Open in Chrome</a>
          )}
        </>
      ) : (
        <p>Something went wrong with the sign-in. Please try again.</p>
      )}
    </div>
  );
}

type EmailView =
  | { kind: "email"; senders: SignInSenders }
  | { kind: "magic"; email: string; resendAt: Date | null }
  | { kind: "password"; email: string }
  | { kind: "sso"; provider: SsoProvider; email: string };

function EmailSignIn({
  initialView,
  onBack,
  onAuth,
  returnTo,
}: {
  initialView: EmailView;
  onBack: () => void;
  onAuth: (u: User) => void;
  returnTo: string | null;
}) {
  const [view, setView] = useState<EmailView>(initialView);

  if (view.kind === "magic") {
    return (
      <MagicLinkSent
        email={view.email}
        resendAt={view.resendAt}
        onBack={onBack}
        onResend={async () => {
          const r = await api.sendMagicLink(view.email, returnTo ?? undefined);
          setView({ kind: "magic", email: view.email, resendAt: r.resend_after ? new Date(r.resend_after) : null });
        }}
      />
    );
  }

  if (view.kind === "password") {
    return (
      <PasswordSignIn
        email={view.email}
        onBack={() => setView({ kind: "email", senders: { magic_link: true, password: true } })}
        onAuth={onAuth}
        onMagic={(resendAt) => setView({ kind: "magic", email: view.email, resendAt })}
      />
    );
  }

  if (view.kind === "sso") {
    return (
      <SsoRedirect provider={view.provider} returnTo={returnTo} onBack={onBack} />
    );
  }

  return (
    <EmailEntry
      senders={view.senders}
      onBack={onBack}
      onMagic={(email, resendAt) => setView({ kind: "magic", email, resendAt })}
      onPassword={(email) => setView({ kind: "password", email })}
      onSso={(provider, email) => setView({ kind: "sso", provider, email })}
      returnTo={returnTo}
    />
  );
}

function EmailEntry({
  senders,
  onBack,
  onMagic,
  onPassword,
  onSso,
  returnTo,
}: {
  senders: SignInSenders;
  onBack: () => void;
  onMagic: (email: string, resendAt: Date | null) => void;
  onPassword: (email: string) => void;
  onSso: (provider: SsoProvider, email: string) => void;
  returnTo: string | null;
}) {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const r = await api.startEmailSignIn(email, returnTo ?? undefined);
      if (r.method === "magic_link") {
        onMagic(email, r.resend_after ? new Date(r.resend_after) : null);
      } else if (r.method === "password") {
        onPassword(email);
      } else if (r.method === "sso" && r.provider) {
        onSso(r.provider, email);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ch-auth-outer">
      <div className="ch-auth-card">
        <Logo />
        <h1 className="ch-auth-heading">Sign in with email</h1>
        <form onSubmit={handleSubmit} className="ch-auth-form">
          <label className="ch-auth-label">
            Email address
            <input
              type="email"
              className="ch-auth-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoFocus
              required
            />
          </label>
          <button
            type="submit"
            className={buttonClass({ intent: "primary", size: "md", full: true })}
            disabled={loading}
          >
            Continue
          </button>
        </form>
        {error && <p className="ch-auth-error">{error}</p>}
        <button type="button" className="ch-auth-back" onClick={onBack}>← Back</button>
      </div>
    </div>
  );
}

function MagicLinkSent({
  email,
  resendAt,
  onBack,
  onResend,
}: {
  email: string;
  resendAt: Date | null;
  onBack: () => void;
  onResend: () => Promise<void>;
}) {
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!resendAt) return;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [resendAt]);

  const canResend = !resendAt || now >= resendAt;

  const handleResend = async () => {
    setResending(true);
    try {
      await onResend();
      setResent(true);
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="ch-auth-outer">
      <div className="ch-auth-card">
        <Logo />
        <h1 className="ch-auth-heading">Check your email</h1>
        <p className="ch-auth-body">
          We sent a sign-in link to <strong>{email}</strong>. Click the link to sign in.
        </p>
        {resent && <p className="ch-auth-body ch-auth-resent">Email resent.</p>}
        <button
          type="button"
          className={buttonClass({ intent: "secondary", size: "sm" })}
          onClick={handleResend}
          disabled={resending || !canResend}
        >
          {resending ? "Resending…" : canResend ? "Resend email" : `Resend in ${Math.ceil((resendAt!.getTime() - now.getTime()) / 1000)}s`}
        </button>
        <button type="button" className="ch-auth-back" onClick={onBack}>← Back</button>
      </div>
    </div>
  );
}

function PasswordSignIn({
  email,
  onBack,
  onAuth,
  onMagic,
}: {
  email: string;
  onBack: () => void;
  onAuth: (u: User) => void;
  onMagic: (resendAt: Date | null) => void;
}) {
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const u = await api.signInWithPassword(email, password);
      onAuth(u);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  };

  const handleMagic = async () => {
    try {
      const r = await api.sendMagicLink(email);
      onMagic(r.resend_after ? new Date(r.resend_after) : null);
    } catch {
      // ignore
    }
  };

  return (
    <div className="ch-auth-outer">
      <div className="ch-auth-card">
        <Logo />
        <h1 className="ch-auth-heading">Sign in</h1>
        <p className="ch-auth-body">Signing in as <strong>{email}</strong></p>
        <form onSubmit={handleSubmit} className="ch-auth-form">
          <label className="ch-auth-label">
            Password
            <input
              type="password"
              className="ch-auth-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              required
            />
          </label>
          <button
            type="submit"
            className={buttonClass({ intent: "primary", size: "md", full: true })}
            disabled={loading}
          >
            Sign in
          </button>
        </form>
        {error && <p className="ch-auth-error">{error}</p>}
        <button type="button" className="ch-auth-link" onClick={handleMagic}>
          Send a sign-in link instead
        </button>
        <button type="button" className="ch-auth-back" onClick={onBack}>← Back</button>
      </div>
    </div>
  );
}

function SsoRedirect({ provider, returnTo, onBack }: { provider: SsoProvider; returnTo: string | null; onBack: () => void }) {
  const href = (() => {
    const u = new URL(`${apiBase()}/auth/sso/${provider.id}`);
    if (returnTo) u.searchParams.set("return_to", returnTo);
    return u.toString();
  })();

  useEffect(() => {
    window.location.href = href;
  }, [href]);

  return (
    <div className="ch-auth-outer">
      <div className="ch-auth-card">
        <Logo />
        <p className="ch-auth-body">Redirecting to {SSO_NAMES[provider.kind] ?? provider.kind}…</p>
        <button type="button" className="ch-auth-back" onClick={onBack}>← Back</button>
      </div>
    </div>
  );
}