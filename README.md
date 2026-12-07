# Hon extensions

Extensions for [Hon](https://github.com/mtgims/Hon). Hon comes with no sources; these add them.

## Adding the repo

In Hon, go to Settings › Extensions › Add a repo… and paste:

```
https://raw.githubusercontent.com/mtgims/hon-extensions/main/site/index.json
```

Every extension in the repo is then listed there to install, and Hon offers updates as they
come out.

## Building

You need Hon checked out next to this folder (`../hon`), Flutter, and Deno for type checks.

```sh
tool/build.sh          # src/ → site/
deno check src/*.js
flutter test           # offline
HON_LIVE=1 flutter test test/live_test.dart
tool/checkup.sh --record   # Hon's checkup on the live sites, recording their answers
tool/replay.sh             # the same checkup on the recorded answers, offline
tool/device_checkup.sh --record   # record through Hon on a phone (adb), for Cloudflare sites
```

`src/` has the extensions, `icons/` their icons (a manifest refers to one as
`'@icon:name.png'`), and `site/` is the repo Hon reads, written by the build. `types/` holds
copies of Hon's type definitions; refresh them when the protocol changes. The protocol itself is
described in Hon's `docs/EXTENSIONS.md`.

The live tests talk to the real sites. Some sites put a Cloudflare check in front of
everything; their tests need a cookie and User-Agent from a browser that passed it, and are
skipped without them (the skip message names the variables). Those cookies expire within
hours. Pass them in the environment, don't save them anywhere.

Many sites refuse datacenter networks such as GitHub's, so the live checkup runs from a home
connection, and the recordings let the checkup run anywhere afterwards: a failure on recorded
answers means Hon or the extension changed, not the site. The recordings (`fixtures/`) stay
out of git, since they hold the sites' pages and images. They need `openssl`.

**Never push the recordings.** They hold the sites' pages and images (copyrighted, some
explicit), clearance cookies, and whatever a site echoes back. `.gitignore`, the pre-commit
check (`tool/check_secrets.sh`) and the pre-push hook refuse them, but nothing stops
`git add -f` followed by `git push --no-verify`: never use `--no-verify` in this repo, and
never force-add anything under `fixtures/` or `build/`.

Sites behind a browser check (Cloudflare) are recorded through Hon on a phone: the phone's
browser passes the check, the extension's requests go through the recording proxy on the PC
(`adb reverse`), and the passed checks and hidden-page results go on the recording too, so the
replay needs no browser. A pass only holds from the address that earned it, so the proxy must
reach the sites the same way the phone does (`device_checkup.sh` runs it outside Mullvad when
that VPN is up).

To try changes in Hon as you go, use Settings › Extensions › Add › Load for development with a
file from `site/`, or serve `site/` over HTTP and give its address on a phone. Hon reloads it
whenever it changes.

## Releasing

Bump `version` in the extension's manifest, following [Semantic Versioning](https://semver.org/):
patch for a fix (`1.2.3` → `1.2.4`), minor for something new that leaves what users have
working (`1.3.0`), major when something they had stops working as before, such as item ids,
a removed setting or filter, or a newer Hon `api` (`2.0.0`). More in Hon's
`docs/EXTENSIONS.md`. Then build with the signing key:

```sh
tool/build.sh ~/.config/hon/extensions-repo-key.txt
```

The key is made once with `dart run extension_engine:repo keygen <file>` from
`../hon/packages/extension_engine`. Back it up and keep it private. Hon remembers the key when
someone adds the repo and won't accept an index signed with a different one.

## License

GPL-3.0
