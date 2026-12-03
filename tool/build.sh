#!/usr/bin/env bash
# Writes the repo folder site/ from src/: one file per extension (exhentai.js comes from
# ehentai.js), then signs it when given a key: tool/build.sh [key file]
set -euo pipefail
cd "$(dirname "$0")/.."
engine=${HON_ENGINE:-../hon/packages/extension_engine}

mkdir -p site
cp src/nhentai.js src/ehentai.js site/
grep -q '^const EX = false;$' src/ehentai.js || { echo 'src/ehentai.js: no "const EX = false;" line' >&2; exit 1; }
sed 's/^const EX = false;$/const EX = true;/' src/ehentai.js > site/exhentai.js

if [[ $# -gt 0 ]]; then
  key=$(realpath "$1")
  site=$(realpath site)
  (cd "$engine" && dart run extension_engine:repo build "$site" --key "$key" --name "Hon extensions")
fi
