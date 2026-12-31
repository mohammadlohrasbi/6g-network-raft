#!/usr/bin/env bash
set -euo pipefail
cd /root/6g-network-raft
v=${1:?release}
[[ $v =~ ^[0-9a-f]{40}$ ]]
base=53c607ea97f1b85882e8d8e455f1c98b9fc191c9
git merge-base --is-ancestor "$base" "$v"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
f=public/c-lab-guide.html
[[ -f "$f" && ! -L "$f" ]]
umask 077
d=$(mktemp -d /root/guide29-backup.XXXXXXXX)
echo "Backup: $d"
git show "$v:$f" > "$d/new"
if ! cmp -s "$f" "$d/new" && [[ $(git hash-object "$f") != $(git rev-parse "$base:$f") ]]; then echo 'STOP local edits'; exit 1; fi
cp -p "$f" "$d/old"
publish(){
 local tmp
 tmp=$(mktemp public/.guide.XXXXXXXX)
 cp -p "$1" "$tmp" && chmod 644 "$tmp" && mv -f "$tmp" "$f"
}
trap 'trap - ERR; publish "$d/old"; echo ROLLBACK; exit 1' ERR
publish "$d/new"
curl --noproxy '*' -fsS --max-time 15 'http://127.0.0.1:3000/c-lab-guide.html?v=guide29' -o "$d/served"
cmp "$d/new" "$d/served"
grep -q 'id="design29"' "$d/served"
trap - ERR
echo PASS_GUIDE29
