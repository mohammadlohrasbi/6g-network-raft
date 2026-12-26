#!/usr/bin/env bash
# Static assets only. Publish the navigation last, preserve local edits.
set -euo pipefail
cd /root/6g-network-raft
base=850199c99cba95a16d5caef94210d174c211233f
rev=${1:?release}
[[ $rev =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$rev"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
work=$(mktemp -d /root/papers-ui-backup.XXXXXXXX)
echo "Backup $work"
mkdir "$work/new" "$work/old"
files=(papers.css papers.js paper-{1..4}.svg papers.html lab.js index.html)
for f in "${files[@]}"; do
  git show "$rev:public/$f" > "$work/new/$f"
  [[ ! -L public/$f && -s "$work/new/$f" ]]
  if [[ -e public/$f ]];then
    cp -p "public/$f" "$work/old/$f"
    cmp -s "public/$f" "$work/new/$f" && continue
    git show "$base:public/$f" > "$work/base" && cmp -s "$work/base" "public/$f" || { echo "STOP local change $f";exit 1; }
  else
    [[ $f != lab.js && $f != index.html ]]
  fi
done
node --check "$work/new/lab.js"
node --check "$work/new/papers.js"
test "$(grep -o '<article id="paper-' "$work/new/papers.html"|wc -l)" -eq 9
changed=()
rollback(){
 trap - ERR INT TERM
 for f in "${changed[@]}";do
  if [[ -f $work/old/$f ]];then cp -p "$work/old/$f" "public/$f";else rm -f "public/$f";fi
 done
 echo ROLLBACK_PAPERS
 exit 1
}
trap rollback ERR INT TERM
for f in "${files[@]}"; do
 if ! cmp -s "public/$f" "$work/new/$f";then
  changed+=("$f")
  tmp=$(mktemp public/.papers.XXXXXXXX)
  install -m 644 "$work/new/$f" "$tmp"
  mv -f "$tmp" "public/$f"
 fi
 curl --noproxy '*' -fsS --max-time 15 "http://127.0.0.1:3000/$f" -o "$work/http"
 cmp "$work/http" "$work/new/$f"
done
trap - ERR INT TERM
echo PASS_PAPERS_UI
