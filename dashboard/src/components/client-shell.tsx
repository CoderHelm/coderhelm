"use client";

import { can } from "@/lib/capabilities";
import { setGo } from "@/lib/go";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { api, ApiError, TEAM_MOVED, TWO_FACTOR_REQUIRED, movedUrl, type SignInSenders, type UsageInfo, type Banner, type TeamInfo } from "@/lib/api";
import { DAILY_LIMITS_CHANGED } from "@/components/daily-limits";
import { formatTokens, formatWhenLocal, limitPct, reachedLimit, USAGE_CHANGED, usageBreakdown, usageLimits, warnBannerId, warnedLimit } from "@/lib/usage";
import { TokenMeters } from "@/components/token-meters";
import { usePluginsFlag } from "@/hooks/use-plugins-flag";
import { ToastProvider, useToast } from "./toast";
import { onTeamChanged, openTeam, sayTeamChanged } from "@/lib/team-changed";
import { openTeamStorage } from "@/lib/team-storage";
import { OpeningTeam } from "./second-team";
import { SupportViewBanner } from "./support-access";
import { ScrollFade } from "./scroll-fade";
import { ConfirmProvider } from "./confirm-dialog";
import { CommandPaletteProvider, type PalettePage } from "./command-palette";
import { Logo, TopBar, TopBarProvider } from "./top-bar";
import { routeFor, tabTitle as routeTabTitle } from "@/lib/routes";
import { NotFoundView } from "./not-found-view";
import { focusRing } from "./ui";
import { helpHref, helpTargetFromUrl } from "@/lib/support";
import { BookIcon, ChatIcon, ChevronRightIcon, VoyageIcon, CodeReviewIcon, GlobeIcon, LaptopIcon, NavigatorIcon, GearIcon, TargetIcon, LifeBuoyIcon, MapIcon, PlanIcon, PlayIcon, PullRequestIcon, ShieldCheckIcon, SlidersIcon, TemplateIcon, TrendingUpIcon } from "./icons";
import { ADMIN_SECTIONS, NAV_SECTIONS, navGroups, phoneBar, phoneLabel, sectionFor, visiblePages, type NavIconKey, type NavSection } from "@/lib/nav";
import { forYouCount, githubLinkHref, rememberLinkAfterSignIn, takeLinkAfterSignIn, FORYOU_CHANGED, FORYOU_COUNTED, knownCount, LANDING_HREF, readLanding } from "@/lib/foryou";
import { MenuSearch } from "./menu-search";
import { PhoneBar, type PhoneBarItem } from "./phone-bar";
import { SETTINGS_ITEMS, offered } from "./settings-items";
import { BillingContext, billingListed, useBillingState, useShellBilling, type ShellBilling } from "./billing/billing-shell";
import { billingNotice, noticeLink } from "@/lib/billing-team";
import { isSelfHosted } from "@/lib/runtime-config";
import { hybridGithubSetupTarget, hybridOAuthHandoff, maybeHybridOAuthCallback } from "@/lib/hybrid";
import { Menu } from "./menu";
import { MachineStatusDot } from "./local/machine-status";
import { useMachineStatus } from "@/hooks/use-machine-status";
import { AccountMenu } from "./account-menu";
import { SectionTabs } from "./section-tabs";
import { inSettings, SettingsPageTabs, SettingsSidebarNav, useRememberSettingsReturn } from "./settings-nav";
import { ChatSidebarNav, inChat, useChatShortcut } from "./chat-nav";
import { useSettingsStatus } from "@/app/settings/use-settings-status";
import { buttonClass } from "./ui";
import { LogFindingsIcon, WarningIcon, XIcon } from "./icons";
import { NoticeStack, TermHint, type Notice } from "./notice-stack";
import { LIMIT_TERM_HINTS, LIMIT_TERMS, limitNextStep } from "@/lib/notice-words";
import { apiBase, githubAnotherUrl, githubAppUrl, siteUrl } from "@/lib/runtime-config";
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
import { pageWidthClass } from "./page";
import { SETUP_CHANGED, badgeCount, badgeText, setupApi } from "@/lib/setup";
import { analyticsAllowed, openCookieChoice } from "@/components/google-analytics";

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
  /** The name their sign-in gave, when it gave one. */
  name?: string | null;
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

// One icon per destination, each drawn on the same 24px grid with the same
// stroke (icons.tsx), so no two places in the menu look alike.
const NAV_ICONS: Record<NavIconKey, ReactNode> = {
  foryou: <TargetIcon />,
  course: <NavigatorIcon />,
  runs: <PlayIcon />,
  prs: <PullRequestIcon />,
  plans: <PlanIcon />,
  voyages: <VoyageIcon />,
  reviews: <CodeReviewIcon />,
  logs: <LogFindingsIcon />,
  chat: <ChatIcon />,
  knowledge: <BookIcon />,
  map: <MapIcon />,
  insights: <TrendingUpIcon />,
  settings: <GearIcon />,
  admin: <GlobeIcon />,
  queue: <LifeBuoyIcon />,
  plugins: <TemplateIcon />,
  machine: <LaptopIcon />,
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
function palettePages(user: User | null, pluginsOn = false, billingOn = false): PalettePage[] {
  const allowed = allowedFor(user);
  const admin = isPlatformAdmin(user);
  const pages: PalettePage[] = [];
  for (const section of [...NAV_SECTIONS, ...ADMIN_SECTIONS]) {
    if (section.superAdminOnly && !admin) continue;
    if (section.flag === "plugins" && !pluginsOn) continue;
    for (const p of visiblePages(section, allowed)) pages.push({ href: p.href, label: p.label, section: section.label, keywords: section.keywords });
  }
  for (const item of SETTINGS_ITEMS) {
    if (!can(user, item.view) || !offered(item, isSelfHosted(), user?.platform_admin === true, billingOn)) continue;
    if (!pages.some((p) => p.href === item.href)) pages.push({ href: item.href, label: item.title, section: "Settings" });
  }
  return pages;
}

export function ClientShell({ children }: { children: React.ReactNode }) {
  // ⌘J opens Chat from anywhere.
  useChatShortcut();
  const pathname = usePathname();
  const [user, setUserState] = useState<User | null>(null);
  // Before the first page is drawn, what the browser keeps is this team's. A
  // way back from GitHub can bring the browser to another team than its
  // other tabs are on: they are told, as after a switch.
  const setUser = (u: User) => {
    if (openTeamStorage(u)) sayTeamChanged(u.team_id, u.user_id);
    setUserState(u);
  };
  // The session went to another team, here or in another tab: this page goes
  // with it, whatever screen it is on, and shows nothing of the last team
  // meanwhile. It leaves once the page is gone, so an unsaved form there
  // can't hold it back: saving it would change the other team.
  const [left, setLeft] = useState<{ to: string } | null>(null);
  useEffect(() => (user ? onTeamChanged(user, (to) => setLeft({ to })) : undefined), [user]);
  useEffect(() => {
    // The first page, not this one: this page may be about something only the last team has.
    if (!left) return;
    const go = () => window.location.assign("/");
    go();
    // Back brings this page out of the browser's memory as it was left.
    window.addEventListener("pageshow", go);
    return () => window.removeEventListener("pageshow", go);
  }, [left]);
  const pluginsOn = usePluginsFlag() === "on";
  const [usage, setUsage] = useState<UsageInfo | null>(null);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [teams, setTeams] = useState<TeamInfo[]>([]);
  const [dismissedBanners, setDismissedBanners] = useState<Set<string>>(new Set());
  // Billing (hosted, once it is live): the plan, its banners and its page.
  const billing = useBillingState(user);
  const billingOn = billingListed(billing);
  // The app has started: the inline loading screen (lib/boot-recovery.ts)
  // stops offering Reload, however long sign-in takes.
  useEffect(() => {
    document.documentElement.setAttribute("data-ch-mounted", "");
  }, []);
  // A visit opens where the person chose (For you's Customize), else a phone
  // opens on For you: the first page of a visit, when it is the app's root.
  // The loading screen stays up until it is there, so Runs is never drawn
  // first and nothing tapped meanwhile is lost; later taps on Runs stay on
  // Runs.
  // A personal GitHub link pressed with no standing session came back with
  // `github_link=signin`: once the person is signed in, it carries on by
  // itself (see lib/foryou.ts), so Link never ends on an error.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("github_link") !== "signin") return;
    q.delete("github_link");
    const rest = q.toString();
    const back = `${window.location.pathname}${rest ? `?${rest}` : ""}`;
    if (rememberLinkAfterSignIn(back)) window.history.replaceState(null, "", back);
  }, []);
  useEffect(() => {
    if (!user) return;
    const back = takeLinkAfterSignIn();
    if (back) window.location.assign(githubLinkHref(apiBase(), back));
  }, [user]);
  const landingRouter = useRouter();
  const [landing, setLanding] = useState(false);
  useEffect(() => {
    try {
      if (sessionStorage.getItem("ch-landed")) return;
      sessionStorage.setItem("ch-landed", "1");
    } catch {
      return;
    }
    if (window.location.pathname !== "/" || window.location.search) return;
    const chosen = readLanding();
    const to = chosen ? LANDING_HREF[chosen] : window.matchMedia("(max-width: 767px)").matches ? "/foryou" : "/";
    if (to !== "/") {
      setLanding(true);
      landingRouter.replace(to);
    }
  }, [landingRouter]);
  useEffect(() => {
    if (landing && pathname !== "/") setLanding(false);
  }, [landing, pathname]);
  // G then F goes to For you from anywhere (not while typing).
  useEffect(() => {
    let g = 0;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || t?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (e.key === "g" || e.key === "G") {
        g = Date.now();
        return;
      }
      if ((e.key === "f" || e.key === "F") && Date.now() - g < 1500) {
        g = 0;
        landingRouter.push("/foryou");
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [landingRouter]);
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


  // Small screens: the sidebar is the Menu sheet, opened from the bottom bar
  // (components/phone-bar.tsx) and filling the screen. From md up the wrapper
  // is `display: contents`, so the desktop layout is untouched.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  // A plain link to a page of the app opens it inside the app. Without this
  // the browser loads the whole app again: every page starts empty and Back
  // rebuilds the one before. On the window, so it runs after React's own
  // handlers: a <Link> or a button that already dealt with the click is left alone.
  // Only for somebody signed in: the sign-in page reads its address (`/?okta=1`)
  // once, as it loads, so a link there has to load it again.
  const signedIn = !!user;
  useEffect(() => {
    if (!signedIn) return;
    const open = (href: string) => router.push(href);
    setGo(open);
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
      const href = a.getAttribute("href") ?? "";
      if (!href.startsWith("/") || href.startsWith("//")) return;
      const path = href.split(/[?#]/)[0];
      if (!routeFor(path)) return;
      // Another place on this same page: pages listen for the browser's own hashchange.
      if (href.includes("#") && href.split("#")[0] === window.location.pathname + window.location.search) return;
      e.preventDefault();
      open(href);
    };
    window.addEventListener("click", onClick);
    return () => {
      setGo(null);
      window.removeEventListener("click", onClick);
    };
  }, [router, signedIn]);
  // The browser's Back closes the sheet, as on any phone screen: opening it
  // adds a history entry at the same address (the app router keeps its own
  // state in it), and Back takes it off again. Every other way of closing
  // (Close, Escape, the backdrop) takes the entry off too, so Back after a
  // closed sheet goes to the page before, not to the same page twice.
  const menuEntry = useRef(false);
  const openMenu = () => {
    try {
      window.history.pushState({ ...(window.history.state ?? {}), chMenu: true }, "");
      menuEntry.current = true;
    } catch {
      /* no history: Close and Escape still close it */
    }
    setMenuOpen(true);
  };
  const closeMenu = () => {
    if (menuEntry.current) {
      menuEntry.current = false;
      window.history.back();
    }
    setMenuOpen(false);
  };
  useEffect(() => {
    const onPop = () => {
      menuEntry.current = false;
      setMenuOpen(false);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // A link to the page you are already on does not change the path, so close on any link click too.
  // A native listener: links rendered into the menu through a portal (the chat list) don't
  // bubble through this element in React's tree. A row opening a page first takes the sheet's
  // history entry off, then goes there, so the history holds the page, not the sheet.
  useEffect(() => {
    const el = drawerRef.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest("a");
      if (!a) return;
      const href = a.getAttribute("href") ?? "";
      const plain = e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !a.target && href.startsWith("/") && !href.startsWith("//");
      if (plain && menuEntry.current) {
        e.preventDefault();
        menuEntry.current = false;
        const go = () => {
          window.removeEventListener("popstate", go);
          window.setTimeout(() => router.push(href), 0);
        };
        window.addEventListener("popstate", go);
        window.history.back();
      }
      setMenuOpen(false);
    };
    el.addEventListener("click", onClick);
    return () => el.removeEventListener("click", onClick);
    // Attached when the menu opens: the element exists only once signed in.
  }, [menuOpen, router]);
  const menuWasOpen = useRef(false);
  const closeRef = useRef(closeMenu);
  closeRef.current = closeMenu;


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
      // A menu open inside the sheet (the account menu) took this Escape: it closes only that.
      if (e.defaultPrevented) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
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
    const onWide = () => { if (wide.matches) closeRef.current(); };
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

  // A daily limit's banner (admins) comes with the others: read them again
  // when a limit changes, so a resume or a raised limit clears it at once.
  useEffect(() => {
    const again = () =>
      api
        .getBanners()
        .then((r) => setBanners(r.banners ?? []))
        .catch(() => {});
    window.addEventListener(DAILY_LIMITS_CHANGED, again);
    return () => window.removeEventListener(DAILY_LIMITS_CHANGED, again);
  }, []);

  // Name the tab after the page (the top bar does it once a page shows; this
  // covers the screens before it). React hoists <title> into the head.
  const tabName = routeTabTitle(pathname);
  const tabTitle = <title>{tabName ? `${tabName} · CoderHelm` : "CoderHelm"}</title>;

  if (left) return <>{tabTitle}<OpeningTeam name={left.to} /></>;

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

  if (!authChecked || landing) {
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

  // Signed out at an address no page answers (a stale or mistyped link):
  // the stand-alone 404, with Sign in, rather than a sign-in screen that
  // would lead to the same missing page.
  if (!user && !routeFor(pathname)) {
    return <><title>Page not found · CoderHelm</title><NotFoundView signedIn={false} /></>;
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
      if (isSelfHosted()) api.getUsage().then(setUsage).catch(() => {});
      api.getBanners().then((r) => setBanners(r.banners)).catch(() => {});
      api.listTeams().then((r) => setTeams(r.teams)).catch(() => {});
    }} /></>;
  }

  if (twoFactor?.held) {
    return (
      <>
        <title>Two-factor sign-in · CoderHelm</title>
        <TwoFactorGate status={twoFactor} email={user.email || user.github_login || ""} onDone={() => window.location.reload()} />
      </>
    );
  }

  if (user.status === "deactivated") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas">
        {tabTitle}
        <div className="flex flex-col items-center gap-6 max-w-md text-center px-6">
          <div className="w-12 h-12 rounded-full bg-bad-soft border border-bad-line flex items-center justify-center text-bad" aria-hidden="true">
            <WarningIcon />
          </div>
          <h1 className="text-xl font-semibold text-fg-strong">The GitHub app was removed</h1>
          <p className="text-sm text-fg-secondary">
            CoderHelm can&apos;t reach your code until someone with admin rights on your GitHub organization reinstalls the CoderHelm app.
            Runs and reviews are paused until then.
          </p>
          <div className="flex flex-col items-center gap-3">
            <a
              href={githubAppUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass("primary")}
            >
              Reinstall the GitHub app
            </a>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(githubAppUrl()).catch(() => {});
              }}
              className={buttonClass("secondary")}
            >
              Copy the link for your GitHub admin
            </button>
            <GithubSignInAgain />
          </div>
          {teams.filter((t) => t.status !== "deactivated").length > 0 && (
            <div className="mt-2">
              <p className="mb-2 text-sm text-fg-muted">Or switch to an active organization:</p>
              <SwitchTeams teams={teams.filter((x) => x.status !== "deactivated" && !x.current)} className="mx-auto" />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <ToastProvider>
    <ConfirmProvider>
    <BillingContext value={billing}>
    <CommandPaletteProvider pages={palettePages(user, pluginsOn, billingOn)} user={user}>
    <TopBarProvider>
      <div className="flex min-h-screen bg-canvas">
        <ShellNav
          usage={usage}
          user={user}
          teams={teams}
          pluginsOn={pluginsOn}
          menuOpen={menuOpen}
          onOpenMenu={openMenu}
          onCloseMenu={closeMenu}
          drawerRef={drawerRef}
          menuButtonRef={menuButtonRef}
        />
        <div className="flex-1 min-w-0 flex flex-col">
          {user.support_view && <SupportViewBanner />}
          <TopBar teamName={teams.find((t) => t.current)?.org} />
          <ShellBanners
            banners={banners.filter((b) => !dismissedBanners.has(b.id))}
            limit={usage && !dismissedBanners.has("token-limit-banner") ? reachedLimit(usage) : undefined}
            warn={(() => {
              // Admins and owners hear at 80% and again at 95%, once each per month and limit.
              const w = usage && can(user, "budget") && !reachedLimit(usage) ? warnedLimit(usage) : undefined;
              return w && !dismissedBanners.has(warnBannerId(usage?.month, w)) ? w : undefined;
            })()}
            month={usage?.month}
            canRaise={can(user, "budget")}
            onLimitPage={pathname.replace(/\/+$/, "") === "/settings/budget"}
            onDismiss={dismissBanner}
            billing={billing}
            dismissed={dismissedBanners}
            teamName={teams.find((t) => t.current)?.org ?? ""}
            manager={can(user, "billing.manage")}
            canSetModel={can(user, "model_provider")}
            onBillingPage={pathname.replace(/\/+$/, "").startsWith("/settings/billing")}
          />
          {/* The page leaves room at the bottom for the phone's bar (--bottom-bar, globals.css). */}
          <main className="flex-1 p-4 pb-[calc(var(--bottom-bar)+1.5rem)] md:p-8">
            <SetupBanner />
            {inSettings(pathname) ? (
              <div data-settings-layout="" className={pageWidthClass}>
                <div className="min-w-0 pb-24 md:pb-24" data-testid="settings-content">
                  <SettingsPageTabs visible={(item) => can(user, item.view) && offered(item, isSelfHosted(), user?.platform_admin === true, billingOn)} />
                  {children}
                </div>
              </div>
            ) : (
              <>
                <SectionTabs allowed={allowedFor(user)} pluginsOn={pluginsOn} />
                {children}
              </>
            )}
          </main>
        </div>
      </div>
      <UpdateReady />
    </TopBarProvider>
    </CommandPaletteProvider>
    </BillingContext>
    </ConfirmProvider>
    </ToastProvider>
  );
}

/**
 * The app's navigation: the sidebar (from `md:` up), which on a phone is the
 * Menu sheet, and the phone's bottom bar. It owns the menu counts, so a count
 * arriving redraws the navigation only, never the page.
 */
function ShellNav({
  usage,
  user,
  teams,
  pluginsOn,
  menuOpen,
  onOpenMenu,
  onCloseMenu,
  drawerRef,
  menuButtonRef,
}: {
  usage: UsageInfo | null;
  user: User;
  teams: TeamInfo[];
  pluginsOn: boolean;
  menuOpen: boolean;
  onOpenMenu: () => void;
  onCloseMenu: () => void;
  drawerRef: React.RefObject<HTMLDivElement | null>;
  menuButtonRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const pathname = usePathname();
  const counts = useNavCounts();
  const bar = phoneItems(user, pluginsOn, pathname, counts);
  return (
    <>
      {menuOpen && (
        <div aria-hidden="true" className="fixed inset-0 z-40 bg-scrim md:hidden" onClick={onCloseMenu} />
      )}
      <div
        id="app-menu"
        ref={drawerRef}
        role={menuOpen ? "dialog" : undefined}
        aria-modal={menuOpen ? true : undefined}
        aria-label={menuOpen ? "Menu" : undefined}
        className={`${menuOpen ? "fixed inset-0 z-50 flex animate-sheet-up bg-canvas" : "hidden"} md:contents`}
      >
        <Sidebar usage={usage} user={user} teams={teams} pluginsOn={pluginsOn} counts={counts} sheetOpen={menuOpen} />
        <button
          type="button"
          onClick={onCloseMenu}
          data-testid="menu-close"
          className={`md:hidden absolute right-2 top-[max(0.5rem,env(safe-area-inset-top))] inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg px-3 text-base text-fg-secondary hover:bg-control hover:text-fg ${focusRing}`}
        >
          <XIcon />
          Close
        </button>
      </div>
      <PhoneBar
        items={bar}
        menuOpen={menuOpen}
        menuCurrent={!bar.some((i) => i.current)}
        onMenu={onOpenMenu}
        menuButtonRef={menuButtonRef}
      />
    </>
  );
}

/**
 * The phone's bottom bar: its four destinations (lib/nav.ts). Only For you
 * carries a count: one number for "what needs me", so it keeps its meaning.
 * Other counts (Security, Setup) are on their rows in the Menu sheet.
 */
function phoneItems(user: User | null, pluginsOn: boolean, pathname: string, counts: NavCounts): PhoneBarItem[] {
  const current = sectionFor(pathname)?.key;
  return phoneBar(visibleSections(user, pluginsOn)).map(({ section, href }) => ({
    key: section.key,
    href,
    label: phoneLabel(section),
    icon: NAV_ICONS[section.icon] ?? NAV_ICONS.reviews,
    current: current === section.key,
    count: section.countKey === "foryou" ? sectionCount(section, counts) : undefined,
  }));
}

function sectionCount(section: NavSection, counts: NavCounts): PhoneBarItem["count"] {
  if (section.countKey === "foryou") return { n: counts.foryou, text: exactCount(counts.foryou), label: counts.foryou === 1 ? "thing needs you" : "things need you", tone: "danger" };
  if (section.countKey === "securityUrgent") return { n: counts.securityUrgent, label: "urgent security findings", tone: "danger" };
  if (section.countKey === "setupTodo") return { n: counts.setupTodo, text: badgeText(counts.setupTodo), label: counts.setupTodo === 1 ? "thing to set up" : "things to set up", tone: "info" };
  return undefined;
}

function TeamSwitcher({
  teams,
  currentTeam,
  switching,
  mayAdd,
  onSwitch,
}: {
  teams: TeamInfo[];
  currentTeam: TeamInfo | null;
  switching: boolean;
  /** They can open the page a new team is made on. */
  mayAdd: boolean;
  onSwitch: (team: TeamInfo) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const activeTeams = teams.filter((t) => t.status !== "deactivated");
  // Hosted: another GitHub account gets a team of its own from here.
  const canAdd = !isSelfHosted() && mayAdd;
  const canSwitch = activeTeams.length > 1 || canAdd;

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  if (!currentTeam) return null;

  return (
    <div ref={ref} className="relative mb-2 pb-3 border-b border-line">
      <p className="px-2 mb-1.5 text-xs font-medium text-fg-muted">Team</p>
      <button
        type="button"
        onClick={() => canSwitch && setOpen(!open)}
        disabled={switching}
        aria-expanded={canSwitch ? open : undefined}
        aria-label={canSwitch ? `Team: ${currentTeam.org}. Switch team` : `Team: ${currentTeam.org}`}
        className={`w-full flex items-center gap-2.5 px-2.5 py-2 max-md:min-h-14 rounded-lg text-left transition-colors disabled:opacity-50 border ${focusRing} ${
          canSwitch
            ? "hover:bg-hover border-line cursor-pointer"
            : "border-transparent cursor-default"
        } ${open ? "bg-hover border-line-strong" : ""}`}
      >
        {/* The initial is drawn from an attribute, so the button's visible words are the team's name alone. */}
        <span
          aria-hidden="true"
          data-initial={currentTeam.org.charAt(0).toUpperCase()}
          className="w-7 h-7 rounded-md bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center text-xs font-semibold text-fg-strong shrink-0 shadow-sm before:content-[attr(data-initial)]"
        />
        <div className="flex-1 min-w-0">
          <span className="text-sm max-md:text-base font-medium text-fg truncate block">{currentTeam.org}</span>
        </div>
        {canSwitch && (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-fg-subtle shrink-0" aria-hidden="true">
            <polyline points="7 15 12 20 17 15" />
            <polyline points="7 9 12 4 17 9" />
          </svg>
        )}
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-full mt-1 bg-raised border border-line-strong rounded-lg shadow-popover z-50 py-1 max-h-56 max-md:max-h-[60dvh] overflow-y-auto">
          <p className="px-3 py-1.5 text-xs font-medium text-fg-muted">Switch team</p>
          {activeTeams.map((t) => (
            <button
              type="button"
              key={t.team_id}
              aria-current={t.team_id === currentTeam.team_id ? "true" : undefined}
              onClick={() => { setOpen(false); if (t.team_id !== currentTeam.team_id) onSwitch(t); }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 max-md:min-h-12 max-md:text-base text-left text-sm transition-colors ${focusRing} ${
                t.team_id === currentTeam.team_id
                  ? "text-fg bg-control"
                  : "text-fg-muted hover:text-fg hover:bg-hover"
              }`}
            >
              <span className="w-6 h-6 rounded-md bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center text-xs font-semibold text-fg-strong shrink-0">
                {t.org.charAt(0).toUpperCase()}
              </span>
              <span className="truncate">{t.org}</span>
              {t.team_id === currentTeam.team_id && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="ml-auto text-accent shrink-0" aria-hidden="true">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              )}
            </button>
          ))}
          {canAdd && (
            <a href={githubAnotherUrl()} className={`mt-1 flex w-full items-center gap-2.5 border-t border-line px-3 pt-3 pb-2 max-md:min-h-12 max-md:text-base text-sm text-fg-secondary transition-colors hover:text-fg ${focusRing}`}>
              <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-line bg-control text-fg-muted">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              </span>
              New team
            </a>
          )}
        </div>
      )}
    </div>
  );
}

/** How long a page has to itself before the For you count is read. */
const FORYOU_COUNT_DELAY_MS = 1500;

/** The counts beside menu items: the Menu sheet and the phone's bottom bar show the same numbers. */
/** For you says its own number, so the menu does too; only past 99 is it "99+". */
const exactCount = (n: number) => (n > 99 ? "99+" : String(n));

interface NavCounts {
  support: { waiting: number; queue_open: number | null };
  securityUrgent: number;
  setupTodo: number;
  /** What waits on this person (lib/foryou.ts). */
  foryou: number;
}

function useNavCounts(): NavCounts {
  const pathname = usePathname();
  // Support counts: tickets waiting on this team, and for platform admins
  // tickets waiting on support. Refetched on navigation, so answering or
  // opening a ticket updates them. An older backend answers 404: no badges.
  const [support, setSupport] = useState<{ waiting: number; queue_open: number | null }>({ waiting: 0, queue_open: null });
  useEffect(() => {
    let live = true;
    api.supportBadge().then(
      (b) => live && setSupport(b),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [pathname]);

  // Open P0 and P1 security findings, beside Security. Refetched on
  // navigation; with the feature off, or an older backend (404), no badge.
  const [securityUrgent, setSecurityUrgent] = useState(0);
  useEffect(() => {
    let live = true;
    securityApi.overview().then(
      (o) => live && setSecurityUrgent(o.enabled ? o.counts.p0 + (o.counts.p1 ?? 0) : 0),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [pathname]);

  // Beside Setup: new recommendations plus repos not set up yet. Refetched on
  // navigation and when Setup changes (a dismissal, a run); an older backend
  // (404) shows no badge.
  const [setupTodo, setSetupTodo] = useState(0);
  useEffect(() => {
    let live = true;
    const load = () =>
      setupApi.home().then(
        (h) => live && setSetupTodo(badgeCount(h)),
        () => {},
      );
    load();
    window.addEventListener(SETUP_CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(SETUP_CHANGED, load);
    };
  }, [pathname]);

  // Beside For you: what waits on this person, read with the shell on every
  // screen size, at most every 30 seconds however often the page changes
  // (lib/foryou.ts), and again right after an answer, an approval, a give or
  // a snooze. A count the For you page itself just read is shown at once.
  const [foryou, setForYou] = useState(0);
  useEffect(() => {
    let live = true;
    const seen = () => {
      const n = knownCount();
      if (n !== null && live) setForYou(n);
    };
    seen();
    const load = () =>
      forYouCount({ light: !window.matchMedia("(max-width: 767px)").matches }).then(
        (n) => live && setForYou(n),
        () => {},
      );
    // After the page's own reads: the count waits a moment, so it never
    // holds up what the page is loading (and a page left at once reads none).
    const t = window.setTimeout(load, FORYOU_COUNT_DELAY_MS);
    window.addEventListener(FORYOU_COUNTED, seen);
    window.addEventListener(FORYOU_CHANGED, load);
    return () => {
      live = false;
      window.clearTimeout(t);
      window.removeEventListener(FORYOU_COUNTED, seen);
      window.removeEventListener(FORYOU_CHANGED, load);
    };
  }, [pathname]);

  return { support, securityUrgent, setupTodo, foryou };
}

function Sidebar({
  usage,
  user,
  teams,
  pluginsOn,
  counts: { support, securityUrgent, setupTodo, foryou },
  sheetOpen = false,
}: {
  usage: UsageInfo | null;
  user: User | null;
  teams: TeamInfo[];
  /** The team's plugins flag. */
  pluginsOn: boolean;
  counts: NavCounts;
  /** Drawn as the phone's Menu sheet (its search field shows). */
  sheetOpen?: boolean;
}) {
  const billingOn = billingListed(useShellBilling());
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!sheetOpen) setQuery("");
  }, [sheetOpen]);
  const pathname = usePathname();
  const [switching, setSwitching] = useState(false);
  // "Report an issue" carries the page the person is on, and the run,
  // review or plan it shows. Read after render: the search string isn't
  // known while the static page is built.
  const [issueHref, setIssueHref] = useState("/support?new=1&type=issue");
  useEffect(() => {
    const search = typeof window === "undefined" ? "" : window.location.search;
    setIssueHref(`${helpHref(pathname, helpTargetFromUrl(pathname, search))}&type=issue`);
  }, [pathname]);

  // The destination the page belongs to (an item's page counts for its list).
  const currentSection = sectionFor(pathname)?.key;
  // In Settings the sidebar is the settings menu (one column of navigation).
  const settingsMode = inSettings(pathname);
  // In Chat the sidebar is the chat menu: the way back, then your chats.
  const chatMode = inChat(pathname);
  const settingsStatus = useSettingsStatus(settingsMode ? user : null);
  // Beside Your machine: whether it runs this person's tickets now.
  const machine = useMachineStatus(pathname);
  // The page Settings' "Back to …" returns to.
  useRememberSettingsReturn();

  const currentTeam = teams.find((t) => t.current);

  // The team's destinations in their groups, a group folded or open as this
  // person left it; and the counts beside Security, For you and Setup.
  const [closedGroups, toggleGroup] = useClosedNavGroups(user?.user_id);
  const mainSections = visibleSections(user, pluginsOn).filter((x) => !x.section.superAdminOnly);
  const pinnedItems = navGroups(mainSections).filter((g) => g.group.pinned).flatMap((g) => g.items);
  // The menu shows its destinations (not Settings' or Chat's own list, nor search results).
  const showMainNav = !(sheetOpen && !settingsMode && query.trim()) && !((chatMode || settingsMode) && user);
  // With a machine, its row reads "Your Mac" and its state beside it ("Your Mac · not ready"), with no word cut off.
  const navLabel = (section: NavSection): string => (section.key === "machine" && machine ? machine.short.split(":")[0] : section.label);
  const navBadge = (section: NavSection): ReactNode =>
    section.key === "machine" && machine ? (
      <MachineStatusDot status={machine} words="state" testId="nav-machine-status" />
    ) : section.countKey === "securityUrgent" ? (
      <CountBadge n={securityUrgent} label="urgent security findings" tone="danger" />
    ) : section.countKey === "foryou" ? (
      <CountBadge n={foryou} text={exactCount(foryou)} label={foryou === 1 ? "thing needs you" : "things need you"} tone="danger" />
    ) : section.countKey === "setupTodo" ? (
      <CountBadge n={setupTodo} text={badgeText(setupTodo)} label={setupTodo === 1 ? "thing to set up" : "things to set up"} tone="info" />
    ) : null;

  // The current page's menu item is always in view, even when it sits below
  // the fold of the menu (Token limit, Members on a short window).
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const area = nav?.querySelector<HTMLElement>("[data-scroll-fade]");
    const item = nav?.querySelector<HTMLElement>('[data-scroll-fade] a[aria-current="page"]');
    if (!area || !item) return;
    const a = area.getBoundingClientRect();
    const i = item.getBoundingClientRect();
    // In Settings the menu's header stays pinned at the top of the area.
    const top = a.top + (nav?.querySelector<HTMLElement>("[data-settings-sticky]")?.offsetHeight ?? 0);
    // In Settings a "4 more below" line is pinned at the bottom of the area.
    const bottom = a.bottom - (nav?.querySelector<HTMLElement>('[data-testid="settings-more-below"]')?.offsetHeight ?? 0);
    if (i.bottom > bottom - 24) area.scrollTop += i.bottom - bottom + 48;
    else if (i.top < top) area.scrollTop -= top - i.top + 8;
  }, [pathname, user]);

  const { toast } = useToast();
  const [opening, setOpening] = useState<string | null>(null);
  const handleSwitch = async (team: TeamInfo) => {
    setSwitching(true);
    setOpening(team.org);
    try {
      await api.switchTeam(team.team_id);
      openTeam(team.org);
    } catch (e) {
      setSwitching(false);
      setOpening(null);
      toast(e instanceof ApiError && e.code === "sso_required" ? e.message : `Couldn't switch to ${team.org}. You're still in ${currentTeam?.org ?? "your team"}.`, "error");
    }
  };

  return (
    // One scroll area for the brand, team, search and every menu group, with a
    // fade at whichever edge has more; help and the person stay pinned below.
    // h-dvh, not h-screen: on a phone 100vh is taller than the visible window,
    // so the pinned footer (help, the person) sat under the
    // browser's toolbar.
    // On a phone it is the Menu sheet: the whole screen, rows at least 48px
    // tall in 18px type, clear of the notch and the home indicator.
    <nav ref={navRef} aria-label="Main" className="w-full md:w-56 md:border-r border-line bg-canvas flex flex-col h-dvh sticky top-0 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:p-0">
      <ScrollFade axis="y" className="flex-1" endFade={!(settingsMode && user)} innerClassName={`px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 md:pt-3 ${settingsMode && user ? "scroll-pb-12 scroll-pt-40" : ""}`} testId="sidebar-scroll">
      {/* In Settings (from md: up) the menu has the whole column: its way back
          comes first, and the team's name is the first crumb of the top bar. */}
      <div className={settingsMode && user ? "md:hidden" : "contents"}>
      <Link
        href="/"
        className={`mr-24 flex min-h-11 items-center gap-2.5 px-2 py-2 mb-1 rounded-md md:mr-0 md:min-h-0 md:[@media(max-height:820px)]:mb-0 md:[@media(max-height:820px)]:py-1 ${focusRing}`}
      >
        <Logo />
        <span className="text-sm font-semibold text-fg">CoderHelm</span>
      </Link>

      <TeamSwitcher teams={teams} currentTeam={currentTeam ?? null} switching={switching} mayAdd={can(user, "view_integrations")} onSwitch={handleSwitch} />
      {opening && createPortal(<OpeningTeam name={opening} />, document.body)}
      </div>

      {/* Settings' own menu has its own search ("Find a setting"): one search field at a time. */}
      {sheetOpen && !settingsMode && <MenuSearch value={query} onChange={setQuery} pages={palettePages(user, pluginsOn, billingOn)} />}

      {sheetOpen && !settingsMode && query.trim() ? null : chatMode && user ? (
        <ChatSidebarNav />
      ) : settingsMode && user ? (
        <SettingsSidebarNav
          visible={(item) => can(user, item.view) && offered(item, isSelfHosted(), user.platform_admin === true, billingOn)}
          status={settingsStatus}
        />
      ) : (
      <>
      {/* The destinations in their groups (lib/nav.ts NAV_GROUPS). The pinned
          group sits by Help in the footer; on a phone, at the end of this list. */}
      <div data-testid="main-nav">
        {navGroups(mainSections).map(({ group, items }) => (
          <NavGroupList
            key={group.key}
            id={group.key}
            label={group.label}
            open={!closedGroups.includes(group.key)}
            onToggle={() => toggleGroup(group.key)}
            className={group.pinned ? "md:hidden" : undefined}
          >
            {items.map(({ section, href }) => (
              <NavItemLink key={section.key} href={href} label={navLabel(section)} icon={NAV_ICONS[section.icon]} current={currentSection === section.key} badge={navBadge(section)} />
            ))}
          </NavGroupList>
        ))}
      </div>

      {/* Platform pages (all teams, the support queue) are the hosted service's; a self-hosted install has neither. */}
      {!isSelfHosted() && visibleSections(user).some((x) => x.section.superAdminOnly) && (
        <NavGroupList id="platform" label="Platform" open={!closedGroups.includes("platform")} onToggle={() => toggleGroup("platform")}>
          {visibleSections(user).filter((x) => x.section.superAdminOnly).map(({ section, href }) => (
            <NavItemLink
              key={section.key}
              href={href}
              label={section.label}
              icon={NAV_ICONS[section.icon]}
              current={currentSection === section.key}
              badge={
                section.countKey === "supportQueue" ? (
                  <CountBadge n={support.queue_open ?? 0} label="need a reply" />
                ) : null
              }
            />
          ))}
        </NavGroupList>
      )}

      </>
      )}

      <UsageMeters usage={usage} testId="sheet-token-meter" className="mt-3 md:hidden" />
      </ScrollFade>

      <div className="shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-3" data-testid="sidebar-footer">
      {/* Help: one menu, always in view, so help is one click from any page.
          Setup and Settings are pinned above it (from md: up). */}
      <div className="border-t border-line pt-2">
        {showMainNav && pinnedItems.length > 0 && (
          <ul className="mb-0.5 space-y-0.5 max-md:hidden" data-testid="main-nav-pinned">
            {pinnedItems.map(({ section, href }) => (
              <NavItemLink key={section.key} href={href} label={navLabel(section)} icon={NAV_ICONS[section.icon]} current={currentSection === section.key} badge={navBadge(section)} />
            ))}
          </ul>
        )}
        <HelpMenu issueHref={issueHref} waiting={support.waiting} current={pathname.startsWith("/support")} />
      </div>

      {/* One small bar per monthly limit that is set. On a phone they scroll
          with the menu instead (above), so the rows keep the screen. */}
      <UsageMeters usage={usage} testId="sidebar-token-meter" className="mt-2 max-md:hidden" />

      {/* The person: one row that opens the account menu (email, their
          settings, the version, Sign out), on a computer and in the phone's sheet. */}
      {user && (
        <div className="mt-2 pt-2 border-t border-line">
          <AccountMenu person={user} onSignOut={signOut} />
        </div>
      )}
      </div>
    </nav>
  );
}

const USAGE_OPEN_KEY = "coderhelm:sidebar-usage-open";


function CountBadge({ n, text, label, tone = "waiting" }: { n: number; text?: string; label: string; tone?: "waiting" | "danger" | "info" }) {
  if (!n) return null;
  const look = tone === "danger" ? "bg-bad-soft text-bad" : tone === "info" ? "bg-info-soft text-info" : "bg-warn-soft text-warn";
  return (
    <span className={`min-w-5 rounded-full px-1.5 text-center text-xs font-semibold tabular-nums leading-5 ${look}`} data-testid="count-badge">
      {text ?? n}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

/** The sidebar groups a person folded, remembered in this browser per person. */
const NAV_CLOSED_KEY = "coderhelm:sidebar-groups-closed";

function useClosedNavGroups(userId: string | undefined): [string[], (group: string) => void] {
  const key = userId ? `${NAV_CLOSED_KEY}:${userId}` : NAV_CLOSED_KEY;
  // Every group starts open.
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
      setClosed(Array.isArray(saved) ? saved.filter((g): g is string => typeof g === "string") : []);
    } catch {
      // Storage can be blocked or hold something else; every group stays open.
      setClosed([]);
    }
  }, [key]);
  const toggle = (group: string) =>
    setClosed((prev) => {
      const next = prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group];
      try {
        window.localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Not remembered; it still folds for now.
      }
      return next;
    });
  return [closed, toggle];
}

/**
 * One group of the menu: its small label (a button that folds the group) and
 * its rows. A folded group still shows the current page's row, so the menu
 * always says where you are. The first group has no label and never folds.
 */
function NavGroupList({ id, label, open, onToggle, className, children }: { id: string; label?: string; open: boolean; onToggle: () => void; className?: string; children: ReactNode }) {
  const listId = `nav-group-${id}`;
  const rows = (Array.isArray(children) ? children : [children]).filter(Boolean) as React.ReactElement<{ current?: boolean }>[];
  const shown = !label || open ? rows : rows.filter((r) => r.props.current);
  return (
    <div className={`mt-4 first:mt-0 [@media(max-height:940px)]:mt-3 [@media(max-height:820px)]:mt-1 max-md:mt-5 ${className ?? ""}`} data-testid={`nav-group-${id}`}>
      {label && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={onToggle}
          className={`group/label mb-0.5 flex min-h-6 w-full items-center gap-1 rounded-md px-2 text-left text-xs font-medium text-fg-muted hover:text-fg max-md:min-h-11 max-md:px-3 max-md:text-sm ${focusRing}`}
        >
          {label}
          <span
            aria-hidden="true"
            className={`flex size-3 items-center justify-center transition-[transform,opacity] motion-reduce:transition-none [&>svg]:size-3 ${open ? "rotate-90 opacity-0 group-hover/label:opacity-100 group-focus-visible/label:opacity-100" : "opacity-100"}`}
          >
            <ChevronRightIcon />
          </span>
        </button>
      )}
      <ul id={listId} className="space-y-0.5">
        {shown}
      </ul>
    </div>
  );
}

/** The token meters: a collapsible card (its state remembered) in the sidebar's footer, or scrolling with the phone's Menu sheet. */
/** A window short enough that the sidebar menu needs the usage card folded (the menu rows tighten at the same height). */
const SHORT_SIDEBAR = "(min-width: 768px) and (max-height: 940px)";

function UsageMeters({ usage, testId, className }: { usage: UsageInfo | null; testId: string; className: string }) {
  // Open unless the person folded it. On a short window beside the menu
  // (a 1280x800 or 1440x900 screen) it starts folded to its one line, so the
  // whole menu fits; opening it there is remembered like anywhere else.
  const [open, setOpen] = useState(true);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(USAGE_OPEN_KEY);
    } catch {
      // Storage can be blocked; the window's height decides.
    }
    if (saved === "0" || saved === "1") {
      setOpen(saved === "1");
      return;
    }
    const short = window.matchMedia(SHORT_SIDEBAR);
    const fit = () => setOpen(!short.matches);
    fit();
    short.addEventListener("change", fit);
    return () => short.removeEventListener("change", fit);
  }, []);
  if (!usage || usageLimits(usage).length === 0) return null;
  const limits = usageLimits(usage);
  const toggle = () => {
    setOpen((v) => {
      try {
        window.localStorage.setItem(USAGE_OPEN_KEY, v ? "0" : "1");
      } catch {
        // Not remembered, still toggles.
      }
      return !v;
    });
  };
  const worst = limits.reduce((a, l) => (limitPct(l) > limitPct(a) ? l : a), limits[0]);
  return (
    <div className={`border-t border-line pt-1 ${className}`} data-testid={testId} title={usageBreakdown(usage)}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        data-testid="usage-toggle"
        className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-raised cursor-pointer ${focusRing}`}
      >
        <span className="whitespace-nowrap font-medium text-fg-secondary">Usage this month</span>
        <span className="flex items-center gap-1 text-fg-muted">
          {!open && <span className="tabular-nums whitespace-nowrap">{limitPct(worst)}% used</span>}
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" className={`transition-transform ${open ? "" : "-rotate-90"}`}>
            <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>
      {open && (
        <Link
          href="/settings/budget"
          prefetch={false}
          className={`block rounded-md px-2 pb-1.5 pt-1 hover:bg-raised ${focusRing}`}
          aria-label="Token usage this month: open Token limits"
        >
          <TokenMeters limits={limits} compact />
          {usage.month && <span className="mt-2 block whitespace-nowrap text-xs text-fg-muted">{resetLabel(usage.month)}</span>}
        </Link>
      )}
    </div>
  );
}

/**
 * Why Google or GitHub sign-in did not finish, in one sentence, with what to
 * do next: Try again, or, inside another app's browser, open the page in a
 * real browser.
 */
/** After the app is reinstalled: GitHub sign-in again, where this deployment has it. */
function GithubSignInAgain() {
  const methods = useSignInMethods();
  if (!methods.github) return null;
  return (
    <a
      href={`${apiBase()}/auth/github`}
      className={`text-sm text-fg-secondary hover:text-fg underline transition-colors rounded ${focusRing}`}
    >
      Then sign in with GitHub again
    </a>
  );
}

function SignInProblemNotice({ problem }: { problem: SignInProblem }) {
  const [chromeHref, setChromeHref] = useState<string | null>(null);
  useEffect(() => {
    setChromeHref(openInChromeHref(window.location.origin + "/", navigator.userAgent));
  }, []);
  return (
    <div role="alert" data-testid="sign-in-problem" className="w-full rounded-lg bg-bad-soft border border-bad-line px-4 py-3 text-sm text-bad">
      <p className="wrap-anywhere">{problem.sentence}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        {problem.canRetry && problem.provider && (
          // Okta starts from the work email (a form), the others from a link.
          <a href={problem.provider === "okta" ? "/?okta=1" : `${apiBase()}/auth/${problem.provider}`} className={`font-medium text-fg underline underline-offset-4 rounded ${focusRing}`}>
            Try again
          </a>
        )}
        {problem.code === "in_app_browser" && (
          <>
            <CopyButton text={() => window.location.origin + "/"} label="Copy the link" copiedLabel="Link copied" variant="link" />
            {chromeHref && (
              <a href={chromeHref} className={`font-medium text-fg underline underline-offset-4 rounded ${focusRing}`}>
                Open in Chrome
              </a>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** The person's other teams, where the page has no menu to switch from. */
function SwitchTeams({ teams, className = "" }: { teams: TeamInfo[]; className?: string }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (team: TeamInfo) => {
    setBusy(true);
    setProblem(null);
    try {
      await api.switchTeam(team.team_id);
      window.location.assign("/");
    } catch (e) {
      setBusy(false);
      setProblem(e instanceof ApiError && e.code === "sso_required" ? e.message : `Couldn't switch to ${team.org}. Try again.`);
    }
  };
  return (
    <>
      {teams.map((team) => (
        <button key={team.team_id} type="button" disabled={busy} onClick={() => void go(team)} className={`mt-1 block min-h-6 rounded text-sm text-fg-secondary underline hover:text-fg-strong ${focusRing} ${className}`}>
          <span className="[overflow-wrap:anywhere]">Switch to {team.org}</span>
        </button>
      ))}
      {problem && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {problem}
        </p>
      )}
    </>
  );
}

/**
 * The organization (hosted: the team this session acts in) requires
 * two-factor sign-in and this session has none: set it up (or, when it is
 * set up already, sign in again with the code). The server refuses
 * everything else until then.
 */
function TeamMovedNotice({ url, teams }: { url: string | null; teams: TeamInfo[] }) {
  const others = teams.filter((t) => t.status !== "deactivated" && !t.current);
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
      <main className="w-full max-w-md space-y-6" data-testid="team-moved">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="text-sm font-semibold text-fg">CoderHelm</span>
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-semibold text-fg-strong">This team moved to its own CoderHelm</h1>
          <p className="text-sm text-fg-secondary">
            Its work, settings and history are there now. Sign in there with the same email.
          </p>
          {url && <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">{url}</p>}
        </div>
        {url && (
          <a href={url} rel="noopener noreferrer" className={buttonClass("primary")} data-testid="team-moved-link">
            Sign in there
          </a>
        )}
        {others.length > 0 && (
          <div className="space-y-1">
            <p className="text-sm text-fg-muted">Or switch to another team:</p>
            <SwitchTeams teams={others} />
          </div>
        )}
        <button
          type="button"
          onClick={signOut}
          className={`block text-sm text-fg-muted underline underline-offset-4 hover:text-fg rounded ${focusRing}`}
        >
          Sign out
        </button>
      </main>
    </div>
  );
}

function TwoFactorGate({ status, email, onDone }: { status: MyTwoFactor; email: string; onDone: () => void }) {
  const fits = status.fits ?? "cognito";
  const hasIt = !!status.set_up;
  const who = status.self_hosted ? "Your organization" : "This team";
  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
      <main className="w-full max-w-md space-y-6" data-testid="two-factor-gate">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="text-sm font-semibold text-fg">CoderHelm</span>
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-semibold text-fg-strong">
            {hasIt ? "Sign in again with your code" : "Set up two-factor sign-in"}
          </h1>
          <p className="text-sm text-fg-secondary">
            {who} requires two-factor sign-in. {hasIt
              ? status.set_up === "cognito" && fits === "app"
                ? "Your code is on your password account. Sign out, then sign in with your email and password and enter the code from your authenticator app."
                : "You have it set up, but this session started without your code. Sign out, then sign in again and enter the code from your authenticator app."
              : "Before you go on, set up an authenticator app: every sign-in will then ask for the 6-digit code it shows."}
          </p>
          {email && <p className="text-sm text-fg-muted [overflow-wrap:anywhere]">Signed in as {email}</p>}
        </div>
        {!hasIt && (
          <div className="rounded-lg border border-line bg-surface p-4">
            <TwoFactorSetup kind={fits} onDone={onDone} />
          </div>
        )}
        <button
          type="button"
          onClick={signOut}
          className={hasIt ? buttonClass("primary") : `text-sm text-fg-muted underline underline-offset-4 hover:text-fg rounded ${focusRing}`}
        >
          {hasIt ? "Sign out and sign in again" : "Sign out"}
        </button>
        <p className="text-sm text-fg-muted">Lost your phone? Ask an admin to reset your two-factor sign-in.</p>
      </main>
    </div>
  );
}

// ── Auth Screen (login / signup / verify / forgot password) ────────

type AuthView = "login" | "signup" | "verify" | "forgot" | "reset" | "mfa" | "second_step" | "okta";

/** What a self-hosted install says to someone it won't let in. */
const NOT_INVITED =
  "This CoderHelm is private to one organization. Ask one of its admins to invite you; the invite email has the link to set up your account.";

/** Hosted's answer when one address starts too many teams in an hour. */
const SIGNUP_LIMIT = "Too many sign-ups from here just now. Try again in an hour.";

/** Google or GitHub for someone whose second factor is the code on their password account (only Cognito checks it). */
const USE_PASSWORD = "two_factor_use_password";
const USE_PASSWORD_MESSAGE =
  "Your two-factor code is on your password account. Sign in with your email and password, then enter the code from your authenticator app.";

/** Amazon Cognito's own sender, when the install's user pool sends its emails itself. */
const COGNITO_DEFAULT_SENDER = "no-reply@verificationemail.com";

/**
 * What the sign-in page says after Forgot password, the same for every email: it never says
 * whether the email has an account here, is on the team, is invited, or is unknown.
 */
function forgotSentMessage(email: string, selfHosted: boolean): string {
  return selfHosted
    ? `If ${email} can sign in here, we've sent a reset code or a set-up link.`
    : `If ${email} can sign in here, we've sent a reset code.`;
}

/**
 * Who sends both emails Forgot password can send, so a person whose mail filter holds one back
 * can ask IT to allow it. The same lines whatever the email; shown when the install said who sends.
 */
function SenderNote({ senders }: { senders?: SignInSenders }) {
  if (!senders) return null;
  const lines: string[] = [];
  if (senders.reset_codes) {
    const who = senders.reset_codes === COGNITO_DEFAULT_SENDER ? " (Amazon Cognito, which signs people in here)" : "";
    lines.push(`Reset codes come from ${senders.reset_codes}${who}.`);
  }
  if (senders.setup) lines.push(`Set-up links come from ${senders.setup}.`);
  if (lines.length === 0) return null;
  return (
    <div data-testid="sender-note" className="w-full space-y-1 text-xs text-fg-muted">
      {lines.map((l) => <p key={l}>{l}</p>)}
      <p>
        Not in your inbox after a few minutes? Check spam or quarantine, or ask IT to allow {lines.length > 1 ? "those addresses" : "that address"}.
      </p>
    </div>
  );
}

function AuthScreen({ onAuth }: { onAuth: (user: User) => void }) {
  const [view, setView] = useState<AuthView>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreedTos, setAgreedTos] = useState(false);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [mfaSession, setMfaSession] = useState("");
  // A sign-in carried over from another CoderHelm whose account there has an authenticator app:
  // the code goes with the password (kept in memory only) instead of with a session.
  const [carryOver, setCarryOver] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  // Forgot password was asked for (its answer is the same for every email).
  const [forgotSent, setForgotSent] = useState(false);
  const [problem, setProblem] = useState<SignInProblem | null>(null);
  // How a self-hosted install's account form was opened: an admin's invite email or the
  // installer's first-admin link. Without either it has no open sign-up.
  const [joinVia, setJoinVia] = useState<"invite" | "first_admin" | null>(null);
  // The team (self-hosted: the organization) requires single sign-on: only its provider
  // shows. There is no other way in, for anyone.
  const [ssoRequired, setSsoRequired] = useState<{ teamId: string; provider: SsoProvider } | null>(null);

  // The hosted site's terms; a self-hosted install has none unless it names a site.
  const site = siteUrl();
  // A self-hosted install: one organization, joined only by invite.
  const selfHosted = isSelfHosted();
  // Only the ways in that work here (the API says which).
  const methods = useSignInMethods();
  const providers = methods.google || methods.github || methods.microsoft || methods.okta;
  const ssoOnly = ssoRequired ?? (methods.sso_required ? { teamId: "", provider: methods.sso_required } : null);
  const ssoName = ssoOnly ? SSO_NAMES[ssoOnly.provider] : "";
  // Never a name from the URL: the same plain sentence for every team.
  const ssoRequiredWords = selfHosted
    ? `Your organization requires single sign-on with ${ssoName}.`
    : `Your team requires single sign-on with ${ssoName}.`;
  const refusedForSso = (e: unknown): boolean => {
    if (!(e instanceof ApiError) || e.code !== "sso_required") return false;
    const teamId = typeof e.body?.team_id === "string" ? e.body.team_id : "";
    setSsoRequired({ teamId, provider: e.body?.provider === "microsoft" ? "microsoft" : "okta" });
    setPassword("");
    setCode("");
    setView("login");
    return true;
  };
  // Signed out on an app's consent page: GitHub sign-in comes straight back
  // here, and someone without an account may join as a reader.
  const [consentBack, setConsentBack] = useState<string | null>(null);
  useEffect(() => {
    setConsentBack(consentReturnTo(window.location));
  }, []);
  const githubHref = consentBack ? `${apiBase()}/auth/github?return_to=${encodeURIComponent(consentBack)}` : `${apiBase()}/auth/github`;
  // A self-hosted install has no terms to agree to (no site): the box is pre-ticked and hidden.
  useEffect(() => {
    if (!site) setAgreedTos(true);
  }, [site]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Google or GitHub sign-in came back without finishing (the API's callback).
    const failed = signInProblem(window.location.search);
    if (failed?.code === "sso_required") {
      setSsoRequired({ teamId: failed.teamId ?? "", provider: failed.sso ?? "okta" });
      window.history.replaceState({}, "", window.location.pathname);
    } else if (failed) {
      setProblem(failed);
      window.history.replaceState({}, "", window.location.pathname);
    }
    // "Try again" after Okta: back to the work email form.
    if (params.get("okta") === "1") {
      setView("okta");
      window.history.replaceState({}, "", window.location.pathname);
    }
    // Google or GitHub sign-in waiting for the authenticator-app code.
    if (params.get("two_factor") === "1") {
      setView("second_step");
      window.history.replaceState({}, "", window.location.pathname);
    }
    if (params.get("error") === "not_invited") {
      setError(NOT_INVITED);
      window.history.replaceState({}, "", window.location.pathname);
    }
    // Google or GitHub for someone whose second factor is the code on their password account.
    if (params.get("error") === USE_PASSWORD) {
      setError(USE_PASSWORD_MESSAGE);
      window.history.replaceState({}, "", window.location.pathname);
    }
    // The installer's first-admin link opens the sign-up form.
    if (params.get("signup") === "1") {
      setJoinVia("first_admin");
      setView("signup");
      window.history.replaceState({}, "", window.location.pathname);
    }
    // An admin's invite email opens it too: the only way a new person joins a self-hosted install.
    if (params.get("invite") === "1") {
      setJoinVia("invite");
      setView("signup");
      window.history.replaceState({}, "", window.location.pathname);
    }
    if (params.get("error") === "signup_limit") {
      setError(SIGNUP_LIMIT);
      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.get("error") === "signup_email") {
      setError("Sign up with your work email. Temporary email addresses can't start a team.");
      window.history.replaceState({}, "", window.location.pathname);
    } else if (params.get("error") === "ask_admin_invite") {
      const org = params.get("org");
      setError(
        `${org ? `${org} already uses CoderHelm` : "Your GitHub organization already uses CoderHelm"}. Ask one of its admins to invite you (Settings, then Team), then sign in with the email they invite.`,
      );
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, []);

  const handleSignup = async () => {
    setError(""); setLoading(true);
    try {
      await api.signup(email, password);
      setView("verify");
      // A self-hosted install answers the same for every email (invited, already with an
      // account, or not let in), so the page can't say which either.
      setMessage(
        selfHosted
          ? `If ${email} can join here, we've sent a verification code. No code after a few minutes? If you already have an account, sign in or use Forgot password; otherwise ask an admin to invite you.`
          : "Check your email for a verification code.",
      );
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "";
      if (e instanceof ApiError && e.code === "not_invited") {
        setError(NOT_INVITED);
      } else if (e instanceof ApiError && e.status === 429) {
        setError(SIGNUP_LIMIT);
      } else if (msg.includes("409")) {
        setError("An account with this email already exists.");
      } else {
        setError(msg || "Signup failed. Please try again.");
      }
    } finally { setLoading(false); }
  };

  const handleLogin = async () => {
    setError(""); setLoading(true);
    try {
      const result = await api.loginEmail(email, password);
      if (result.status === "mfa_required" && result.carry_over) {
        setCarryOver(true);
        setView("mfa");
      } else if (result.status === "mfa_required" && result.session) {
        setCarryOver(false);
        setMfaSession(result.session);
        setView("mfa");
      } else if (result.status === "second_step") {
        // Their second factor is the authenticator-app code set up in CoderHelm.
        setView("second_step");
      } else {
        const u = await api.me();
        onAuth(u);
      }
    } catch (e: unknown) {
      if (refusedForSso(e)) {
        // The page now shows only the team's provider.
      } else if (e instanceof ApiError && e.code === "not_invited") {
        setError(NOT_INVITED);
      } else if (e instanceof ApiError && e.code === USE_PASSWORD) {
        setError(e.message);
      } else if (e instanceof Error && e.message.includes("403")) {
        setError("Please verify your email first.");
        setView("verify");
      } else {
        setError("That email and password don't match. Check them, or reset your password.");
      }
    } finally { setLoading(false); }
  };

  const handleVerify = async () => {
    setError(""); setLoading(true);
    try {
      await api.verifyEmail(email, code);
      setCode("");
      // Auto-login if we still have the password from signup
      if (password) {
        try {
          const result = await api.loginEmail(email, password);
          if (result.status === "mfa_required" && result.session) {
            setMfaSession(result.session);
            setView("mfa");
          } else if (result.status === "second_step") {
            setView("second_step");
          } else {
            const u = await api.me();
            onAuth(u);
          }
          return;
        } catch {
          // Auto-login failed — fall through to manual login
        }
      }
      setMessage("Email verified! You can now log in.");
      setView("login");
    } catch {
      setError("That code didn't work or has expired. Check the latest email from us, or ask for a new code.");
    } finally { setLoading(false); }
  };

  const handleForgot = async () => {
    setError(""); setMessage(""); setForgotSent(false); setLoading(true);
    try {
      // One answer for every email: the page always moves on to the code.
      await api.forgotPassword(email);
      setForgotSent(true);
      setView("reset");
      setMessage(forgotSentMessage(email, selfHosted));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "We couldn't send a reset code. Check your connection and try again.");
    } finally { setLoading(false); }
  };

  const handleReset = async () => {
    setError(""); setLoading(true);
    try {
      await api.confirmReset(email, code, newPassword);
      setMessage("Password reset! You can now log in.");
      setView("login");
      setCode(""); setNewPassword("");
    } catch {
      setError("That didn't work. Check the code from the email, and use a password of at least 8 characters with a number and a symbol.");
    } finally { setLoading(false); }
  };

  const handleSecondStep = async () => {
    setError(""); setLoading(true);
    try {
      await api.verifySecondStep(code);
      const u = await api.me();
      onAuth(u);
    } catch (e: unknown) {
      if (refusedForSso(e)) return;
      if (e instanceof ApiError && e.code === "locked_out") {
        // Too many wrong codes: the server's sentence says how long the pause is.
        setError(e.message);
        setCode("");
        setView("login");
      } else if (e instanceof ApiError && e.code === "second_step_expired") {
        setError(e.message || "That took too long. Sign in again.");
        setCode("");
        setView("login");
      } else {
        setError("That code didn't work. Open your authenticator app and enter the current 6-digit code.");
      }
    } finally { setLoading(false); }
  };

  const handleMfa = async () => {
    setError(""); setLoading(true);
    try {
      if (carryOver) {
        const result = await api.loginCarryOverCode(email, password, code);
        setPassword("");
        setCarryOver(false);
        if (result.status === "mfa_required" && result.session) {
          setMfaSession(result.session);
          setCode("");
          return;
        }
        if (result.status === "second_step") {
          setCode("");
          setView("second_step");
          return;
        }
      } else {
        await api.mfaVerify(mfaSession, code, email);
      }
      const u = await api.me();
      onAuth(u);
    } catch (e: unknown) {
      if (refusedForSso(e)) return;
      if (e instanceof ApiError && e.code === "locked_out") {
        setError(e.message);
        setCode("");
        setView("login");
        return;
      }
      setError("That code didn't work. Open your authenticator app and enter the current 6-digit code.");
    } finally { setLoading(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas">
      <div className="w-full max-w-sm px-6">
        <div className="flex flex-col items-center gap-6">
          <div className="flex flex-col items-center gap-3">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" fill="none" className="w-12 h-12" aria-hidden="true">
              <polygon points="106,416 158,416 226,96 174,96" fill="white"/>
              <polygon points="196,416 248,416 316,96 264,96" className="fill-accent-solid" />
              <polygon points="286,416 338,416 406,96 354,96" fill="white"/>
            </svg>
            <span className="text-2xl font-semibold text-fg-strong tracking-tight">coderhelm</span>
          </div>

          {problem && view === "login" && <SignInProblemNotice problem={problem} />}

          {error && (
            <div role="alert" data-testid="auth-error" className="mt-2 w-full rounded-lg bg-bad-soft border border-bad-line px-4 py-2.5 text-sm text-bad">
              {error}
            </div>
          )}

          {message && (
            <div role="status" className="w-full rounded-lg bg-accent-soft border border-accent-line px-4 py-2.5 text-sm text-accent">
              {message}
            </div>
          )}

          {view === "reset" && forgotSent && <SenderNote senders={methods.senders} />}

          {/* ── Login, for a team that requires single sign-on: its provider only ── */}
          {view === "login" && ssoOnly && (
            <div className="w-full space-y-4" data-testid="sso-required">
              <div role="status" className="w-full rounded-lg border border-line bg-surface px-4 py-3 text-sm text-fg">
                <p className="wrap-anywhere" data-testid="sso-required-words">{ssoRequiredWords}</p>
                <p className="mt-1 text-fg-muted">
                  {ssoOnly.provider === "okta"
                    ? "Sign in with your work email. We'll send you to its Okta."
                    : "Sign in with your work Microsoft account."}
                </p>
              </div>
              {ssoOnly.provider === "okta" ? (
                <OktaEmailForm email={email} onEmail={(v) => { setEmail(v); setError(""); }} />
              ) : (
                <a
                  href={`${apiBase()}/auth/microsoft${ssoOnly.teamId ? `?team_id=${encodeURIComponent(ssoOnly.teamId)}` : ""}`}
                  className="block w-full rounded-lg bg-accent-emphasis px-4 py-2.5 text-center text-sm font-medium text-fg-strong hover:bg-accent-solid transition-colors"
                  data-testid="sso-microsoft"
                >
                  Continue with Microsoft
                </a>
              )}
            </div>
          )}

          {/* ── Login ── */}
          {view === "login" && !ssoOnly && (
            <div className="w-full space-y-4">
              {!selfHosted && (
              <div className="flex items-center justify-center gap-2 rounded-full bg-good-soft border border-good-line px-3 py-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-good-solid" />
                <span className="text-xs font-medium text-good">Open beta</span>
                <span className="text-xs text-fg-muted">· anyone can sign up</span>
              </div>
              )}
              {consentBack && methods.github && (
              <p className="rounded-lg border border-line bg-surface px-4 py-3 text-sm text-fg-secondary" data-testid="sign-in-reader">
                An app wants to read your team&apos;s knowledge. No CoderHelm account? Continue with GitHub: if your team lets people connect AI tools as readers, you get read only access, without a seat.
              </p>
              )}
              {providers && (
              <div className="space-y-3" data-testid="sign-in-providers">
                {/* A self-hosted install has no Google sign-in. */}
                {methods.google && (
                <a
                  href={`${apiBase()}/auth/google`}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-inverse px-4 py-2.5 text-sm font-medium text-fg-inverse hover:bg-inverse-hover transition-colors"
                >
                  {/* ui-lint-allow raw-hex: Google's logo keeps its own colors. */}
                  <svg className="w-4 h-4" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
                  Continue with Google
                </a>
                )}
                {/* GitHub only with an OAuth client of this install's own. */}
                {methods.github && (
                <a
                  href={githubHref}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-control border border-line-strong px-4 py-2.5 text-sm font-medium text-fg hover:bg-control-hover transition-colors"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z"/></svg>
                  Continue with GitHub
                </a>
                )}
                {/* Microsoft: work, school and personal accounts, with the deployment's own app registration. */}
                {methods.microsoft && (
                <a
                  href={`${apiBase()}/auth/microsoft`}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-control border border-line-strong px-4 py-2.5 text-sm font-medium text-fg hover:bg-control-hover transition-colors"
                >
                  <MicrosoftMark />
                  Continue with Microsoft
                </a>
                )}
                {/* Okta: each organization's own; the work email finds which. */}
                {methods.okta && (
                <button
                  type="button"
                  onClick={() => { setView("okta"); setError(""); setMessage(""); }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-control border border-line-strong px-4 py-2.5 text-sm font-medium text-fg hover:bg-control-hover transition-colors cursor-pointer"
                >
                  <OktaMark />
                  Continue with Okta
                </button>
                )}
              </div>
              )}

              {providers && (
              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-control" />
                <span className="text-xs text-fg-muted">or</span>
                <div className="flex-1 h-px bg-control" />
              </div>
              )}

              <form onSubmit={(e) => { e.preventDefault(); handleLogin(); }} className="space-y-3">
                <input type="email" name="email" id="login-email" autoComplete="email" aria-label="Email" placeholder="Email" value={email} onChange={(e) => { setEmail(e.target.value); setError(""); setMessage(""); }}
                  className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis" />
                <input type="password" name="password" id="login-password" autoComplete="current-password" aria-label="Password" placeholder="Password" value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }}
                  className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis" />
                <button type="submit" disabled={loading || !email || !password}
                  className="w-full rounded-lg bg-accent-emphasis px-4 py-2.5 text-sm font-medium text-fg-strong hover:bg-accent-solid disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed">
                  {loading ? "Signing in..." : "Sign in"}
                </button>
              </form>

              <div className="flex items-center justify-between w-full text-xs">
                {selfHosted ? (
                  <span />
                ) : (
                  <button onClick={() => { setView("signup"); setError(""); setMessage(""); }} className="text-fg-muted hover:text-fg transition-colors cursor-pointer">Create account</button>
                )}
                <button onClick={() => { setView("forgot"); setError(""); setMessage(""); }} className="text-fg-muted hover:text-fg transition-colors cursor-pointer">Forgot password?</button>
              </div>
              {selfHosted && (
                <p className="text-xs text-fg-muted text-center" data-testid="login-invite-only">
                  New here? An admin adds you, and your invite email has the link to set up your account.
                </p>
              )}
            </div>
          )}

          {/* ── Signup ── */}
          {view === "signup" && selfHosted && !joinVia && (
            <div className="w-full space-y-4 text-center" data-testid="signup-invite-only">
              <p className="text-sm text-fg-muted">
                This CoderHelm is invite-only. Use the link in your invite email, or ask an admin to invite you.
              </p>
              <button onClick={() => { setView("login"); setError(""); setMessage(""); }} className="text-xs text-fg-muted hover:text-fg transition-colors cursor-pointer">
                Sign in
              </button>
            </div>
          )}

          {view === "signup" && (!selfHosted || joinVia) && (
            <div className="w-full space-y-4">
              <div className="text-center">
                {selfHosted ? (
                  <p className="text-sm text-fg-muted" data-testid="signup-one-org">
                    {joinVia === "first_admin"
                      ? "Create the first admin account with the email your install was set up with."
                      : "Set up your account with the email your invite was sent to."}
                  </p>
                ) : (
                  <>
                    <div className="inline-flex items-center gap-2 rounded-full bg-good-soft border border-good-line px-3 py-1.5 mb-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-good-solid" />
                      <span className="text-xs font-medium text-good">Open beta</span>
                    </div>
                    <p className="text-xs text-fg-muted">Your account starts its own team. To join a team that already uses CoderHelm, ask one of its admins to invite you.</p>
                  </>
                )}
              </div>
              <form onSubmit={(e) => { e.preventDefault(); if (password.length >= 8 && agreedTos) handleSignup(); }} className="space-y-3">
                <input type="email" name="email" id="signup-email" autoComplete="email" aria-label="Email" placeholder="Email" value={email} onChange={(e) => { setEmail(e.target.value); setError(""); setMessage(""); }}
                  className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis" />
                <input type="password" name="password" id="signup-password" autoComplete="new-password" aria-label="Password, at least 8 characters" placeholder="Password (8+ chars)" value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }}
                  className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis" />
                {site && (
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input type="checkbox" checked={agreedTos} onChange={(e) => setAgreedTos(e.target.checked)}
                      className="mt-0.5 rounded border-line-strong bg-raised text-accent focus:ring-0 focus:ring-offset-0 cursor-pointer" />
                    <span className="text-xs text-fg-muted">
                      I agree to the{" "}
                      <a href={`${site}/terms`} target="_blank" rel="noopener noreferrer" className="text-fg-muted hover:text-fg underline">Terms of Service</a>
                      {" "}and{" "}
                      <a href={`${site}/privacy`} target="_blank" rel="noopener noreferrer" className="text-fg-muted hover:text-fg underline">Privacy Policy</a>
                    </span>
                  </label>
                )}
                <button type="submit" disabled={loading || !email || password.length < 8 || !agreedTos}
                  className="w-full rounded-lg bg-accent-emphasis px-4 py-2.5 text-sm font-medium text-fg-strong hover:bg-accent-solid disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed">
                  {loading ? "Creating account..." : "Create account"}
                </button>
              </form>
              <button onClick={() => { setView("login"); setError(""); setMessage(""); }} className="text-xs text-fg-muted hover:text-fg transition-colors cursor-pointer">
                Already have an account? Sign in
              </button>
            </div>
          )}


          {/* ── Verify email ── */}
          {view === "verify" && (
            <div className="w-full space-y-4">
              <p className="text-sm text-fg-muted text-center">Enter the verification code sent to <span className="text-fg">{email}</span></p>
              <div className="space-y-3">
                <input type="text" inputMode="numeric" autoComplete="one-time-code" aria-label="Verification code" placeholder="Verification code" value={code} onChange={(e) => { setCode(e.target.value); setError(""); }}
                  onKeyDown={(e) => e.key === "Enter" && handleVerify()}
                  className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis text-center tracking-wide" />
                <button onClick={handleVerify} disabled={loading || !code}
                  className="w-full rounded-lg bg-accent-emphasis px-4 py-2.5 text-sm font-medium text-fg-strong hover:bg-accent-solid disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed">
                  {loading ? "Verifying..." : "Verify email"}
                </button>
              </div>
              <button onClick={() => { setView("login"); setError(""); setMessage(""); }} className="text-xs text-fg-muted hover:text-fg transition-colors cursor-pointer">
                Back to sign in
              </button>
            </div>
          )}

          {/* ── Forgot password ── */}
          {/* ── Okta: the work email picks the organization's Okta ── */}
          {view === "okta" && (
            <div className="w-full space-y-4" data-testid="okta-sign-in">
              <div className="flex items-center justify-center gap-2">
                <OktaMark className="h-5 w-5" />
                <h2 className="text-base font-medium text-fg">Sign in with Okta</h2>
              </div>
              <p className="text-sm text-fg-muted text-center">
                Enter your work email. We&apos;ll send you to your organization&apos;s Okta to sign in.
              </p>
              <OktaEmailForm email={email} onEmail={(v) => { setEmail(v); setError(""); }} />
              <button onClick={() => { setView("login"); setError(""); setMessage(""); }} className="text-xs text-fg-muted hover:text-fg transition-colors cursor-pointer">
                Back to sign in
              </button>
            </div>
          )}

          {view === "forgot" && (
            <div className="w-full space-y-4">
              <p className="text-sm text-fg-muted text-center">
                {selfHosted
                  ? "Enter your email. We'll send a reset code, or a set-up link if you don't have an account here yet."
                  : "Enter your email to receive a reset code"}
              </p>
              <div className="space-y-3">
                <input type="email" autoComplete="email" aria-label="Email" placeholder="Email" value={email} onChange={(e) => { setEmail(e.target.value); setError(""); }}
                  onKeyDown={(e) => e.key === "Enter" && handleForgot()}
                  className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis" />
                <button onClick={handleForgot} disabled={loading || !email}
                  className="w-full rounded-lg bg-accent-emphasis px-4 py-2.5 text-sm font-medium text-fg-strong hover:bg-accent-solid disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed">
                  {loading ? "Sending..." : selfHosted ? "Send" : "Send reset code"}
                </button>
              </div>
              <button onClick={() => { setView("login"); setError(""); setMessage(""); }} className="text-xs text-fg-muted hover:text-fg transition-colors cursor-pointer">
                Back to sign in
              </button>
            </div>
          )}

          {/* ── Reset password ── */}
          {view === "reset" && (
            <div className="w-full space-y-4">
              <p className="text-sm text-fg-muted text-center">Enter the code and your new password</p>
              {selfHosted && (
                <p className="text-xs text-fg-muted text-center" data-testid="setup-link-instead">
                  Got a set-up link instead of a code? There&apos;s no code to enter: open the link in that email to set up your account.
                </p>
              )}
              <div className="space-y-3">
                <input type="text" inputMode="numeric" autoComplete="one-time-code" aria-label="Reset code" placeholder="Reset code" value={code} onChange={(e) => { setCode(e.target.value); setError(""); }}
                  className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis text-center tracking-wide" />
                <input type="password" autoComplete="new-password" aria-label="New password, at least 8 characters" placeholder="New password (8+ chars)" value={newPassword} onChange={(e) => { setNewPassword(e.target.value); setError(""); }}
                  onKeyDown={(e) => e.key === "Enter" && handleReset()}
                  className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis" />
                <button onClick={handleReset} disabled={loading || !code || newPassword.length < 8}
                  className="w-full rounded-lg bg-accent-emphasis px-4 py-2.5 text-sm font-medium text-fg-strong hover:bg-accent-solid disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed">
                  {loading ? "Resetting..." : "Reset password"}
                </button>
              </div>
              <button onClick={() => { setView("login"); setError(""); setMessage(""); }} className="text-xs text-fg-muted hover:text-fg transition-colors cursor-pointer">
                Back to sign in
              </button>
            </div>
          )}

          {/* ── The code after Google or GitHub ── */}
          {view === "second_step" && (
            <form onSubmit={(e) => { e.preventDefault(); if (code.length === 6) handleSecondStep(); }} className="w-full space-y-4" data-testid="second-step">
              <p className="text-sm text-fg-secondary text-center">Enter the code from your authenticator app to finish signing in.</p>
              <input type="text" inputMode="numeric" autoComplete="one-time-code" aria-label="Six digit code" placeholder="6-digit code" value={code}
                onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }}
                className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis text-center tracking-wide text-lg" />
              <button type="submit" disabled={loading || code.length < 6}
                className="w-full rounded-lg bg-accent-emphasis px-4 py-2.5 text-sm font-medium text-fg-strong hover:bg-accent-solid disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed">
                {loading ? "Checking..." : "Sign in"}
              </button>
              <button type="button" onClick={() => { setView("login"); setError(""); setCode(""); }} className="text-xs text-fg-muted hover:text-fg transition-colors cursor-pointer">
                Back to sign in
              </button>
              <p className="text-xs text-fg-muted text-center">Lost your phone? Ask an admin to reset your two-factor sign-in.</p>
            </form>
          )}

          {/* ── MFA ── */}
          {view === "mfa" && (
            <div className="w-full space-y-4">
              <p className="text-sm text-fg-muted text-center">Enter the code from your authenticator app</p>
              {carryOver && (
                <p data-testid="carry-over-note" className="text-xs text-fg-muted text-center">
                  Your team moved here from another CoderHelm. Use the authenticator app you used there.
                </p>
              )}
              <div className="space-y-3">
                <input type="text" inputMode="numeric" autoComplete="one-time-code" aria-label="Six digit code" placeholder="6-digit code" value={code} onChange={(e) => { setCode(e.target.value); setError(""); }}
                  onKeyDown={(e) => e.key === "Enter" && handleMfa()}
                  className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis text-center tracking-wide text-lg" />
                <button onClick={handleMfa} disabled={loading || code.length < 6}
                  className="w-full rounded-lg bg-accent-emphasis px-4 py-2.5 text-sm font-medium text-fg-strong hover:bg-accent-solid disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed">
                  {loading ? "Verifying..." : "Verify"}
                </button>
              </div>
              <button onClick={() => { setView("login"); setError(""); setMessage(""); setCode(""); setCarryOver(false); }} className="text-xs text-fg-muted hover:text-fg transition-colors cursor-pointer">
                Back to sign in
              </button>
            </div>
          )}

          {site && (
            <div className="flex gap-3 text-xs text-fg-muted mt-4">
              <a href={`${site}/terms`} className="hover:text-fg-muted transition-colors">Terms</a>
              <span>·</span>
              <a href={`${site}/privacy`} className="hover:text-fg-muted transition-colors">Privacy</a>
              {analyticsAllowed() && (
                <>
                  <span>·</span>
                  <button type="button" onClick={openCookieChoice} className="hover:text-fg-muted transition-colors cursor-pointer">Cookie settings</button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** The Okta sign-in form: a real form post, so the email goes in the body, never in a URL. */
function OktaEmailForm({ email, onEmail }: { email: string; onEmail: (v: string) => void }) {
  return (
    <form method="post" action={`${apiBase()}/auth/okta`} className="space-y-3">
      <input type="email" name="email" id="okta-email" required autoComplete="email" aria-label="Work email" placeholder="Work email" value={email} onChange={(e) => onEmail(e.target.value)}
        className="w-full rounded-lg bg-raised border border-line px-4 py-2.5 text-sm text-fg placeholder-fg-subtle focus:outline-none focus:border-line-emphasis" />
      <button type="submit" disabled={!email}
        className="w-full rounded-lg bg-accent-emphasis px-4 py-2.5 text-sm font-medium text-fg-strong hover:bg-accent-solid disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed">
        Continue to Okta
      </button>
    </form>
  );
}

/** A small count beside a menu item; nothing when zero. */
function NavItemLink({ href, label, icon, current, badge }: { href: string; label: string; icon: ReactNode; current: boolean; badge?: ReactNode }) {
  return (
    <li>
      <Link
        href={href}
        prefetch={false}
        aria-current={current ? "page" : undefined}
        // A little less air between items on a short window, so the whole
        // menu, the platform pages included, fits a 1280x800 or 1440x900
        // screen without scrolling (the usage card folds there too). The
        // 2px gaps between rows stay: with them every row keeps a 24px target.
        // On a phone (the Menu sheet) a row is 48px+ tall in 18px type, and the
        // current one also carries a bar on its left edge.
        className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 [@media(max-height:940px)]:py-0.5 [@media(max-height:820px)]:py-0! max-md:min-h-[3.375rem] max-md:px-3 max-md:text-base text-sm transition-colors motion-reduce:transition-none ${focusRing} ${
          current ? "bg-control font-medium text-fg-strong max-md:shadow-[inset_3px_0_0_var(--color-blue-400)]" : "text-fg-secondary md:text-fg-muted hover:bg-hover hover:text-fg"
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex w-4 shrink-0 items-center justify-center max-md:w-5 max-md:scale-110" aria-hidden="true">
            {icon}
          </span>
          <span className="truncate">{label}</span>
        </span>
        {badge}
      </Link>
    </li>
  );
}

/** "Resets Nov 1": the first day of the month after the usage month ("2026-10"). */
function resetLabel(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return "";
  const next = new Date(Date.UTC(Number(m[1]), Number(m[2]), 1));
  return `Resets ${next.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}`;
}

/** Get help, report an issue or contact us, in one menu. */
function HelpMenu({ issueHref, waiting, current }: { issueHref: string; waiting: number; current: boolean }) {
  const router = useRouter();
  return (
    <Menu
      label="Help"
      align="start"
      items={[
        { label: "Get help", note: waiting ? `${waiting} waiting on you` : "Your requests and answers", onSelect: () => router.push("/support") },
        { label: "Report an issue", note: "Tell us what went wrong on this page", onSelect: () => router.push(issueHref) },
        { label: "Contact us", onSelect: () => router.push("/support?new=1&type=contact") },
      ]}
      trigger={
        <button
          type="button"
          data-testid="nav-help"
          className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 max-md:min-h-[3.375rem] max-md:px-3 max-md:text-base text-sm transition-colors ${focusRing} ${
            current ? "bg-control text-fg-strong" : "text-fg-muted hover:bg-hover hover:text-fg"
          }`}
        >
          <span className="flex items-center gap-2.5">
            <span className="flex w-4 items-center justify-center" aria-hidden="true">
              <LifeBuoyIcon />
            </span>
            Help
          </span>
          <CountBadge n={waiting} label="waiting on you" />
        </button>
      }
    />
  );
}

/** A link's words: a raw URL as link text reads as "Read more". */
function linkWords(text: string): string {
  return /^https?:\/\//i.test(text.trim()) || text.length > 60 ? "Read more" : text;
}

/**
 * The shell's notices, most urgent first (a reached limit, then errors,
 * warnings, notes), handed to the notice stack: the first shows and a
 * "1 more notice" button opens the rest.
 */
function ShellBanners({
  banners,
  limit,
  month,
  warn,
  canRaise,
  onLimitPage,
  onDismiss,
  billing,
  dismissed,
  teamName = "",
  manager = false,
  canSetModel = false,
  onBillingPage = false,
}: {
  banners: Banner[];
  limit: ReturnType<typeof reachedLimit>;
  /** A limit at 80% or 95% (never a reached one), for admins and owners. */
  warn?: ReturnType<typeof warnedLimit>;
  month?: string;
  canRaise: boolean;
  onLimitPage: boolean;
  onDismiss: (id: string) => void;
  /** The team's billing (hosted, once live): at most one billing banner, the most urgent (spec 16.8). */
  billing?: ShellBilling;
  dismissed?: Set<string>;
  teamName?: string;
  /** Holds `billing.manage`: the banners with their actions. */
  manager?: boolean;
  canSetModel?: boolean;
  /** On Billing itself the plan card says it; no banner repeats it. */
  onBillingPage?: boolean;
}) {
  type Item = Notice;
  const items: Item[] = [];
  const notice = billing?.on && !onBillingPage ? billingNotice(billing.summary, billing.usage, { manager, team: teamName, now: new Date() }) : null;
  const billingItem: Item | null =
    notice && !dismissed?.has(notice.id)
      ? {
          id: notice.id,
          type: notice.tone,
          testId: "billing-banner",
          dismissible: notice.dismissible,
          title: notice.title,
          detail: notice.detail,
          action: notice.actions.length ? (
            <>
              {notice.actions.map((a, i) => {
                const l = noticeLink(a, billing?.summary);
                return (
                  <Link key={a.kind} href={l.href} className={buttonClass(i === notice.actions.length - 1 && notice.tone !== "info" ? "primary" : "secondary", "sm")} data-testid={`billing-banner-${a.kind}`}>
                    {l.label}
                  </Link>
                );
              })}
            </>
          ) : null,
        }
      : null;
  // A billing problem that stops paid work comes before everything else.
  if (billingItem && billingItem.type === "error") items.push(billingItem);
  if (billing?.on && billing.modelKeyMissing && !dismissed?.has("model-key-missing")) {
    items.push({
      id: "model-key-missing",
      type: "error",
      testId: "model-key-banner",
      dismissible: false,
      title: "Connect your model provider to start",
      detail: canSetModel ? "CoderHelm runs on your own Anthropic API key. Runs wait until one is saved, then start by themselves." : "CoderHelm runs on your team's own Anthropic API key. Ask an admin to connect one; runs start by themselves after that.",
      action: canSetModel ? (
        <Link href="/settings/models" className={buttonClass("primary", "sm")}>
          Connect your model provider
        </Link>
      ) : null,
    });
  }
  if (limit) {
    const term = <TermHint term={LIMIT_TERMS[limit.kind]} hint={LIMIT_TERM_HINTS[limit.kind]} testId="token-limit-term" />;
    const reset = month ? resetLabel(month).replace("Resets", "on") : "next month";
    const next = limitNextStep(canRaise);
    items.push({
      id: "token-limit-banner",
      type: "error",
      testId: "token-limit-banner",
      dismissible: false,
      title: <>This month&apos;s limit on {term} is used up, so new runs are paused</>,
      detail: (
        <>
          {formatTokens(limit.used)} of {formatTokens(limit.max)} used. {next.sentence} Paused runs resume by themselves as soon as it is raised, or {reset}.
        </>
      ),
      action: onLimitPage ? null : (
        <Link href="/settings/budget" className={buttonClass(canRaise ? "primary" : "secondary", "sm")}>
          {next.action}
        </Link>
      ),
    });
  }
  if (warn && !limit) {
    const term = <TermHint term={LIMIT_TERMS[warn.kind]} hint={LIMIT_TERM_HINTS[warn.kind]} testId="token-limit-term" />;
    const reset = month ? resetLabel(month).replace("Resets", "on") : "next month";
    const strong = warn.warn_level === 95;
    const next = limitNextStep(canRaise);
    items.push({
      id: warnBannerId(month, warn),
      type: strong ? "urgent" : "warning",
      testId: "token-limit-warn-banner",
      dismissible: true,
      title: strong ? (
        <>
          This month&apos;s limit on {term} is almost used up: {formatTokens(warn.used)} of {formatTokens(warn.max)}
        </>
      ) : (
        <>
          {warn.warn_level}% of this month&apos;s limit on {term} is used: {formatTokens(warn.used)} of {formatTokens(warn.max)}
        </>
      ),
      detail: (
        <>
          {warn.projected_at ? <span data-testid="token-limit-projected">At this pace it runs out on {formatWhenLocal(warn.projected_at)}. </span> : null}
          {next.sentence} Runs that reach it pause and resume by themselves {reset}, or as soon as it is raised.
        </>
      ),
      action: onLimitPage ? null : (
        <Link href="/settings/budget" className={buttonClass(strong ? "primary" : "secondary", "sm")}>
          {next.action}
        </Link>
      ),
    });
  }
  if (billingItem && billingItem.type !== "error") items.push(billingItem);
  const rank = { error: 0, warning: 1, info: 2 } as const;
  for (const b of [...banners].sort((x, y) => (rank[x.type as keyof typeof rank] ?? 2) - (rank[y.type as keyof typeof rank] ?? 2))) {
    const type = b.type === "error" || b.type === "warning" ? b.type : "info";
    items.push({
      id: b.id,
      type,
      testId: "site-banner",
      dismissible: !!b.dismissible,
      title: b.message,
      action:
        b.link_url && b.link_text ? (
          <a href={b.link_url} className={buttonClass("secondary", "sm")} title={b.link_text}>
            {linkWords(b.link_text)}
          </a>
        ) : null,
    });
  }
  return <NoticeStack items={items} onDismiss={onDismiss} />;
}
