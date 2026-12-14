"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ApiError, api, type SiteTrafficResponse, type SiteTrafficSite, type SiteTrafficSummary, type SiteTrafficTop } from "@/lib/api";
import { Page, PageHeader, Section, cardClass } from "@/components/page";
import { Callout } from "@/components/callout";
import { Skeleton } from "@/components/skeleton";
import { StatGrid, StatTile } from "@/components/stat-tile";
import { Segmented } from "@/components/segmented";
import { ChartCard, ChartTip, SERIES, Table, axis } from "@/components/charts";
import { CHART } from "@/lib/tokens";
import { secondaryButton } from "@/components/ui";

const n = (v: number) => v.toLocaleString("en-US");

type SiteChoice = "all" | "coderhelm.com" | "docs.coderhelm.com";
const SITE_OPTIONS: { value: SiteChoice; label: string }[] = [
  { value: "all", label: "Both sites" },
  { value: "coderhelm.com", label: "coderhelm.com" },
  { value: "docs.coderhelm.com", label: "Docs" },
];
type Range = "today" | "week";
const RANGE_OPTIONS: { value: Range; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "week", label: "Last 7 days" },
];

/** How long without a new log line before the page says the counts may be behind. */
const STALE_MS = 2 * 3600_000;

/** "Mon, Jan 5" for a New York date. */
const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
/** "2:40 PM" in New York time. */
const clock = (iso: string, tz: string) => new Date(iso).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
const hourLabel = (h: number) => (h === 0 ? "12 AM" : h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`);

const EMPTY: SiteTrafficSite = { views: 0, visitors: 0, hours: [], pages: [], referrers: [], countries: [], direct: 0 };

/** The chosen sites of one day, added up. Visitors add across sites (someone on both counts twice). */
function combine(sites: SiteTrafficSite[]): SiteTrafficSite {
  const merge = (lists: SiteTrafficTop[][]) => {
    const m = new Map<string, number>();
    for (const l of lists) for (const t of l) m.set(t.key, (m.get(t.key) ?? 0) + t.count);
    return [...m.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
  };
  const hours = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    views: sites.reduce((a, s) => a + (s.hours[hour]?.views ?? 0), 0),
    visitors: sites.reduce((a, s) => a + (s.hours[hour]?.visitors ?? 0), 0),
  }));
  return {
    views: sites.reduce((a, s) => a + s.views, 0),
    visitors: sites.reduce((a, s) => a + s.visitors, 0),
    hours,
    pages: merge(sites.map((s) => s.pages)),
    referrers: merge(sites.map((s) => s.referrers)),
    countries: merge(sites.map((s) => s.countries)),
    direct: sites.reduce((a, s) => a + s.direct, 0),
  };
}

const COUNTRY = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
const countryName = (code: string) => {
  try {
    return COUNTRY?.of(code) ?? code;
  } catch {
    return code;
  }
};

/**
 * Admin, then Site traffic (CoderHelm's platform admins, hosted deployment):
 * visits to coderhelm.com and the docs, counted from CloudFront's own access
 * logs. No cookie and no script in the page, so people who reject analytics
 * cookies count too. Counts only: no IP address ever reaches this page.
 */
export default function SiteTrafficPage() {
  const [res, setRes] = useState<SiteTrafficResponse | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [site, setSite] = useState<SiteChoice>("all");
  const [range, setRange] = useState<Range>("today");

  const load = useCallback(() => {
    setFailed(null);
    api
      .adminSiteTraffic()
      .then(setRes)
      .catch((e: unknown) =>
        setFailed(e instanceof ApiError && (e.status === 401 || e.status === 403) ? "Only CoderHelm's platform admins can see site traffic." : e instanceof Error ? e.message : "Couldn't load."),
      );
  }, []);
  useEffect(load, [load]);
  // The counts change every 15 minutes; look again every 5 while the page is open.
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") api.adminSiteTraffic().then(setRes).catch(() => undefined);
    }, 5 * 60_000);
    return () => window.clearInterval(t);
  }, []);

  const header = (
    <div className="mb-6">
      <PageHeader
        title="Site traffic"
        lead="Visits to coderhelm.com and docs.coderhelm.com, counted from the sites' own server logs. No cookie and no script, so people who reject analytics cookies count too. New York time, updated every 15 minutes."
      />
    </div>
  );

  if (failed) {
    return (
      <Page>
        {header}
        <Callout variant="error" title="Couldn't load site traffic">
          <p>{failed}</p>
          <button type="button" onClick={load} className={`mt-2 ${secondaryButton}`}>Try again</button>
        </Callout>
      </Page>
    );
  }
  if (!res) {
    return (
      <Page>
        {header}
        <div className="space-y-4" aria-busy="true" aria-label="Loading">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </Page>
    );
  }
  if (!res.configured || !res.summary) {
    return (
      <Page>
        {header}
        <Callout variant="neutral" title={res.configured ? "No counts yet" : "Not set up here"}>
          <p>
            {res.configured
              ? "The first count appears within 15 minutes of the logs starting. CloudFront takes a few minutes to deliver the first lines after logging is turned on."
              : "Site traffic is counted only on CoderHelm's hosted deployment."}
          </p>
        </Callout>
      </Page>
    );
  }
  return <Traffic summary={res.summary} header={header} site={site} setSite={setSite} range={range} setRange={setRange} />;
}

function Traffic({
  summary: s,
  header,
  site,
  setSite,
  range,
  setRange,
}: {
  summary: SiteTrafficSummary;
  header: ReactNode;
  site: SiteChoice;
  setSite: (v: SiteChoice) => void;
  range: Range;
  setRange: (v: Range) => void;
}) {
  const chosen = site === "all" ? s.sites : [site];
  const tz = s.time_zone;
  // With both sites, a docs page reads "docs /install/" so it is never mixed up with the site's own.
  const named = (x: string, v: SiteTrafficSite): SiteTrafficSite =>
    site === "all" && x.startsWith("docs.") ? { ...v, pages: v.pages.map((p) => ({ ...p, key: `docs ${p.key}` })) } : v;
  const days = useMemo(
    () => s.days.map((d) => ({ date: d.date, counted: d.counted, ...combine(chosen.map((x) => named(x, d.sites[x] ?? EMPTY))) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s, site],
  );
  const today = days[0];
  const yesterday = days[1];
  const week = days.slice(0, 7);
  const weekViews = week.reduce((a, d) => a + d.views, 0);
  const weekVisitors = week.reduce((a, d) => a + d.visitors, 0);
  const lastHour = chosen.reduce(
    (a, x) => ({ views: a.views + (s.last_hour.sites[x]?.views ?? 0), visitors: a.visitors + (s.last_hour.sites[x]?.visitors ?? 0) }),
    { views: 0, visitors: 0 },
  );
  const lists = range === "today" ? today : combine(week);
  const chartDays = [...week].reverse().map((d) => ({ day: d.date, views: d.views, visitors: d.visitors }));
  const nowHour = Number(new Date(s.generated_at).toLocaleString("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" })) % 24;
  const hours = today.hours.filter((h) => h.hour <= nowHour);
  const stale = !s.latest_log_at || Date.parse(s.generated_at) - Date.parse(s.latest_log_at) > STALE_MS;
  const both = site === "all";

  return (
    <Page>
      {header}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Site" options={SITE_OPTIONS} value={site} onChange={setSite} />
        <p className="text-xs text-fg-muted" data-testid="traffic-freshness">
          Counted at {clock(s.generated_at, tz)}
          {s.latest_log_at ? `, newest log line ${clock(s.latest_log_at, tz)}` : ", no log lines yet"}
        </p>
      </div>

      {stale && (
        <div className="mb-4">
          <Callout variant="warning" title="The logs may be behind">
            <p>No new log line in the last two hours. CloudFront delivers lines a few minutes late; if this stays, the log delivery needs a look.</p>
          </Callout>
        </div>
      )}

      <StatGrid>
        <StatTile testId="tile-last-hour" label="Last hour" value={n(lastHour.views)} note={`views by ${n(lastHour.visitors)} ${lastHour.visitors === 1 ? "visitor" : "visitors"}`} />
        <StatTile
          testId="tile-today-views"
          label="Views today"
          value={n(today.views)}
          delta={yesterday ? { text: `${n(yesterday.views)} yesterday`, tone: "flat" } : undefined}
        />
        <StatTile
          testId="tile-today-visitors"
          label="Visitors today"
          value={n(today.visitors)}
          delta={yesterday ? { text: `${n(yesterday.visitors)} yesterday`, tone: "flat" } : undefined}
        />
        <StatTile testId="tile-week" label="Last 7 days" value={n(weekViews)} note={`views, ${n(weekVisitors)} visitors`} />
      </StatGrid>
      {both && <p className="mt-2 text-xs text-fg-muted">Visitors are counted once a day on each site, so someone who reads both counts twice here.</p>}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Views and visitors per day"
          table={<Table label="Views and visitors per day" head={["Day", "Views", "Visitors"]} rows={week.map((d) => [dayLabel(d.date), n(d.views), n(d.visitors)])} empty="No days." />}
        >
          <div className="h-56" role="img" aria-label="Bar chart of views and visitors per day, the last 7 days">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartDays} barGap={2} barCategoryGap="20%">
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="day" tickFormatter={(d: string) => dayLabel(d).split(", ")[0]} {...axis} />
                <YAxis allowDecimals={false} width={40} {...axis} />
                <Tooltip cursor={{ fill: CHART.cursorFill }} content={<ChartTip labelFormat={dayLabel} />} />
                <Legend wrapperStyle={{ fontSize: CHART.fontSize, color: CHART.legend }} iconType="circle" iconSize={8} />
                <Bar dataKey="views" name="Views" fill={SERIES.first} radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="visitors" name="Visitors" fill={SERIES.second} radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
        <ChartCard
          title="Today by hour"
          table={<Table label="Today by hour" head={["Hour", "Views", "Visitors"]} rows={hours.map((h) => [hourLabel(h.hour), n(h.views), n(h.visitors)])} empty="No hours yet." />}
        >
          <div className="h-56" role="img" aria-label="Bar chart of views and visitors per hour today">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hours.map((h) => ({ ...h, label: hourLabel(h.hour) }))} barGap={1} barCategoryGap="15%">
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="label" {...axis} minTickGap={16} />
                <YAxis allowDecimals={false} width={40} {...axis} />
                <Tooltip cursor={{ fill: CHART.cursorFill }} content={<ChartTip labelFormat={(l) => l} />} />
                <Legend wrapperStyle={{ fontSize: CHART.fontSize, color: CHART.legend }} iconType="circle" iconSize={8} />
                <Bar dataKey="views" name="Views" fill={SERIES.first} radius={[4, 4, 0, 0]} maxBarSize={12} />
                <Bar dataKey="visitors" name="Visitors" fill={SERIES.second} radius={[4, 4, 0, 0]} maxBarSize={12} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <Section
        title="Where they went and came from"
        description={range === "today" ? "Today so far." : "The last 7 days, today included. Each day keeps its top 20, so long tails are cut."}
        actions={<Segmented label="Range" options={RANGE_OPTIONS} value={range} onChange={setRange} />}
      >
        <div className="grid min-w-0 gap-4 lg:grid-cols-3">
          <TopList testId="top-pages" title="Top pages" rows={lists.pages} total={lists.views} empty="No page views yet." />
          <TopList
            testId="top-referrers"
            title="Top referrers"
            rows={lists.referrers}
            total={lists.views}
            empty="No views from other sites yet."
            foot={`${n(lists.direct)} ${lists.direct === 1 ? "view" : "views"} with no referrer (typed in, bookmarks, apps)`}
          />
          <TopList testId="top-countries" title="Countries" rows={lists.countries.map((c) => ({ ...c, key: countryName(c.key) }))} total={lists.views} empty="No countries yet." />
        </div>
      </Section>

      <p className="mt-6 text-xs text-fg-muted">
        A view is a full page load (HTML, answered 200 or 304). Moving between pages inside a site without a reload is not a load, so views count arrivals and reloads. Visitors are told apart by a one-way code of IP address and browser that changes every day; only counts are kept. Crawlers, tools, link previews and anyone who asked for robots.txt or a sitemap are left out.
      </p>
    </Page>
  );
}

function TopList({ title, rows, total, empty, foot, testId }: { title: string; rows: SiteTrafficTop[]; total: number; empty: string; foot?: string; testId: string }) {
  const top = rows.slice(0, 10);
  const max = Math.max(1, ...top.map((r) => r.count));
  return (
    <div className={cardClass} data-testid={testId}>
      <h3 className="mb-3 text-sm font-medium text-fg">{title}</h3>
      {top.length === 0 ? (
        <p className="text-sm text-fg-muted">{empty}</p>
      ) : (
        <ol className="min-w-0 space-y-1.5">
          {top.map((r) => (
            <li key={r.key} className="relative min-w-0" title={`${r.key}: ${n(r.count)} views${total ? `, ${Math.round((r.count / total) * 100)}%` : ""}`}>
              <span aria-hidden="true" className="absolute inset-y-0 left-0 rounded bg-inset" style={{ width: `${(r.count / max) * 100}%` }} />
              <span className="relative flex min-w-0 items-center justify-between gap-3 px-2 py-1 text-sm">
                <span className="min-w-0 truncate text-fg">{r.key}</span>
                <span className="shrink-0 tabular-nums text-fg-secondary">{n(r.count)}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
      {foot && <p className="mt-3 text-xs text-fg-muted">{foot}</p>}
    </div>
  );
}
