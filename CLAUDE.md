# observed and noted (www.ashwingoyal.com)

The owner's blog. It used to run on Ghost 5.130 on a DigitalOcean droplet. It is now a static site
built from this repo and served free by GitHub Pages at the same domain and the same URLs. The owner
asks Claude for changes and doesn't edit files themselves.

## How it works

- `content/posts/<slug>.html`: one file per post. Front matter between `---` lines, one
  `key: <JSON value>` per line (strings are quoted), then the post body as HTML.
  The URL is `https://www.ashwingoyal.com/<slug>/`.
- `content/site.json`: site title, description, timezone (Asia/Kolkata, used for dates shown on pages), posts per page.
- `templates/`: cut from the pages Ghost rendered, with `{{PLACEHOLDERS}}`. Don't reformat them: whitespace is deliberate.
- `static/`: copied as-is. It holds the theme (`assets/`, `public/`), images (`content/images/`), the three
  standalone pages (`about/`, `baby-essentials/`, `essential-books/`: edit their `index.html` directly),
  `404.html`, `robots.txt`, `CNAME`, and the search box's author/tag index.
- `scripts/build.mjs`: zero-dependency Node build into `_site/`. It writes posts, the home page (every post),
  `/page/N/`, `/author/ashwin/…`, `/rss/`, `/author/ashwin/rss/`, the sitemaps, and the search index.
- `scripts/check.mjs`: fails if any internal link points nowhere, or if a feed or sitemap is malformed.
- `scripts/preview.mjs`: run by the workflow; if Pages has no custom domain yet, rewrites links for the
  `whereisashwin.github.io/ashwingoyal.com/` address and marks pages noindex. A no-op on www.ashwingoyal.com.
- The custom domain lives in the repo's Pages settings; `static/CNAME` is informational for Actions deploys.
  Changing the domain there does not redeploy: re-run the workflow afterwards so the preview rewrite switches off.
- `.github/workflows/deploy.yml`: on every push to `main` it builds, checks and publishes to GitHub Pages.

## Common requests

- **New post:** `node scripts/new-post.mjs "Title"` (an optional second argument sets the slug), then write the
  body as HTML paragraphs (`<p>…</p>`, `<h2>`, `<ul>`, `<blockquote>`, `<em>`, `<strong>`, `<a>` all fine).
  Ghost titles are sentence case and lower-cased by CSS. Set `published_at` to a past ISO time to backdate.
- **Edit a post:** change the body or title in its file and bump `updated_at` to now (this feeds the sitemap and search index).
- **Unpublish a post:** delete its file. Its URL will then 404, so ask first.
- **Never rename a slug** of a published post without asking: that changes its URL and breaks links.
- Write characters directly (— ’ … é) rather than named entities; the build rejects entity names it doesn't know.
- There are no drafts or scheduling: any file in `content/posts/` is published on the next push, even with a future date.
  Keep drafts out of the folder, and give each post its own `published_at` (times must include `Z` or an offset like `+05:30`).
- Slugs are lowercase letters, digits and hyphens. `rss`, `feed`, `page`, `author`, `ghost`, `amp` and a few others are reserved.
- **Images:** put them under `static/content/images/YYYY/MM/` and reference them as `/content/images/...`.
- Before committing, run `node scripts/build.mjs && node scripts/check.mjs`. Then commit to `main` and push, and the site updates in a minute or two.

## Fidelity notes

The generator was checked against a full crawl of the Ghost site: all 395 files matched byte for byte, apart from
build timestamps. The odd-looking rules in `build.mjs` (50-word excerpts counted the way `downsize` counts them,
`/page/2/` repeating the first 16 posts, the home list breaking every 100 cards, RSS entity encoding) reproduce
what Ghost did. Keep them. Three old posts carry an `excerpt:` line holding Ghost's exact excerpt, because
their list or heading markup produced a slightly different plain text. New posts don't need one.

Aliases Ghost answered with redirects are served as static files: `/feed/` and `/rss.xml` (copies of the feed),
and `/page/1/`, `/author/ashwin/page/1/`, `/amp/` (pages that forward). GitHub Pages serves `/rss/` as text/html;
feed readers cope, and the URL must not change.

Ghost features not carried over: the admin editor, members/newsletters (already off), comments (already off),
and the `/ghost/` admin URLs. The hidden search button still works because its index is published at the same path.
