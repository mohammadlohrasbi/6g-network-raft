#!/usr/bin/env bash
# Invoked by the dashboard with a private run directory.
set -Eeuo pipefail
report=$1
cd "$(dirname "$0")"
SCRIPTS_DIR=$PWD
ROOT_DIR=$(dirname "$PWD")
CONFIG_DIR="$ROOT_DIR/config"
CHAINCODE_DIR="$PWD/chaincode"
export FABRIC_CFG_PATH="$CONFIG_DIR"
source channel_contract_map.sh
source deploy_functions.sh
declare -A ORG_PORTS
for i in {1..8}; do ORG_PORTS[$i]=$((7051 + (i-1)*1000)); done
log() { printf '%s\n' "$*"; }
success() { log "$*"; }
error() { log "$*" >&2; exit 1; }
check_stop() { if [[ -f "$report/stop" ]]; then exit 75; fi; }
tls=/etc/hyperledger/fabric/tls
peer_cli() {
  local org=$1 host="peer0.org${1}.example.com"
  shift
  local -a docker_cmd=(docker)
  if [[ ${1:-} == lifecycle && ${3:-} == queryinstalled ]]; then
    docker_cmd=(timeout -k 5s 30s docker)
  fi
  "${docker_cmd[@]}" exec -e CORE_PEER_LOCALMSPID="org${org}MSP" \
    -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/fabric/admin-msp \
    -e CORE_PEER_ADDRESS="$host:${ORG_PORTS[$org]}" -e CORE_PEER_TLS_ENABLED=true \
    -e CORE_PEER_TLS_ROOTCERT_FILE="$tls/ca.crt" "$host" peer "$@"
}
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
# Enrollment, TLS setup and channel artifacts are provided by bootstrap.
printf 'channel,contract,result\n' > "$report/reads.csv"
count=0
commit_definition() {
  local cc=$1 id=$2 org approved
  local -a orderer=(-o orderer.example.com:7050 --tls --cafile /etc/hyperledger/fabric/orderer-tls/ca.crt
                    --clientauth --certfile "$tls/server.crt" --keyfile "$tls/server.key")
  local -a definition=(--channelID "$ch" --name "$cc" --version 1.0 --sequence 1 --signature-policy "$CC_POLICY")
  local -a peers=()
  for org in {1..8}; do
    peers+=(--peerAddresses "peer0.org${org}.example.com:${ORG_PORTS[$org]}" --tlsRootCertFiles "$tls/ca.crt")
    if approved=$(peer_cli "$org" lifecycle chaincode queryapproved -C "$ch" -n "$cc" --sequence 1 --output json 2>/dev/null) &&
       jq -e --arg id "$id" '(.source.Type.LocalPackage.package_id // .source.local_package.package_id)==$id' <<< "$approved" >/dev/null; then
      continue
    fi
    peer_cli "$org" lifecycle chaincode approveformyorg "${orderer[@]}" "${definition[@]}" --package-id "$id" --waitForEventTimeout 300s
  done
  peer_cli 1 lifecycle chaincode commit "${orderer[@]}" "${definition[@]}" "${peers[@]}" --waitForEventTimeout 300s
  peer_cli 1 lifecycle chaincode querycommitted -C "$ch" -n "$cc"
}
# Raising a cgroup ceiling does not reserve RAM. Install only one package on one peer at a time.
raise_peer_limit() {
  local host=$1 target=$2 current swap
  read -r current swap <<< "$(docker inspect -f '{{.HostConfig.Memory}} {{.HostConfig.MemorySwap}}' "$host")"
  [[ $current =~ ^[0-9]+$ && $swap =~ ^-?[0-9]+$ ]] || error "Could not inspect memory limits: $host"
  if (( current == 0 || current >= target )); then return; fi
  # Keep unlimited swap and larger existing caps.
  local minimum=1073741824
  if (( target == 1342177280 )); then minimum=1879048192; fi
  if (( swap != -1 && swap < minimum )); then swap=$minimum; fi
  log "INSTALL_MEMORY $host bytes=$target memory_swap=$swap"
  docker update --memory "$target" --memory-swap "$swap" "$host" >/dev/null
}
ready_inventory() {
  local org=$1 ids attempt
  for attempt in {1..20}; do
    check_stop
    if ids=$(peer_cli "$org" lifecycle chaincode queryinstalled --output json 2>/dev/null) &&
       jq -e 'type=="object"' <<< "$ids" >/dev/null; then
      printf '%s\n' "$ids"; return 0
    fi
    sleep 3
  done
  echo "Peer org$org did not answer queryinstalled" >&2; return 1
}
install_verified() {
  local org=$1 cc=$2 id=$3 host="peer0.org${1}.example.com" since until ids output rc attempt oom
  raise_peer_limit "$host" 536870912
  for attempt in 1 2; do
    check_stop
    since=$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)
    rc=0
    output=$(peer_cli "$org" lifecycle chaincode install "/tmp/$cc.tar.gz" 2>&1) || rc=$?
    log "$output"
    ids=$(ready_inventory "$org") || { check_stop; error "Inventory unavailable after install on $host"; }
    if jq -e --arg id "$id" 'any(.installed_chaincodes[]?; .package_id==$id)' <<< "$ids" >/dev/null; then
      log "PASS_INSTALL $ch $cc org$org"; return 0
    fi
    until=$(date -u +%Y-%m-%dT%H:%M:%S.%NZ)
    oom=$(docker events --since "$since" --until "$until" --filter "container=$host" --filter event=oom --format '{{.Action}}') || error "Cannot inspect OOM events for $host"
    if [[ $attempt == 1 && $oom == *oom* ]]; then
      # The host may itself be under pressure. Do not expand a cgroup in that case.
      if ! awk '/^MemAvailable:/ {ok=($2 >= 262144)} END {exit !ok}' /proc/meminfo; then
        error "Host memory pressure during install on $host. See free -h and docker stats --no-stream."
      fi
      raise_peer_limit "$host" 805306368
      log "RETRY_INSTALL $ch $cc org$org after confirmed OOM"
    else
      docker inspect -f 'restarts={{.RestartCount}} oom={{.State.OOMKilled}} memory={{.HostConfig.Memory}}' "$host"
      error "Installation unconfirmed on $host ($cc, exit=$rc)"
    fi
  done
}
ensure_packages() {
  local cc=$1 defined=$2 id archive org ids got source_org= tmp
  local -a missing=()
  archive="$work/$cc.tar.gz"
  if [[ $defined == yes ]]; then
    # The installation and lifecycle convention in this project uses the same ID on all orgs.
    id=$(peer_cli 1 lifecycle chaincode queryapproved -C "$ch" -n "$cc" --output json |
      jq -er '.source.Type.LocalPackage.package_id // .source.local_package.package_id')
  else
    local cache="$ROOT_DIR/test-tools/network-checks/packages"
    mkdir -p "$cache"
    if [[ ! -s "$cache/$cc.tar.gz" ]]; then
      manual_package_one "$cc"
      cp "/tmp/$cc.tar.gz" "$cache/$cc.tmp"
      mv "$cache/$cc.tmp" "$cache/$cc.tar.gz"
    fi
    cp "$cache/$cc.tar.gz" "$archive"
    docker cp "$archive" "peer0.org1.example.com:/tmp/$cc.tar.gz" >/dev/null
    id=$(peer_cli 1 lifecycle chaincode calculatepackageid "/tmp/$cc.tar.gz")
  fi
  [[ ( "$id" == "${cc}_1.0:"* || ( "$cc" == UpdatePolicy && "$id" == UpdatePolicy_1.1:* ) ) && "${id##*:}" =~ ^[[:xdigit:]]{64}$ ]] || error "Invalid package ID: $id"
  for org in {1..8}; do
    ids=$(peer_cli "$org" lifecycle chaincode queryinstalled --output json)
    if jq -e --arg id "$id" 'any(.installed_chaincodes[]?; .package_id==$id)' <<< "$ids" >/dev/null; then
      source_org=$org
    else
      missing+=("$org")
    fi
  done
  if (( ${#missing[@]} )) && [[ $defined == yes ]]; then
    [[ -n "$source_org" ]] || error "No peer has approved package $id"
    local src="peer0.org${source_org}.example.com"
    tmp=$(docker exec "$src" mktemp -d)
    peer_cli "$source_org" lifecycle chaincode getinstalledpackage --package-id "$id" --output-directory "$tmp"
    docker cp "$src:$tmp/." "$work/retrieved"
    local -a packs=("$work/retrieved/"*.tar.gz)
    [[ ${#packs[@]} == 1 && -s ${packs[0]} ]] || error "Package retrieval failed"
    mv "${packs[0]}" "$archive"
    rmdir "$work/retrieved"
    docker exec "$src" rm -rf -- "$tmp"
  fi
  for org in "${missing[@]}"; do
    log "INSTALL $ch $cc org$org"
    docker cp "$archive" "peer0.org${org}.example.com:/tmp/$cc.tar.gz" >/dev/null
    got=$(peer_cli "$org" lifecycle chaincode calculatepackageid "/tmp/$cc.tar.gz")
    [[ $got == "$id" ]] || error "Package mismatch org$org"
    install_verified "$org" "$cc" "$id"
  done
  if [[ $defined == no ]]; then
    commit_definition "$cc" "$id"
  fi
  rm -f -- "$archive"
}
check_layout() {
  local cc=$1 output seeded=0
  local -a peers=()
  for i in {1..8}; do peers+=(--peerAddresses "peer0.org${i}.example.com:${ORG_PORTS[$i]}" --tlsRootCertFiles "$tls/ca.crt"); done
  for attempt in {1..8}; do
    if output=$(peer_cli 1 chaincode query -C "$ch" -n "$cc" -c '{"Args":["NetworkStatus"]}' 2>&1); then
      jq -e 'type=="array" and length==8 and ([.[].antennaID]|unique|length)==8' <<< "$output" >/dev/null || error "Unexpected layout: $ch $cc"
      return
    fi
    log "$output"
    if [[ $output == *"no antennas registered"* && $seeded == 0 ]]; then
      peer_cli 1 chaincode invoke -C "$ch" -n "$cc" -o orderer.example.com:7050 \
        --tls --cafile /etc/hyperledger/fabric/orderer-tls/ca.crt --clientauth \
        --certfile "$tls/server.crt" --keyfile "$tls/server.key" "${peers[@]}" \
        --waitForEvent --waitForEventTimeout 300s -c '{"Args":["SeedNetwork","42","8","10000",""]}'
      seeded=1
    fi
    sleep 3
  done
  error "Layout unavailable: $ch $cc"
}
# Raise all eight limits before the first inventory, including already installed peers.
# Leave smaller hosts on the existing incremental policy.
if awk '/^MemTotal:/ {ram=$2} /^MemAvailable:/ {avail=$2} /^SwapTotal:/ {swap=$2}
        END {exit !(ram>=14680064 && avail>=2097152 && swap>=4000000)}' /proc/meminfo; then
  for org in {1..8}; do
    check_stop
    raise_peer_limit "peer0.org${org}.example.com" 1342177280
  done
fi
for org in {1..8}; do
  log "INVENTORY org$org"
  ready_inventory "$org" >/dev/null || { check_stop; error "Peer org$org unavailable"; };
done
for ch in "${CHANNELS[@]}"; do
  check_stop
  log "CHANNEL $ch"
  joined=$(peer_cli 1 channel list)
  if ! grep -Fxq "$ch" <<< "$joined"; then
    [[ -s "$CONFIG_DIR/channel-artifacts/$ch.tx" ]] || error "Missing channel artifact $ch"
    create_and_join_one_channel "$ch"
  fi
  for org in {1..8}; do
    joined=$(peer_cli "$org" channel list)
    if ! grep -Fxq "$ch" <<< "$joined"; then
      block="$CONFIG_DIR/channel-artifacts/$ch.block"
      [[ -s "$block" ]] || error "Missing channel block $ch"
      docker cp "$block" "peer0.org${org}.example.com:/tmp/$ch.block"
      peer_cli "$org" channel join -b "/tmp/$ch.block"
    fi
  done
  defs=$(peer_cli 1 lifecycle chaincode querycommitted -C "$ch" --output json)
  for cc in ${CHANNEL_CONTRACTS[$ch]}; do
    check_stop
    log "CHECK $ch $cc"
    defined=no
    if jq -e --arg n "$cc" 'any(.chaincode_definitions[]?; .name==$n)' <<< "$defs" >/dev/null; then defined=yes; fi
    ensure_packages "$cc" "$defined"
    if jq -e --arg n "$cc" --arg ch "$ch" 'any(.[]; .contract==$n and (.channels|index($ch)!=null))' spatial-signatures.json >/dev/null; then check_layout "$cc"; fi
    ok=0
    for attempt in 1 2 3; do
      if peer_cli 1 chaincode query -C "$ch" -n "$cc" -c '{"Args":["QueryAllAssets"]}' >/dev/null; then ok=1; break; fi
      sleep 3
    done
    if (( ! ok )); then printf '%s,%s,FAILED\n' "$ch" "$cc" >> "$report/reads.csv"; error "Read failed: $ch $cc"; fi
    printf '%s,%s,PASS\n' "$ch" "$cc" >> "$report/reads.csv"
    ((count+=1))
  done
done
[[ ${#CHANNELS[@]} == 20 && $count == 90 ]] || error "Incomplete coverage: $count"
echo 'PASS_FULL_READ channels=20 peers_per_channel=8 reads=90'
