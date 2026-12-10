#!/usr/bin/env bash
# One-time host setup; subsequent deployment and coverage runs belong to the dashboard.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cd "$root"
fail() { echo "$*" >&2; exit 1; }
if [[ ${DRY_RUN:-0} == 1 ]]; then
  echo "Install dependencies → reuse Fabric or bootstrap an empty host → configure tools → enable HTTPS dashboard"
  exit 0
fi
[[ $EUID == 0 ]] || fail "Run on the Ubuntu server as root."
[[ $root == /root/6g-network-raft ]] || fail "Use /root/6g-network-raft (the project's deployment and systemd paths)."
export ROOT_DIR="$root" PATH="$PATH:/usr/local/go/bin:/root/go/bin"
exec 9>/run/lock/6g-install-web.lock
flock -n 9 || fail "Another dashboard installation is running."
chmod +x scripts/*.sh server/patch-index.sh

# Install only missing host tools; preserve an existing Docker CE/Compose installation.
packages=()
for spec in docker:docker.io go:golang-go node:nodejs npm:npm jq:jq curl:curl openssl:openssl \
            git:git htpasswd:apache2-utils python3:python3 make:build-essential; do
  command -v "${spec%%:*}" >/dev/null || packages+=("${spec#*:}")
done
if ! docker compose version >/dev/null 2>&1; then packages+=(docker-compose-v2); fi
if (( ${#packages[@]} )); then
  apt-get update
  apt-get install -y "${packages[@]}"
fi
systemctl enable --now docker
docker info >/dev/null

# Never infer an empty deployment merely because its containers are stopped.
containers=$(docker ps -a --format '{{.Names}}')
volumes=$(docker volume ls --format '{{.Name}}')
existing=0
if [[ -e config/crypto-config || -e config/channel-artifacts/genesis.block ]] ||
   grep -Eq '^(peer0\.org[1-8]\.example\.com|orderer[0-9]*\.example\.com|root-ca|rca-main)$' <<< "$containers" ||
   grep -Eq '(^|_)(peer0\.org[1-8]\.example\.com|orderer[0-9]*\.example\.com)$' <<< "$volumes"; then
  existing=1
fi
if (( existing )); then
  [[ -s config/channel-artifacts/genesis.block && -d config/crypto-config/peerOrganizations ]] ||
    fail "Existing or partial Fabric deployment detected. Restore its configuration before continuing."
  echo "Reusing existing ledgers and runtime limits."
  docker compose -f config/docker-compose.yml --profile raft up -d --no-recreate
else
  if ! command -v configtxgen >/dev/null; then
    version=2.5.12
    arch=$(dpkg --print-architecture)
    case "$arch" in amd64|arm64) ;; *) fail "Unsupported Fabric architecture: $arch";; esac
    temp=$(mktemp -d)
    trap 'rm -rf -- "$temp"' EXIT
    curl -fLsS --retry 3 "https://github.com/hyperledger/fabric/releases/download/v$version/hyperledger-fabric-linux-$arch-$version.tar.gz" -o "$temp/fabric.tgz"
    tar -xzf "$temp/fabric.tgz" -C "$temp" bin/configtxgen
    install -m 0755 "$temp/bin/configtxgen" /usr/local/bin/configtxgen
  fi
  configtxgen --version
  # Legacy bootstrap prunes unused Docker volumes. Use it only on an empty host.
  [[ -z "$volumes" ]] || fail "Fresh bootstrap requires a dedicated Docker host with no existing volumes."
  NODES=3 CHANNELS=datachannel bash scripts/bootstrap-secure.sh
  [[ -s config/channel-artifacts/genesis.block ]] || fail "Base installation did not finish."
  bash scripts/harden-docker-ports.sh
  docker compose -f config/docker-compose.yml --profile raft up -d
fi

# Prepare the same runtime assets used by the benchmark and simulation pages.
(cd server && npm install --no-audit --no-fund)
node scripts/update-fn-map.js
bash server/patch-index.sh
(
  cd scripts
  if ! command -v caliper >/dev/null || ! command -v tape >/dev/null ||
     [[ ! -x ../test-tools/run-caliper.sh || ! -x ../test-tools/run-tape.sh ]]; then
    ./install-test-tools.sh
  fi
  ./patch-tls-detect.sh
  node gen-caliper-network.js
  ./fix-tape-policy.sh
  ./fix-tape-tls.sh
  ./add-test-endpoint.sh
)
command -v caliper >/dev/null || fail "Caliper installation incomplete."
command -v tape >/dev/null || fail "Tape installation incomplete."
node --check server/index.js
node --check server/network-ops.js
install -d /etc/systemd/system/dashboard.service.d
printf '%s\n' '[Service]' 'Environment="DASHBOARD_BIND_HOST=127.0.0.1"' >/etc/systemd/system/dashboard.service.d/listen-local.conf
if [[ -s /etc/nginx/auth/.htpasswd && -e /etc/nginx/sites-enabled/dashboard ]] &&
   systemctl cat dashboard.service >/dev/null 2>&1; then
  nginx -t
  systemctl daemon-reload
  systemctl enable --now nginx dashboard
  systemctl restart dashboard
elif [[ -e /etc/nginx/auth/.htpasswd || -e /etc/nginx/sites-enabled/dashboard ]]; then
  fail "Existing HTTPS configuration is incomplete. Restore the dashboard site or unit to preserve its users."
else
  PRESERVE_FIREWALL=1 bash scripts/secure-dashboard.sh
  systemctl daemon-reload
  systemctl enable --now dashboard nginx
fi
curl --noproxy '*' -fsS --retry 10 --retry-all-errors --retry-delay 1 http://127.0.0.1:3000/api/bench/catalog >/dev/null
page=$(curl --noproxy '*' -fsS http://127.0.0.1:3000/network-ops.html)
[[ $page == *'src="network-ops.js"'* ]] || fail "Operations page is missing."
code=$(curl --noproxy '*' -ksS -o /dev/null -w '%{http_code}' https://localhost/network-ops.html)
[[ $code == 401 ]] || fail "Expected nginx HTTPS login (401), received $code."
echo "Dashboard ready: https://$(hostname -I | awk '{print $1}')/network-ops.html"
