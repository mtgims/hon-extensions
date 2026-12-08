#!/usr/bin/env bash
# Writes the repo folder site/ from src/: one file per extension (exhentai.js comes from
# ehentai.js) with its icon from icons/ built in, then signs it when given a key:
# tool/build.sh [key file]
set -euo pipefail
cd "$(dirname "$0")/.."
engine=${HON_ENGINE:-../hon/packages/extension_engine}

mkdir -p site
cp src/nhentai.js src/ehentai.js src/mangadex.js src/comix.js src/mangadot.js src/weebcentral.js src/mangaball.js src/webtoonclub.js src/baetoon.js src/webtoons.js src/atsumaru.js src/kagane.js src/mangafire.js src/olympus.js src/manhwaweb.js src/leercapitulo.js src/inmanga.js src/kumanga.js src/shademanga.js src/mangatv.js src/manhwashot.js src/lectormanga.js src/heavenmanga.js src/zonatmo.js src/tmomanhwa.js site/
grep -q '^const EX = false;$' src/ehentai.js || { echo 'src/ehentai.js: no "const EX = false;" line' >&2; exit 1; }
sed 's/^const EX = false;$/const EX = true;/' src/ehentai.js > site/exhentai.js

# '@icon:name.png' in a manifest becomes icons/name.png as a data: link.
for f in site/*.js; do
  for name in $(grep -o "'@icon:[A-Za-z0-9._-]*'" "$f" | sort -u | sed "s/^'@icon://; s/'$//"); do
    [[ -f icons/$name ]] || { echo "$f: no icons/$name" >&2; exit 1; }
    data="data:image/png;base64,$(base64 -w0 "icons/$name")"
    sed -i "s|'@icon:$name'|'$data'|g" "$f"
  done
done

if [[ $# -gt 0 ]]; then
  key=$(realpath "$1")
  site=$(realpath site)
  (cd "$engine" && dart run extension_engine:repo build "$site" --key "$key" --name "Hon extensions")
fi
