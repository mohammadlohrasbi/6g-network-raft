#!/usr/bin/env bash
# Offline operator tool. No public reset route. Does not delete old volumes.
set -Eeuo pipefail
umask 077
cd /root/6g-network-raft
export NETWORK_TLS=true
file=config/docker-compose.yml
base=/root/6g-ledger-sessions
mode=${1:-plan}
[[ $EUID == 0 && -f $file && ! -L $file && ! -L $base ]]
nodes=(orderer.example.com orderer2.example.com orderer3.example.com peer0.org{1..8}.example.com)
dc(){ docker compose -p config --profile raft -f "$file" "$@"; }
paths=(config/channel-artifacts test-tools/network-checks test-tools/dynamic-c test-tools/research test-tools/cellular-studies test-tools/gossip test-tools/bench-runs)
check(){
  local n j vol
  for n in "${nodes[@]}"; do
    j=$(docker inspect "$n")
    vol=$(dc config --format json | jq -er --arg n "$n" '.volumes[$n].name')
    jq -e --arg n "$n" --arg v "$vol" '.[0] | .State.Running and .Config.Labels["com.docker.compose.project"]=="config" and .Config.Labels["com.docker.compose.service"]==$n and any(.Mounts[]; .Type=="volume" and .Name==$v and (.Destination=="/var/hyperledger/production" or .Destination=="/var/hyperledger/production/orderer"))' <<<"$j" >/dev/null || { echo "STOP: $n volume mismatch";return 1; }
    echo "$n $vol"
  done
}
case "$mode" in
 plan) check;df -h .;echo "PLAN ONLY. No changes. Read docs/c-ledger-fa.md before switching.";exit 0;;
 fresh|restore|capture|rewind) ;;
 *) exit 2;;
esac
[[ ${2:-} == OFFLINE-CONFIRMED ]] || { echo 'Require offline maintenance confirmation';exit 2; }
# Explicit maintenance window. Operator must stop all external writers and the dashboard first.
[[ $(systemctl show dashboard.service -p ActiveState --value) == inactive ]]
[[ ! -e test-tools/gossip/pending.json ]]
exec 9>/run/lock/6g-dynamic-install.lock;flock -n 9
exec 8>>test-tools/network-checks/worker.lock;flock -n 8
for p in "${paths[@]}"; do [[ ! -L "$p" ]];done
[[ -s config/channel-artifacts/genesis.block ]]
mkdir -p "$base"
if [[ $mode == capture ]]; then
  [[ ! -e "$base/current" ]]
  python3 scripts/ledger-baseline.py capture
  exit 0
fi
if [[ $mode == rewind ]]; then paths=(); fi
if [[ $mode == fresh || $mode == rewind ]]; then
  [[ ! -e "$base/current" && $(df -Pm .|awk 'NR==2{print $4}') -ge 32768 ]]
  source scripts/channel_contract_map.sh
  for ch in "${CHANNELS[@]}"; do [[ -s config/channel-artifacts/$ch.tx ]]; done
  [[ $(find config/channel-artifacts -maxdepth 1 -name '*.tx' -type f | wc -l) -ge 20 ]]
  d=$(mktemp -d "$base/session-XXXXXXXX")
  check > "$d/volumes"
  cp -p "$file" "$d/original.yml"
  mkdir -p "$d/new/config/channel-artifacts" "$d/new/test-tools"
  cp -p config/channel-artifacts/{genesis.block,*.tx} "$d/new/config/channel-artifacts/"
  for p in "${paths[@]:1}";do mkdir -p "$d/new/$p";done
  # Replace only the named production volume mapping, with a unique new namespace.
  python3 - "$file" "$d" <<'PY'
import pathlib,re,sys,subprocess
file,d=map(pathlib.Path,sys.argv[1:])
s=file.read_text()
before,after=s.rsplit('\nvolumes:\n',1)
for line in (d/'volumes').read_text().splitlines():
    key,prior=line.split()
    name='config_'+d.name+'_'+key
    if name in subprocess.check_output(['docker','volume','ls','-q'],text=True).splitlines():sys.exit('Volume collision')
    stanza='  '+key+':'
    if prior!='config_'+key:
        if not re.fullmatch(r'config_session-[A-Za-z0-9]{8}_'+re.escape(key),prior):sys.exit('Unexpected name')
        stanza+='\n    name: '+prior
    after,count=re.subn(r'(?m)^'+re.escape(stanza)+r'[ \t]*$', '  '+key+':\n    name: '+name,after)
    if count!=1:sys.exit('Unsupported volume configuration: '+key)
(d/'fresh.yml').write_text(before+'\nvolumes:\n'+after)
PY
  docker compose --project-directory "$PWD/config" -p config --profile raft -f "$d/fresh.yml" config -q
  docker compose --project-directory "$PWD/config" -p config --profile raft -f "$d/fresh.yml" config --format json >"$d/render.tmp"
  while read -r n v; do
    jq -e --arg n "$n" --arg v "config_${d##*/}_$n" '.volumes[$n].name==$v' "$d/render.tmp" >/dev/null
  done <"$d/volumes"
  rm "$d/render.tmp"
  if [[ $mode == rewind ]]; then
    python3 scripts/ledger-baseline.py populate "$d"
  fi
  echo "$d">"$base/current"
  take=original;put=new;target=fresh
else
  d=$(cat "$base/current")
  [[ $d =~ ^/root/6g-ledger-sessions/session-[a-zA-Z0-9]{8}$ && -e $d/switched ]]
  [[ ! -e $d/purging ]]
  if [[ -f $d/baseline ]]; then paths=(); fi
  cmp "$file" "$d/fresh.yml"
  while read -r n v; do docker volume inspect "$v" >/dev/null;done <"$d/volumes"
  take=experiment;put=original;target=original
fi
echo "Archive: $d"
mkdir -p "$d/$take"/{config,test-tools}
recover(){
 trap - ERR
 set +e
 dc stop -t 60 "${nodes[@]}"
 for p in "${paths[@]}";do
   if [[ -e "$d/$take/$p" ]];then
     if [[ -e $p ]];then mv -T "$p" "$d/$put/$p" || exit 1;fi
     mv -T "$d/$take/$p" "$p" || exit 1
   fi
 done
 cp -p "$d/before-$mode.yml" "$file" || exit 1
 dc up -d --no-deps --pull never --force-recreate "${nodes[@]}" || exit 1
 if [[ $mode != restore ]];then mv "$base/current" "$d/aborted";fi
 echo 'ROLLED BACK. Check Fabric before starting dashboard.';exit 1
}
cp -p "$file" "$d/before-$mode.yml"
trap recover ERR
dc stop -t 60 "${nodes[@]}"
for p in "${paths[@]}";do
 mkdir -p "$p" "$d/$put/$p"
 mv -T "$p" "$d/$take/$p"
 mv -T "$d/$put/$p" "$p"
done
cp -p "$d/$target.yml" "$file"
dc up -d --no-deps --pull never --force-recreate "${nodes[@]}"
sleep 15
check
if [[ $mode == rewind ]]; then
  python3 scripts/ledger-baseline.py verify
fi
trap - ERR
if [[ $mode != restore ]];then
 touch "$d/switched"
 if [[ $mode == rewind ]];then echo BASELINE_VERIFIED;exit 0;fi
 echo "NEW VOLUMES. Start dashboard and deploy all channels in Operations."
else
 mv "$base/current" "$d/restored"
 echo "ORIGINAL VOLUMES REATTACHED. Verify network before use."
fi
