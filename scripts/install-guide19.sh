#!/usr/bin/env bash
# Static UI only. Preserve local edits, old runs, and the running dashboard.
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release}
base=c1fc8e7026dbf4d07182ee61e1b6307e57640148
[[ $rev =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$rev"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
work=$(mktemp -d /root/guide19.XXXXXXXX)
echo "Backup $work"
files=(c-lab-guide.html dynamic-c.html test-guide-fa.html)
for f in "${files[@]}"; do
 [[ -f public/$f && ! -L public/$f ]]
 git show "$rev:public/$f" > "$work/new-$f"
 if [[ $f == test-guide-fa.html ]]; then
   git show "$base:public/$f" > "$work/base"
   python3 - "$work/base" "public/$f" "$work/new-$f" <<'END'
from pathlib import Path
import sys
base,live,new=map(Path,sys.argv[1:])
def parts(path):
 s=path.read_text()
 start=s.index('<h2 id="dynamic-c">')
 return (s[s.index('<a href="#dc-start">'):s.index('</div>',s.index('<a href="#dc-start">'))],s[start:s.index('</div></main></div>',start)])
s=live.read_text()
for old,current,desired in zip(parts(base),parts(live),parts(new)):
 if current not in (old,desired) or s.count(current)!=1:sys.exit('STOP local C chapter edits')
 s=s.replace(current,desired)
new.write_text(s)
END
 elif ! cmp -s "public/$f" "$work/new-$f"; then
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
 curl --noproxy '*' -fsS --max-time 15 "http://127.0.0.1:3000/$f?v=guide19" | cmp - "$work/new-$f"
 echo "HTTP_OK $f"
done
trap - ERR INT TERM
echo PASS_GUIDE19
