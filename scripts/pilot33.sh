#!/usr/bin/env bash
# Install the three-stage pilot. Launch only with explicit --start and a source ID.
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release SHA}
base=646c4ac2429f7dec726b432fe5e5493714c42396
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
test ! -e /root/6g-ledger-sessions/current
if [[ -f /root/6g-ledger-sessions/web.json ]];then jq -e '.stage=="idle"' /root/6g-ledger-sessions/web.json >/dev/null;fi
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
  if(run.series?.status==='running'&&fs.existsSync(dir+'/'+run.series.id+'.json.series')){
    const series=JSON.parse(fs.readFileSync(dir+'/'+run.series.id+'.json.series'));
    if(series.status==='running'&&fs.statSync(p).mtimeMs/1000>=start-5)throw Error('Series is active');
  }
  if(name==='dynamic-c' && run.suite?.status==='running' && fs.statSync(p).mtimeMs/1000>=start-5)throw Error('Suite is active');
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
if [[ ${3:-} == --start ]];then [[ ${4:-} == --fast-with-policy ]];fi
umask 077
work=$(mktemp -d /root/pilot33-backup.XXXXXXXX)
echo "Backup: $work"
mkdir -p "$work"/{old,new}/{public,server}
mkdir -p "$work"/{old,new}/{scripts,docs} docs
files=(server/c-matrix.test.js server/pilot33.js)
[[ $(systemctl show dashboard.service -p User --value) =~ ^(root)?$ ]]
[[ $2 =~ ^[0-9a-f-]{36}$ ]]
for f in "${files[@]}"; do
  [[ ! -L "$f" ]]
  git show "$rev:$f" > "$work/new/$f"
  if [[ -f "$f" ]]; then
    cp -p "$f" "$work/old/$f"
    if cmp -s "$f" "$work/new/$f"; then continue; fi
    if ! git show "$base:$f" | cmp -s - "$f";then
      echo "STOP local changes $f"; git hash-object "$f";exit 1
    fi
  else
    case "$f" in server/pilot33.js) ;; *) echo "STOP missing $f";exit 1;; esac
  fi
done
for f in server/*.js public/*.js public/dynamic-c.html; do
  if [[ ! -e "$work/new/$f" ]]; then cp "$f" "$work/new/$f"; fi
done
for f in "${files[@]}"; do node --check "$work/new/$f"; done
for f in c-follow c-series; do git show "$rev:server/$f.test.js" > "$work/new/server/$f.test.js"; done
node --test "$work/new/server/"{matrix-flow,c-series,c-follow}.test.js "$work/new/server/rejection-causes.test.js" "$work/new/server/compare30.test.js" "$work/new/server/c-matrix.test.js"
node -e "const a=require('./server/research-cpu');const g=a.observeFabric();console.log('Fabric counters:',Object.keys(a.sample(g)).length)"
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
  mode=644
  if [[ -x "$f" ]]; then mode=755; fi
  install -m "$mode" "$work/new/$f" "$f"
done
node server/pilot33.js "$2" "${4:-}"
ticket=/run/6g-pilot33
if [[ ${3:-} == --start ]];then
  mkdir -m 700 "$ticket"
fi
systemctl restart dashboard.service
wait_api
trap - ERR
echo PASS_PILOT_INSTALL
if [[ ${3:-} != --start ]];then exit 0;fi
check_idle
pid=$(systemctl show dashboard.service -p MainPID --value)
inv=$(systemctl show dashboard.service -p InvocationID --value)
[[ $pid =~ ^[1-9][0-9]*$ && $inv =~ ^[a-f0-9]{32}$ ]]
flock -u 8
echo "$inv $2 ${4:-}" > "$ticket/request"
mv "$ticket/request" "$ticket/start-$pid"
for n in {1..25};do
  if [[ -s $ticket/result ]];then break;fi
  sleep 1
done
if [[ ! -s $ticket/result ]];then echo CHECK_BEFORE_RETRY; exit 1;fi
cat "$ticket/result"
id=$(cat "$ticket/result")
mv "$ticket" "$work/ticket"
[[ $id =~ ^[a-f0-9-]{36}$ ]]
echo "PILOT_ID=$id"
jq -c '{status,stages:[.stages[]|{name,status,requests}]}' "test-tools/dynamic-c/$id.json.series"
