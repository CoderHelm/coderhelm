"use strict";
// Every 15 minutes: read the sites' access logs (LOG_PREFIX/<site or docs>/yyyy/MM/dd/HH/)
// and write the counts (count.js) to COUNTS_PREFIX in the same bucket:
//   counts/days/<yyyy-mm-dd>.json   one New York day, both sites
//   counts/summary.json             the last 8 days and the last hour
// Today is counted again on every run; yesterday too until 06:00 New York
// time, for lines that arrive late. Nothing here logs or writes an IP, a
// user agent or a hash.

const zlib = require("node:zlib");
const { S3Client, ListObjectsV2Command, GetObjectCommand, PutObjectCommand } = require("@aws-sdk/client-s3");
const count = require("./count");

const s3 = new S3Client({});
const BUCKET = process.env.BUCKET;
const LOG_PREFIX = process.env.LOG_PREFIX || "cloudfront/";
const COUNTS_PREFIX = process.env.COUNTS_PREFIX || "counts/";
/** Until this New York hour, yesterday is counted again too. */
const LATE_HOURS = 6;

async function listKeys(prefix) {
  const keys = [];
  let token;
  do {
    const page = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: prefix, ContinuationToken: token }));
    for (const o of page.Contents || []) keys.push(o.Key);
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return keys;
}

async function readBytes(key) {
  const res = await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: key }));
  const body = Buffer.from(await res.Body.transformToByteArray());
  // gzip starts 1f 8b.
  return body.length > 2 && body[0] === 0x1f && body[1] === 0x8b ? zlib.gunzipSync(body) : body;
}

async function readJson(key) {
  try {
    return JSON.parse((await readBytes(key)).toString("utf8"));
  } catch (err) {
    if (err && (err.name === "NoSuchKey" || err.$metadata?.httpStatusCode === 404)) return null;
    throw err;
  }
}

async function writeJson(key, value) {
  await s3.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: key,
      Body: JSON.stringify(value),
      ContentType: "application/json",
      CacheControl: "no-store",
    }),
  );
}

/** Runs `fn` over `items`, `limit` at a time. */
async function each(items, limit, fn) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) await fn(items[next++]);
  });
  await Promise.all(workers);
}

exports.handler = async () => {
  const now = Date.now();
  const { date: today, hour } = count.zoned(now);
  const yesterday = count.dayBefore(today);
  const yesterdayFile = await readJson(`${COUNTS_PREFIX}days/${yesterday}.json`);
  const days = [today];
  if (hour < LATE_HOURS || !yesterdayFile) days.push(yesterday);

  // Every hour folder those days (and the last hour) can be in.
  const folders = new Set();
  for (const d of days) for (const f of count.utcHoursFor(d)) folders.add(f);
  for (let h = 0; h <= 2; h++) folders.add(count.hourFolder(now - h * 3600000));
  const keys = [];
  await each(
    [...folders].flatMap((f) => count.SITES.map((site) => `${LOG_PREFIX}${count.LOG_FOLDER[site]}/${f}/`)),
    8,
    async (prefix) => keys.push(...(await listKeys(prefix))),
  );

  const counter = new count.Counter({ days, since: now - 3600000, salt: count.newSalt() });
  let lines = 0;
  await each(keys, 16, async (key) => {
    for (const row of count.parseLogText((await readBytes(key)).toString("utf8"))) {
      counter.add(row);
      lines++;
    }
  });
  const result = counter.finish();

  const dayFiles = {};
  for (const d of days) {
    dayFiles[d] = { ...result.days[d], generated_at: new Date(now).toISOString() };
    await writeJson(`${COUNTS_PREFIX}days/${d}.json`, dayFiles[d]);
  }
  for (let i = 0; i < 8; i++) {
    const d = count.dayBefore(today, i);
    if (!dayFiles[d]) dayFiles[d] = (d === yesterday ? yesterdayFile : await readJson(`${COUNTS_PREFIX}days/${d}.json`)) || undefined;
  }
  const prev = await readJson(`${COUNTS_PREFIX}summary.json`);
  const latestLogAt = result.latestLogAt || (prev && prev.latest_log_at) || null;
  await writeJson(
    `${COUNTS_PREFIX}summary.json`,
    count.summary({ now, today, dayFiles, recent: result.recent, latestLogAt }),
  );
  // Counts of work only: no visitor data.
  console.log(JSON.stringify({ days, files: keys.length, lines, latest_log_at: latestLogAt }));
  return { files: keys.length, lines };
};
