#!/usr/bin/env bash
# Static UI only. Preserve local edits, old runs, and the running dashboard.
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release}
base=a7f5b55bd2b8e5c2df54a46420da6a9c5efb829e
[[ $rev =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$rev"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
work=$(mktemp -d /root/access21.XXXXXXXX)
echo "Backup $work"
files=(c-access.js dynamic-c.js dynamic-suite.js c-lab-guide.html dynamic-c.html)
mkdir -p "$work"/{public,server}
for f in "${files[@]}"; do
 [[ ! -L public/$f ]]
 git show "$rev:public/$f" > "$work/new-$f"
 if [[ -f public/$f ]]; then
   if ! cmp -s "public/$f" "$work/new-$f"; then
     git show "$base:public/$f" | cmp - "public/$f" || { echo "STOP local changes $f"; exit 1; }
   fi
   cp -p "public/$f" "$work/$f"
 else
   [[ "$f" == c-access.js ]]
 fi
 if [[ $f == *.js ]]; then node --check "$work/new-$f"; fi
done
cp "$work/new-c-access.js" "$work/public/c-access.js"
cp server/*.js "$work/server/"
git show "$rev:server/c-access.test.js" > "$work/server/c-access.test.js"
node --test "$work/server/c-access.test.js"
deploy(){
 local tmp
 tmp=$(mktemp public/.stage.XXXXXXXX)
 install -m644 "$1" "$tmp"
 mv -f "$tmp" "public/$2"
}
rollback(){
 trap - ERR INT TERM
 for f in "${files[@]}"; do
   if [[ -f $work/$f ]];then deploy "$work/$f" "$f"
   elif [[ $f == c-access.js ]] && cmp -s "public/$f" "$work/new-$f"; then rm -f "public/$f"; fi
 done
 echo ROLLBACK
 exit 1
}
trap rollback ERR INT TERM
for f in "${files[@]}"; do deploy "$work/new-$f" "$f";done
for f in "${files[@]}"; do
 curl --noproxy '*' -fsS --max-time 15 "http://127.0.0.1:3000/$f?v=access21" | cmp - "$work/new-$f"
 echo "HTTP_OK $f"
done
trap - ERR INT TERM
echo PASS_ACCESS21
