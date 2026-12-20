# observed and noted (www.ashwingoyal.com)

The owner's blog. It used to run on Ghost 5.130 on a DigitalOcean droplet. It is now a static site
built from this repo and served free by GitHub Pages at the same domain and the same URLs. The owner
asks Claude for changes and doesn't edit files themselves.

## How it works

- `content/posts/<slug>.html`: one file per post. Front matter between `---` lines, one
  `key: <JSON value>` per line (strings are quoted), then the post body as HTML.
  The URL is `https://www.ashwingoyal.com/<slug>/`.
- `content/site.json`: site title, description, timezone (Asia/Kolkata, used for dates shown on pages).
- `templates/`: cut from the pages Ghost rendered, with `{{PLACEHOLDERS}}`. Don't reformat them: whitespace is deliberate.
- `static/`: copied as-is. It holds the theme (`assets/`, `public/`), images (`content/images/`), the two
  standalone pages (`baby-essentials/`, `essential-books/`: edit their `index.html` directly),
  `404.html`, `robots.txt`, `CNAME`, and the search box's author/tag index.
- `scripts/build.mjs`: zero-dependency Node build into `_site/`. It writes posts, `/archive/` (every post, the
  old Ghost home list), the home page (`templates/home.html`, a hand-written page copied as-is), the sitemaps,
  and the search index.
- `scripts/check.mjs`: fails if any internal link or sitemap URL points nowhere, or if a sitemap is malformed.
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
- Slugs are lowercase letters, digits and hyphens. `archive`, `ghost`, `content`, `assets` and `public` are reserved.
- **Images:** put them under `static/content/images/YYYY/MM/` and reference them as `/content/images/...`.
- Before committing, run `node scripts/build.mjs && node scripts/check.mjs`. Then commit to `main` and push, and the site updates in a minute or two.

## Fidelity notes

Before the December 2026 trim (below), the generator was checked against a full crawl of the Ghost site: all 395 files matched byte for byte, apart from
build timestamps. The odd-looking rules in `build.mjs` (50-word excerpts counted the way `downsize` counts them,
the archive list breaking every 100 cards) reproduce
what Ghost did. Keep them. Three old posts carry an `excerpt:` line holding Ghost's exact excerpt, because
their list or heading markup produced a slightly different plain text. New posts don't need one.

Trimmed on purpose in December 2026, so these Ghost URLs now 404: `/about/`, the `/page/N/` and
`/author/ashwin/…` listings, every feed (`/rss/`, `/feed/`, `/rss.xml`) and `/amp/`. The post list that was the
home page now lives at `/archive/`, and the home page is a short placeholder (`templates/home.html`, plain HTML
and inline CSS: edit it directly). The sitemaps list the home page, `/archive/`, the two standalone pages and every post.

Ghost features not carried over: the admin editor, members/newsletters (already off), comments (already off),
and the `/ghost/` admin URLs. The hidden search button still works because its index is published at the same path.
