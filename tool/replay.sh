#!/usr/bin/env bash
# Hon's checkup of the built extensions on answers recorded from the sites (fixtures/, made by
# tool/checkup.sh --record and the nightly run), offline. A failure here means Hon or the
# extension changed, not the site. All recorded extensions, or the ones named:
#   tool/replay.sh [name ...]
# Report in build/checkup/replay.txt (and .json). Needs openssl.
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH=$HOME/.local/share/mise/installs/flutter/3.50.2/bin:$PATH
only=$(IFS=,; echo "$*")
mkdir -p build
HON_ONLY=${only:-} flutter test test/replay_test.dart >build/replay.log 2>&1
status=$?
if [[ -f build/checkup/replay.txt ]]; then
  cat build/checkup/replay.txt
  grep 'not recorded:' build/replay.log | sed 's/^Shell: *//'
else
  tail -20 build/replay.log
fi
exit $status
