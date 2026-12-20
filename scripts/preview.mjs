#!/usr/bin/env node
// Rewrites a built site so it works from a GitHub Pages preview address
// (https://whereisashwin.github.io/ashwingoyal.com/) before the custom domain is set:
//   node scripts/preview.mjs _site https://whereisashwin.github.io/ashwingoyal.com
// Links that pointed at https://www.ashwingoyal.com/ or at the site root now point at the preview,
// and every page asks search engines not to index it. With the production address it does nothing.
import fs from "node:fs";
import path from "node:path";

const [dir, base] = process.argv.slice(2);
const PROD = "https://www.ashwingoyal.com";
if (!dir || !base) { console.error("usage: node scripts/preview.mjs <built-dir> <base-url>"); process.exit(1); }
const to = base.replace(/\/$/, "");
if (to === PROD) { console.log("production address: nothing to rewrite"); process.exit(0); }
const prefix = new URL(to).pathname.replace(/\/$/, ""); // "/ashwingoyal.com"

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
let n = 0;
for (const f of walk(dir)) {
  if (!/\.(html|xml|css|js|json)$/.test(f) && !f.endsWith("CNAME")) continue;
  let t = fs.readFileSync(f, "utf8"), o = t;
  t = t.split(PROD + "/").join(to + "/").split(PROD + '"').join(to + '/"').split("//www.ashwingoyal.com/").join(to.replace(/^https:/, "") + "/");
  // root-relative attributes and srcset entries: "/x" → "/ashwingoyal.com/x" (not "//host")
  t = t.replace(/((?:href|src|action|data-src)=")\/(?!\/)/g, "$1" + prefix + "/");
  t = t.replace(/(srcset="[^"]*")/g, (m) => m.replace(/(^srcset="|,\s*)\/(?!\/)/g, "$1" + prefix + "/"));
  if (f.endsWith(".css")) t = t.replace(/url\((["']?)\/(?!\/)/g, "url($1" + prefix + "/");
  if (f.endsWith(".html") && t.includes("<head>")) t = t.replace("<head>", '<head>\n    <meta name="robots" content="noindex, nofollow">');
  if (t !== o) { fs.writeFileSync(f, t); n++; }
}
if (fs.existsSync(path.join(dir, "CNAME"))) fs.rmSync(path.join(dir, "CNAME"));
console.log("preview: rewrote " + n + " files for " + to + "/ (marked noindex)");
