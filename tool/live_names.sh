#!/usr/bin/env bash
# The built extensions a run over all of them takes to the live sites, one name a line: all of
# site/ but tool/recorded_only.txt's.
set -euo pipefail
cd "$(dirname "$0")/.."
for f in site/*.js; do basename "$f" .js; done | grep -vxFf <(grep -v '^#' tool/recorded_only.txt)
