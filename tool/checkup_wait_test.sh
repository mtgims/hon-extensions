#!/usr/bin/env bash
# Tests checkup_wait.sh with a folder standing in for Hon's and a clock moved by the waits.
#   tool/checkup_wait_test.sh
set -uo pipefail
cd "$(dirname "$0")/.."
. tool/checkup_wait.sh
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
failed=0

read_file() { cat "$d/$1" 2>/dev/null; }
hon_running() { [[ ! -f $d/quit ]]; }
# Each wait moves a fake clock and lets the scenario change Hon's folder.
now=0
date() { echo "$now"; }
sleep() { now=$((now + $1)); step; }

check() {
  local name=$1 want_status=$2 want_report=$3 by=${4:-} got
  checkup_wait 3 60 2>/dev/null
  got=$?
  if [[ $got == "$want_status" && $report == "$want_report" && ( -z $by || $now -le $by ) ]]; then
    echo "ok: $name"
  else
    echo "FAILED: $name: status $got, report $report at ${now}s (wanted $want_status, $want_report${by:+ by ${by}s})"
    failed=1
  fi
  rm -f "$d"/*
  now=0
}

# Finished: the report shows up after a partial one.
step() { case $now in 10) echo '{"checkups":[1]}' >"$d/checkup-partial.json" ;; 20) echo '{"checkups":[1,2,3]}' >"$d/checkup-report.json" ;; esac; }
check 'a finished run' 0 checkup-report

# A report caught mid-write doesn't count until it parses.
step() { case $now in 10) printf '{"checkups":[1,' >"$d/checkup-report.json" ;; 20) echo '{"checkups":[1,2,3]}' >"$d/checkup-report.json" ;; esac; }
check 'a half-written report is read again' 0 checkup-report

# Stuck after one: the partial report is kept, and progress resets the stall clock.
step() { case $now in 50) echo '{"checkups":[1]}' >"$d/checkup-partial.json" ;; esac; }
check 'a run that stops progressing keeps what it checked' 2 checkup-partial

# A partial report caught mid-write doesn't undo progress.
step() { case $now in 10) echo '{"checkups":[1,2]}' >"$d/checkup-partial.json" ;; 20) printf '{"chec' >"$d/checkup-partial.json" ;; 90) touch "$d/quit" ;; esac; }
check 'a half-written partial report keeps the count' 2 checkup-partial

# Hon quits: stop at once instead of waiting out the stall.
step() { case $now in 10) echo '{"checkups":[1]}' >"$d/checkup-partial.json" ;; 20) touch "$d/quit" ;; esac; }
check 'Hon quitting ends the wait' 2 checkup-partial 30

# Hon quits having checked nothing.
step() { case $now in 10) touch "$d/quit" ;; esac; }
check 'nothing checked' 1 checkup-report

# An extension still running isn't one that was checked: it neither counts nor is left unnamed.
step() { case $now in 10) echo '{"checkups":[{"name":"A"},{"name":"B","unfinished":true,"steps":[{"name":"Pages"}]}]}' >"$d/checkup-partial.json" ;; esac; }
said=$(checkup_wait 2 60 2>&1)
if [[ $said == *'1 of 2 checked'* && $said == *'still running: B (Pages)'* ]]; then echo 'ok: what still runs is named'; else echo "FAILED: what still runs is named: $said"; failed=1; fi

exit $failed
