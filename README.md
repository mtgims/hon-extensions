# Hon extensions

Extensions for [Hon](https://github.com/mtgims/hon), the customizable reader. Hon ships with no
sites; these add some.

| Extension | Site | Signed out | Signed in |
|---|---|---|---|
| `nhentai.js` | nhentai.net, through its official API | search, sorts, Popular now, tag suggestions, reading, downloads | with an API key: favorites (add and remove), import your blacklist |
| `ehentai.js` | e-hentai.org | search with categories and page ranges, Popular, tag suggestions, reading, downloads | favorites with their folders (add and remove), Watched, original images |
| `exhentai.js` | exhentai.org | (needs an account) | everything above, with an E-Hentai account that has access |
| `comix.js` | comix.to (or comix.ws), after Mihon's extension | series with their chapters, search with genres, formats, tags, authors, content ratings, status, years and chapter counts, Latest updates, Popular, Recently added, tag suggestions, reading, downloads | (no accounts) |
| `mangadot.js` | mangadot.net, through the API its own pages use | series with their chapters, search with genres, tags, authors, artists, content ratings, status, type, years, scores and chapter counts, Latest updates, Recently added, Most viewed, Most tracked, Top rated, tag suggestions, reading, downloads | (no accounts) |
| `mangadex.js` | mangadex.org, through its official API | series with their chapters, search with tags, authors, content ratings, status and more, Latest updates, Popular, tag suggestions, reading, downloads | (not yet: follows need MangaDex's OAuth clients) |
| `weebcentral.js` | weebcentral.com | series with their chapters, search with tags in and out, authors, status, type, official translations, anime adaptations and adult titles (all by default), Latest updates, Popular, Recently added, Most subscribed, tag suggestions, reading, downloads | (no accounts) |
| `mangaball.js` | mangaball.net, through the API its own pages use | series with their chapters, search with genres, themes, formats and content tags in and out, status, type, demographic, original language, adult titles (all by default), chapter languages, Latest updates, Most viewed, Top rated, Recently added, tag suggestions, reading, downloads | (no accounts) |
| `webtoonclub.js` | webtoonclub.com | series with their chapters, search with genres in and out, authors, status, content rating and type, Latest updates, Popular, Top rated, tag suggestions, reading, downloads | (no accounts) |
| `baetoon.js` | baetoon.com, through the API its own pages use | series with each group's uploads, search with genres, status, authors and keywords, Latest updates, Most viewed, Recently added, Top rated, tag suggestions, reading, downloads | (no accounts) |
| `webtoons.js` | webtoons.com, the official site, in seven languages | Originals and Canvas series with their episodes, search, genres, update days, Trending, Popular, Today's updates, Top Originals and Canvas, Canvas updates, tag suggestions, reading, downloads | (not yet) |
| `atsumaru.js` | atsu.moe, through the API its own pages use | series with each group's chapters, search with genres and its 6000 tags in and out, authors, type, status, adult titles (all by default), official translations, years and chapter counts, Latest updates, Trending, Most viewed, Recently added, Top rated, Hot updates, Hidden gems, tag suggestions, reading, downloads | (no accounts) |
| `kagane.js` | kagane.moe, through the API its own pages use | series with each group's chapters, search with genres and tags in and out, authors, groups, formats, status, content ratings (all by default), official translations, chapter counts and years, chapter languages, Latest updates, Popular today and this week, Most viewed, Recently added, tag suggestions, reading, downloads | (no accounts) |
| `mangafire.js` | mangafire.to, through the API its own pages use | series with their chapters (or volumes), search with genres in and out, themes, authors, type, status, content ratings (all by default), years and chapter counts, seven languages, Latest updates, Popular this week and month, Recently added, Top rated, tag suggestions, reading, downloads | (no accounts) |

Each extension's page in Hon (Settings › Extensions) has its settings: the nHentai API key; for
E-Hentai skipping content warnings and the folder new favorites go to; for MangaDex the chapter
languages (English by default, or several, or all), smaller pages, and listing the official
chapters MangaDex only links to.

Comix signs every request with a key only its own script gives out, in a browser, and
scrambles its answers. The extension reads the key from a page Hon opens out of sight
(`host.browser.run`): on Linux that needs WebKitGTK, which Hon loads when it is installed. When
Comix asks for its Turnstile check, Hon shows it. Its settings: the address (comix.to or
comix.ws) and keeping one copy of each chapter when several groups uploaded it (off by
default). Every content rating is searched unless the user picks fewer.

MangaDot sits behind Cloudflare's browser check for every request, page images included;
Hon shows the check when the site asks and sends its cookie with the pages it loads. On Linux
and Windows, paste the cookie and User-Agent from your own browser on the extension's page.
Every content rating is searched, and Recently added asks for adult titles too (the site
hides them from guests there by default). Its settings: chapter languages (all by default)
and keeping one copy of each chapter when several groups uploaded it (off by default).

WEBTOONS reads one language edition at a time (English by default; each has its own series),
and can load pages as uploaded instead of the reader's compressed copies. Atsumaru's home lists
come either safe or adult from the site; Latest updates, Hot updates and Hidden gems ask for
both and merge them by date. Its pages are AVIF pictures, which Flutter on Linux can't decode.
BaeToon lists each group's upload of a chapter on its own, with an optional one copy per
chapter.

Kagane and MangaFire sit behind Cloudflare's browser check, as MangaDot does. Kagane stores
its pages as JPEG XL; the extension asks for the JPEG copies its site makes for browsers that
can't show it (or the smaller WebP ones, with Smaller pages on). MangaFire signs every API
address as its own script does, and sometimes asks for its own picture captcha: Hon shows it
for you to answer.

MangaDex searches every content rating unless the user picks fewer, in the search filters
or with `rating:` tags. Many popular series have their English chapters only on publishers'
sites (MangaDex links to them but doesn't host them); their page in Hon says so.

E-Hentai and ExHentai also bring search filters, set per search, tab or saved search in Hon's
search filters: categories, minimum rating, expunged galleries, only galleries with a torrent,
and ignoring the filters of your site account. Their defaults for new searches are on the
extension's page.

The extensions return what the sites return. What you see is up to your own rules in Hon.

**Status:** everything that works signed out is tested against the live sites
(`test/live_test.dart`). The signed-in parts (nHentai favorites and blacklist, E-Hentai
favorites, folders and Watched, all of ExHentai) follow the sites' documentation and pages but
have not been tried with a real account yet.

## Layout

- `src/`: the extensions. `ehentai.js` is also ExHentai: the build sets `EX = true`.
- `icons/`: each site's own favicon at 256 px. E-Hentai's (also ExHentai's) is a two-color 16 px
  icon scaled up pixel for pixel; nHentai's is its logo (`nhentai-logo.svg`, from the site) centered on
  the site's dark background; the others are the sites' own app icons or favicons, scaled to 256 px. A manifest names one as
  `'@icon:nhentai.png'`, and the build puts the PNG in as a data: link.
- `site/`: the repo folder Hon reads, written by `tool/build.sh`. Don't edit it by hand.
- `types/`: copies of Hon's `hon.d.ts` and the engine's `host.d.ts`. Refresh them from Hon
  when the protocol changes.
- `test/`: tests that run the built extensions through Hon itself.

## Working on them

Needs Hon checked out next to this folder (`../hon`) and Flutter.

```sh
tool/build.sh                       # src/ → site/
deno check src/*.js                 # types
flutter test test/manifest_test.dart test/repo_test.dart test/comix_test.dart test/mangadot_test.dart   # offline
HON_LIVE=1 flutter test test/live_test.dart                # against the sites, a minute or so
HON_LIVE=1 HON_CHECK=1 flutter test test/live_test.dart --plain-name Comix  # opens Comix's check in a window
HON_LIVE=1 HON_MANGADOT_PASS=… HON_MANGADOT_UA=… flutter test test/live_test.dart --plain-name MangaDot
HON_LIVE=1 HON_KAGANE_PASS=… HON_CF_UA=… flutter test test/live_test.dart --plain-name Kagane
HON_LIVE=1 HON_MANGAFIRE_PASS=… HON_CF_UA=… flutter test test/live_test.dart --plain-name MangaFire
```

MangaDot's, Kagane's and MangaFire's live tests need a `cf_clearance` cookie from a browser that
passed the site's check, and that browser's User-Agent (the cookie only works with it); without
them the group is skipped. Kagane and MangaFire share one User-Agent, `HON_CF_UA`. The cookies
expire within hours, so get fresh ones for each run, and never write them to a file.

The Comix live test reads the key with headless Chromium (`test/chromium_page.dart`), standing
in for the hidden page Hon opens on phones. Comix usually asks for its Turnstile check first;
with `HON_CHECK=1` it opens in a Chromium window for you to pass, otherwise the test stops there.
Turnstile often refuses that window (it is driven through Chromium's debugging port and says
"Troubleshoot"); then pass the check in your own browser and give the test its `waf_pass`
cookie and User-Agent: `HON_COMIX_PASS='…' HON_COMIX_UA='…'`.

In Hon, Settings › Extensions › Add › Load for development, and give `site/nhentai.js` (or
serve `site/` with `python3 -m http.server` and give its address, for a phone). Hon reloads it
on every save; run `tool/build.sh` after editing `src/`.

Rate limits are in each manifest: nHentai's are the documented ones, per endpoint. E-Hentai
documents none; its limit is a pace that has stayed clear of its temporary bans. MangaDex's are
its documented ones (about 5 a second, and 40 a minute for page servers); it also asks apps for
an honest User-Agent, so that extension sends its own.

## Publishing

Raise `version` in the manifest, then sign and index the folder:

```sh
tool/build.sh ~/.config/hon/extensions-repo-key.txt
```

The key is made once with `dart run extension_engine:repo keygen <file>` (from
`../hon/packages/extension_engine`). Keep it private and back it up: Hon pins it when a user
adds the repo, and refuses an index signed by any other key. Upload `site/` anywhere that serves
HTTPS, and give users its address.

## License

GPL-3.0, like Hon.
