#!/usr/bin/env bash
# Runs Hon's checkup of the built extensions (site/*.js) in an iPhone simulator, the way
# tool/device_checkup.sh does on an Android phone. For CI's Mac (.github/workflows/checkup.yml);
# needs Xcode and Hon checked out at ../hon.
#   tool/ios_checkup.sh [name|file.js ...]
# HON_CHECKUP_TIMEOUT: seconds with no extension finished before the run is stopped and what it
# checked kept (default 900: more than the 10 minutes Hon gives one call). Exits 1 for a run cut off, with its partial report in place.
set -euo pipefail
cd "$(dirname "$0")/.."
bundle=io.reader.hon
stall=${HON_CHECKUP_TIMEOUT:-900}

files=()
if [[ $# -gt 0 ]]; then
  for n in "$@"; do [[ $n == *.js ]] && files+=("$n") || files+=("site/$n.js"); done
else
  while read -r n; do files+=("site/$n.js"); done < <(tool/live_names.sh)
fi

# Debug is the only build a simulator runs; it decodes images the same way.
(cd ../hon && flutter build ios --simulator --debug)
app=../hon/build/ios/iphonesimulator/Runner.app

device=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
for runtime, devs in json.load(sys.stdin)["devices"].items():
    for d in devs:
        if "iOS" in runtime and d["name"].startswith("iPhone"):
            print(d["udid"]); sys.exit()')
# simctl can hang on GitHub's Macs (a run once sat 80 minutes in it), so every call gets a
# limit, and a simulator that doesn't come up is erased and booted once more.
limit() { local s=$1; shift; perl -e 'alarm shift; exec @ARGV' "$s" "$@"; }
up() {
  limit 60 xcrun simctl boot "$device" 2>/dev/null || true
  limit 600 xcrun simctl bootstatus "$device" -b >/dev/null && limit 300 xcrun simctl install "$device" "$app"
}
if ! up; then
  echo "Simulator didn't come up; erasing it and trying once more" >&2
  limit 120 xcrun simctl shutdown "$device" 2>/dev/null || true
  limit 300 xcrun simctl erase "$device"
  up
fi

# The request goes beside Hon's settings, in a folder its first start would make: made here, so
# that first start is the checkup.
dir="$(limit 60 xcrun simctl get_app_container "$device" $bundle data)/Library/Application Support"
mkdir -p "$dir/checkup"
rm -f "$dir"/checkup/* "$dir"/checkup-report.* "$dir"/checkup-partial.*
cp "${files[@]}" "$dir/checkup/"
names=$(printf '"checkup/%s",' "${files[@]##*/}")
echo "{\"files\": [${names%,}]}" > "$dir/checkup-request.json"
# "io.reader.hon: 12345": simulator apps are processes of this Mac.
pid=$(limit 120 xcrun simctl launch "$device" $bundle | sed -n 's/.*: *\([0-9][0-9]*\)$/\1/p')
[[ -n $pid ]] || { echo "Hon didn't start in the simulator" >&2; exit 1; }

read_file() { cat "$dir/$1" 2>/dev/null; }
hon_running() { kill -0 "$pid" 2>/dev/null; }
. tool/checkup_wait.sh
result=0
checkup_wait ${#files[@]} "$stall" || result=$?
(( result != 1 )) || { ls -la "$dir" >&2; exit 1; }

out=build/checkup
mkdir -p "$out"
cp "$dir/$report.json" "$out/ios-simulator.json"
cp "$dir/$report.txt" "$out/ios-simulator.txt"
cat "$out/ios-simulator.txt"
(( result == 0 ))
