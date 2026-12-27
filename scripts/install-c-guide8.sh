#!/usr/bin/env bash
# Static assets only. Publish the navigation last, preserve local edits.
set -euo pipefail
cd /root/6g-network-raft
base=95ef72ea0300044dd0790c120d9e24596d5b098e
rev=${1:?release}
[[ $rev =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$rev"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
work=$(mktemp -d /root/c-guide8-backup.XXXXXXXX)
echo "Backup $work"
mkdir "$work/new" "$work/old"
files=(c-lab-guide.html dynamic-c.html)
for f in "${files[@]}"; do
  git show "$rev:public/$f" > "$work/new/$f"
  [[ ! -L public/$f && -s "$work/new/$f" ]]
  if [[ -e public/$f ]];then
    cp -p "public/$f" "$work/old/$f"
    cmp -s "public/$f" "$work/new/$f" && continue
    git show "$base:public/$f" > "$work/base" && cmp -s "$work/base" "public/$f" || { echo "STOP local change $f";exit 1; }
  else
    echo "STOP missing $f";exit 1
  fi
done
grep -q 'data-guide="8"' "$work/new/c-lab-guide.html"
sed -n '/^<script>$/,/^<\/script>/p' "$work/new/c-lab-guide.html" | sed '1d;$d' > "$work/test.js"
grep -q 'function route7' "$work/test.js"
node --check "$work/test.js"
grep -q 'v=8#atlas8' "$work/new/dynamic-c.html"
[[ $(grep -o 'class="metric8"' "$work/new/c-lab-guide.html" | wc -l) == 27 ]]
changed=()
rollback(){
 trap - ERR INT TERM
 for f in "${changed[@]}";do
  if [[ -f $work/old/$f ]];then cp -p "$work/old/$f" "public/$f";else rm -f "public/$f";fi
 done
 echo ROLLBACK_C_GUIDE8
 exit 1
}
trap rollback ERR INT TERM
for f in "${files[@]}"; do
 if ! cmp -s "public/$f" "$work/new/$f";then
  changed+=("$f")
  tmp=$(mktemp public/.study.XXXXXXXX)
  install -m 644 "$work/new/$f" "$tmp"
  mv -f "$tmp" "public/$f"
 fi
 curl --noproxy '*' -fsS --max-time 15 "http://127.0.0.1:3000/$f" -o "$work/http"
 cmp "$work/http" "$work/new/$f"
done
trap - ERR INT TERM
echo PASS_C_GUIDE8_UI
