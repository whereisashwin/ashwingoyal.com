# observed and noted

Source of [www.ashwingoyal.com](https://www.ashwingoyal.com/), everyday observations, plainly noted.

Formerly a Ghost blog on a $6/month droplet, now a static site on GitHub Pages (free). The URLs are the same as before.

```bash
node scripts/build.mjs     # build into _site/
node scripts/check.mjs     # verify links, the feed and sitemaps
python3 -m http.server -d _site 8000
```

Every push to `main` deploys automatically. See [CLAUDE.md](CLAUDE.md) for how posts are stored and edited.
