#!/usr/bin/env bash
set -euo pipefail
cd /root/6g-network-raft
v=${1:?release}
base=7d19e6e81da50639ce756315781823c9ae6d6698
[[ $v =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$v"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
work=$(mktemp -d /root/charts23-backup.XXXXXXXX)
echo "Backup: $work"
mkdir "$work/new" "$work/old"
files=(c-study.js c-figures.js dynamic-c.js c-lab-guide.html dynamic-c.html)
for f in "${files[@]}"; do
  [[ -f public/$f && ! -L public/$f ]]
  git show "$v:public/$f" > "$work/new/$f"
  if ! cmp -s "public/$f" "$work/new/$f" && [[ $(git hash-object public/"$f") != $(git rev-parse "$base:public/$f") ]]; then
    echo "Local edits preserved: $f"; exit 1
  fi
  cp -p "public/$f" "$work/old/$f"
  if [[ $f == *.js ]]; then node --check "$work/new/$f"; fi
done
cp public/{c-backlog,c-access}.js "$work/new/"
mkdir "$work/server"
ln -s new "$work/public"
git show "$v:server/c-charts23.test.js" > "$work/server/c-charts23.test.js"
node --test "$work/server/c-charts23.test.js"
publish(){
  local f=$1 tmp
  tmp=$(mktemp public/.chart23.XXXXXXXX)
  cp -p "$2/$f" "$tmp" && chmod 644 "$tmp" && mv -f "$tmp" "public/$f"
}
trap 'trap - ERR; echo ROLLBACK; for f in "${files[@]}"; do publish "$f" "$work/old"; done; exit 1' ERR
for f in "${files[@]}"; do publish "$f" "$work/new"; done
for f in "${files[@]}"; do
 curl --noproxy '*' -fsS --max-time 15 "http://127.0.0.1:3000/$f?v=charts23" -o "$work/check"
 cmp "$work/check" "$work/new/$f"
 echo "HTTP_OK $f"
done
trap - ERR
echo PASS_CHARTS23
