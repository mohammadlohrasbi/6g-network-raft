#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
release=${1:?commit}
[[ "$release" =~ ^[0-9a-f]{40}$ ]]
old=174433a33319be1545dda7d51caed14648164820
work=$(mktemp -d /root/c-events.XXXXXXXX)
echo "Backup $work"
mkdir -p "$work"/{before,new}/public "$work/new/server"
files=(public/c-events.js public/dynamic-c.js public/dynamic-c.html)
for f in "${files[@]}" server/c-events.test.js server/contract-fn-map.js; do
 git show "$release:$f" >"$work/new/$f"
 if [[ $f = public/* ]]; then
   [[ ! -L "$f" ]]
   if [[ -f "$f" ]]; then
     cmp -s "$work/new/$f" "$f" || git show "$old:$f" | cmp - "$f" || { echo "STOP local changes $f";exit 1; }
     cp -p "$f" "$work/before/$f"
   else [[ "$f" = public/c-events.js ]]; fi
 fi
done
node --check "$work/new/public/dynamic-c.js"
node --test "$work/new/server/c-events.test.js"
rollback(){
 for f in "${files[@]}";do
   if [[ -f "$work/before/$f" ]];then cp -p "$work/before/$f" "$f";fi
 done
 echo "RESTORED $work"
}
trap rollback ERR
for f in "${files[@]}";do
 tmp=$(mktemp public/.event.XXXXXXXX)
 install -m 644 "$work/new/$f" "$tmp"
 mv -f "$tmp" "$f"
done
for f in "${files[@]}";do
 curl --max-time 12 -fsS "http://127.0.0.1:3000/${f#public/}" | cmp - "$f"
done
trap - ERR
echo PASS_C_EVENTS
