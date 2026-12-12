#!/usr/bin/env bash
# Runs Hon's checkup of the built extensions (site/*.js) on a phone over adb, without
# installing them over what the phone has, and pulls the report into build/checkup/.
#   tool/device_checkup.sh [-s SERIAL] [--record] [--app test|hon] [name|file.js ...]     names: weebcentral mangadex …
# Runs in Hon Test (io.reader.hon.test, Hon's tool/test_apk.sh) unless --app hon asks for the
# installed Hon, whose data folder it then writes into. Needs the phone on the network the
# sites should be tested from.
# --record (Hon with recorded checkups, session 25 on): the extensions' traffic goes through the
# tape proxy on this PC (adb reverse), with what the phone's browser did for them (passed
# checks, hidden pages), and each one that doesn't fail is saved to fixtures/ for
# tool/replay.sh. This is how sites behind Cloudflare get recorded. Needs openssl.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH=$HOME/.local/share/mise/installs/flutter/3.50.2/bin:$PATH

adb=(adb)
record=0
app=test
while [[ ${1:-} == -* ]]; do
  case $1 in
    -s) adb+=(-s "$2"); shift 2 ;;
    --record) record=1; shift ;;
    --app) app=$2; shift 2 ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
case $app in
  test) pkg=io.reader.hon.test ;;
  hon) pkg=io.reader.hon ;;
  *) echo "--app is test or hon" >&2; exit 2 ;;
esac
"${adb[@]}" shell pm path "$pkg" >/dev/null 2>&1 || { echo "$pkg isn't installed on the phone" >&2; exit 1; }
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
request="{\"files\": [${names%,}]}"

# Doze takes every app off the network (adb's shell keeps it, so pings still work): keep the
# phone awake on USB and Hon out of Doze for the run, and put both back afterwards.
stayon=$("${adb[@]}" shell settings get global stay_on_while_plugged_in | tr -d '\r')
proxy_pid='' port=''
cleanup() {
  "${adb[@]}" shell settings put global stay_on_while_plugged_in "${stayon:-0}" >/dev/null 2>&1
  [[ -n $port ]] && "${adb[@]}" reverse --remove "tcp:$port" >/dev/null 2>&1
  [[ -n $proxy_pid ]] && kill "$proxy_pid" 2>/dev/null
  return 0
}
trap cleanup EXIT

stage=build/tapes
if (( record )); then
  rm -rf "$stage" && mkdir -p "$stage"
  # A clearance the phone's browser passed only holds from the phone's address, so the proxy
  # leaves the way the phone does: outside this computer's VPN, when it's Mullvad and connected.
  exclude=()
  if command -v mullvad-exclude >/dev/null && mullvad status 2>/dev/null | grep -q '^Connected'; then exclude=(mullvad-exclude); fi
  "${exclude[@]}" dart tool/tape_proxy.dart "$stage" >build/tape-proxy.log 2>&1 &
  proxy_pid=$!
  for _ in $(seq 100); do [[ -f $stage/record.json ]] && break; sleep 0.2; done
  [[ -f $stage/record.json ]] || { cat build/tape-proxy.log >&2; echo "The tape proxy didn't start" >&2; exit 1; }
  port=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["proxy"].rsplit(":",1)[1])' "$stage/record.json")
  "${adb[@]}" reverse "tcp:$port" "tcp:$port" >/dev/null
  request=$(python3 -c 'import json,sys; r=json.loads(sys.argv[1]); r["record"]=json.load(open(sys.argv[2])); print(json.dumps(r))' "$request" "$stage/record.json")
fi
printf '%s' "$request" >build/checkup-request.json
"${adb[@]}" push build/checkup-request.json "$dir/checkup-request.json" >/dev/null
rm -f build/checkup-request.json
"${adb[@]}" shell svc power stayon usb
"${adb[@]}" shell input keyevent KEYCODE_WAKEUP
"${adb[@]}" shell cmd deviceidle tempwhitelist -d $(( timeout * 1000 )) $pkg >/dev/null
"${adb[@]}" shell am start -n "$pkg/io.reader.hon.MainActivity" --ez checkup true >/dev/null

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

if (( record )); then
  kill -TERM "$proxy_pid" && wait "$proxy_pid" || true
  proxy_pid=''
  # Only extensions that didn't fail are kept: a failing one's answers would replay the failure.
  python3 - "$out/android-$model.json" "$stage" <<'PY'
import json, os, shutil, sys
report, stage = sys.argv[1], sys.argv[2]
os.makedirs('fixtures', exist_ok=True)
for c in json.load(open(report))['checkups']:
    tape = os.path.join(stage, c['source'] + '.tape')
    if c['status'] in ('pass', 'warn') and os.path.exists(tape):
        shutil.move(tape, os.path.join('fixtures', c['source'] + '.tape'))
        print(f"recorded {c['name']}")
PY
fi
