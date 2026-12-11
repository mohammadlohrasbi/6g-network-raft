#!/usr/bin/env bash
# Apply only the Compose and dashboard-worker changes to an existing checkout.
set -euo pipefail
cd /root/6g-network-raft
target=${1:?Pass the full fetched release SHA}
[[ $target =~ ^[0-9a-f]{40}$ ]] || exit 2
base=f339645bca80413b302ee7e7cce0ac59bf2a7227
git merge-base --is-ancestor "$base" "$target"
mkdir -p test-tools/network-checks
exec 9>test-tools/network-checks/worker.lock
flock -n 9 || { echo 'Wait for the current deployment check to finish.'; exit 1; }
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
patches=()
for file in config/docker-compose.yml scripts/web-network-check.sh; do
  patch="$work/${file##*/}.patch"
  git diff -U1 "$base" "$target" -- "$file" > "$patch"
  [[ -s "$patch" ]] || { echo "Missing release diff: $file"; exit 1; }
  if git apply --reverse --check "$patch" 2>/dev/null; then continue; fi
  git apply --check "$patch" || { echo "Review local changes in $file"; exit 1; }
  patches+=("$patch")
done
if (( ${#patches[@]} )); then
  cat "${patches[@]}" > "$work/update.patch"
  git apply "$work/update.patch"
fi
bash -n scripts/web-network-check.sh
docker compose -f config/docker-compose.yml --profile raft config --quiet
echo PASS_INSTALL_MEMORY_UPDATE
