"use strict";
// Visit counts for coderhelm.com and docs.coderhelm.com, from CloudFront's
// own access logs: no cookie, no script in the page, no third party.
//
// What is counted, for each site, per day and per hour (New York time):
//   - views: GET page loads answered 200 or 304 (HTML pages only; a move
//     between pages inside the site without a reload is not a load);
//   - visitors: distinct SHA-256(salt, IP address, user agent), with a salt
//     drawn at random for each run and never written anywhere. Every run
//     counts the whole day again, so one salt covers the day and is gone
//     when the run ends; only the counts are kept, never a hash or an IP;
//   - top pages, top referrer hosts and countries.
// Crawlers are left out: user agents that name a bot or a tool, empty ones,
// and anyone who asked for robots.txt or a sitemap that day.
//
// Pure functions only; index.js reads the logs and writes the counts.

const crypto = require("node:crypto");

const TIME_ZONE = "America/New_York";
/** How many entries the top lists keep. */
const TOP = 20;

/** The sites, by the Host the visitor asked for. */
const SITE_OF_HOST = {
  "coderhelm.com": "coderhelm.com",
  "www.coderhelm.com": "coderhelm.com",
  "coderhelm.ai": "coderhelm.com",
  "www.coderhelm.ai": "coderhelm.com",
  "docs.coderhelm.com": "docs.coderhelm.com",
};
const SITES = ["coderhelm.com", "docs.coderhelm.com"];
/** Each site's log folder (infra/lib/site-traffic-stack.ts). */
const LOG_FOLDER = { "coderhelm.com": "site", "docs.coderhelm.com": "docs" };

/** Referrers from these hosts are moves inside CoderHelm, not sources. */
function isOwnHost(host) {
  return host === "coderhelm.com" || host.endsWith(".coderhelm.com") || host === "coderhelm.ai" || host.endsWith(".coderhelm.ai");
}

// ── Parsing ──────────────────────────────────────────────────────────────────

const dash = (v) => (v === undefined || v === null || v === "-" ? "" : String(v));

/** CloudFront writes user agents and referrers URL-encoded (twice, at times). */
function decode(v) {
  let s = dash(v);
  for (let i = 0; i < 2 && /%[0-9a-fA-F]{2}/.test(s); i++) {
    try {
      s = decodeURIComponent(s);
    } catch {
      break;
    }
  }
  return s;
}

/**
 * One log line's fields, from the JSON output (one object per line) or the
 * w3c output (a "#Fields:" header, then tab-separated lines).
 */
function parseLogText(text) {
  const rows = [];
  let fields = null;
  for (const line of text.split("\n")) {
    const l = line.trim();
    if (!l) continue;
    if (l.startsWith("{")) {
      try {
        rows.push(JSON.parse(l));
      } catch {
        // A cut line: skip it.
      }
      continue;
    }
    if (l.startsWith("#Fields:")) {
      fields = l.slice("#Fields:".length).trim().split(/\s+/);
      continue;
    }
    if (l.startsWith("#") || !fields) continue;
    const parts = line.split("\t");
    const values = parts.length >= fields.length ? parts : l.split(/\s+/);
    const row = {};
    fields.forEach((f, i) => (row[f] = values[i]));
    rows.push(row);
  }
  return rows;
}

/** The parts of a log row the counts use, or null when it has no time. */
function normalize(raw) {
  let ts = Number(dash(raw["timestamp(ms)"]));
  if (!Number.isFinite(ts) || ts <= 0) {
    const secs = Number(dash(raw.timestamp));
    ts = Number.isFinite(secs) && secs > 0 ? Math.round(secs * 1000) : NaN;
  }
  if (!Number.isFinite(ts) && dash(raw.date) && dash(raw.time)) {
    ts = Date.parse(`${raw.date}T${raw.time}Z`);
  }
  if (!Number.isFinite(ts)) return null;
  return {
    ts,
    ip: dash(raw["c-ip"]),
    method: dash(raw["cs-method"]).toUpperCase(),
    path: dash(raw["cs-uri-stem"]),
    status: Number(dash(raw["sc-status"])) || 0,
    referrer: decode(raw["cs(Referer)"]),
    ua: decode(raw["cs(User-Agent)"]),
    host: dash(raw["x-host-header"]).toLowerCase(),
    contentType: dash(raw["sc-content-type"]).toLowerCase(),
    country: dash(raw["c-country"]).toUpperCase(),
  };
}

// ── What counts ──────────────────────────────────────────────────────────────

/** Names that only crawlers, preview fetchers, monitors and tools send. */
const BOT_RE = new RegExp(
  [
    "bot\\b", "bot/", "crawl", "spider", "slurp", "scrap", "archiver", "fetcher",
    "curl", "wget", "httpie", "python", "aiohttp", "httpx", "go-http-client", "okhttp",
    "java/", "axios", "node-fetch", "undici", "libwww", "headless", "phantomjs",
    "lighthouse", "pagespeed", "gtmetrix", "pingdom", "uptime", "statuscake",
    "monitor", "facebookexternalhit", "embedly", "preview", "whatsapp", "telegram",
    "discord", "slack", "google-", "apis-google", "mediapartners", "feedfetcher",
    "validator", "scanner", "zgrab", "masscan", "nmap", "semrush", "ahrefs", "mj12",
    "petalbot", "bytespider", "gptbot", "chatgpt", "oai-searchbot", "claude",
    "anthropic", "perplexity", "ccbot", "cohere", "amazonbot", "applebot",
    "yandex", "baidu", "duckduck", "bingpreview", "postman", "insomnia",
  ].join("|"),
  "i",
);

/**
 * A crawler or a tool: no user agent, one that names a bot or a tool, or one
 * that is not a browser's (every browser's starts "Mozilla/").
 */
function isBotAgent(ua) {
  const s = (ua || "").trim();
  if (!s) return true;
  if (!/^(mozilla|opera)\//i.test(s)) return true;
  return BOT_RE.test(s);
}

/** robots.txt and sitemaps: only crawlers ask for them. */
function isCrawlerFile(path) {
  const p = (path || "").toLowerCase();
  return p === "/robots.txt" || /^\/sitemap[^/]*\.xml$/.test(p) || p === "/sitemap.txt";
}

/** The page a path names ("/a/index.html" and "/a" are "/a/"), or null for a file. */
function pagePath(path) {
  if (!path || !path.startsWith("/")) return null;
  if (/^\/(_next|errors|api)\//.test(path)) return null;
  let p = path;
  if (p.endsWith("/index.html")) p = p.slice(0, -"index.html".length);
  else if (p.endsWith(".html")) p = p.slice(0, -".html".length) + "/";
  const last = p.slice(p.lastIndexOf("/") + 1);
  if (last.includes(".")) return null;
  if (!p.endsWith("/")) p += "/";
  return p.length > 200 ? p.slice(0, 200) : p;
}

/** A page load: GET, answered 200 or 304, a page path, and HTML when the type is known. */
function isPageView(r) {
  if (r.method !== "GET") return false;
  if (r.status !== 200 && r.status !== 304) return false;
  if (!pagePath(r.path)) return false;
  if (r.contentType && !r.contentType.startsWith("text/html")) return false;
  return true;
}

/** The host a visitor came from, without "www.", or "" (typed in, or our own pages). */
function referrerHost(referrer) {
  if (!referrer) return "";
  let host;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return "";
  }
  if (host.startsWith("www.")) host = host.slice(4);
  if (!host || isOwnHost(host)) return "";
  return host;
}

// ── Time ─────────────────────────────────────────────────────────────────────

const zoneFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  hourCycle: "h23",
});
const minuteCache = new Map();

/** The New York date ("2026-01-05") and hour (0 to 23) of a moment. */
function zoned(ts) {
  const minute = Math.floor(ts / 60000);
  const hit = minuteCache.get(minute);
  if (hit) return hit;
  const parts = {};
  for (const p of zoneFormat.formatToParts(new Date(minute * 60000))) parts[p.type] = p.value;
  const out = { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) % 24 };
  if (minuteCache.size > 50000) minuteCache.clear();
  minuteCache.set(minute, out);
  return out;
}

/** The New York date `days` before `date`. */
function dayBefore(date, days = 1) {
  const t = Date.parse(`${date}T12:00:00Z`) - days * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * The UTC hours whose log folders can hold a New York day's lines: the day
 * runs 04:00 or 05:00 UTC to the same the next day, and a line can land in
 * the next hour's folder. As "yyyy/MM/dd/HH".
 */
function utcHoursFor(date) {
  const start = Date.parse(`${date}T00:00:00Z`) + 3 * 3600000;
  const out = [];
  for (let h = 0; h <= 27; h++) out.push(hourFolder(start + h * 3600000));
  return out;
}

function hourFolder(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${pad(d.getUTCHours())}`;
}

// ── Counting ─────────────────────────────────────────────────────────────────

/** A fresh salt for one run. Never stored, never logged. */
function newSalt() {
  return crypto.randomBytes(32);
}

function visitorKey(salt, ip, ua) {
  return crypto.createHash("sha256").update(salt).update("\n").update(ip).update("\n").update(ua).digest("base64");
}

function bump(map, key, n = 1) {
  if (key) map.set(key, (map.get(key) || 0) + n);
}

function top(map, n = TOP) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, n)
    .map(([key, count]) => ({ key, count }));
}

function emptySite() {
  return {
    views: 0,
    visitors: new Set(),
    hours: Array.from({ length: 24 }, () => ({ views: 0, visitors: new Set() })),
    pages: new Map(),
    referrers: new Map(),
    countries: new Map(),
    direct: 0,
  };
}

/**
 * Counts the page loads of chosen days and of a recent window. Lines come in
 * any order and from any number of files; `finish` gives the counts, with
 * every hash dropped.
 *
 * Who asked for robots.txt or a sitemap is known only once every line is in,
 * so lines are held (without the IP: the visitor's hash stands in) until then.
 */
class Counter {
  constructor({ days, since, salt }) {
    this.days = new Set(days);
    this.since = since;
    this.salt = salt;
    this.crawlers = new Set();
    this.views = [];
    this.latest = 0;
  }

  add(raw) {
    const r = normalize(raw);
    if (!r) return;
    if (r.ts > this.latest) this.latest = r.ts;
    const site = SITE_OF_HOST[r.host];
    if (!site) return;
    const z = zoned(r.ts);
    const inWindow = this.since !== undefined && r.ts >= this.since;
    if (!this.days.has(z.date) && !inWindow) return;
    const who = visitorKey(this.salt, r.ip, r.ua);
    if (isCrawlerFile(r.path)) {
      this.crawlers.add(who);
      return;
    }
    if (isBotAgent(r.ua) || !isPageView(r)) return;
    this.views.push({
      site,
      who,
      date: z.date,
      hour: z.hour,
      inWindow,
      page: pagePath(r.path),
      ref: referrerHost(r.referrer),
      country: /^[A-Z]{2}$/.test(r.country) ? r.country : "",
    });
  }

  finish() {
    const days = new Map();
    const recent = new Map(SITES.map((s) => [s, { views: 0, visitors: new Set() }]));
    for (const d of this.days) days.set(d, new Map(SITES.map((s) => [s, emptySite()])));
    for (const v of this.views) {
      if (this.crawlers.has(v.who)) continue;
      if (v.inWindow) {
        const w = recent.get(v.site);
        w.views++;
        w.visitors.add(v.who);
      }
      const day = days.get(v.date);
      if (!day) continue;
      const s = day.get(v.site);
      s.views++;
      s.visitors.add(v.who);
      s.hours[v.hour].views++;
      s.hours[v.hour].visitors.add(v.who);
      bump(s.pages, v.page);
      if (v.ref) bump(s.referrers, v.ref);
      else s.direct++;
      bump(s.countries, v.country);
    }
    this.views = [];
    this.crawlers.clear();
    const out = { days: {}, recent: {}, latestLogAt: this.latest ? new Date(this.latest).toISOString() : null };
    for (const [date, sites] of days) {
      out.days[date] = { date, sites: {} };
      for (const [site, s] of sites) {
        out.days[date].sites[site] = {
          views: s.views,
          visitors: s.visitors.size,
          hours: s.hours.map((h, hour) => ({ hour, views: h.views, visitors: h.visitors.size })),
          pages: top(s.pages),
          referrers: top(s.referrers),
          countries: top(s.countries),
          direct: s.direct,
        };
      }
    }
    for (const [site, w] of recent) out.recent[site] = { views: w.views, visitors: w.visitors.size };
    return out;
  }
}

/**
 * The summary the staff page and the CLI read: the last `keep` days, newest
 * first (a day with no file counts as nothing), and the last hour.
 */
function summary({ now, today, dayFiles, recent, latestLogAt, keep = 8 }) {
  const days = [];
  for (let i = 0; i < keep; i++) {
    const date = dayBefore(today, i);
    const f = dayFiles[date];
    const sites = {};
    for (const site of SITES) {
      const s = f && f.sites && f.sites[site];
      sites[site] = s || { views: 0, visitors: 0, hours: [], pages: [], referrers: [], countries: [], direct: 0 };
    }
    days.push({ date, sites, counted: Boolean(f) });
  }
  return {
    version: 1,
    generated_at: new Date(now).toISOString(),
    time_zone: TIME_ZONE,
    sites: SITES,
    latest_log_at: latestLogAt,
    last_hour: { since: new Date(now - 3600000).toISOString(), sites: recent },
    days,
  };
}

module.exports = {
  TIME_ZONE,
  SITES,
  LOG_FOLDER,
  SITE_OF_HOST,
  parseLogText,
  normalize,
  isBotAgent,
  isCrawlerFile,
  pagePath,
  isPageView,
  referrerHost,
  zoned,
  dayBefore,
  utcHoursFor,
  hourFolder,
  newSalt,
  visitorKey,
  Counter,
  summary,
};
