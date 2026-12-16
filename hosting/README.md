# FigCraft web on GitHub Pages

The FigCraft web release ([storytold/figcraft](https://github.com/storytold/figcraft), MIT /
Apache-2.0) is served from this repo at **`/figcraft/`** on the same GitHub Pages site as the
prototype. `.github/workflows/deploy-pages.yml` builds the prototype into `dist/`, copies
`site/` to `dist/figcraft/`, deploys both, then checks the live URL with `scripts/verify.sh`.

The web build can **join** a live session hosted by the FigCraft desktop app; it cannot host one.
Desktop sessions use plain `ws://`, which browsers block from an `https://` page unless the host is
the same computer (see `site/HOSTING.md`).

| Path | What |
|---|---|
| `site/` | The release zip, extracted as is (licenses, font OFL texts, `NOTICE` included), plus hashed `.js`/`.wasm` of earlier versions |
| `RELEASE.md` | Current version, SHA-256s, provenance, wasm size vs. host limits, history |
| `hosting/headers.json` | Header rules generated from `site/` (`scripts/gen-headers.mjs`); CI fails if out of date |
| `hosting/releases.tsv` | Release history used to write `RELEASE.md` |
| `scripts/fetch-release.sh <version>` | Download, check, extract, regenerate rules and `RELEASE.md` |
| `scripts/serve.mjs` | Local server that applies `hosting/headers.json` |
| `scripts/verify.sh <base-url>` | curl checks; exit 1 on any FAIL |
| `scripts/smoke.mjs [base-url]` | Headless Chromium: draw a rectangle, undo, no console errors |

## What GitHub Pages can't do

GitHub Pages ignores custom headers (`site/_headers` and `site/.htaccess` are inert there). So:

| Rule | On GitHub Pages (expected; `verify.sh` checks the real values after each deploy) |
|---|---|
| `.wasm` as `application/wasm`, `.js` as `text/javascript` | Chosen by GitHub from the extension; FAIL if wrong |
| `immutable` for hashed assets, `no-cache` for `index.html` | Not configurable: GitHub sends its own short `Cache-Control` for every file |
| gzip/Brotli | GitHub's CDN decides per type; precompressed `.br` files can't be served |
| Missing file → 404, not the app | No SPA fallback here, so status 404; the body is GitHub's HTML 404 page |
| Trailing slash | GitHub redirects a directory without its slash; FAIL if not |

`verify.sh --profile github-pages` reports the rules GitHub can't meet as WARN and still FAILs on
MIME, status, integrity and the trailing slash. To meet every rule, move to a host that takes
headers (Cloudflare Pages reads `site/_headers`; nginx/Apache: see `site/HOSTING.md`) and run
`verify.sh` without the profile.

## Check locally

```bash
node scripts/serve.mjs                       # http://127.0.0.1:8767/figcraft/
scripts/verify.sh http://127.0.0.1:8767/figcraft/
node scripts/smoke.mjs                       # add --webgl to force ?webgl on SwiftShader
```

## Upgrade to a new version

```bash
scripts/fetch-release.sh 0.11.0
scripts/verify.sh http://127.0.0.1:8767/figcraft/   # with node scripts/serve.mjs running
node scripts/smoke.mjs
```

`fetch-release.sh` downloads only from the official GitHub release (it stops instead of trying a
mirror), checks the zip against the release's `SHA256SUMS.txt` when there is one, fails if the wasm
is over 26,214,400 bytes, checks the files against `index.html`'s SRI hashes, replaces `site/` and
**keeps earlier hashed `.js`/`.wasm`** so tabs opened before the deploy keep loading. Commit
`site/`, `hosting/` and `RELEASE.md` on a branch and open a PR; the merge deploys.

Each kept version adds about 25 MB to the repo. Once no one can still have an old tab open (a day
or so after the deploy), old hashed files can be deleted in a later PR, followed by
`node scripts/gen-headers.mjs`.
