#!/usr/bin/env bash
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release SHA}
base=098e22b85bbe072f9938b5c2b07f3b08f80a86c8
[[ $rev =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$rev"
if ! git show "$base:server/c-relay.js" | cmp -s - server/c-relay.js; then
  git show "$base:scripts/install-c-relay.sh" | bash -s -- "$base"
fi
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
for f in server/{dynamic-c,c-relay,c-adaptive}.js public/{dynamic-c,c-events,c-figures}.js; do
  git show "$base:$f" | cmp - "$f" || { echo "STOP: drift $f"; exit 1; }
done
echo PASS_BEST_SIGNAL_FILES
f=public/dynamic-c.html
[[ -f $f && ! -L $f ]]
work=$(mktemp -d /root/c-clean.XXXXXXXX)
echo "Backup $work"
cp -p "$f" "$work/original"
git show "$rev:$f" > "$work/new"
grep -q 'c-switch' "$work/new"
if ! cmp -s "$work/new" "$f"; then
  git show "$base:$f" | cmp - "$f" || { echo "STOP: local changes"; exit 1; }
  tmp=$(mktemp public/.clean.XXXXXXXX)
  trap 'rm -f -- "$tmp"' EXIT
  install -m644 "$work/new" "$tmp"
  mv -f "$tmp" "$f"
fi
if ! curl --noproxy '*' --retry 2 --max-time 15 -fsS http://127.0.0.1:3000/dynamic-c.html | cmp - "$work/new"; then
  cp -p "$work/original" "$f"
  echo ROLLBACK
  exit 1
fi
echo PASS_C_CLEAN_INSTALLED
