#!/usr/bin/env bash
# Add ledger maintenance controls to the installed dynamic suite. No Docker changes at install.
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release SHA}
base=78a848a35bd7dca26c232aefc2333b41588741cd
[[ $rev =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$base" "$rev"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
mkdir -p test-tools/network-checks
exec 8>>test-tools/network-checks/worker.lock
flock -n 8 || { echo "STOP: deployment in progress"; exit 73; }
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
  if(!['running','preparing','restoring','draining','resting'].includes(run.status))continue;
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
work=$(mktemp -d /root/ledger-ui-backup.XXXXXXXX)
echo "Backup: $work"
mkdir -p "$work"/{old,new}/{public,server}
mkdir -p "$work"/{old,new}/{scripts,docs} docs
files=(server/ledger-admin.js server/ledger-reports.js server/ledger-reports.test.js public/ledger-admin.js public/ledger-admin.html scripts/c-ledger-session.sh scripts/ledger-baseline.py scripts/test-ledger-baseline.py docs/c-ledger-fa.md)
for f in "${files[@]}"; do
  [[ ! -L "$f" ]]
  git show "$rev:$f" > "$work/new/$f"
  if [[ -f "$f" ]]; then
    cp -p "$f" "$work/old/$f"
    if cmp -s "$f" "$work/new/$f"; then continue; fi
    git show "$base:$f" | cmp -s - "$f" || { echo "STOP local changes $f";exit 1; }
  else
    case "$f" in server/ledger-reports*.js|scripts/ledger-baseline.py|scripts/test-ledger-baseline.py) ;; *) echo "STOP missing $f";exit 1;; esac
  fi
done
for f in server/*.js; do
  if [[ ! -e "$work/new/$f" ]]; then cp "$f" "$work/new/$f"; fi
done
for f in "$work/new"/server/*.js "$work/new"/public/*.js; do node --check "$f"; done
node --test "$work/new/server/ledger-admin.test.js" "$work/new/server/ledger-reports.test.js"
python3 -c 'import hashlib;assert hasattr(hashlib,"file_digest")'
python3 -B "$work/new/scripts/test-ledger-baseline.py"
NETWORK_TLS=true python3 "$work/new/scripts/ledger-baseline.py" plan
test -x /usr/bin/htpasswd && test -x /usr/bin/systemd-run || exit 1
test -s /etc/nginx/auth/.htpasswd
test ! -e /root/6g-ledger-sessions/current
if [[ -f /root/6g-ledger-sessions/web.json ]];then jq -e '.stage=="idle"' /root/6g-ledger-sessions/web.json >/dev/null;fi
bash scripts/c-ledger-session.sh plan

bash -n "$work/new/scripts/c-ledger-session.sh"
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
for asset in "${files[@]}"; do
  if [[ "$asset" = public/* ]]; then
    probe "${asset#public/}" served
    cmp "$work/new/$asset" "$work/served"
  fi
done

node server/ledger-admin.js check
code=$(curl --noproxy '*' --connect-timeout 3 --max-time 15 -sS -o /dev/null -w '%{http_code}' "$url/api/network-ops/ledger-admin")
test "$code" = 403
trap - ERR
echo PASS_BASELINE_UI
