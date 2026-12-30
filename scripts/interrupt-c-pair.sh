#!/usr/bin/env bash
# Operator-requested maintenance interrupt for an isolated research pair.
set -euo pipefail
cd /root/6g-network-raft
[[ $# == 2 && $1 =~ ^test-tools/dynamic-c/[a-f0-9-]{36}.json$ && $2 =~ ^test-tools/research/[a-f0-9-]{36}.json$ ]]
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
exec 8>>test-tools/network-checks/worker.lock
flock -n 8
[[ ! -e test-tools/gossip/pending.json && ! -e /root/6g-ledger-sessions/current ]]
if [[ -e /root/6g-ledger-sessions/web.json ]]; then jq -e '.stage=="idle"' /root/6g-ledger-sessions/web.json; fi
[[ $(systemctl show dashboard -p KillMode --value) == control-group ]]
backup=$(mktemp -d /root/c-interrupt.XXXXXXXX)
echo "Backup $backup"
curl -fsS --max-time 10 http://127.0.0.1:3000/api/bench/jobs > "$backup/jobs"
python3 - "$@" "$backup" <<'PY'
import json,sys,pathlib,subprocess,os
pid=subprocess.check_output(['systemctl','show','dashboard','-p','MainPID','--value'],text=True).strip()
start=int(next(x.split()[1] for x in open('/proc/stat') if x.startswith('btime ')))+int(open('/proc/'+pid+'/stat').read().split()[21])/os.sysconf('SC_CLK_TCK')
a,b,w=map(pathlib.Path,sys.argv[1:])
read=lambda p:json.loads(p.read_text())
d,r=read(a),read(b)
print(d['status'],r['status'],d['test']['name'])
if d['id']!=a.stem or r['id']!=b.stem or d['test']['id']!=r['id'] or d['test']['type']!='research':sys.exit('STOP: different pair')
if d['status'] not in ('running','draining') or r['status']!='running':sys.exit('STOP: state changed')
for name,pattern in [('dynamic-c','*.json'),('research','*.json'),('network-checks','latest.json'),('cellular-studies','*.json'),('gossip','*/run.json')]:
 for p in pathlib.Path('test-tools',name).glob(pattern):
  if name=='research' and max(p.stat().st_mtime,p.stat().st_ctime)<start-5:continue
  if p not in (a,b) and read(p).get('status') in ('running','resting','preparing','draining','restoring'):sys.exit('STOP: check '+str(p))
for job in read(w/'jobs')['jobs']:
 if job['status']=='running' and job['id']!=(r.get('current') or {}).get('job'):sys.exit('STOP: other job')
PY
cp -p "$1" "$2" "$backup/"
trap 'systemctl start dashboard' EXIT
systemctl stop dashboard
[[ $(systemctl show dashboard -p MainPID --value) == 0 ]]
mkdir "$backup/final"
cp -p "$1" "$2" "$backup/final/"
python3 - "$@" "$backup/final" <<'PY'
import sys,json,os,pathlib,shutil
for p in map(pathlib.Path,sys.argv[1:3]):
 d=json.loads(p.read_text())
 if d['status'] not in ('running','draining'):continue
 if d.get('suite'):
  f=p.with_name(d['suite']['id']+'.json.suite')
  if f.exists():shutil.copy2(f,sys.argv[3])
 d['status']='interrupted'
 d['reason']='توقف به درخواست کاربر برای نصب نسخهٔ جدید'
 if (d.get('test') or {}).get('status')=='running':d['test']['status']='interrupted'
 for row in d['rows']:
  if row.get('outcome')=='pending':row['outcome']='unconfirmed'
 tmp=p.with_suffix('.maintenance')
 with tmp.open('x') as h:
  os.fchmod(h.fileno(),0o600)
  json.dump(d,h,ensure_ascii=False)
 os.replace(tmp,p)
 print(p,'interrupted',len(d['rows']))
PY
systemctl start dashboard
trap - EXIT
curl --retry 12 --retry-connrefused --retry-delay 2 -fsS http://127.0.0.1:3000/api/bench/jobs >/dev/null
echo PASS_PAIR_INTERRUPT
