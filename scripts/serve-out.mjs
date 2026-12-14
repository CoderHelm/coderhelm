#!/usr/bin/env node
// Serves out/ the way CloudFront serves coderhelm.com (infra/lib/frontend-stack.ts):
// /a/ and /a open /a/index.html, `Accept: text/markdown` gets the page's .md
// twin, and a page path the build does not have gets errors/404.html with a
// 404 status. Files are served as they are; a missing one is a plain 404.
// For the e2e tests: node scripts/serve-out.mjs <port>

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "out");
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 4620);
const TYPES = {
  ".html": "text/html; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".json": "application/json", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg",
  ".webp": "image/webp", ".avif": "image/avif", ".svg": "image/svg+xml", ".xml": "application/xml",
  ".woff2": "font/woff2", ".ico": "image/x-icon",
};

const isFile = (f) => fs.existsSync(f) && fs.statSync(f).isFile();

function send(res, status, file) {
  res.writeHead(status, { "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}

http
  .createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const notFound = path.join(OUT, "errors", "404.html");
    if (url.includes("..")) return send(res, 404, notFound);
    const isPage = url.endsWith("/") || !path.extname(url);
    if (!isPage) {
      const file = path.join(OUT, url);
      if (isFile(file)) return send(res, 200, file);
      res.writeHead(404, { "Content-Type": "text/plain" });
      return res.end("Not Found");
    }
    const dir = url.endsWith("/") ? url : `${url}/`;
    const page = path.join(OUT, dir, "index.html");
    const nextOwn = ["/404/", "/_not-found/", "/errors/"].some((p) => dir.startsWith(p));
    if (nextOwn || !isFile(page)) return send(res, 404, notFound);
    if ((req.headers.accept ?? "").includes("text/markdown")) {
      const trimmed = dir.replace(/\/+$/, "");
      const md = path.join(OUT, trimmed === "" ? "index.md" : `${trimmed}.md`);
      if (isFile(md)) return send(res, 200, md);
    }
    send(res, 200, page);
  })
  .listen(PORT, () => console.log(`serving out/ on http://localhost:${PORT}`));
