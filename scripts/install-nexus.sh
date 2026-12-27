#!/usr/bin/env bash
# Install only the shared site shell. Keep local page customizations and stored results.
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release SHA}
[[ $rev =~ ^[0-9a-f]{40}$ ]]
git merge-base --is-ancestor 3a0b979f4e2d3089209cea29f932acaf77fc1f5e "$rev"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
work=$(mktemp -d /root/nexus-backup.XXXXXXXX)
echo "Backup $work"
mkdir "$work"/{public,old,server}
files=(nexus-field.svg nexus.css nexus.js dashboard.html explorer.html gossip.html ledger-admin.html network-ops.html papers.html research.html scenario.html test-dashboard.html test-guide-fa.html test.html c-lab-guide.html dynamic-c.html index.html)
for f in "${files[@]}";do
 [[ ! -L public/$f ]]
 git show "$rev:public/$f" > "$work/public/$f"
 [[ -s $work/public/$f ]]
 if [[ -e public/$f ]];then
  cp -p "public/$f" "$work/old/$f"
  cmp -s "public/$f" "$work/public/$f" && continue
  if [[ $f != *.html ]];then echo "STOP conflict $f";exit 1;fi
  python3 - "$work" "$f" <<'PY'
import sys,re
from pathlib import Path
w,name=sys.argv[1:]
old,new=[Path(w,d,name) for d in ['old','public']]
raw=old.read_bytes()
insert=re.findall(rb'<link rel="stylesheet" href="nexus.css\?v=1"><script defer src="nexus.js\?v=1" data-page="[-a-z]+"></script>',new.read_bytes())
if len(insert)!=1: raise SystemExit('Invalid release '+name)
if insert[0] in raw:
    new.write_bytes(raw)
elif b'nexus.js' in raw or b'nexus.css' in raw or raw.count(b'<body')!=1:
    raise SystemExit('STOP local conflict '+name)
else:
    token=b'</head>' if b'</head>' in raw else b'<body'
    updated=raw.replace(token,insert[0]+token,1)
    if updated!=new.read_bytes(): print('PRESERVED_LOCAL',name)
    new.write_bytes(updated)
PY
 else
  [[ $f != *.html ]] || { echo "STOP missing page $f";exit 1; }
 fi
done
git show "$rev:server/nexus.test.js" > "$work/server/nexus.test.js"
node --check "$work/public/nexus.js"
node --test "$work/server/nexus.test.js"
changed=()
rollback(){
 trap - ERR INT TERM
 for f in "${changed[@]}";do
  if [[ -f $work/old/$f ]];then cp -p "$work/old/$f" "public/$f";else rm -f "public/$f";fi
 done
 echo ROLLBACK_NEXUS
 exit 1
}
trap rollback ERR INT TERM
for f in "${files[@]}";do
 if ! cmp -s "public/$f" "$work/public/$f";then
  tmp=$(mktemp public/.nexus.XXXXXXXX)
  install -m 644 "$work/public/$f" "$tmp"
  changed+=("$f")
  mv -f "$tmp" "public/$f"
 fi
 curl --noproxy '*' -fsS --max-time 15 "http://127.0.0.1:3000/$f?v=1" -o "$work/http"
 cmp "$work/http" "$work/public/$f"
done
trap - ERR INT TERM
echo "PASS_NEXUS_UI checked=${#files[@]} changed=${#changed[@]}"
