#!/usr/bin/env bash
# Once a day while the computer is on (tool/systemd/hon-checkup.timer): build, check every extension
# on recorded answers, then live on Linux (recording them again) and on the phone if one is plugged in,
# fetch the day's GitHub checkup (Windows, iOS), turn failures into GitHub issues, then let
# Claude Code work through the open issues and open pull requests (those last steps only when gh
# can log in without asking: tool/github_ready.sh). It never pushes to main or merges anything.
#   tool/nightly.sh [--no-fix]
set -uo pipefail
cd "$(dirname "$0")/.."
export PATH=$HOME/.local/share/mise/installs/flutter/3.50.2/bin:$PATH
export HON_NIGHTLY=1 HON_LIVE=1

day=$(date +%F)
mkdir -p build/nightly
# The timer fires at start-up and at 18:00; one run a day is enough.
if [[ -f build/nightly/$day.done && ${1:-} != --again ]]; then exit 0; fi
exec > >(tee -a "build/nightly/$day.log") 2>&1
echo "== $(date -Is)"

if [[ -n $(git status --porcelain) ]]; then
  echo "Uncommitted changes here; not touching them. Nothing run."
  exit 1
fi
git checkout -q main && git pull -q --ff-only || { echo "Couldn't update main"; exit 1; }
(cd ../hon && git pull -q --ff-only) || echo "Hon not updated; using what's checked out"

tool/build.sh "$HOME/.config/hon/extensions-repo-key.txt" >/dev/null
rm -rf build/checkup
# Recorded answers first: a failure there is Hon or an extension changing, not a site.
if compgen -G 'fixtures/*.tape' >/dev/null; then
  tool/replay.sh || true
fi
tool/checkup.sh --record || true

if adb get-state >/dev/null 2>&1; then
  tool/device_checkup.sh --record >/dev/null || echo "Phone checkup failed"
  cat build/checkup/android-*.txt 2>/dev/null
else
  echo "No phone connected"
fi

# Its own token when there is one: fine-grained, this repo's issues, pull requests, branches and
# runs only, so the unattended fixer can't reach further, and no keyring is needed.
token=$HOME/.config/hon/nightly-gh-token
if [[ -f $token ]]; then
  if [[ $(stat -c %a "$token") != 600 ]]; then
    echo "$token can be read by others: not used (chmod 600 it)"
  else
    GH_TOKEN=$(<"$token")
    export GH_TOKEN
  fi
fi

# Everything below needs gh. Without it (a locked keyring would ask for its password and wait)
# the runs from home above still happened; their issues wait for the next run.
if ! why=$(tool/github_ready.sh); then
  echo "GitHub steps skipped: $why"
  touch "build/nightly/$day.done"
  exit 0
fi

# GitHub's run of the last day, if there was one: judged next to these runs from home.
run=$(gh run list --workflow checkup.yml --branch main --status completed --limit 10 --json databaseId,event,createdAt \
  --jq '[.[] | select(.event != "pull_request")] | first | select(.createdAt > (now - 30*3600 | todate)) | .databaseId' 2>/dev/null)
if [[ -n $run ]]; then
  gh run download "$run" -p 'checkup-*' -D build/checkup/ci >/dev/null || echo "Couldn't fetch GitHub's checkup $run"
else
  echo "No GitHub checkup in the last day"
fi

shopt -s nullglob
reports=(build/checkup/*.json build/checkup/ci/*/*.json)
(( ${#reports[@]} )) && tool/file_issues.py --state build/nightly/ci-streaks.json "${reports[@]}"

[[ ${1:-} == --no-fix ]] && { touch "build/nightly/$day.done"; exit 0; }
open=$(gh issue list --state open --json number --jq length)
if (( open == 0 )); then
  echo "No open issues"
  touch "build/nightly/$day.done"
  exit 0
fi
claude -p "$(cat tool/fix-prompt.md)" \
  --settings '{"includeCoAuthoredBy": false}' \
  --permission-mode acceptEdits \
  --disallowedTools "Read(./fixtures/**)" "Read(./build/tapes/**)" "Grep(./fixtures/**)" \
    "Bash(git push --no-verify:*)" "Bash(git add -f:*)" "Bash(git add --force:*)" \
  --allowedTools "Read" "Edit" "Write" "Grep" "Glob" "WebFetch" \
    "Bash(gh issue:*)" "Bash(gh pr:*)" "Bash(gh label:*)" "Bash(gh run:*)" \
    "Bash(git status:*)" "Bash(git diff:*)" "Bash(git log:*)" "Bash(git checkout:*)" "Bash(git switch:*)" \
    "Bash(git add:*)" "Bash(git commit:*)" "Bash(git push:*)" "Bash(git branch:*)" \
    "Bash(flutter test:*)" "Bash(deno check:*)" "Bash(tool/build.sh:*)" "Bash(tool/checkup.sh:*)" "Bash(tool/device_checkup.sh:*)" \
    "Bash(curl:*)" "Bash(adb devices:*)"
git checkout -q main
touch "build/nightly/$day.done"
