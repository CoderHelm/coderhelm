// Visit counts from the access logs (lambda/site-traffic, lib/site-traffic-stack.ts):
// the parser, the crawler filter, the salted visitor count, the day's
// counts, and the bucket that holds the raw lines.
//
//   npm test   (compiles with tsc, then runs node --test)

import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import { Template } from "aws-cdk-lib/assertions";
import { LOG_DAYS, LOG_FIELDS, SiteTrafficStack } from "../lib/site-traffic-stack";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const count = require(path.join(__dirname, "..", "..", "lambda", "site-traffic", "count.js"));

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";

/** One JSON log line, as standard logging v2 writes it (invented values). */
function line(over: Record<string, string> = {}): Record<string, string> {
  return {
    date: "2026-01-06",
    time: "15:04:05",
    "timestamp(ms)": String(Date.parse("2026-01-06T15:04:05Z")),
    "c-ip": "192.0.2.10",
    "cs-method": "GET",
    "cs-uri-stem": "/",
    "sc-status": "200",
    "sc-content-type": "text/html",
    "cs(Referer)": "-",
    "cs(User-Agent)": encodeURIComponent(CHROME),
    "x-host-header": "coderhelm.com",
    "c-country": "US",
    ...over,
  };
}

test("parses JSON lines and w3c lines alike", () => {
  const json = [JSON.stringify(line()), "", "{cut", JSON.stringify(line({ "cs-uri-stem": "/pricing/" }))].join("\n");
  const rows = count.parseLogText(json);
  assert.equal(rows.length, 2);
  assert.equal(rows[1]["cs-uri-stem"], "/pricing/");

  const w3c = [
    "#Version: 1.0",
    "#Fields: date time c-ip cs-method cs-uri-stem sc-status cs(User-Agent) x-host-header",
    ["2026-01-06", "15:04:05", "198.51.100.7", "GET", "/docs/", "304", "Mozilla/5.0%20(X11)", "docs.coderhelm.com"].join("\t"),
  ].join("\n");
  const [r] = count.parseLogText(w3c);
  const n = count.normalize(r);
  assert.equal(n.ts, Date.parse("2026-01-06T15:04:05Z"));
  assert.equal(n.status, 304);
  assert.equal(n.ua, "Mozilla/5.0 (X11)");
  assert.equal(n.host, "docs.coderhelm.com");
});

test("normalize decodes the user agent and referrer, and needs a time", () => {
  const n = count.normalize(line({ "cs(Referer)": "https%3A%2F%2Fnews.ycombinator.com%2Fitem%3Fid%3D1" }));
  assert.equal(n.ua, CHROME);
  assert.equal(n.referrer, "https://news.ycombinator.com/item?id=1");
  assert.equal(count.normalize({ "c-ip": "192.0.2.1" }), null);
});

test("crawlers, tools and empty user agents are left out; browsers stay", () => {
  for (const ua of [
    "",
    "-",
    "curl/8.4.0",
    "python-requests/2.31",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2)",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0 Safari/537.36",
    "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
    "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
    "facebookexternalhit/1.1",
  ]) {
    assert.equal(count.isBotAgent(ua), true, ua);
  }
  for (const ua of [CHROME, FIREFOX, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1"]) {
    assert.equal(count.isBotAgent(ua), false, ua);
  }
  assert.equal(count.isCrawlerFile("/robots.txt"), true);
  assert.equal(count.isCrawlerFile("/sitemap.xml"), true);
  assert.equal(count.isCrawlerFile("/sitemap-0.xml"), true);
  assert.equal(count.isCrawlerFile("/pricing/"), false);
});

test("only HTML page loads count as views", () => {
  const view = (over: Record<string, string>) => count.isPageView(count.normalize(line(over)));
  assert.equal(view({}), true);
  assert.equal(view({ "sc-status": "304", "sc-content-type": "-" }), true);
  assert.equal(view({ "cs-uri-stem": "/guide/index.html" }), true);
  assert.equal(view({ "cs-method": "HEAD" }), false);
  assert.equal(view({ "sc-status": "404" }), false);
  assert.equal(view({ "cs-uri-stem": "/_next/static/chunks/app-abc.js" }), false);
  assert.equal(view({ "cs-uri-stem": "/favicon.svg" }), false);
  assert.equal(view({ "cs-uri-stem": "/guide/index.txt" }), false);
  // The Markdown twin agents ask for has the page's path but is not HTML.
  assert.equal(view({ "sc-content-type": "text/markdown; charset=utf-8" }), false);
  assert.equal(count.pagePath("/guide/index.html"), "/guide/");
  assert.equal(count.pagePath("/guide"), "/guide/");
  assert.equal(count.pagePath("/"), "/");
});

test("referrer hosts drop www. and CoderHelm's own pages", () => {
  assert.equal(count.referrerHost("https://news.ycombinator.com/item?id=1"), "news.ycombinator.com");
  assert.equal(count.referrerHost("https://www.example.org/a"), "example.org");
  assert.equal(count.referrerHost("https://docs.coderhelm.com/guide/"), "");
  assert.equal(count.referrerHost("https://coderhelm.com/"), "");
  assert.equal(count.referrerHost("not a url"), "");
  assert.equal(count.referrerHost(""), "");
});

test("a visitor is a salted hash of IP and browser; another salt gives another hash", () => {
  const a = count.newSalt();
  const b = count.newSalt();
  assert.notDeepEqual(a, b);
  assert.equal(count.visitorKey(a, "192.0.2.10", CHROME), count.visitorKey(a, "192.0.2.10", CHROME));
  assert.notEqual(count.visitorKey(a, "192.0.2.10", CHROME), count.visitorKey(a, "192.0.2.10", FIREFOX));
  assert.notEqual(count.visitorKey(a, "192.0.2.10", CHROME), count.visitorKey(b, "192.0.2.10", CHROME));
  assert.ok(!count.visitorKey(a, "192.0.2.10", CHROME).includes("192.0.2.10"));
});

test("New York days and hours, and the UTC log folders a day can be in", () => {
  // 15:04 UTC on Jan 6 is 10:04 in New York (EST); 03:00 UTC is still Jan 5 there.
  assert.deepEqual(count.zoned(Date.parse("2026-01-06T15:04:05Z")), { date: "2026-01-06", hour: 10 });
  assert.deepEqual(count.zoned(Date.parse("2026-01-06T03:00:00Z")), { date: "2026-01-05", hour: 22 });
  assert.equal(count.dayBefore("2026-03-01"), "2026-02-28");
  const hours = count.utcHoursFor("2026-01-06");
  assert.ok(hours.includes("2026/01/06/05"));
  assert.ok(hours.includes("2026/01/07/05"));
  assert.ok(!hours.includes("2026/01/06/02"));
});

test("the day's counts: views, visitors, hours, pages, referrers, countries; crawlers out", () => {
  const at = (iso: string) => String(Date.parse(iso));
  const counter = new count.Counter({
    days: ["2026-01-06"],
    since: Date.parse("2026-01-06T16:30:00Z"),
    salt: count.newSalt(),
  });
  const rows = [
    // One visitor from Hacker News: the home page, then the docs.
    line({ "timestamp(ms)": at("2026-01-06T15:00:00Z"), "cs(Referer)": "https://news.ycombinator.com/item?id=1" }),
    line({ "timestamp(ms)": at("2026-01-06T15:01:00Z"), "x-host-header": "docs.coderhelm.com", "cs-uri-stem": "/guide/", "cs(Referer)": "https://coderhelm.com/" }),
    // The same visitor reloads the home page (a 304): one visitor, two views.
    line({ "timestamp(ms)": at("2026-01-06T15:02:00Z"), "sc-status": "304", "sc-content-type": "-" }),
    // A second visitor on another browser, typed in, from Germany, in the last hour.
    line({ "timestamp(ms)": at("2026-01-06T16:45:00Z"), "c-ip": "198.51.100.7", "cs(User-Agent)": encodeURIComponent(FIREFOX), "cs-uri-stem": "/pricing", "c-country": "DE" }),
    // www and .ai count as the site.
    line({ "timestamp(ms)": at("2026-01-06T16:50:00Z"), "c-ip": "203.0.113.5", "x-host-header": "www.coderhelm.ai" }),
    // Files are not views.
    line({ "timestamp(ms)": at("2026-01-06T15:00:01Z"), "cs-uri-stem": "/_next/static/css/a.css", "sc-content-type": "text/css" }),
    // A crawler with a browser's user agent that asked for robots.txt: none of its pages count.
    line({ "timestamp(ms)": at("2026-01-06T15:10:00Z"), "c-ip": "203.0.113.99", "cs-uri-stem": "/robots.txt", "sc-content-type": "text/plain" }),
    line({ "timestamp(ms)": at("2026-01-06T15:10:01Z"), "c-ip": "203.0.113.99", "cs-uri-stem": "/" }),
    // A named bot.
    line({ "timestamp(ms)": at("2026-01-06T15:11:00Z"), "c-ip": "203.0.113.98", "cs(User-Agent)": "Mozilla/5.0 (compatible; bingbot/2.0)" }),
    // Another day, and a host that is not ours.
    line({ "timestamp(ms)": at("2026-01-04T15:00:00Z") }),
    line({ "timestamp(ms)": at("2026-01-06T15:00:00Z"), "x-host-header": "d111111abcdef8.cloudfront.net" }),
  ];
  for (const r of rows) counter.add(r);
  const out = counter.finish();
  const site = out.days["2026-01-06"].sites["coderhelm.com"];
  const docs = out.days["2026-01-06"].sites["docs.coderhelm.com"];

  assert.equal(site.views, 4);
  assert.equal(site.visitors, 3);
  assert.equal(docs.views, 1);
  assert.equal(docs.visitors, 1);
  // 15:00 UTC is 10:00 in New York; 16:45 and 16:50 are 11:00.
  assert.deepEqual(site.hours[10], { hour: 10, views: 2, visitors: 1 });
  assert.deepEqual(site.hours[11], { hour: 11, views: 2, visitors: 2 });
  assert.deepEqual(site.pages, [{ key: "/", count: 3 }, { key: "/pricing/", count: 1 }]);
  assert.deepEqual(site.referrers, [{ key: "news.ycombinator.com", count: 1 }]);
  assert.equal(site.direct, 3);
  assert.deepEqual(site.countries, [{ key: "US", count: 3 }, { key: "DE", count: 1 }]);
  // A move from the site to the docs is not a referrer.
  assert.deepEqual(docs.referrers, []);
  assert.deepEqual(out.recent["coderhelm.com"], { views: 2, visitors: 2 });
  assert.deepEqual(out.recent["docs.coderhelm.com"], { views: 0, visitors: 0 });
  assert.equal(out.latestLogAt, "2026-01-06T16:50:00.000Z");

  // Only counts leave: no IP, no user agent, no hash.
  const text = JSON.stringify(out);
  for (const secret of ["192.0.2.10", "198.51.100.7", "Firefox", "Chrome"]) assert.ok(!text.includes(secret), secret);
  for (const r of rows) assert.ok(!text.includes(count.visitorKey(counter.salt, r["c-ip"], decodeURIComponent(r["cs(User-Agent)"]))));
});

test("the summary lists eight days, newest first, with empty days as zero", () => {
  const s = count.summary({
    now: Date.parse("2026-01-06T17:00:00Z"),
    today: "2026-01-06",
    dayFiles: { "2026-01-06": { sites: { "coderhelm.com": { views: 9, visitors: 4, hours: [], pages: [], referrers: [], countries: [], direct: 9 } } } },
    recent: { "coderhelm.com": { views: 2, visitors: 1 }, "docs.coderhelm.com": { views: 0, visitors: 0 } },
    latestLogAt: "2026-01-06T16:58:00.000Z",
  });
  assert.equal(s.days.length, 8);
  assert.equal(s.days[0].date, "2026-01-06");
  assert.equal(s.days[7].date, "2025-12-30");
  assert.equal(s.days[0].sites["coderhelm.com"].views, 9);
  assert.equal(s.days[0].sites["docs.coderhelm.com"].views, 0);
  assert.equal(s.days[1].counted, false);
  assert.equal(s.time_zone, "America/New_York");
  assert.equal(s.last_hour.sites["coderhelm.com"].views, 2);
});

function synth() {
  const app = new cdk.App();
  const env = { account: "111111111111", region: "us-east-1" };
  const holder = new cdk.Stack(app, "Sites", { env });
  const dist = (id: string) => cloudfront.Distribution.fromDistributionAttributes(holder, id, {
    distributionId: `E${id.toUpperCase()}TEST`,
    domainName: `${id}.cloudfront.net`,
  });
  const stack = new SiteTrafficStack(app, "Traffic", {
    env,
    stage: "test",
    sites: [
      { folder: "site", distribution: dist("site") },
      { folder: "docs", distribution: dist("docs") },
    ],
  });
  return Template.fromStack(stack);
}

test("the log bucket is private, encrypted, and deletes raw lines after 30 days", () => {
  const t = synth();
  assert.equal(LOG_DAYS, 30);
  t.hasResourceProperties("AWS::S3::Bucket", {
    BucketName: "coderhelm-test-site-logs",
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
    BucketEncryption: {
      ServerSideEncryptionConfiguration: [{ ServerSideEncryptionByDefault: { SSEAlgorithm: "AES256" } }],
    },
    OwnershipControls: { Rules: [{ ObjectOwnership: "BucketOwnerEnforced" }] },
  });
  const bucket = Object.values(t.findResources("AWS::S3::Bucket"))[0] as any;
  const rules = bucket.Properties.LifecycleConfiguration.Rules;
  const raw = rules.find((r: any) => r.Id === "raw-lines");
  assert.deepEqual({ prefix: raw.Prefix, days: raw.ExpirationInDays, status: raw.Status }, { prefix: "cloudfront/", days: 30, status: "Enabled" });
});

test("both distributions deliver JSON lines under cloudfront/, without cookies", () => {
  const t = synth();
  t.resourceCountIs("AWS::Logs::DeliverySource", 2);
  t.resourceCountIs("AWS::Logs::Delivery", 2);
  t.hasResourceProperties("AWS::Logs::DeliverySource", { LogType: "ACCESS_LOGS", Name: "coderhelm-test-site-access" });
  t.hasResourceProperties("AWS::Logs::DeliveryDestination", { OutputFormat: "json" });
  t.hasResourceProperties("AWS::Logs::Delivery", { S3SuffixPath: "docs/{yyyy}/{MM}/{dd}/{HH}" });
  assert.ok(!LOG_FIELDS.includes("cs(Cookie)"));
  for (const d of Object.values(t.findResources("AWS::Logs::Delivery")) as any[]) {
    assert.deepEqual(d.Properties.RecordFields, LOG_FIELDS);
  }
  // The delivery service may write only under cloudfront/.
  const policy = Object.values(t.findResources("AWS::S3::BucketPolicy"))[0] as any;
  const write = policy.Properties.PolicyDocument.Statement.find((s: any) => s.Sid === "CloudFrontLogDelivery");
  assert.deepEqual(write.Principal, { Service: "delivery.logs.amazonaws.com" });
  assert.match(JSON.stringify(write.Resource), /\/cloudfront\/\*/);
});

test("the counter runs every 15 minutes", () => {
  const t = synth();
  t.hasResourceProperties("AWS::Events::Rule", { ScheduleExpression: "rate(15 minutes)" });
  t.hasResourceProperties("AWS::Lambda::Function", { Handler: "index.handler", Runtime: "nodejs22.x" });
});
