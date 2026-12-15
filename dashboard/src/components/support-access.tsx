"use client";

// Support access: the team lets CoderHelm support see its workspace, read
// only, for a fixed time, and sees every read support made. Also the banner a
// platform admin sees on every page while in a support view.

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api, ApiError, type SupportAccess, type SupportViewStatus } from "@/lib/api";
import { timeLeft } from "@/lib/support";
import { Chip, ListRow, StatusDot, Time, type Tone } from "./list";
import { PAID_LABELS, planLabel, staffApi } from "@/lib/billing-staff";
import { PlanChip } from "./billing-staff/plan-chip";
import { Skeleton } from "./skeleton";
import { Problem } from "./problem";
import { buttonClass, focusRing, fullWidthOnPhone, inputClass, primaryButton, secondaryButton } from "./ui";
import { CheckIcon, XIcon } from "./icons";
import { Ico } from "./local/parts";
import { SettingsSection } from "./settings";
import { Select } from "@/components/select";

export const WINDOW_LABEL: Record<number, string> = { 24: "24 hours", 72: "72 hours", 168: "7 days" };
const WINDOWS = [24, 72, 168];

function untilWords(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * The team's support access and the two changes to it, for the Settings
 * card and the ticket's box. `failed` is what went wrong in plain words;
 * `error` keeps the raw text for Technical details.
 */
function useSupportAccess(onChange?: (a: SupportAccess) => void) {
  const [access, setAccess] = useState<SupportAccess | null>(null);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api
      .supportAccess()
      .then((a) => {
        setAccess(a);
        onChange?.(a);
      })
      .catch((e: unknown) => setError(raw(e) || " "));
  }, [onChange]);
  useEffect(load, [load]);

  const change = async (run: () => Promise<unknown>, words: string) => {
    setBusy(true);
    setError("");
    setFailed("");
    try {
      await run();
      load();
      return true;
    } catch (e) {
      setError(raw(e));
      setFailed(words);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const grant = (req: { hours: number; note?: string; ticket_id?: string }) =>
    change(() => api.grantSupportAccess(req), "Couldn't turn on support access. Try again.");
  const revoke = () => change(() => api.revokeSupportAccess(), "Couldn't turn off support access. Try again.");
  const retry = () => {
    setError("");
    load();
  };
  const grantOn = access?.grant?.active ? access.grant : null;
  return { access, grantOn, error, failed, busy, grant, revoke, retry };
}

function windowOptions(access: SupportAccess) {
  return (access.windows?.length ? access.windows : WINDOWS).map((h) => ({ value: String(h), label: WINDOW_LABEL[h] ?? `${h} hours` }));
}

function LoadProblem({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <Problem compact title="Couldn't check support access" details={error.trim() || undefined} onRetry={onRetry}>
      Nothing has changed. Check your connection and try again.
    </Problem>
  );
}

function ChangeProblem({ failed, error }: { failed: string; error: string }) {
  if (!failed) return null;
  return (
    <Problem compact title={failed} details={error.trim() || undefined}>
      Nothing has changed.
    </Problem>
  );
}

/**
 * The ticket's box: let support look at this ticket for a window, or end
 * it. For team admins and owners; the gateway checks the role too.
 */
export function SupportAccessControl({ ticketId }: { ticketId: string; compact?: boolean }) {
  const sa = useSupportAccess();
  const [hours, setHours] = useState(72);
  const { access, grantOn: g, busy } = sa;
  if (!access) {
    return sa.error ? (
      <LoadProblem error={sa.error} onRetry={sa.retry} />
    ) : (
      <div aria-busy="true" className="space-y-2">
        <span className="sr-only">Checking support access…</span>
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-9 w-48" />
      </div>
    );
  }
  return (
    <div className="space-y-3" data-testid="support-access-control" data-active={g ? "true" : "false"}>
      {g ? (
        <>
          <p className="text-sm text-good" role="status">
            CoderHelm support can see your workspace, read only, until {untilWords(g.until)}
            <span className="text-fg-subtle"> ({timeLeft(g.until)})</span>.
          </p>
          <button type="button" onClick={() => void sa.revoke()} disabled={busy} className={secondaryButton} data-testid="support-access-revoke">
            {busy ? "Turning off…" : "Turn off now"}
          </button>
        </>
      ) : (
        <>
          <div>
            <label htmlFor="support-hours-t" className="mb-1.5 block text-sm font-medium text-fg-secondary">
              For how long
            </label>
            <Select id="support-hours-t" value={String(hours)} onChange={(h) => setHours(Number(h))} options={windowOptions(access)} />
          </div>
          <button type="button" onClick={() => void sa.grant({ hours, ticket_id: ticketId })} disabled={busy} className={primaryButton} data-testid="support-access-grant">
            {busy ? "Turning on…" : "Let support look at this"}
          </button>
        </>
      )}
      <ChangeProblem failed={sa.failed} error={sa.error} />
    </div>
  );
}

/** A small icon in front of a line of "What support can see". */
function ScopeLine({ can, children }: { can: boolean; children: ReactNode }) {
  return (
    <li className="flex min-w-0 items-start gap-2">
      <Ico size="h-3.5 w-3.5" className={`mt-1 ${can ? "text-good" : "text-fg-muted"}`}>
        {can ? <CheckIcon /> : <XIcon />}
      </Ico>
      <span className="min-w-0">{children}</span>
    </li>
  );
}

/**
 * Settings, Support access: one card with the state (said once), the way to
 * turn it on or off, and what support can see; then the access log.
 */
export function SupportAccessSettings() {
  const sa = useSupportAccess();
  const [hours, setHours] = useState(72);
  const [note, setNote] = useState("");
  const { access, grantOn: g, busy } = sa;

  const turnOn = async () => {
    if (await sa.grant({ hours, note: note.trim() || undefined })) setNote("");
  };

  if (!access) {
    return sa.error ? (
      <LoadProblem error={sa.error} onRetry={sa.retry} />
    ) : (
      <div aria-busy="true" className="space-y-4">
        <span className="sr-only">Checking support access…</span>
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const left = g ? timeLeft(g.until) : "";
  return (
    <div className="space-y-8">
      <section aria-labelledby="sa-now-heading" id="sa-now" className={cardBox} data-testid="support-access-card">
        <div className="px-4 py-4" data-testid="support-access-control" data-active={g ? "true" : "false"}>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h2 id="sa-now-heading" className="text-sm font-semibold text-fg">
              CoderHelm support
            </h2>
            <p className="flex min-w-0 items-center gap-2 text-sm" role="status">
              <StatusDot tone={g ? "success" : "muted"} />
              <span data-testid="support-access-status" className={g ? "text-fg" : "text-fg-muted"}>
                {g ? (
                  <>
                    On until {untilWords(g.until)}
                    {left && <span className="text-fg-muted"> · {left}</span>}
                  </>
                ) : (
                  "Off"
                )}
              </span>
            </p>
          </div>
          <p className="mt-1 max-w-prose text-sm text-fg-muted">
            {g
              ? "Support can see your workspace, read only, until then or until you turn it off."
              : "Support sees nothing of your workspace until you turn this on for a set time."}
          </p>

          {g ? (
            <div className="mt-4 flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3">
              <p className="min-w-0 text-sm text-fg-muted [overflow-wrap:anywhere]" data-testid="support-access-by">
                Turned on by <span className="text-fg-secondary">{g.granted_by_email}</span>
                {g.granted_at && (
                  <>
                    {" "}
                    <Time iso={g.granted_at} />
                  </>
                )}
                {g.note && <span className="block">“{g.note}”</span>}
              </p>
              <button type="button" onClick={() => void sa.revoke()} disabled={busy} className={`${buttonClass("secondary")} ${fullWidthOnPhone}`} data-testid="support-access-revoke">
                {busy ? "Turning off…" : "Turn off now"}
              </button>
            </div>
          ) : (
            <div className="mt-4 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
              <div className="shrink-0">
                <label htmlFor="support-hours" className="mb-1.5 block text-sm font-medium text-fg-secondary">
                  For how long
                </label>
                <Select id="support-hours" value={String(hours)} onChange={(h) => setHours(Number(h))} className="w-full !py-1.5 sm:w-auto" options={windowOptions(access)} />
              </div>
              <div className="min-w-0 flex-1">
                <label htmlFor="support-note" className="mb-1.5 block text-sm font-medium text-fg-secondary">
                  Note for support <span className="font-normal text-fg-subtle">(optional)</span>
                </label>
                <input
                  id="support-note"
                  type="text"
                  value={note}
                  maxLength={500}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="What to look at"
                  className={inputClass}
                />
              </div>
              <button type="button" onClick={() => void turnOn()} disabled={busy} className={`${buttonClass("secondary")} shrink-0 ${fullWidthOnPhone}`} data-testid="support-access-grant">
                {busy ? "Turning on…" : "Turn on"}
              </button>
            </div>
          )}
          {sa.failed && (
            <div className="mt-3">
              <ChangeProblem failed={sa.failed} error={sa.error} />
            </div>
          )}
        </div>

        <div className="px-4 py-4" data-testid="support-access-scope">
          <h3 className="text-sm font-medium text-fg">What support can see</h3>
          <div className="mt-2 grid gap-x-6 gap-y-3 text-sm text-fg-muted sm:grid-cols-2">
            <div data-testid="support-can">
              <p className="mb-1 text-xs font-medium text-fg-secondary">Can</p>
              <ul className="space-y-1">
                <ScopeLine can>Open your dashboard pages, read only: runs, reviews, plans, alerts, releases and settings</ScopeLine>
              </ul>
            </div>
            <div data-testid="support-never">
              <p className="mb-1 text-xs font-medium text-fg-secondary">Never</p>
              <ul className="space-y-1">
                <ScopeLine can={false}>Change anything: every change is refused</ScopeLine>
                <ScopeLine can={false}>See passwords, keys or connection secrets</ScopeLine>
                <ScopeLine can={false}>Sign in as you or anyone on your team</ScopeLine>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <SettingsSection id="sa-log" title="Access log" description="Each time access was turned on or off, and every page support opened.">
        <SupportAccessLog access={access} />
      </SettingsSection>
    </div>
  );
}

/** The card's box: SettingsSection's, rows split by lines. */
const cardBox = "min-w-0 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface";

function raw(e: unknown): string {
  return e instanceof Error ? e.message : "";
}

const PAGE_WORDS: Record<string, [string, string]> = {
  // [the list, one item]
  runs: ["the runs list", "a run"],
  reviewer: ["the reviews", "a review"],
  plans: ["the plans", "a plan"],
  alerts: ["the alerts", "an alert"],
  releases: ["the releases", "a release"],
  tests: ["the tests", "a test"],
  logs: ["the logs", "a log finding"],
  memory: ["the memory", "a memory"],
  skills: ["the skills", "a skill"],
  "data-sources": ["the data sources", "a data source"],
  analytics: ["the analytics", "the analytics"],
  support: ["the support requests", "a support request"],
  usage: ["the usage", "the usage"],
};

/**
 * What a support request looked at, as a page people know ("Viewed the runs
 * list", "Opened a run"). The raw request stays on hover for platform staff.
 */
export function supportRouteWords(method: string, route: string): string {
  const path = route.split("?")[0].replace(/^\/api(?=\/)/, "");
  const parts = path.split("/").filter(Boolean);
  const head = parts[0] ?? "";
  const words = PAGE_WORDS[head];
  const write = !!method && method.toUpperCase() !== "GET";
  if (head === "settings") {
    const what = (parts[1] ?? "").replace(/-/g, " ");
    if (write) return `Tried to change ${what || "settings"} (refused)`;
    return what ? `Viewed settings: ${what}` : "Viewed settings";
  }
  if (!head) return write ? "Tried to make a change (refused)" : "Viewed the dashboard";
  const one = parts.length > 1 || /[?&](id|sk)=/.test(route);
  const thing = words ? (one ? words[1] : words[0]) : head.replace(/-/g, " ");
  if (write) return `Tried to change ${thing} (refused)`;
  return one ? `Opened ${thing}` : `Viewed ${thing}`;
}

const LOG_WORDS: Record<string, string> = {
  granted: "Access turned on",
  revoked: "Access turned off",
  session_start: "Support opened a read only view",
};

const LOG_TONE: Record<string, Tone> = {
  granted: "success",
  revoked: "muted",
  session_start: "info",
  read: "neutral",
  refused: "waiting",
};

/** "until <time> · note" from the gateway, with the time in words. */
function detailWords(detail: string): string {
  const m = /^until (\S+)(?: · (.*))?$/.exec(detail);
  if (!m || Number.isNaN(Date.parse(m[1]))) return detail;
  return `Until ${untilWords(m[1])}${m[2] ? ` · “${m[2]}”` : ""}`;
}

/**
 * Every support access change and every request support made, newest
 * first, as rows inside a SettingsSection's box.
 */
export function SupportAccessLog({ access }: { access: SupportAccess }) {
  if (access.log.length === 0) {
    return (
      <p className="px-4 py-3 text-sm text-fg-muted" data-testid="support-access-log-empty">
        No support visits yet.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line" aria-label="Support access log" data-testid="support-access-log">
      {access.log.map((e) => (
        <ListRow
          key={e.id}
          testId="support-access-entry"
          data={{ kind: e.kind }}
          status={{ tone: LOG_TONE[e.kind] ?? "neutral" }}
          title={e.route ? supportRouteWords(e.method, e.route) : (LOG_WORDS[e.kind] ?? e.kind)}
          titleText={e.route ? `${e.method} ${e.route}` : undefined}
          meta={[e.actor_email, e.detail ? detailWords(e.detail) : null]}
          time={e.at}
        />
      ))}
    </ul>
  );
}

/**
 * The bar on every page while a platform admin is in a support view: whose
 * workspace, that it is read only, how long is left, and a way out. The shell
 * renders it only when /api/me says the session is a support view.
 */
export function SupportViewBanner() {
  const [view, setView] = useState<SupportViewStatus | null>(null);
  const [ended, setEnded] = useState(false);
  const [, tick] = useState(0);
  // The team's plan chip (spec 18.1), from the staff billing list; none where billing isn't set up.
  const [plan, setPlan] = useState<{ label: string; paid: boolean } | null>(null);
  const teamId = view && view.active ? view.team_id : "";
  useEffect(() => {
    if (!teamId) return;
    let live = true;
    staffApi
      .teams({ q: teamId })
      .then((r) => {
        const row = r.teams.find((t) => t.team_id === teamId);
        if (!live || !row) return;
        const label = planLabel(row);
        setPlan({ label, paid: PAID_LABELS.has(label) });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [teamId]);

  const check = useCallback(() => {
    api
      .supportViewStatus()
      .then((v) => {
        setView(v);
        if (!v.active) setEnded((was) => was);
      })
      .catch((e: unknown) => {
        // The gateway answers 403 once the team's grant ends or is revoked.
        if (e instanceof ApiError && e.status === 403) setEnded(true);
      });
  }, []);

  useEffect(() => {
    check();
    const poll = setInterval(check, 60_000);
    const clock = setInterval(() => tick((n) => n + 1), 30_000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [check]);

  const exit = async () => {
    await api.exitSupportView().catch(() => {});
    window.location.href = "/admin/tickets";
  };

  if (ended) {
    return (
      <div role="alert" data-testid="support-view-banner" data-state="ended" className="border-b border-warn-line bg-warn-soft px-4 py-2 text-sm text-warn-strong">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>Support view ended: the team&apos;s access ran out or was turned off.</span>
          <button type="button" onClick={() => void exit()} className={`rounded-md bg-warn-solid px-3 py-1 text-sm font-medium text-fg-inverse hover:bg-warn-strong ${focusRing}`}>
            Back to the support queue
          </button>
        </div>
      </div>
    );
  }
  if (!view || !view.active) return null;
  const left = timeLeft(view.until);
  return (
    <div
      role="region"
      aria-label="Support view"
      data-testid="support-view-banner"
      data-state="active"
      className="z-40 border-b border-warn-line bg-warn-soft px-4 py-2 text-sm text-warn-strong md:sticky md:top-0"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        <p className="min-w-0 [overflow-wrap:anywhere]">
          <span className="font-semibold">Support view</span> of <span className="font-semibold">{view.team_name || view.team_id}</span>
          <span className="mx-1.5 rounded border border-warn-line px-1.5 py-0.5 text-xs font-medium">Read only</span>
          {plan && (
            <span className="mr-1.5 inline-flex items-center gap-1.5 align-middle" data-testid="support-view-plan">
              {plan.paid && <Chip tone="success">Paid</Chip>}
              <PlanChip label={plan.label} />
            </span>
          )}
          <span className="text-warn-strong/80">{left || "ending now"}</span>
        </p>
        <button type="button" onClick={() => void exit()} className={`shrink-0 rounded-md bg-warn-solid px-3 py-1 text-sm font-medium text-fg-inverse hover:bg-warn-strong ${focusRing}`}>
          Exit
        </button>
      </div>
    </div>
  );
}
