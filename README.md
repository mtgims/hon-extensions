# Hon extensions

Extensions for [Hon](https://github.com/mtgims/hon), the customizable reader. Hon ships with no
sites; these add some.

| Extension | Site | Signed out | Signed in |
|---|---|---|---|
| `nhentai.js` | nhentai.net, through its official API | search, sorts, Popular now, tag suggestions, reading, downloads | with an API key: favorites (add and remove), import your blacklist |
| `ehentai.js` | e-hentai.org | search with categories and page ranges, Popular, tag suggestions, reading, downloads | favorites with their folders (add and remove), Watched, original images |
| `exhentai.js` | exhentai.org | (needs an account) | everything above, with an E-Hentai account that has access |

Each extension's page in Hon (Settings › Extensions) has its settings: the nHentai API key, or
for E-Hentai skipping content warnings and the folder new favorites go to.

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
  the site's dark background. A manifest names one as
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
flutter test test/manifest_test.dart test/repo_test.dart   # offline
HON_LIVE=1 flutter test test/live_test.dart                # against the sites, a minute or so
```

In Hon, Settings › Extensions › Add › Load for development, and give `site/nhentai.js` (or
serve `site/` with `python3 -m http.server` and give its address, for a phone). Hon reloads it
on every save; run `tool/build.sh` after editing `src/`.

Rate limits are in each manifest: nHentai's are the documented ones, per endpoint. E-Hentai
documents none; its limit is a pace that has stayed clear of its temporary bans.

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
