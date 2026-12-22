#!/usr/bin/env bash
# A phone pulled out during its checkup while another is plugged in: the other one's old report
# isn't taken for this one's. The adb here stands in for both. Takes about 15 s.
set -uo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/bin" "$tmp/repo/site" "$tmp/repo/build"
cp -r tool "$tmp/repo/"
echo '//' >"$tmp/repo/site/one.js"
cat >"$tmp/bin/adb" <<'ADB'
#!/usr/bin/env bash
phone=
[[ ${1:-} == -s ]] && { phone=$2; shift 2; }
if [[ -f $FAKE/swapped ]]; then
  [[ -z $phone || $phone == B ]] || { echo "adb: device '$phone' not found" >&2; exit 1; }
  phone=B
else
  phone=A
fi
old='{"checkups": [{"name": "Old", "source": "old", "status": "fail", "ms": 1}]}'
case "$*" in
  get-serialno) echo "$phone" ;;
  *ro.product.model*) echo "Phone-$phone" ;;
  *pidof*) echo up; touch "$FAKE/swapped" ;;
  *"exec-out cat"*checkup-report.json) [[ $phone == B ]] && echo "$old" ;;
  pull*) echo "$old" >"${*: -1}" ;;
esac
exit 0
ADB
chmod +x "$tmp/bin/adb"
FAKE=$tmp PATH=$tmp/bin:$PATH HON_CHECKUP_TIMEOUT=1 bash "$tmp/repo/tool/device_checkup.sh" one >"$tmp/out" 2>&1
if compgen -G "$tmp/repo/build/checkup/*" >/dev/null; then
  echo "FAIL: the other phone's report was taken"; cat "$tmp/out"; exit 1
fi
grep -q 'Nothing checked in' "$tmp/out" || { echo "FAIL: stopped for another reason"; cat "$tmp/out"; exit 1; }
echo ok
