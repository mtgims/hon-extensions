#!/usr/bin/env bash
# Tests github_ready.sh with busctl and gh stood in for on the PATH.
#   tool/github_ready_test.sh
set -uo pipefail
cd "$(dirname "$0")/.."
d=$(mktemp -d)
trap 'rm -rf "$d"' EXIT
failed=0

# $1: what busctl prints (empty: no Secret Service); $2: gh auth status's exit code.
fake() {
  if [[ -n $1 ]]; then
    printf '#!/usr/bin/env bash\necho "%s"\n' "$1" >"$d/busctl"
  else
    printf '#!/usr/bin/env bash\nexit 1\n' >"$d/busctl"
  fi
  printf '#!/usr/bin/env bash\necho called >>"%s/gh-called"\nexit %s\n' "$d" "$2" >"$d/gh"
  chmod +x "$d/busctl" "$d/gh"
  rm -f "$d/gh-called"
}

check() {
  local name=$1 want=$2 want_gh=$3 got said
  said=$(env -u GH_TOKEN -u GITHUB_TOKEN ${TOKEN:+GH_TOKEN=$TOKEN} PATH="$d:$PATH" tool/github_ready.sh)
  got=$?
  local gh=no
  [[ -f $d/gh-called ]] && gh=yes
  if [[ $got == "$want" && $gh == "$want_gh" ]]; then
    echo "ok: $name"
  else
    echo "FAILED: $name: exit $got, gh called: $gh ($said); wanted exit $want, gh called: $want_gh"
    failed=1
  fi
}

fake 'b false' 1
check 'an unlocked keyring is ready without asking gh' 0 no
fake 'b true' 0
check 'a locked keyring is not ready, and gh is never run to ask for its password' 1 no
fake '' 0
check 'without a keyring, gh logged in from its own file is ready' 0 yes
fake '' 1
check 'without a keyring, gh not logged in is not ready' 1 yes
fake 'b true' 1
TOKEN=abc check 'a token in the environment needs no keyring' 0 no

exit $failed
