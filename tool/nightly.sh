#!/usr/bin/env bash
# Once a day while the computer is on (tool/systemd/hon-checkup.timer): build, check every extension
# on recorded answers, then live on Linux (recording them again) and on the phone if one is plugged in,
# check what failed at home once more, fetch the day's GitHub checkup (Windows, iOS), turn
# failures into GitHub issues (a night it can't run its checkups is one issue too), then let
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

# A night whose checkups didn't run, or made no report, says so in one issue (closed again by the
# next night that runs); without gh it's only in this log.
trouble=()
say_trouble() {
  printf '%s\n' "${trouble[@]}"
  if tool/github_ready.sh >/dev/null 2>&1; then
    tool/file_issues.py --nightly "$(printf '%s\n\n' "${trouble[@]}")" || echo "Couldn't file the nightly's trouble"
  fi
}

if [[ -n $(git status --porcelain) ]]; then
  trouble+=("There were uncommitted changes in hon-extensions; nothing was run.")
  say_trouble
  exit 1
fi
if ! { git checkout -q main && git pull -q --ff-only; }; then
  trouble+=("Couldn't update main; nothing was run.")
  say_trouble
  exit 1
fi
(cd ../hon && git pull -q --ff-only) || echo "Hon not updated; using what's checked out"

if ! out=$(tool/build.sh "$HOME/.config/hon/extensions-repo-key.txt" 2>&1); then
  trouble+=("tool/build.sh failed; nothing was run:"$'\n'"$(tail -n 15 <<<"$out")")
  say_trouble
  exit 1
fi
rm -rf build/checkup
# Recorded answers first: a failure there is Hon or an extension changing, not a site.
if compgen -G 'fixtures/*.tape' >/dev/null; then
  tool/replay.sh || true
  [[ -f build/checkup/replay.json ]] || trouble+=("The replay made no report:"$'\n'"$(tail -n 15 build/replay.log 2>/dev/null)")
fi
out=$(tool/checkup.sh --record 2>&1)
echo "$out"
[[ -f build/checkup/linux.json ]] || trouble+=("The Linux checkup made no report:"$'\n'"$(tail -n 15 <<<"$out")")

phone=
if adb get-state >/dev/null 2>&1; then
  if tool/device_checkup.sh --record >/dev/null; then phone=1; else echo "Phone checkup failed"; fi
  cat build/checkup/android-*.txt 2>/dev/null
else
  echo "No phone connected"
fi

# What failed at home is checked once more now, minutes later, and counts only if it fails again
# (tool/file_issues.py): a site's passing trouble doesn't become an issue.
if [[ -f build/checkup/linux.json ]]; then
  again=$(tool/file_issues.py --recheck-names build/checkup/linux.json)
  if [[ -n $again ]]; then
    echo "Checking again on Linux: $again"
    # shellcheck disable=SC2086 # file names, one word each
    HON_REPORT=recheck-linux tool/checkup.sh $again >/dev/null || true
  fi
fi
if [[ -n $phone ]] && compgen -G 'build/checkup/android-*.json' >/dev/null; then
  again=$(tool/file_issues.py --recheck-names build/checkup/android-*.json)
  if [[ -n $again ]]; then
    echo "Checking again on the phone: $again"
    # shellcheck disable=SC2086
    tool/device_checkup.sh --recheck $again >/dev/null || echo "Phone's second check failed"
  fi
fi

# Everything below needs gh. Without it (a locked keyring would ask for its password and wait)
# the runs from home above still happened; their issues wait for the next run.
if ! why=$(tool/github_ready.sh); then
  echo "GitHub steps skipped: $why"
  (( ${#trouble[@]} )) && printf '%s\n' "${trouble[@]}"
  touch "build/nightly/$day.done"
  exit 0
fi
if (( ${#trouble[@]} )); then
  say_trouble
else
  tool/file_issues.py --nightly ok || echo "Couldn't close the nightly's trouble issue"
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
reports=(build/checkup/*.json build/checkup/ci/*/*.json)  # recheck-*.json included: read beside the first runs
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
