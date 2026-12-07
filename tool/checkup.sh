#!/usr/bin/env bash
# Hon's checkup of the built extensions, all or the ones named:
#   tool/checkup.sh [--record] [name ...]      names: weebcentral mangadex …
# --record saves what each extension that doesn't fail got from its site to fixtures/, for
# tool/replay.sh (needs openssl).
# Report in build/checkup/linux.txt (and .json). Run tool/build.sh first after editing src/.
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH=$HOME/.local/share/mise/installs/flutter/3.50.1/bin:$PATH
record=0
[[ ${1:-} == --record ]] && { record=1; shift; }
only=$(IFS=,; echo "$*")
HON_LIVE=1 HON_RECORD=$record HON_ONLY=${only:-} flutter test test/checkup_test.dart >/dev/null 2>&1
status=$?
cat build/checkup/"$(uname -s | tr '[:upper:]' '[:lower:]')".txt
exit $status
