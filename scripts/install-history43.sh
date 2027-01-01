#!/usr/bin/env bash
# Install without restarting the dashboard. Shared history loads on the next normal start.
set -euo pipefail
cd /root/6g-network-raft
rev=$(git rev-parse --verify "${1:?commit}^{commit}")
base=d3f241f2eea10f8c2116ebdb6bb4d068b889f89b
git merge-base --is-ancestor "$base" "$rev"
work=$(mktemp -d /root/history43-backup.XXXXXXXX)
echo "Backup $work"
mkdir -p "$work"/{new,old}/{public,server}
files=(public/c-history.js server/c-history.js server/c-history.test.js server/dynamic-routes.js public/dynamic-c.js public/dynamic-c.html)
for f in "${files[@]}";do
  git show "$rev:$f" > "$work/new/$f"
  if [[ -e $f ]];then
    if ! cmp -s "$f" "$work/new/$f" && ! git show "$base:$f" | cmp -s - "$f";then
      echo "STOP local changes $f";exit 1
    fi
    cp -p "$f" "$work/old/$f"
  fi
  if [[ $f == *.js ]];then node --check "$work/new/$f";fi
done
node --test "$work/new/server/c-history.test.js"
pid=$(systemctl show dashboard.service -p MainPID --value)
for f in "${files[@]}";do
  install -m 644 "$work/new/$f" "$f.history43.$$"
  mv -f "$f.history43.$$" "$f"
done
for f in public/c-history.js public/dynamic-c.js public/dynamic-c.html;do
  curl --max-time 8 -fsS "http://127.0.0.1:3000/${f#public/}?v=43" | cmp - "$work/new/$f"
done
[[ $(systemctl show dashboard.service -p MainPID --value) == "$pid" ]]
echo PASS_HISTORY43_SAME_PID
