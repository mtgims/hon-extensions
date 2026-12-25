# Waiting for Hon's checkup, shared by device_checkup.sh (a phone over adb) and ios_checkup.sh
# (a simulator). Sourced, not run. The caller defines:
#   read_file NAME   prints NAME from the folder Hon reports into, nothing when it isn't there
#   hon_running      succeeds unless Hon is known to have quit
# Hon writes checkup-partial.* after each extension and checkup-report.* when done; a report
# counts once it parses, so one caught mid-write (older Hon) is read again next time.

# checkup_wait COUNT STALL: until the report is there, Hon quits, or STALL seconds pass with no
# extension finished. Sets $report to the name to fetch: checkup-report, or checkup-partial for
# a run cut off. Returns 0 when finished, 2 when cut off, 1 when nothing was checked.
checkup_wait() {
  local count=$1 stall=$2 last done_n=0 n why
  last=$(date +%s)
  report=checkup-report
  while :; do
    if [[ $(read_file checkup-report.json | _checkups) -ge 0 ]]; then return 0; fi
    n=$(read_file checkup-partial.json | _checkups)
    if (( n > done_n )); then
      done_n=$n last=$(date +%s)
      echo "$n of $count checked" >&2
    fi
    if ! hon_running; then
      # It may have finished as it quit.
      if [[ $(read_file checkup-report.json | _checkups) -ge 0 ]]; then return 0; fi
      why="Hon quit"
      break
    fi
    if (( $(date +%s) - last > stall )); then
      why="Nothing checked in ${stall}s"
      break
    fi
    sleep 10
  done
  if (( done_n == 0 )); then
    echo "$why, before any extension was checked. Is Hon new enough, and did it start?" >&2
    return 1
  fi
  local running; running=$(read_file checkup-partial.json | _running)
  echo "$why: keeping the $done_n that were checked${running:+; still running: $running}" >&2
  report=checkup-partial
  return 2
}

# How many finished checkups a report on stdin holds; -1 when it isn't a whole report. Hon lists an
# extension from its first step on, marked unfinished until its last.
_checkups() {
  python3 -c 'import json, sys
try: print(sum(not (isinstance(c, dict) and c.get("unfinished")) for c in json.load(sys.stdin)["checkups"]))
except Exception: print(-1)'
}

# The names of those a report on stdin says are still running, and the step each is at.
_running() {
  python3 -c 'import json, sys
try: print(", ".join("%s (%s)" % (c["name"], c["steps"][-1]["name"] if c["steps"] else "not started") for c in json.load(sys.stdin)["checkups"] if c.get("unfinished")))
except Exception: pass'
}
