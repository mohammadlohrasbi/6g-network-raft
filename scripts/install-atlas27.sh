#!/usr/bin/env bash
set -euo pipefail
cd /root/6g-network-raft
v=${1:?release}
base=272e8ffc7a6f33e4f6e89efadbe2526686e20d7a
[[ $v =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$v"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
work=$(mktemp -d /root/atlas27-backup.XXXXXXXX)
echo "Backup: $work"
mkdir "$work/new" "$work/old"
files=(c-figures.js dynamic-c.js c-lab-guide.html dynamic-c.html)
for f in "${files[@]}"; do
  [[ -f public/$f && ! -L public/$f ]]
  git show "$v:public/$f" > "$work/new/$f"
  if ! cmp -s "public/$f" "$work/new/$f" && [[ $(git hash-object public/"$f") != $(git rev-parse "$base:public/$f") ]]; then
    echo "Local edits preserved: $f"; exit 1
  fi
  cp -p "public/$f" "$work/old/$f"
  if [[ $f == *.js ]]; then node --check "$work/new/$f"; fi
done
cp public/{c-backlog,c-access,c-study}.js "$work/new/"
mkdir "$work/server"
cp server/*.js "$work/server/"
ln -s new "$work/public"
git show "$v:server/c-atlas27.test.js" > "$work/server/c-atlas27.test.js"
node --test "$work/server/c-atlas27.test.js"
publish(){
  local f=$1 tmp
  tmp=$(mktemp public/.chart23.XXXXXXXX)
  cp -p "$2/$f" "$tmp" && chmod 644 "$tmp" && mv -f "$tmp" "public/$f"
}
trap 'trap - ERR; echo ROLLBACK; for f in "${files[@]}"; do publish "$f" "$work/old"; done; exit 1' ERR
for f in "${files[@]}"; do publish "$f" "$work/new"; done
for f in "${files[@]}"; do
 curl --noproxy '*' -fsS --max-time 15 "http://127.0.0.1:3000/$f?v=atlas27" -o "$work/check"
 cmp "$work/check" "$work/new/$f"
 echo "HTTP_OK $f"
done
trap - ERR
echo PASS_ATLAS27
