#!/usr/bin/env bash
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release}
base=588fe80e2632b96e48625d80f1058360e6763753
[[ $rev =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$rev"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
file=public/dynamic-c.html
[[ -f $file && ! -L $file ]]
git show "$base:$file" | cmp - "$file" || { echo STOP_LOCAL_EDITS;exit 1; }
umask 077
backup=$(mktemp -d /root/view37-backup.XXXXXXXX)
echo "BACKUP $backup"
cp -p "$file" "$backup/old"
git show "$rev:$file" >"$backup/new"
grep -q 'class="presets37"' "$backup/new"
node --test server/c-matrix.test.js >"$backup/checks" || { tail -20 "$backup/checks";exit 1; }
tail -9 "$backup/checks"
swap=$(mktemp public/.view37.XXXXXXXX)
trap 'rm -f "$swap"' EXIT
install -m 644 "$backup/new" "$swap"
cmp "$file" "$backup/old"
mv -f "$swap" "$file"
if curl --noproxy '*' -fsS --max-time 15 http://127.0.0.1:3000/dynamic-c.html?v=view37 | cmp - "$file";then
 echo PASS_VIEW37
else
 cp -p "$backup/old" "$swap"
 mv -f "$swap" "$file"
 echo RESTORED_VIEW36
 exit 1
fi
