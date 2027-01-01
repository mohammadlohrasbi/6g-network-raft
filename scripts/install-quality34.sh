#!/usr/bin/env bash
# Install population-driven C. No Docker changes at install.
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release SHA}
base=d457b0375e280aa5e30545b396662ab2ac0f465c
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
[[ ! -e /run/6g-pilot33 ]] || { echo STOP_pending_pilot; exit 1; }
umask 077
work=$(mktemp -d /root/quality34-backup.XXXXXXXX)
echo "Backup: $work"
mkdir -p "$work"/{old,new}/{public,server}
mkdir -p "$work"/{old,new}/{scripts,docs} docs
files=(server/cellular-studies.js server/c-adaptive.js public/c-figures.js public/c-progress.js public/dynamic-c.html public/dynamic-c.js public/dynamic-tests.js server/bench-runner.js server/c-matrix.test.js server/c-series.js server/dynamic-c.js server/dynamic-routes.js server/dynamic-suite.js server/dynamic-tests.js server/execution-quality.js server/execution-quality.test.js server/research.js)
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
    case "$f" in server/execution-quality.js|server/execution-quality.test.js) ;; *) echo "STOP missing $f";exit 1;; esac
  fi
done
for f in server/*.js public/*.js; do
  if [[ ! -e "$work/new/$f" ]]; then cp "$f" "$work/new/$f"; fi
done
for f in "${files[@]}"; do if [[ $f == *.js ]];then node --check "$work/new/$f";fi;done
for f in c-follow c-series c-adaptive; do git show "$rev:server/$f.test.js" > "$work/new/server/$f.test.js"; done
node --test "$work/new/server/"{execution-quality,c-adaptive,matrix-flow,c-series,c-follow}.test.js "$work/new/server/rejection-causes.test.js" "$work/new/server/compare30.test.js" "$work/new/server/c-matrix.test.js"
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
if (( ${#changed[@]} )); then systemctl restart dashboard.service; fi
wait_api
for asset in "${files[@]}"; do
  if [[ "$asset" = public/* ]]; then
    probe "${asset#public/}" served
    cmp "$work/new/$asset" "$work/served"
  fi
done

probe dynamic-c.html page
cmp "$work/new/public/dynamic-c.html" "$work/page"
probe dynamic-c.js js
cmp public/dynamic-c.js "$work/js"
code=$(curl --noproxy '*' --connect-timeout 3 --max-time 15 -sS -o /dev/null -w '%{http_code}' "$url/api/network-ops/dynamic-c")
case "$code" in 403|200) ;; *) false;; esac
node -e "const d=require('./server/dynamic-c'),r=d.preview(d.config({users:5,iot:10,seconds:100,population:{phone:0.2,sensor:0.1,queue:true}}));if(!r.config.population.queue||r.rows.length!==200||r.config.tps!==2||r.rows.some(t=>t.outcome!=='planned'))process.exit(1);console.log('PASS_PREVIEW_ONLY',r.rows.length)"
node -e "const d=require('./server/dynamic-c'),q=require('./public/c-backlog'),c=d.config({test:{name:'suite'},population:{phone:0.2,sensor:0.1,queue:true}});if(!c.population.drain||typeof q!=='function')process.exit(1);console.log('PASS_POP_SUITE_QUEUE')"
node -e "const d=require('./server/dynamic-c');if(!d.config({test:{name:'spread'},population:{phone:.2,sensor:.1,queue:true,drain:true,follow:true}}).population.follow)process.exit(1)"
trap - ERR
echo PASS_QUALITY34
node server/rejection-causes.js
if [[ -n ${2:-} ]]; then
node - "$2" <<'NODE'
const fs=require('fs'),assert=require('node:assert/strict');
const id=process.argv[2],dir='test-tools/dynamic-c';
assert.match(id,/^[a-f0-9-]{36}$/);
const rep=JSON.parse(fs.readFileSync(dir+'/'+id+'.json.series'));
assert.ok(rep.plan.series.pilot&&rep.id===id);
require('./server/execution-quality').pilot(rep,dir);
for(const x of rep.stages)console.log(x.name,x.status,x.execution?.toolPct,x.execution?.devicePct,x.execution?.executedRows,x.execution?.issues.length);
const tool=rep.stages.find(x=>x.name==='spread')?.toolId;
assert.match(tool,/^[0-9a-f-]{36}$/);
const study=JSON.parse(fs.readFileSync('test-tools/cellular-studies/'+tool+'.json'));
const tx=study.rows.find(x=>x.phase==='submit'&&x.outcome==='valid').txid;
const {observePeer}=require('./server/cellular-studies');
Promise.all(Array.from({length:8},(_,i)=>observePeer(i+1,tx))).then(codes=>{
 console.log('READ_ONLY_QSCC',codes.join(','));
 assert.ok(codes.every(code=>code===0));
}).catch(e=>{console.log(e.message.slice(0,180));process.exitCode=1});
NODE
fi
