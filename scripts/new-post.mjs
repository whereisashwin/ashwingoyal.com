#!/usr/bin/env node
// Start a new post: node scripts/new-post.mjs "Title of the post" [slug]
// Writes content/posts/<slug>.html with front matter stamped now; put the body (HTML) under it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [title, given] = process.argv.slice(2);
if (!title) { console.error('usage: node scripts/new-post.mjs "Title" [slug]'); process.exit(1); }
const slug = given || title.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
if (!slug || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) { console.error('could not make a slug from that; pass one: node scripts/new-post.mjs "Title" my-slug'); process.exit(1); }
const file = path.join(ROOT, "content/posts", slug + ".html");
if (fs.existsSync(file) || fs.existsSync(path.join(ROOT, "static", slug))) { console.error(slug + " is taken"); process.exit(1); }
const now = new Date().toISOString();
fs.writeFileSync(file, [
  "---",
  "title: " + JSON.stringify(title),
  "slug: " + JSON.stringify(slug),
  "published_at: " + JSON.stringify(now),
  "updated_at: " + JSON.stringify(now),
  "---",
  "<p>Write the post here, one paragraph per &lt;p&gt;.</p>",
  "",
].join("\n"));
console.log("created " + path.relative(process.cwd(), file) + " → https://www.ashwingoyal.com/" + slug + "/");
