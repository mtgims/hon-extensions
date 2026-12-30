#!/usr/bin/env bash
# Writes the repo folder site/ from src/: one file per extension (exhentai.js comes from
# ehentai.js; sites on a shared theme come from src/themes/, see tool/themes.py) with its icon
# from icons/ built in, then signs it when given a key:
# tool/build.sh [key file]
set -euo pipefail
cd "$(dirname "$0")/.."
engine=${HON_ENGINE:-../hon/packages/extension_engine}

mkdir -p site
rm -f site/*.js
cp src/*.js site/
grep -q '^const EX = false;$' src/ehentai.js || { echo 'src/ehentai.js: no "const EX = false;" line' >&2; exit 1; }
sed 's/^const EX = false;$/const EX = true;/' src/ehentai.js > site/exhentai.js
python3 tool/themes.py

# '@icon:name.png' in a manifest becomes icons/name.png as a data: link.
for f in site/*.js; do
  for name in $(grep -o "'@icon:[A-Za-z0-9._-]*'" "$f" | sort -u | sed "s/^'@icon://; s/'$//"); do
    [[ -f icons/$name ]] || { echo "$f: no icons/$name" >&2; exit 1; }
    # Hon's repo index carries every icon and must stay under 2 MiB: 96 px WebP keeps each near 3 KB.
    data="data:image/webp;base64,$(magick "icons/$name" -resize '96x96>' -strip -quality 85 webp:- | base64 -w0)"
    sed -i "s|'@icon:$name'|'$data'|g" "$f"
  done
done

if [[ $# -gt 0 ]]; then
  key=$(realpath "$1")
  site=$(realpath site)
  (cd "$engine" && dart run extension_engine:repo build "$site" --key "$key" --name "Hon extensions")
  # Hon refuses an index over 2 MiB, so this stops while there's still room to act.
  size=$(stat -c %s site/index.json)
  (( size <= 1887436 )) || { echo "site/index.json is $size bytes: over 1.8 MiB, and Hon takes 2 at most" >&2; exit 1; }
fi
