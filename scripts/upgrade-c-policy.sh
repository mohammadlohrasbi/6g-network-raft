#!/usr/bin/env bash
# From the project root: git show "$rev:scripts/upgrade-c-policy.sh" | bash -s -- "$rev" [apply]
# Limited to the standard project definition on policychannel. No deployment reset.
set -Eeuo pipefail
umask 077
rev=${1:?revision}
mode=${2:-check}
[[ $rev =~ ^[0-9a-f]{40}$ && ( $mode == check || $mode == apply ) ]]
cd /root/6g-network-raft
prior=d1b7ac12391306f4cba7a7a1fa33f02c7213fa5f
git merge-base --is-ancestor "$prior" "$rev"
exec 9>>test-tools/network-checks/worker.lock
flock -n 9 || { echo 'BUSY: deployment'; exit 73; }
exec 8>/run/lock/6g-dynamic-install.lock
flock -n 8
[[ ! -e test-tools/gossip/pending.json ]]
source <(git show "$rev:scripts/install-c-queue.sh" | sed -n '/^check_idle(){/,/^check_idle$/ { /^check_idle$/!p; }')
check_idle
[[ $(df -Pm .|awk 'NR==2{print $4}') -ge 2500 ]]
w=$(mktemp -d /root/policy-upgrade.XXXXXXXX)
echo "Backup: $w"
trap 'echo "STOP at line $LINENO, see $w" >&2' ERR
cc=UpdatePolicy
ch=policychannel
src=scripts/chaincode/$cc
check=scripts/web-network-check.sh
[[ -d "$src/vendor" && ! -L "$src" && ! -L "$src/chaincode.go" && ! -L "$check" ]]
for f in "$check" scripts/generateChaincodes_part8.sh; do
  cp -p "$f" "$w/"
  git show "$rev:$f" >"$w/new-${f##*/}"
  if ! cmp -s "$f" "$w/new-${f##*/}"; then
    git show "$prior:$f" | cmp -s - "$f" || git show "f25c410f773ec58334dce73f325f4223e4c70303:$f" | cmp - "$f"
  fi
done
cp -p "$src/chaincode.go" "$w/old.go"
mkdir "$w/old" "$w/new"
git show "86934390c410bd303917c4ed5a0f46f0b7cb0183:scripts/generateChaincodes_part8.sh" | (cd "$w/old"; bash >/dev/null)
(cd "$w/new"; bash "$w/new-generateChaincodes_part8.sh" >/dev/null)
new="$w/new/chaincode/$cc/chaincode.go"
cmp -s "$new" "$src/chaincode.go" || cmp "$w/old/chaincode/$cc/chaincode.go" "$src/chaincode.go"
grep -q 'func .* CreateBenchmarkPolicy(' "$new"
tls=/etc/hyperledger/fabric/tls
peer_cli(){
 local n=$1 host="peer0.org$1.example.com"
 shift
 docker exec -e CORE_PEER_LOCALMSPID="org${n}MSP" -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/fabric/admin-msp \
   -e CORE_PEER_ADDRESS="$host:$((6051+n*1000))" -e CORE_PEER_TLS_ENABLED=true -e CORE_PEER_TLS_ROOTCERT_FILE="$tls/ca.crt" "$host" peer "$@"
}
lc(){ local n=$1; shift; peer_cli "$n" lifecycle chaincode "$@"; }
query(){ lc "$1" querycommitted -C "$ch" -n "$cc" --output json; }
approved(){ lc "$1" queryapproved -C "$ch" -n "$cc" --sequence "$2" --output json; }
pkg(){ jq -er '.source.Type.LocalPackage.package_id // .source.local_package.package_id'; }
query 1 > "$w/current.json"
jq -c '{sequence,version,endorsement_plugin,validation_plugin,init_required}' "$w/current.json"
seq=$(jq -er '.sequence|tonumber' "$w/current.json")
[[ $seq == 1 || $seq == 2 ]]
policy=$(jq -er '.validation_parameter|select(length>0)' "$w/current.json")
# Exact protobuf of ApplicationPolicy OR of org1MSP.member through org8MSP.member.
python3 - "$policy" <<'PY'
import sys,base64
def field(n,b):return bytes([n*8+2,len(b)])+b
rules=b''.join(field(2,bytes([8,i])) for i in range(8))
ids=b''.join(field(3,field(2,field(1,('org%dMSP'%i).encode()))) for i in range(1,9))
env=field(2,field(2,b'\x08\x01'+rules))+ids
assert base64.b64decode(sys.argv[1])==b'\x0a'+bytes([len(env)|128,1])+env,'unexpected endorsement policy'
PY
for org in {1..8}; do
  query "$org" > "$w/current-$org.json"
  jq -e --arg p "$policy" --argjson s "$seq" '(.sequence|tonumber)==$s and .version==(if $s==1 then "1.0" else "1.1" end) and .validation_parameter==$p and .endorsement_plugin=="escc" and .validation_plugin=="vscc" and (.init_required|not) and ((.collections.config//[])|length)==0' "$w/current-$org.json" >/dev/null
  approved "$org" "$seq" > "$w/approved-$org.json"
  current=$(pkg <"$w/approved-$org.json")
  if [[ $org == 1 ]]; then original=$current; fi
  [[ $current == "$original" ]]
done
echo PASS_POLICY_PREFLIGHT
mkdir -p "$w/code/bin" "$w/build"
cp -a "$src/." "$w/build/"
cp "$new" "$w/build/chaincode.go"
(cd "$w/build"; export CGO_ENABLED=0 GOPROXY=off GOTOOLCHAIN=local; go build -mod=vendor -trimpath -buildvcs=false -ldflags="-s -w" -o "$w/code/bin/chaincode" .)
chmod 755 "$w/code/bin/chaincode"
printf '%s' '{"path":"","type":"prebuilt","label":"UpdatePolicy_1.1"}' > "$w/metadata.json"
pack(){ tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -czf "$@"; }
pack "$w/code.tar.gz" -C "$w/code" bin
pack "$w/package.tgz" -C "$w" metadata.json code.tar.gz
id="UpdatePolicy_1.1:$(sha256sum "$w/package.tgz"|cut -d' ' -f1)"
echo "PASS_BUILD $id"
if [[ $mode == check ]]; then exit 0; fi
check_idle
install -m 755 "$w/new-web-network-check.sh" "$check"
if [[ $seq == 1 ]]; then
  order=(-o orderer.example.com:7050 --tls --cafile /etc/hyperledger/fabric/orderer-tls/ca.crt --clientauth --certfile "$tls/server.crt" --keyfile "$tls/server.key")
  policyText="OR('org1MSP.member','org2MSP.member','org3MSP.member','org4MSP.member','org5MSP.member','org6MSP.member','org7MSP.member','org8MSP.member')"
  def=(--channelID "$ch" --name "$cc" --version 1.1 --sequence 2 --signature-policy "$policyText")
  peers=()
  for n in {1..8}; do
    host="peer0.org$n.example.com"
    peers+=(--peerAddresses "$host:$((6051+n*1000))" --tlsRootCertFiles "$tls/ca.crt")
    remote="/tmp/${w##*/}.tgz"
    if ! lc "$n" queryinstalled --output json | jq -e --arg id "$id" 'any(.installed_chaincodes[]?;.package_id==$id)' >/dev/null; then
      docker cp "$w/package.tgz" "$host:$remote" >/dev/null
      [[ $(lc "$n" calculatepackageid "$remote") == "$id" ]]
      lc "$n" install "$remote" >>"$w/install.log" 2>&1
      docker exec "$host" rm -- "$remote"
    fi
    lc "$n" queryinstalled --output json | jq -e --arg id "$id" 'any(.installed_chaincodes[]?;.package_id==$id)' >/dev/null
    echo "INSTALLED org$n"
  done
  for n in {1..8}; do
    if approved "$n" 2 > "$w/next-$n.json" 2>"$w/next-$n.err"; then
      [[ $(pkg <"$w/next-$n.json") == "$id" ]]
    else
      grep -Eqi 'not found|could not find|does not exist|not defined|no approved|could not fetch approved|not be found|is not approved|has not been approved' "$w/next-$n.err"
      lc "$n" approveformyorg "${order[@]}" "${def[@]}" --package-id "$id" --waitForEventTimeout 180s >>"$w/approve.log" 2>&1
    fi
    approved "$n" 2 > "$w/next-$n.json"
    [[ $(pkg <"$w/next-$n.json") == "$id" && $(jq -r .validation_parameter "$w/next-$n.json") == "$policy" ]]
    echo "APPROVED org$n"
  done
  lc 1 checkcommitreadiness "${def[@]}" --output json > "$w/ready.json"
  jq -e '(.approvals|length)==8 and all(.approvals[];.==true)' "$w/ready.json" >/dev/null
  lc 1 commit "${order[@]}" "${def[@]}" "${peers[@]}" --waitForEventTimeout 180s >>"$w/commit.log" 2>&1
else
  [[ $original == "$id" ]]
fi
cp "$new" "$src/chaincode.go"
install -m 755 "$w/new-generateChaincodes_part8.sh" scripts/generateChaincodes_part8.sh
for n in {1..8}; do
  query "$n" | jq -e --arg p "$policy" '.version=="1.1" and (.sequence|tonumber)==2 and .validation_parameter==$p' >/dev/null
  peer_cli "$n" chaincode query -C "$ch" -n "$cc" -c '{"Args":["QueryAllAssets"]}' >/dev/null
  echo "VERIFIED org$n"
done
echo PASS_UPDATE_POLICY_1_1
