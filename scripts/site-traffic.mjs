#!/usr/bin/env node
// Visits to coderhelm.com and docs.coderhelm.com, from the counts the
// site-traffic job writes every 15 minutes (infra/lib/site-traffic-stack.ts).
// The same numbers as the staff page (app, Admin, Site traffic).
//
//   node scripts/site-traffic.mjs                  today, the last 7 days, the last hour
//   node scripts/site-traffic.mjs --days 3         fewer days in the table
//   node scripts/site-traffic.mjs --site docs      one site (site or docs)
//   node scripts/site-traffic.mjs --file x.json    a summary saved earlier
//   node scripts/site-traffic.mjs --json           the raw summary
//
// Reads s3://coderhelm-prod-site-logs/counts/summary.json with the AWS CLI and
// your own credentials (AWS_PROFILE). Only counts are there: no IPs.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const has = (name) => args.includes(`--${name}`);

if (has("help") || has("h")) {
  console.log(readFileSync(new URL(import.meta.url)).toString().split("\n").slice(1, 13).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
  process.exit(0);
}

const stage = opt("stage") ?? "prod";
const source = opt("file") ?? `s3://coderhelm-${stage}-site-logs/counts/summary.json`;

let text;
try {
  text = opt("file")
    ? readFileSync(opt("file"), "utf8")
    : execFileSync("aws", ["s3", "cp", source, "-"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
} catch (err) {
  console.error(`Couldn't read ${source}.`);
  console.error(String(err.stderr || err.message).trim());
  console.error("Sign in to AWS (aws sso login, or set AWS_PROFILE) and try again. No file yet means the job has not run since it was deployed.");
  process.exit(1);
}
const s = JSON.parse(text);
if (has("json")) {
  console.log(JSON.stringify(s, null, 2));
  process.exit(0);
}

const SHORT = { site: "coderhelm.com", docs: "docs.coderhelm.com" };
const only = opt("site") ? SHORT[opt("site")] ?? opt("site") : null;
const sites = s.sites.filter((x) => !only || x === only);
const nDays = Math.max(1, Math.min(Number(opt("days") ?? 7), s.days.length));
const num = (n) => n.toLocaleString("en-US");
const pad = (v, w) => String(v).padStart(w);
const tz = s.time_zone;
const when = (iso) =>
  iso ? new Date(iso).toLocaleString("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never";

const sum = (day, key) => sites.reduce((n, site) => n + (day.sites[site]?.[key] ?? 0), 0);

console.log(`Site traffic (${sites.join(" + ")}), New York time`);
console.log(`Counted ${when(s.generated_at)}; newest log line ${when(s.latest_log_at)}.\n`);

const lh = sites.reduce(
  (a, site) => ({ views: a.views + (s.last_hour.sites[site]?.views ?? 0), visitors: a.visitors + (s.last_hour.sites[site]?.visitors ?? 0) }),
  { views: 0, visitors: 0 },
);
console.log(`Last hour: ${num(lh.views)} views, ${num(lh.visitors)} visitors\n`);

// Days: one row each, a column per site.
const head = ["Day".padEnd(12), ...sites.map((x) => pad(x, 24)), pad("All views", 10), pad("All visitors", 13)];
console.log(head.join("  "));
for (const day of s.days.slice(0, nDays)) {
  const label = new Date(`${day.date}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
  const cells = sites.map((site) => {
    const d = day.sites[site];
    return pad(`${num(d.views)} views ${num(d.visitors)} vis`, 24);
  });
  console.log([label.padEnd(12), ...cells, pad(num(sum(day, "views")), 10), pad(num(sum(day, "visitors")), 13)].join("  "));
}
console.log("Visitors are counted once a day per site; the 'All' column adds the sites, so someone on both counts twice.");

// Today's top lists, per site.
const today = s.days[0];
for (const site of sites) {
  const d = today.sites[site];
  console.log(`\n${site} today: ${num(d.views)} views, ${num(d.visitors)} visitors, ${num(d.direct)} with no referrer`);
  const list = (title, rows) => {
    console.log(`  ${title}`);
    if (!rows.length) console.log("    none yet");
    for (const r of rows.slice(0, 10)) console.log(`    ${pad(num(r.count), 7)}  ${r.key}`);
  };
  list("Top pages", d.pages);
  list("Top referrers", d.referrers);
  list("Countries", d.countries);
}
