#!/usr/bin/env bash
# Runs Hon's checkup of the built extensions (site/*.js) in an iPhone simulator, the way
# tool/device_checkup.sh does on an Android phone. For CI's Mac (.github/workflows/checkup.yml);
# needs Xcode and Hon checked out at ../hon.
#   tool/ios_checkup.sh [name|file.js ...]
set -euo pipefail
cd "$(dirname "$0")/.."
bundle=io.reader.hon
timeout=${HON_CHECKUP_TIMEOUT:-2400}

files=()
if [[ $# -gt 0 ]]; then
  for n in "$@"; do [[ $n == *.js ]] && files+=("$n") || files+=("site/$n.js"); done
else
  files=(site/*.js)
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

# A first start makes the app's folders; the request goes beside its settings.
limit 120 xcrun simctl launch "$device" $bundle >/dev/null
sleep 15
limit 60 xcrun simctl terminate "$device" $bundle || true
dir="$(limit 60 xcrun simctl get_app_container "$device" $bundle data)/Library/Application Support"
mkdir -p "$dir/checkup"
cp "${files[@]}" "$dir/checkup/"
names=$(printf '"checkup/%s",' "${files[@]##*/}")
echo "{\"files\": [${names%,}]}" > "$dir/checkup-request.json"
rm -f "$dir/checkup-report.json" "$dir/checkup-report.txt"
limit 120 xcrun simctl launch "$device" $bundle >/dev/null

start=$(date +%s)
until [[ -f $dir/checkup-report.json ]]; do
  if (( $(date +%s) - start > timeout )); then
    echo "No report after ${timeout}s" >&2
    ls -la "$dir" >&2
    exit 1
  fi
  sleep 10
done
sleep 2

out=build/checkup
mkdir -p "$out"
cp "$dir/checkup-report.json" "$out/ios-simulator.json"
cp "$dir/checkup-report.txt" "$out/ios-simulator.txt"
cat "$out/ios-simulator.txt"
