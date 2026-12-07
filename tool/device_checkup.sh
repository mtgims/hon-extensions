#!/usr/bin/env bash
# Runs Hon's checkup of the built extensions (site/*.js) on a phone over adb, without
# installing them over what the phone has, and pulls the report into build/checkup/.
#   tool/device_checkup.sh [-s SERIAL] [name|file.js ...]     names: weebcentral mangadex …
# Needs Hon with the checkup (1.x, session 23 on) on the phone, and the phone on the network
# the sites should be tested from.
set -euo pipefail
cd "$(dirname "$0")/.."

adb=(adb)
if [[ ${1:-} == -s ]]; then adb+=(-s "$2"); shift 2; fi
pkg=io.reader.hon
dir=/sdcard/Android/data/$pkg/files
timeout=${HON_CHECKUP_TIMEOUT:-2400}

files=()
if [[ $# -gt 0 ]]; then
  for n in "$@"; do [[ $n == *.js ]] && files+=("$n") || files+=("site/$n.js"); done
else
  files=(site/*.js)
fi

serial=$("${adb[@]}" get-serialno)
model=$("${adb[@]}" shell getprop ro.product.model | tr -d '\r' | tr ' ' '-')
android=$("${adb[@]}" shell getprop ro.build.version.release | tr -d '\r')
echo "$model (Android $android): ${#files[@]} extensions"

"${adb[@]}" shell "mkdir -p $dir/checkup && rm -f $dir/checkup/*.js $dir/checkup-report.json $dir/checkup-report.txt"
"${adb[@]}" push "${files[@]}" "$dir/checkup/" >/dev/null
names=$(printf '"checkup/%s",' "${files[@]##*/}")
"${adb[@]}" shell "echo '{\"files\": [${names%,}]}' > $dir/checkup-request.json"

# Doze takes every app off the network (adb's shell keeps it, so pings still work): keep the
# phone awake on USB and Hon out of Doze for the run, and put both back afterwards.
stayon=$("${adb[@]}" shell settings get global stay_on_while_plugged_in | tr -d '\r')
trap '"${adb[@]}" shell settings put global stay_on_while_plugged_in "${stayon:-0}" >/dev/null 2>&1' EXIT
"${adb[@]}" shell svc power stayon usb
"${adb[@]}" shell input keyevent KEYCODE_WAKEUP
"${adb[@]}" shell cmd deviceidle tempwhitelist -d $(( timeout * 1000 )) $pkg >/dev/null
"${adb[@]}" shell am start -n "$pkg/.MainActivity" --ez checkup true >/dev/null

start=$(date +%s)
until "${adb[@]}" shell "test -f $dir/checkup-report.json" 2>/dev/null; do
  if (( $(date +%s) - start > timeout )); then
    echo "No report after ${timeout}s. Is Hon on the phone new enough, and did it start?" >&2
    exit 1
  fi
  sleep 10
done
sleep 2

out=build/checkup
mkdir -p "$out"
"${adb[@]}" pull "$dir/checkup-report.json" "$out/android-$model.json" >/dev/null
"${adb[@]}" pull "$dir/checkup-report.txt" "$out/android-$model.txt" >/dev/null
"${adb[@]}" shell "rm -rf $dir/checkup"
cat "$out/android-$model.txt"
# Every site unreachable is the phone's network, not the extensions: no report for issues.
if ! grep -qE '^  (pass|warn|blocked) ' "$out/android-$model.txt" && grep -q 'Could not reach' "$out/android-$model.txt"; then
  mv "$out/android-$model.json" "$out/android-$model.offline"
  echo "Hon couldn't reach any site from the phone; report kept as $out/android-$model.offline" >&2
  exit 1
fi
echo "Took $(( $(date +%s) - start )) s. Report: $out/android-$model.json (device $serial)"
