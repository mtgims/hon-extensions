#!/usr/bin/env bash
# Whether gh can reach GitHub without anyone there: exits 0 when it can, else 1 with the reason.
# gh keeps its login in the desktop keyring, and a locked keyring asks for its password in a
# window and waits there (a run from the timer at start-up, before anyone logged in). The lock
# is read from the Secret Service without unlocking it, so nothing asks.
#   tool/github_ready.sh
set -uo pipefail

if [[ -n ${GH_TOKEN:-}${GITHUB_TOKEN:-} ]]; then
  exit 0
fi
locked=$(busctl --user get-property org.freedesktop.secrets /org/freedesktop/secrets/aliases/default \
  org.freedesktop.Secret.Collection Locked 2>/dev/null)
case $locked in
  'b false') exit 0 ;;
  'b true')
    echo "The keyring is locked, so gh would ask for its password"
    exit 1 ;;
esac
# No Secret Service: gh keeps its login in its own file, which asks for nothing.
if timeout 30 gh auth status >/dev/null 2>&1; then
  exit 0
fi
echo "gh isn't logged in (gh auth login)"
exit 1
