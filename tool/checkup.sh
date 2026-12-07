#!/usr/bin/env bash
# Hon's checkup of the built extensions on this machine, all or the ones named:
#   tool/checkup.sh [name ...]      names: weebcentral mangadex …
# Report in build/checkup/linux.txt (and .json). Run tool/build.sh first after editing src/.
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH=$HOME/.local/share/mise/installs/flutter/3.50.1/bin:$PATH
only=$(IFS=,; echo "$*")
HON_LIVE=1 HON_ONLY=${only:-} flutter test test/checkup_test.dart >/dev/null 2>&1
status=$?
cat build/checkup/"$(uname -s | tr '[:upper:]' '[:lower:]')".txt
exit $status
