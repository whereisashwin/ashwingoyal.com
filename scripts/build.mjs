#!/usr/bin/env node
// Builds the static site into _site/ from content/posts/*.html, templates/ and static/.
// No dependencies: run with `node scripts/build.mjs`.
//
// The templates were cut from the pages Ghost 5.130 rendered with this site's theme, so the
// output matches what the old Ghost server sent, URL for URL. See CLAUDE.md for how to add a post.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(ROOT, process.argv[2] || "_site");
// The output directory is wiped first, so never let it be the repo or anything holding sources.
if (OUT === ROOT || ROOT.startsWith(OUT + path.sep) || ["content", "templates", "static", "scripts", ".git", ".github"].some((d) => (OUT + path.sep).startsWith(path.join(ROOT, d) + path.sep)))
  throw new Error("refusing to build into " + OUT + ": it would delete source files");
const SITE = JSON.parse(fs.readFileSync(path.join(ROOT, "content/site.json"), "utf8"));
const BASE = SITE.url; // https://www.ashwingoyal.com/
const TZ = SITE.timezone; // dates on the page are shown in this zone, as Ghost did
const NOW = process.env.BUILD_TIME ? new Date(process.env.BUILD_TIME) : new Date();

const tpl = (name) => fs.readFileSync(path.join(ROOT, "templates", name), "utf8");
const fill = (t, vars) => t.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));

// ---------- escaping, exactly as Ghost's helpers do it ----------
// Handlebars' escapeExpression ({{title}}, meta tags, structured data)
const hbs = (s) => String(s).replace(/[&<>"'`=]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;", "`": "&#x60;", "=": "&#x3D;" }[c]));
// lodash _.escape ({{excerpt}} on cards)
const lodash = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- content ----------
const RESERVED = ["rss", "feed", "page", "author", "ghost", "amp", "content", "assets", "public", "tag", "p"];
function parsePost(file) {
  const raw = fs.readFileSync(file, "utf8");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) throw new Error(file + ": missing front matter");
  const meta = {};
  for (const line of m[1].split("\n")) {
    if (!line.trim()) continue;
    const i = line.indexOf(":");
    const key = line.slice(0, i).trim();
    try { meta[key] = JSON.parse(line.slice(i + 1).trim()); }
    catch (e) { throw new Error(file + ": front matter line for '" + key + "' must be a JSON value (quote strings)"); }
  }
  for (const k of ["title", "slug", "published_at"]) if (!meta[k]) throw new Error(file + ": front matter needs " + k);
  for (const k of ["published_at", "updated_at"])
    if (meta[k] && (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(meta[k]) || isNaN(new Date(meta[k]))))
      throw new Error(file + ": " + k + " must be an ISO time with Z or an offset, like 2026-12-20T09:00:00+05:30");
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(meta.slug)) throw new Error(file + ": slug must be lowercase letters, digits and single hyphens");
  if (RESERVED.includes(meta.slug)) throw new Error(file + ": slug '" + meta.slug + "' is used by the site itself");
  meta.html = raw.slice(m[0].length).replace(/\n+$/, "");
  meta.updated_at = meta.updated_at || meta.published_at;
  meta.id = meta.id || meta.slug;
  return meta;
}

const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", mdash: "\u2014", ndash: "\u2013", hellip: "\u2026",
  lsquo: "\u2018", rsquo: "\u2019", ldquo: "\u201c", rdquo: "\u201d", copy: "\u00a9", reg: "\u00ae", trade: "\u2122",
  times: "\u00d7", middot: "\u00b7", bull: "\u2022", deg: "\u00b0", eacute: "\u00e9", rarr: "\u2192", larr: "\u2190",
  frac12: "\u00bd", frac14: "\u00bc", frac34: "\u00be", euro: "\u20ac", pound: "\u00a3", laquo: "\u00ab", raquo: "\u00bb",
};
// Entities in post HTML; an unknown name fails the build rather than leaking "&foo;" into excerpts and feeds.
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
  if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
  const c = ENTITIES[e] ?? ENTITIES[e.toLowerCase()];
  if (c === undefined) throw new Error("unknown HTML entity " + m + ": write the character itself");
  return c;
});
// a tag (quote-aware, so "a > b" in an attribute doesn't end it) or a comment
const TAG = /<!--[\s\S]*?-->|<(?:[^>"']|"[^"]*"|'[^']*')+>/g;
// Ghost's plaintext: block elements become paragraphs separated by a blank line.
function plaintext(html) {
  let s = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|h[1-6]|blockquote|li|figure|figcaption|pre|div|ul|ol|hr)>/gi, "$&\n\n")
    .replace(/<hr\s*\/?>/gi, "\n\n")
    .replace(TAG, "");
  s = decode(s).replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n");
  return s.trim();
}
const excerptOf = (p) => p.custom_excerpt || p.excerpt || plaintext(p.html).slice(0, 500);
// Ghost's {{excerpt}} and meta descriptions keep the first 50 words, counted the way the
// `downsize` library counts them: letters, digits, '-' and ASCII "'" make words, so a curly
// apostrophe splits "I’m" in two. The cut lands just after the 50th word ends, then is trimmed.
const WORD = /[\p{L}\p{M}0-9\-']/iu; // \p{M} keeps Devanagari vowel signs inside their word
function words(text, n = 50) {
  let out = "", inWord = false, count = 0;
  for (let i = 0; i < text.length; i++) {
    if (count >= n) break;
    const w = WORD.test(text[i]);
    if (w !== inWord) { inWord = w; if (!w) count++; }
    out += text[i];
  }
  return out.trim();
}

// Ghost's reading time: words at 275 a minute, rounded; the theme shows it from 1 minute up.
function readingMinutes(html) {
  const text = html.replace(/<(.|\n)*?>/g, " ");
  const n = (text.match(/[a-zA-Z\u00C0-\u00FF0-9_\u0392-\u03c9\u0410-\u04F9]+|[\u4E00-\u9FFF\u3400-\u4dbf\uf900-\ufaff\u3040-\u309f\uac00-\ud7af]+/g) || []).length;
  const images = (html.match(/<img/g) || []).length;
  let seconds = (n / 275) * 60;
  for (let i = 12; i > 12 - images; i--) seconds += Math.max(i, 3);
  return Math.round(seconds / 60);
}

// ---------- dates ----------
const ymd = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const label = (iso) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, year: "numeric", month: "short", day: "numeric" }).format(new Date(iso));
const utc = (iso) => new Date(iso).toISOString();
const rfc822 = (iso) => new Date(iso).toUTCString();

// ---------- output ----------
function write(rel, body) {
  const f = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, body);
}
function copyDir(src, dst) {
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else { fs.mkdirSync(dst, { recursive: true }); fs.copyFileSync(s, d); }
  }
}

// ---------- build ----------
fs.rmSync(OUT, { recursive: true, force: true });
copyDir(path.join(ROOT, "static"), OUT);

const posts = fs.readdirSync(path.join(ROOT, "content/posts"))
  .filter((f) => f.endsWith(".html"))
  .map((f) => parsePost(path.join(ROOT, "content/posts", f)))
  .sort((a, b) => new Date(b.published_at) - new Date(a.published_at) || (a.id < b.id ? 1 : -1)); // newest first; same instant: later-created first, as Ghost's pages did
const seen = new Set();
for (const p of posts) {
  if (seen.has(p.slug)) throw new Error("duplicate slug " + p.slug);
  if (fs.existsSync(path.join(ROOT, "static", p.slug))) throw new Error("slug " + p.slug + " clashes with a static page");
  seen.add(p.slug);
  p.url = BASE + p.slug + "/";
  p.excerptText = excerptOf(p);
}

const CARD = fs.readFileSync(path.join(ROOT, "templates/card.html"), "utf8");
const card = (p, tag) => fill(CARD, {
  SLUG: p.slug,
  TAG: tag ? '                <p class="gh-card-tag">' + tag + "</p>\n" : "",
  TITLE: hbs(p.title),
  EXCERPT: words(lodash(p.excerptText)), // Ghost escapes first, then counts, so &quot; counts as a word
  DATE_YMD: ymd(p.published_at),
  DATE_LABEL: label(p.published_at),
});

// posts
const POST = tpl("post.html"), PREV = tpl("prev-wrap.html"), NEXT = tpl("next-wrap.html");
posts.forEach((p, i) => {
  // Ghost's prev/next: "Previous" is the newest other post published at or before this one,
  // "Next" the oldest post published strictly after it.
  const t = +new Date(p.published_at);
  const older = posts.find((q) => q !== p && +new Date(q.published_at) <= t);
  const newer = [...posts].reverse().find((q) => +new Date(q.published_at) > t);
  const prevnext = (older ? fill(PREV, { CARD: card(older, "Previous") }) : "") + (newer ? fill(NEXT, { CARD: card(newer, "Next") }) : "");
  const desc = p.meta_description || words(p.excerptText);
  write(p.slug + "/index.html", fill(POST, {
    TITLE_TEXT: hbs(p.meta_title || p.title),
    TITLE_ATTR: hbs(p.og_title || p.title),
    TITLE_JSON: JSON.stringify(hbs(p.title)).slice(1, -1),
    TITLE_HTML: hbs(p.title),
    DESC_ATTR: hbs(p.og_description || desc),
    DESC_JSON: JSON.stringify(hbs(p.meta_description || p.excerptText)).slice(1, -1),
    URL: p.url,
    PUBLISHED_ISO: utc(p.published_at),
    UPDATED_ISO: utc(p.updated_at),
    DATE_YMD: ymd(p.published_at),
    DATE_LABEL: label(p.published_at),
    READING: readingMinutes(p.html) > 0
      ? '                            <span class="gh-article-meta-length"><span class="bull">\u2014</span> ' + readingMinutes(p.html) + " min read</span>\n"
      : "",
    BODY: p.html,
    PREVNEXT: prevnext,
  }));
});

// listings: home shows every post; /page/2/ repeats the first page's 16 and adds the next 16
// (a quirk of the theme that Ghost served); /page/N/ for N≥3 and the author pages are plain pages of 16.
const PER = SITE.posts_per_page;
// Ghost's paginated queries broke publish-time ties the other way round (lower id first).
const paged = [...posts].sort((a, b) => new Date(b.published_at) - new Date(a.published_at) || (a.id < b.id ? -1 : 1));
const pages = Math.max(1, Math.ceil(posts.length / PER));
const relLinks = (t, prefix, n) => {
  const prev = n === 2 ? BASE + prefix : BASE + prefix + "page/" + (n - 1) + "/";
  return t.replace(/    <link rel="prev" href="[^"]*">\n/, n > 1 ? '    <link rel="prev" href="' + prev + '">\n' : "")
    .replace(/    <link rel="next" href="[^"]*">\n/, n < pages ? '    <link rel="next" href="' + BASE + prefix + "page/" + (n + 1) + '/">\n' : "");
};
const HOME = tpl("home.html");
// Ghost fetched the home list 100 posts at a time, which left a line break between batches.
write("index.html", relLinks(fill(HOME, { CARDS: posts.map((p, i) => (i && i % 100 === 0 ? "\n" : "") + card(p)).join("") }), "", 1));
const PAGED = tpl("paged.html"), APAGED = tpl("author-paged.html"), AUTHOR = tpl("author.html");
const SEP = "                                ";
for (let n = 2; n <= pages; n++) {
  const slice = n === 2 ? paged.slice(0, 2 * PER) : paged.slice((n - 1) * PER, n * PER);
  let html = fill(PAGED, { CARDS: slice.map((p) => card(p)).join("                        "), PAGE: String(n) });
  if (n === 2) { // page 2 printed the first page's posts with wider indentation, then its own
    const first = slice.slice(0, PER).map((p) => card(p)).join(SEP), rest = slice.slice(PER).map((p) => card(p)).join("                        ");
    html = html.replace(/<div class="gh-feed">\s*[\s\S]*<\/article>/, () => '<div class="gh-feed">\n\n\n' + SEP + first + (rest ? "                        " + rest : ""));
  }
  write("page/" + n + "/index.html", relLinks(html, "", n));
}
for (let n = 1; n <= pages; n++) {
  const cards = paged.slice((n - 1) * PER, n * PER).map((p) => card(p)).join("                        ");
  const t = n === 1 ? AUTHOR : APAGED;
  write("author/" + SITE.author.slug + "/" + (n === 1 ? "" : "page/" + n + "/") + "index.html",
    relLinks(fill(t, { CARDS: cards, PAGE: String(n) }), "author/" + SITE.author.slug + "/", n));
}

// Ghost redirected these; a static host can't, so leave a page that forwards (and tells search engines where the page lives).
const forward = (to) => '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Redirecting…</title><link rel="canonical" href="' + to +
  '"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=' + to + '"></head><body><a href="' + to + '">' + to + "</a></body></html>\n";
write("page/1/index.html", forward(BASE));
write("author/" + SITE.author.slug + "/page/1/index.html", forward(BASE + "author/" + SITE.author.slug + "/"));
write("amp/index.html", forward(BASE));

// RSS: the 15 newest posts, as Ghost's feed did. Ghost ran each post's HTML through cheerio,
// which writes quotes, apostrophes and every non-ASCII character as entities, and cut the
// <description> at 50 words of that HTML with `downsize`.
const encodeXML = (s) => s.replace(/[&<>"']|[^\x00-\x7f]/gu, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c] || "&#x" + c.codePointAt(0).toString(16).toUpperCase() + ";"));
function cheerioHtml(html) {
  return html.replace(new RegExp("(" + TAG.source + ")|([^<]+|<)", "g"), (m, tag, text) => {
    if (text !== undefined) return encodeXML(decode(text));
    if (tag.startsWith("<!--")) return tag;
    return tag.replace(/(\s[\w:-]+=)"([^"]*)"/g, (mm, k, v) => k + '"' + decode(v).replace(/[&"]|[^\x00-\x7f]/gu, (c) => ({ "&": "&amp;", '"': "&quot;" }[c] || "&#x" + c.codePointAt(0).toString(16).toUpperCase() + ";")) + '"');
  });
}
// downsize(html, {words: 50}) — the tag-aware word cut Ghost used.
const VOID = ["area", "base", "br", "col", "command", "embed", "hr", "img", "input", "keygen", "link", "meta", "param", "source", "track", "wbr"];
function downsizeHtml(text, limit = 50) {
  const tagName = (t) => ((t || "").match(/<\/*([a-z0-9:\-_]+)/i) || [])[1] || null;
  const stack = []; let state = 0, buf = "", out = "", count = 0, inWord = false;
  const tick = (ch) => { const w = WORD.test(ch); if (w !== inWord) { inWord = w; if (!w) count++; } };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (state !== 0) buf += ch;
    let handled = false;
    if (ch === "<") {
      if (state === 0 && /[a-z0-9\-_/!]/.test(text[i + 1] || "")) {
        if (count >= limit) break;
        state = 1; buf += ch;
      }
    } else if (ch === '"') {
      if (state === -1) state = 1; else if (state !== -2 && state !== 0) state = -1;
    } else if (ch === "'") {
      if (state === -2) state = 1; else if (state !== -1 && state !== 0) state = -2;
    } else if (ch === ">" && state === 1) {
      state = 0; out += buf;
      const name = tagName(buf);
      if (/<\s*\//.test(buf)) { if (tagName(stack[stack.length - 1]) === name) stack.pop(); }
      else if (!VOID.includes(name) && !/\/\s*>$/.test(buf)) stack.push(buf);
      buf = "";
      if (count < limit) { tick(""); handled = true; }
    }
    if (handled) continue;
    if (state === 0) {
      if (count >= limit) break;
      tick(ch);
      out += ch;
    }
  }
  out = out.trim() + buf;
  while (stack.length) { const n = tagName(stack.pop()); if (n) out += "</" + n + ">"; }
  return out;
}
// CDATA can't contain "]]>", so split it the way Ghost's feed library did.
const cdata = (s) => "<![CDATA[" + String(s).replace(/]]>/g, "]]]]><![CDATA[>") + "]]>";
function rss(title, selfUrl) {
  const items = posts.slice(0, 15).map((p) => {
    const html = cheerioHtml(p.html);
    return "<item><title>" + cdata(p.title) + "</title>" +
      "<description>" + cdata(p.custom_excerpt || p.meta_description || downsizeHtml(html)) + "</description>" +
      "<link>" + p.url + "</link><guid isPermaLink=\"false\">" + p.id + "</guid>" +
      "<dc:creator><![CDATA[" + SITE.author.name + "]]></dc:creator>" +
      "<pubDate>" + rfc822(p.published_at) + "</pubDate>" +
      "<content:encoded>" + cdata(html) + "</content:encoded></item>";
  }).join("");
  return '<?xml version="1.0" encoding="UTF-8"?><rss xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:atom="http://www.w3.org/2005/Atom" version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>' +
    "<title><![CDATA[" + title + "]]></title><description><![CDATA[" + SITE.description + "]]></description>" +
    "<link>" + BASE + "</link><image><url>" + BASE + "favicon.png</url><title>" + title + "</title><link>" + BASE + "</link></image>" +
    "<generator>Ghost 5.130</generator><lastBuildDate>" + NOW.toUTCString() + "</lastBuildDate>" +
    '<atom:link href="' + selfUrl + '" rel="self" type="application/rss+xml"/><ttl>60</ttl>' + items + "</channel></rss>";
}
write("rss/index.html", rss(SITE.title, BASE + "rss/"));
write("feed/index.html", rss(SITE.title, BASE + "rss/")); // Ghost redirected /feed/ to /rss/; GitHub Pages can't redirect, so serve the feed itself
write("rss.xml", rss(SITE.title, BASE + "rss/")); // same feed with an XML file type, for readers that insist
write("author/" + SITE.author.slug + "/rss/index.html", rss(SITE.author.name + " - " + SITE.title, BASE + "author/" + SITE.author.slug + "/rss/"));

// sitemaps
const SM = '<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet type="text/xsl" href="//www.ashwingoyal.com/sitemap.xsl"?>';
const URLSET = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">';
const byUpdated = [...posts].sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at));
const postsLastmod = utc(byUpdated[0].updated_at);
write("sitemap-posts.xml", SM + URLSET + byUpdated.map((p) => "<url><loc>" + p.url + "</loc><lastmod>" + utc(p.updated_at) + "</lastmod></url>").join("") + "</urlset>");
const pagesXml = fs.readFileSync(path.join(ROOT, "templates/sitemap-pages.xml"), "utf8").replace("{{NOW}}", NOW.toISOString());
write("sitemap-pages.xml", pagesXml);
const authorLastmod = SITE.author.updated_at && SITE.author.updated_at > postsLastmod ? SITE.author.updated_at : postsLastmod;
write("sitemap-authors.xml", SM + URLSET + "<url><loc>" + BASE + "author/" + SITE.author.slug + "/</loc><lastmod>" + authorLastmod + "</lastmod></url></urlset>");
write("sitemap.xml", SM + '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
  "<sitemap><loc>" + BASE + "sitemap-pages.xml</loc><lastmod>" + NOW.toISOString() + "</lastmod></sitemap>" +
  "<sitemap><loc>" + BASE + "sitemap-posts.xml</loc><lastmod>" + postsLastmod + "</lastmod></sitemap>" +
  "<sitemap><loc>" + BASE + "sitemap-authors.xml</loc><lastmod>" + authorLastmod + "</lastmod></sitemap></sitemapindex>");

// the index Ghost's search box downloads (served from the same path, so the search script still works)
write("ghost/api/content/search-index/posts/index.html", JSON.stringify({
  posts: [...posts].sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)).map((p) => ({ id: p.id, slug: p.slug, title: p.title, excerpt: p.excerptText, url: p.url, updated_at: p.updated_at, visibility: "public" })),
}));

console.log("built " + posts.length + " posts, " + pages + " listing pages into " + path.relative(process.cwd(), OUT) + "/");
