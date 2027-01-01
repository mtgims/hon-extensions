# Contributing to hon-extensions

New sources, fixes and reports are welcome. How extensions work, how to build and test them,
and how to release one is in the [README](README.md#writing-an-extension); the protocol itself
is Hon's [`docs/EXTENSIONS.md`](https://github.com/mtgims/Hon/blob/main/docs/EXTENSIONS.md).

## Where to start

- [`help wanted`](https://github.com/mtgims/hon-extensions/labels/help%20wanted): someone could
  fix this, and the comments say what is needed. Say on the issue that you're on it.
  `good first issue` marks the small ones.
- [`on-hold`](https://github.com/mtgims/hon-extensions/labels/on-hold): nothing to fix in the
  extension right now, such as a site that is down. The comments say why.
- `checkup`: opened by the nightly checkup, which found an extension failing.
- A site you miss: open an issue for it, or write the extension.

## Rules for an extension

- **Nothing hidden.** Show everything the site has. Locked or paid chapters are listed as
  “Locked: …” and say why when opened, never left out. Anything the site's search can narrow
  (language, type, adult content) is a filter the user sees and can change, not a setting and
  not a default the extension picks.
- **Adult sites say so**: `adult: true` in the manifest when everything on the site is adult
  (`"adult": true` in a theme's `.sites.json`), so Hon can leave it out for people who chose
  that. A site with other things too leaves it out; Hon goes by its tags there.
- **Go easy on the site.** Declare its rate limits and keep requests to what Hon asks for.
- **A site that refuses apps is still worth supporting.** Ask for its pages the way its own
  reader does in a browser. If it blocks the addresses of people who read there, add it to
  `tool/recorded_only.txt`, so no automatic check gets anyone blocked.
- **Sign-ins** only through the manifest's declared secrets and login cookies: never stored in
  the extension's storage or sent anywhere but the site's own hosts.
- **The site's real icon**, never a redrawn look-alike. If none can be fetched, leave it out.
- **Texts in English**, short; the site's own words for its genres and tags.
- **Versions** follow [Semantic Versioning](https://semver.org/) (README › Releasing).
- **Credit** what you learned from: an extension based on Keiyoushi's
  [extensions-source](https://github.com/keiyoushi/extensions-source) says so in its header and
  gets a row under Thanks in the README.

## Before a pull request

- `deno check` and `flutter test` pass, and the extension passes Hon's checkup
  (`tool/checkup.sh <name>`): lists with covers, search, the title page, chapters and pages.
- Run `git config core.hooksPath .githooks` once. **Never commit recordings**
  (`fixtures/`, `build/`): they hold sites' pages, images and cookies. Never use `git add -f`
  or `git push --no-verify` here.
- `site/` is built by `tool/build.sh` with the repo's key; the maintainer rebuilds it, so a
  pull request only needs `src/` (and `icons/`).

## Conduct

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md). Security problems are
reported privately: see [SECURITY.md](SECURITY.md).
