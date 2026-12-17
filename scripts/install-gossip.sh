#!/usr/bin/env bash
# Add the Gossip UI to the installed dynamic suite. No Docker changes at install.
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release SHA}
base=9752baabeaa37df593643183d6015286a5fed395
[[ $rev =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$rev"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
[[ ! -e test-tools/gossip/pending.json ]] || { echo 'Restore pending Gossip settings before installation'; exit 1; }
[[ -f server/dynamic-suite.js && -f server/study-routes.js && -f server/research-cpu.js ]] || { echo 'Install dynamic suite first'; exit 1; }
[[ $(df -Pm . | awk 'NR==2{print $4}') -ge 512 ]]
check_idle(){
local pid
pid=$(systemctl show dashboard.service -p MainPID --value)
[[ $pid =~ ^[1-9][0-9]*$ ]] && ss -Hlnpt 'sport = :3000' | grep -F "pid=$pid," >/dev/null || {
  echo 'STOP: dashboard PID does not match listener'; exit 1; }
curl --noproxy '*' --max-time 15 -fsS http://127.0.0.1:3000/api/bench/jobs |
  jq -e '(.jobs|type)=="array" and all(.jobs[]; .status!="running")' >/dev/null
node - "$pid" "$(getconf CLK_TCK)" <<'NODE'
const fs=require('fs');
const stat=fs.readFileSync('/proc/'+process.argv[2]+'/stat','utf8');
const boot=Number(fs.readFileSync('/proc/stat','utf8').match(/^btime (\d+)/m)[1]);
const start=boot+Number(stat.slice(stat.lastIndexOf(')')+2).split(' ')[19])/Number(process.argv[3]);
if(!Number.isFinite(start)||start<=boot||start>Date.now()/1000+2)throw Error('Invalid dashboard start time');
for(const name of ['dynamic-c','research','cellular-studies','network-checks','gossip']){
 const dir='test-tools/'+name;
 if(!fs.existsSync(dir))continue;
 for(const f of fs.readdirSync(dir)){
  const p=dir+'/'+f+(name==='gossip'?'/run.json':'');
  if(!p.endsWith('.json')||!fs.existsSync(p))continue;
  if(name==='network-checks'&&f!=='latest.json')continue;
  const run=JSON.parse(fs.readFileSync(p));
  if(!['running','preparing','restoring','draining'].includes(run.status))continue;
  const file=fs.lstatSync(p);
  // research.js keeps active runs in memory only. Its get() presents
  // records from a previous dashboard as interrupted, without rewriting them.
  const cutoff=(start-5)*1000;
  if(name==='research' && run.status==='running' && file.isFile() &&
     /^[a-f0-9-]{36}$/.test(run.id) && f===run.id+'.json' &&
     typeof run.started==='string' && Date.parse(run.started)<cutoff &&
     file.mtimeMs<cutoff && file.ctimeMs<cutoff){
    console.log('INTERRUPTED_RESEARCH_PRESERVED',p);
    continue;
  }
  console.error('STOP: active or uncertain operation',p,run.status,'updated',file.mtime.toISOString(),
    'dashboard started',new Date(start*1000).toISOString());
  process.exit(1);
 }
}
NODE
[[ $(systemctl show dashboard.service -p MainPID --value) == "$pid" ]] || {
  echo 'STOP: dashboard changed during checks'; exit 1; }
}
check_idle
work=$(mktemp -d /root/gossip-backup.XXXXXXXX)
echo "Backup: $work"
mkdir -p "$work"/{old,new}/{public,server}
files=(server/gossip-peer.js server/gossip.js server/gossip.test.js server/network-ops.js public/gossip.html public/gossip.js public/dynamic-c.html public/research.html public/test-guide-fa.html)
for f in "${files[@]}"; do
  [[ ! -L "$f" ]]
  git show "$rev:$f" > "$work/new/$f"
  if [[ -f "$f" ]]; then
    cp -p "$f" "$work/old/$f"
    if cmp -s "$f" "$work/new/$f"; then continue; fi
    if old=$(git rev-parse --verify "$base:$f" 2>/dev/null); then
      if [[ $(git hash-object "$f") == "$old" ]]; then continue; fi
      if [[ "$f" == public/test-guide-fa.html ]]; then
        python3 - "$f" "$work/new/$f" <<'PY'
from pathlib import Path
import sys
a,b=map(Path,sys.argv[1:])
s=a.read_text()
n=b.read_text()
assert 'id="dc-gossip"' not in s
i=s.index('</a>',s.index('<a href="#dc-suite">'))+4
j=n.index('<a href="#dc-gossip">')
s=s[:i]+n[j:n.index('</a>',j)+4]+s[i:]
i=s.rindex('</div>',0,s.index('</main>'))
b.write_text(s[:i]+n[n.index('<h3 id="dc-gossip">'):n.rindex('</div>',0,n.index('</main>'))]+s[i:])
PY
      else
        git diff -U1 "$base" "$rev" -- "$f" > "$work/patch"
        cp "$f" "$work/new/$f"
        (cd "$work/new" && git apply --check "$work/patch" && git apply "$work/patch") || {
          echo "STOP: local edits in $f"; exit 1; }
      fi
    else echo "STOP: local file differs: $f"; exit 1; fi
  fi
done
for f in dynamic-c.js scenario-core.js bench-catalog.js contract-fn-map.js research-cpu.js; do
  cp "server/$f" "$work/new/server/"
done
for f in "$work/new"/server/*.js "$work/new"/public/*.js; do node --check "$f"; done
node --test "$work/new/server/gossip.test.js"
url=http://127.0.0.1:3000
probe(){
  curl --noproxy '*' --connect-timeout 2 --max-time 5 -fsS "$url/$1" -o "$work/$2" 2>"$work/probe.err"
}
wait_api(){
  local start=$SECONDS
  echo "Waiting for dashboard API (up to 120s)..."
  while (( SECONDS-start < 120 )); do
    if probe api/bench/catalog catalog.json && systemctl is-active --quiet dashboard.service; then
      echo "Dashboard API ready after $((SECONDS-start))s"
      return 0
    fi
    sleep 2
  done
  cat "$work/probe.err" >&2
  return 1
}
changed=()
since=$(date +%s)
rollback(){
  trap - ERR
  set +e
  echo "Installation failed at line $1. Diagnostics: $work/dashboard.log" >&2
  journalctl -u dashboard.service --since "@$since" -n 60 --no-pager > "$work/dashboard.log" 2>&1
  tail -20 "$work/dashboard.log" >&2
  local failed=0 f
  for f in "${changed[@]}"; do
    if [[ -f "$work/old/$f" ]]; then cp -p "$work/old/$f" "$f" || failed=1
    else rm -f -- "$f" || failed=1; fi
  done
  if (( failed )); then echo "RESTORE_FAILED: $work" >&2
  elif (( ${#changed[@]} )); then
    echo "ROLLBACK: $work"
    if systemctl restart dashboard.service && wait_api; then echo 'PASS_RESTORED_API'
    else echo 'RESTORED_API_UNCONFIRMED' >&2; fi
  fi
  exit 1
}
check_idle
trap 'rollback "$LINENO"' ERR
for f in "${files[@]}"; do
  if cmp -s "$work/new/$f" "$f"; then continue; fi
  changed+=("$f")
  install -m 644 "$work/new/$f" "$f"
done
if (( ${#changed[@]} )); then systemctl restart dashboard.service; fi
wait_api
probe gossip.html page
cmp "$work/new/public/gossip.html" "$work/page"
probe gossip.js js
cmp "$work/new/public/gossip.js" "$work/js"
code=$(curl --noproxy '*' --connect-timeout 3 --max-time 15 -sS -o /dev/null -w '%{http_code}' "$url/api/network-ops/gossip")
test "$code" = 403
trap - ERR
echo PASS_GOSSIP_INSTALLED
