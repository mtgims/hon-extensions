#!/usr/bin/env bash
# Hon's checkup of the built extensions, the ones named or all but tool/recorded_only.txt's:
#   tool/checkup.sh [--record] [name ...]      names: weebcentral mangadex …
# --record saves what each extension that doesn't fail got from its site to fixtures/, for
# tool/replay.sh (needs openssl).
# Report in build/checkup/linux.txt (and .json), or <HON_REPORT>.txt. Run tool/build.sh first after
# editing src/.
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH=$HOME/.local/share/mise/installs/flutter/3.50.2/bin:$PATH
record=0
[[ ${1:-} == --record ]] && { record=1; shift; }
only=$(IFS=,; echo "$*")
report=build/checkup/${HON_REPORT:-$(uname -s | tr '[:upper:]' '[:lower:]')}
rm -f "$report".txt "$report".json
out=$(mktemp)
trap 'rm -f "$out"' EXIT
HON_LIVE=1 HON_RECORD=$record HON_ONLY=${only:-} flutter test test/checkup_test.dart >"$out" 2>&1
status=$?
if [[ -f $report.txt ]]; then
  cat "$report".txt
else
  echo "No report from the checkup; the end of its output:"
  tail -n 40 "$out"
fi
exit $status
