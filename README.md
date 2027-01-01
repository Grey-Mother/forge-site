# forge-site

The website and docs of [Forge](https://github.com/Grey-Mother/grey-mother), the open-source software factory.

```bash
pnpm install
pnpm dev      # http://localhost:4330
pnpm build    # builds to dist/ and fails on a broken link inside the site
```

- The docs and the API reference come from the newest release of Forge. After a release, run `pnpm sync` and commit
  what it changed. Do not edit `src/content/docs` or `src/data` by hand.
- Every push to `main` publishes the site to GitHub Pages (`.github/workflows/pages.yaml`).
- `SITE_URL` and `BASE_PATH` tell the build its address. At the root of a domain, leave `BASE_PATH` out.
