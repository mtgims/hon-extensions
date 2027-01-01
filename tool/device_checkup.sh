#!/usr/bin/env bash
# Runs Hon's checkup of the built extensions (site/*.js) on a phone over adb, without
# installing them over what the phone has, and pulls the report into build/checkup/.
#   tool/device_checkup.sh [-s SERIAL] [--record] [--quick] [--jobs N] [--app test|hon] [--recheck] [name|file.js ...]
#   names: weebcentral mangadex …
# --recheck: the report is recheck-android-<model>.json, the nightly's second look at what failed.
# --quick: does each site answer and do its pages show (no sampled chapters, one feed and one
# filter), for comparing builds or networks. --jobs: extensions checked side by side (4; 1 for
# times to compare; recording always 1).
# Runs in Hon Test (io.reader.hon.test, Hon's tool/test_apk.sh) unless --app hon asks for the
# installed Hon, whose data folder it then writes into. Needs the phone on the network the
# sites should be tested from, unlocked when it starts, and Hon newer than 1.3.0 (which keeps
# itself running for a checkup with the screen off). HON_CHECKUP_TIMEOUT: seconds with no
# extension finished before the run is stopped and what it checked kept (default 900: more than the 10
# minutes Hon gives one call).
# --record (Hon with recorded checkups, session 25 on): the extensions' traffic goes through the
# tape proxy on this PC (adb reverse), with what the phone's browser did for them (passed
# checks, hidden pages), and each one that doesn't fail is saved to fixtures/ for
# tool/replay.sh. This is how sites behind Cloudflare get recorded. Needs openssl.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH=$HOME/.local/share/mise/installs/flutter/3.50.2/bin:$PATH

# A call that hangs (a phone gone to sleep, a cable pulled) ends the run instead of holding it.
adb=(timeout 120 adb)
record=0
app=test
prefix=
extra=
while [[ ${1:-} == -* ]]; do
  case $1 in
    -s) adb+=(-s "$2"); shift 2 ;;
    --record) record=1; shift ;;
    --recheck) prefix=recheck-; shift ;;
    --quick) extra+=', "quick": true'; shift ;;
    --jobs) [[ $2 =~ ^[0-9]+$ ]] || { echo "--jobs takes a number" >&2; exit 2; }; extra+=", \"jobs\": $2"; shift 2 ;;
    --app) app=$2; shift 2 ;;
    *) echo "unknown option $1" >&2; exit 2 ;;
  esac
done
# Every call names the phone, or one plugged in when this one is pulled out would answer for it.
serial=$("${adb[@]}" get-serialno)
adb=(timeout 120 adb -s "$serial")
case $app in
  test) pkg=io.reader.hon.test ;;
  hon) pkg=io.reader.hon ;;
  *) echo "--app is test or hon" >&2; exit 2 ;;
esac
"${adb[@]}" shell pm path "$pkg" >/dev/null 2>&1 || { echo "$pkg isn't installed on the phone" >&2; exit 1; }
dir=/sdcard/Android/data/$pkg/files
# Seconds with no extension finished before the run counts as stuck (one waiting on a browser
# check a person has to pass can take minutes).
stall=${HON_CHECKUP_TIMEOUT:-900}

files=()
if [[ $# -gt 0 ]]; then
  for n in "$@"; do [[ $n == *.js ]] && files+=("$n") || files+=("site/$n.js"); done
else
  mapfile -t names < <(tool/live_names.sh)
  files=("${names[@]/#/site/}")
  files=("${files[@]/%/.js}")
fi

model=$("${adb[@]}" shell getprop ro.product.model | tr -d '\r' | tr ' ' '-')
android=$("${adb[@]}" shell getprop ro.build.version.release | tr -d '\r')
echo "$model (Android $android): ${#files[@]} extensions"
# Hon starts a checkup only when it comes to the front; behind the lock screen it never does.
"${adb[@]}" shell input keyevent KEYCODE_WAKEUP
if "${adb[@]}" shell dumpsys window | grep -qE 'isKeyguardShowing=true|mDreamingLockscreen=true'; then
  echo "The phone is locked: unlock it, then run this again. It may lock once Hon has started." >&2
  exit 1
fi

# Which way the phone reaches the sites: a VPN can make every site several times slower and
# draws more browser checks (its address is shared).
network=$("${adb[@]}" shell dumpsys connectivity | python3 -c '
import re, sys
kinds = {"WIFI": "Wi-Fi", "MOBILE": "mobile data", "ETHERNET": "Ethernet"}
up = re.findall(r"NetworkAgentInfo\{network\{\d+\}.*?ni\{([A-Z]+)\S* CONNECTED", sys.stdin.read())
under = next((kinds[k] for k in kinds if k in up), "no network")
print(under + (", VPN on" if "VPN" in up else ""))')
echo "Network: $network"
if (( record )) && [[ $network == *VPN* ]]; then
  echo "The phone's VPN is on: a browser check passed through it doesn't hold from this computer. Turn it off for recording." >&2
  exit 1
fi

"${adb[@]}" shell "mkdir -p $dir/checkup && rm -f $dir/checkup/*.js $dir/checkup-report.* $dir/checkup-partial.*"
"${adb[@]}" push "${files[@]}" "$dir/checkup/" >/dev/null
names=$(printf '"checkup/%s",' "${files[@]##*/}")
request="{\"files\": [${names%,}]$extra}"

proxy_pid='' port=''
cleanup() {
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
# Hon keeps itself running for the checkup (a foreground service, as for downloads), so the
# screen may go off.
"${adb[@]}" shell am start -W -n "$pkg/io.reader.hon.MainActivity" --ez checkup true >/dev/null
# am start can return before the process shows in pidof (a freshly installed Hon most of all),
# and checkup_wait would take that for Hon having quit.
for _ in $(seq 60); do
  [[ $("${adb[@]}" shell "pidof $pkg >/dev/null && echo up" 2>/dev/null | tr -d '\r') == up ]] && break
  sleep 0.5
done

read_file() { "${adb[@]}" exec-out cat "$dir/$1" 2>/dev/null; }
# Only a clear answer that it's gone counts: a phone that doesn't answer adb is not Hon quitting.
hon_running() { [[ $("${adb[@]}" shell "pidof $pkg >/dev/null && echo up || echo down" 2>/dev/null | tr -d '\r') != down ]]; }
. tool/checkup_wait.sh
start=$(date +%s)
checkup_wait ${#files[@]} "$stall" || [[ $? == 2 ]] || exit 1

out=build/checkup
name=${prefix}android-$model
mkdir -p "$out"
[[ -f $out/$name.json ]] && mv "$out/$name.json" "$out/$name.last"
"${adb[@]}" pull "$dir/$report.json" "$out/$name.json" >/dev/null
"${adb[@]}" pull "$dir/$report.txt" "$out/$name.txt" >/dev/null
"${adb[@]}" shell "rm -rf $dir/checkup"
cat "$out/$name.txt"
# Every site unreachable is the phone's network, not the extensions: no report for issues.
if ! grep -qE '^  (pass|warn|blocked) ' "$out/$name.txt" && grep -q 'Could not reach' "$out/$name.txt"; then
  mv "$out/$name.json" "$out/$name.offline"
  echo "Hon couldn't reach any site from the phone; report kept as $out/$name.offline" >&2
  exit 1
fi
# The network and what was asked go in the report; a run much slower than the last one asked
# the same way says so, as the network is the likely cause.
python3 - "$out/$name.json" "$out/$name.last" "$network" "{${extra#, }}" <<'PY'
import json, os, statistics, sys
path, last_path, network, asked = sys.argv[1], sys.argv[2], sys.argv[3], json.loads(sys.argv[4])
r = json.load(open(path))
r['network'], r['asked'] = network, asked
json.dump(r, open(path, 'w'), indent=1)
def median(rep):
    ms = [c['ms'] for c in rep['checkups'] if c['status'] != 'blocked']
    return statistics.median(ms) / 1000 if ms else None
now = median(r)
if now is None:
    sys.exit()
line = f"Median {now:.0f} s per extension on {network}"
if os.path.exists(last_path):
    last = json.load(open(last_path))
    was = median(last)
    if was and last.get('asked') == asked:
        line += f"; last run {was:.0f} s on {last.get('network', 'an unknown network')}"
        if now > 2 * was:
            line += ": much slower, check the network before blaming the extensions"
print(line)
PY
echo "Took $(( $(date +%s) - start )) s. Report: $out/$name.json (device $serial)"

if (( record )); then
  kill -TERM "$proxy_pid" && wait "$proxy_pid" || true
  proxy_pid=''
  # Only extensions that didn't fail are kept: a failing one's answers would replay the failure.
  python3 - "$out/$name.json" "$stage" <<'PY'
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
[[ $report == checkup-report ]] || exit 1
