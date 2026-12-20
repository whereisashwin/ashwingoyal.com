#!/usr/bin/env node
// Sanity checks on a built site (default _site/): every page a post or listing links to exists,
// every post in content/ was built, and the feeds and sitemaps parse. Exits non-zero on a problem.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(ROOT, process.argv[2] || "_site");
const HOST = /^https:\/\/www\.ashwingoyal\.com/;
const IGNORE = ["/webmentions/receive/"]; // Ghost-only endpoint named in every page's <head>; harmless
const problems = [];

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk(OUT);
const exists = (p) => {
  const f = path.join(OUT, decodeURIComponent(p));
  return fs.existsSync(p.endsWith("/") ? path.join(f, "index.html") : f) || fs.existsSync(path.join(f, "index.html"));
};

for (const f of files.filter((f) => f.endsWith(".html") && !f.includes(path.join("ghost", "api")))) {
  const html = fs.readFileSync(f, "utf8");
  for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    let p = url.replace(/&amp;/g, "&");
    if (HOST.test(p)) p = p.replace(HOST, "") || "/";
    else if (!p.startsWith("/") || p.startsWith("//")) continue;
    p = p.replace(/[?#].*$/, "");
    if (p && !IGNORE.includes(p) && !exists(p)) problems.push(path.relative(OUT, f) + " links to missing " + p);
  }
}

for (const f of fs.readdirSync(path.join(ROOT, "content/posts"))) {
  const slug = f.replace(/\.html$/, "");
  const page = path.join(OUT, slug, "index.html");
  if (!fs.existsSync(page)) problems.push("post " + slug + " was not built");
  else if (!fs.readFileSync(page, "utf8").includes('<link rel="canonical" href="https://www.ashwingoyal.com/' + slug + '/">')) problems.push("post " + slug + " was overwritten by something else");
}

for (const f of ["rss/index.html", "sitemap.xml", "sitemap-posts.xml", "sitemap-pages.xml"]) {
  const t = fs.readFileSync(path.join(OUT, f), "utf8");
  if (!t.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) problems.push(f + " is not XML");
  const open = (t.match(/<(item|url|sitemap)>/g) || []).length, close = (t.match(/<\/(item|url|sitemap)>/g) || []).length;
  if (open !== close) problems.push(f + " has unbalanced entries");
  if ((t.match(/<!\[CDATA\[/g) || []).length !== (t.match(/\]\]>/g) || []).length) problems.push(f + " has broken CDATA");
}
// every URL the sitemaps list must exist
for (const f of ["sitemap.xml", "sitemap-posts.xml", "sitemap-pages.xml"])
  for (const [, u] of fs.readFileSync(path.join(OUT, f), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g))
    if (!exists(u.replace(HOST, "") || "/")) problems.push(f + " lists missing " + u);
JSON.parse(fs.readFileSync(path.join(OUT, "ghost/api/content/search-index/posts/index.html"), "utf8"));
if (fs.readFileSync(path.join(OUT, "CNAME"), "utf8").trim() !== "www.ashwingoyal.com") problems.push("CNAME must say www.ashwingoyal.com");

if (problems.length) {
  problems.splice(0, problems.length, ...new Set(problems));
  console.error(problems.length + " problem(s):\n  " + [...new Set(problems)].slice(0, 50).join("\n  "));
  process.exit(1);
}
console.log("check ok: " + files.length + " files, every internal link resolves");
