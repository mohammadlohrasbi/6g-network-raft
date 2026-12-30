#!/usr/bin/env bash
# Static UI only. Preserve local edits, old runs, and the running dashboard.
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release}
base=936ffba0c19e31eb0a78509ee2e1a3bbe18f3146
[[ $rev =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$rev"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
for f in server/{dynamic-c,dynamic-tests,org-load,c-relay}.js; do
 git show "$base:$f" | cmp - "$f" || { echo "Check runtime $f"; exit 1; }
done
work=$(mktemp -d /root/design18.XXXXXXXX)
echo "Backup $work"
files=(lab.js dynamic-tests.js dynamic-c.js c-lab-guide.html dynamic-c.html)
for f in "${files[@]}"; do
 [[ -f public/$f && ! -L public/$f ]]
 git show "$rev:public/$f" > "$work/new-$f"
 if ! cmp -s "public/$f" "$work/new-$f"; then
   git show "$base:public/$f" | cmp - "public/$f" || { echo "STOP local changes $f"; exit 1; }
 fi
 cp -p "public/$f" "$work/$f"
 if [[ $f == *.js ]]; then node --check "$work/new-$f"; fi
done
deploy(){
 local tmp
 tmp=$(mktemp public/.stage.XXXXXXXX)
 install -m644 "$1" "$tmp"
 mv -f "$tmp" "public/$2"
}
rollback(){
 trap - ERR INT TERM
 for f in "${files[@]}"; do deploy "$work/$f" "$f";done
 echo ROLLBACK
 exit 1
}
trap rollback ERR INT TERM
for f in "${files[@]}"; do deploy "$work/new-$f" "$f";done
for f in "${files[@]}"; do
 curl --noproxy '*' -fsS --max-time 15 "http://127.0.0.1:3000/$f?v=population18" | cmp - "$work/new-$f"
 echo "HTTP_OK $f"
done
trap - ERR INT TERM
echo PASS_POPULATION_DESIGN
