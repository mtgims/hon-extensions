# Hon extensions

Sources for [Hon](https://github.com/mtgims/Hon), a manga and comics reader that comes with none
of its own. Each extension adds one site.

<p align="center">
  <a href="https://mtgims.github.io/hon-extensions/"><img src="docs/add-to-hon-button.png" width="258" height="72" alt="Add to Hon"></a>
</p>

## Adding the repo

The button above opens a page whose **Add to Hon** button opens Hon and asks to add the repo.
(GitHub doesn't let a README open apps itself.)

Or in Hon, open Extensions › Add › Add a repo… and paste:

```
https://raw.githubusercontent.com/mtgims/hon-extensions/main/site/index.json
```

Its extensions are then listed to install, and Hon updates them as new versions come out. The
repo is signed: Hon remembers its key when you add it and refuses an index signed with another.

## Extensions

| Extension | Languages |
| --- | --- |
| Atsumaru | English |
| BaeToon | English |
| Comix | English |
| E-Hentai | many |
| ExHentai (needs an E-Hentai account with access) | many |
| HeavenManga | Spanish |
| InManga | Spanish |
| Kagane | 17 languages |
| KuManga | Spanish |
| Lectormanga | Spanish |
| LeerCapitulo | Spanish |
| Manga Ball | 14 languages |
| MangaDex | 16 languages |
| MangaDot | English |
| MangaFire | 7 languages |
| MangaTV | Spanish |
| ManhwaShot | Spanish |
| ManhwaWeb | Spanish |
| nHentai | English, Japanese, Chinese |
| Olympus Scanlation | Spanish |
| ShadeManga | Spanish |
| TmoManhwa | Spanish |
| WebtoonClub | English |
| WEBTOONS | 7 languages |
| Weeb Central | English |
| Zonatmo.to | Spanish |

## Reporting a problem

Use Report a problem on the extension's page in Hon, or [open an issue](../../issues/new/choose).
Say which extension and version, and what you were doing. Every extension is also checked
daily, and an issue is opened by itself when one stops working.

## Writing an extension

Extensions are single JavaScript files run in Hon's sandbox. The protocol is described in Hon's
`docs/EXTENSIONS.md`; `types/` holds its type definitions for editors and `deno check`.

`src/` has the extensions, `icons/` their icons (a manifest refers to one as
`'@icon:name.png'`), and `site/` is the repo Hon reads, written by the build.

You need Hon checked out next to this folder (`../hon`), Flutter, and Deno.

```sh
tool/build.sh          # src/ → site/
deno check src/*.js
flutter test           # offline tests
HON_LIVE=1 flutter test test/live_test.dart   # against the real sites
```

To try changes in Hon as you go, use Extensions › Add › Load for development… with a file from
`site/`, or serve `site/` over HTTP and give its address on a phone. Hon reloads it whenever it
changes.

Some sites put a Cloudflare check in front of everything. Their live tests need a cookie and
User-Agent from a browser that passed it, and are skipped without them (the skip message names
the variables). Pass them in the environment; don't save them anywhere.

### Checkups and recordings

```sh
tool/checkup.sh --record          # Hon's checkup on the live sites, recording their answers
tool/replay.sh                    # the same checkup on the recordings, offline
tool/device_checkup.sh --record   # through Hon on an Android phone over adb
```

Many sites refuse datacenter networks, so live checkups run from an ordinary home connection.
The recordings let the checkup run anywhere afterwards: a failure on them means Hon or the
extension changed, not the site. Sites behind a browser check are recorded through a phone:
its browser passes the check while the extension's requests go through the recording proxy
(`adb reverse`). A pass only holds from the address that earned it, so the proxy has to reach
the sites the same way the phone does; if your computer uses a VPN and the phone doesn't, run
the proxy outside it. Recording needs `openssl`.

**Never push the recordings** (`fixtures/`, `build/`). They hold the sites' pages and images
(copyrighted, some explicit), clearance cookies, and whatever a site echoes back. `.gitignore`,
the pre-commit check (`tool/check_secrets.sh`) and the pre-push hook refuse them, but nothing
stops `git add -f` followed by `git push --no-verify`: never use either in this repo.

## Releasing

Bump `version` in the extension's manifest, following [Semantic Versioning](https://semver.org/):
patch for a fix (`1.2.3` → `1.2.4`), minor for something new that leaves what users have
working (`1.3.0`), major when something they had stops working as before, such as item ids,
a removed setting or filter, or a newer Hon `api` (`2.0.0`). More in Hon's
`docs/EXTENSIONS.md`. Then build with the repo's signing key:

```sh
tool/build.sh <key file>
```

A key is made once with `dart run extension_engine:repo keygen <file>` from
`../hon/packages/extension_engine`. Keep it private and backed up: an index signed with another
key is refused by everyone who added the repo.

## Thanks

Many of these extensions stand on work by the maintainers and contributors of
[Keiyoushi's extensions-source](https://github.com/keiyoushi/extensions-source)
([contributors](https://github.com/keiyoushi/extensions-source/graphs/contributors)), and of
Tachiyomi's extensions before it. They worked out how these sites behave and keep up with them
as the sites change. Thank you.

Hon's extensions are written in JavaScript for Hon. Where one is based on their code, its
header says so; that code is under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

<details>
<summary>What comes from where</summary>

| Extension | Based on | What |
|---|---|---|
| Comix | [`en/comix`](https://github.com/keiyoushi/extensions-source/tree/main/src/en/comix) | Reading the site key, signing requests, unscrambling answers, filter ids |
| MangaFire | [`all/mangafire`](https://github.com/keiyoushi/extensions-source/tree/main/src/all/mangafire) | The request signature |
| Atsumaru | [`en/atsumaru`](https://github.com/keiyoushi/extensions-source/tree/main/src/en/atsumaru) | Rate limit |
| Kagane | [`all/kagane`](https://github.com/keiyoushi/extensions-source/tree/main/src/all/kagane) | Rate limit |
| KuManga | [`es/kumanga`](https://github.com/keiyoushi/extensions-source/tree/main/src/es/kumanga) | Rate limit |
| LectorManga | [`es/lectormangalat`](https://github.com/keiyoushi/extensions-source/tree/main/src/es/lectormangalat) | Rate limit |
| LeerCapitulo | [`es/leercapitulo`](https://github.com/keiyoushi/extensions-source/tree/main/src/es/leercapitulo) | Rate limit |
| ShadeManga | [`es/shadowmanga`](https://github.com/keiyoushi/extensions-source/tree/main/src/es/shadowmanga) | Rate limit |
| WEBTOONS | [`all/webtoons`](https://github.com/keiyoushi/extensions-source/tree/main/src/all/webtoons) | Rate limit |
| Weeb Central | [`en/weebcentral`](https://github.com/keiyoushi/extensions-source/tree/main/src/en/weebcentral) | Rate limit |

</details>

## License

GPL-3.0. Parts based on Apache-2.0 code keep that license's notice (see Thanks).
