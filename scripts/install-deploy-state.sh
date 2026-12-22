#!/usr/bin/env bash
# Targeted upgrade from the cloud release. Run from repository root while idle.
set -euo pipefail
base=f25c410f773ec58334dce73f325f4223e4c70303
target=${1:?pass full fetched revision}
[[ $target =~ ^[0-9a-f]{40}$ ]]
git merge-base --is-ancestor "$base" "$target"
systemctl is-active --quiet dashboard.service
mkdir -p test-tools/network-checks
exec 9>>test-tools/network-checks/worker.lock
flock -n 9 || { echo 'BUSY: wait for deployment to finish'; exit 73; }
files=(server/deploy-state.js server/deploy-state.test.js server/network-ops.js public/network-ops.js scripts/web-network-check.sh scripts/console-network-check.sh)
backup=$(mktemp -d /root/deploy-backup.XXXXXXXX)
echo "Backup: $backup"
for f in "${files[@]}"; do
  mkdir -p "$backup/new/${f%/*}" "$backup/old/${f%/*}"
  git show "$target:$f" > "$backup/new/$f"
  [[ ! -L $f ]] || exit 1
  if [[ -e $f ]]; then
    cp -p "$f" "$backup/old/$f"
    if ! cmp -s "$backup/new/$f" "$f"; then
      git show "$base:$f" | cmp -s - "$f" || { echo "STOP: local changes in $f"; exit 1; }
    fi
  fi
  case $f in
    *.js) node --check "$backup/new/$f";;
    *.sh) bash -n "$backup/new/$f";;
  esac
done
cp server/{bench-catalog,contract-fn-map}.js "$backup/new/server/"
node --test "$backup/new/server/deploy-state.test.js"
rollback() {
  set +e
  for f in "${files[@]}"; do
    if [[ -f $backup/old/$f ]]; then cp -p "$backup/old/$f" "$f"
    elif cmp -s "$backup/new/$f" "$f"; then mv "$f" "$backup/new/$f.failed"; fi
  done
  systemctl restart dashboard.service
  echo "ROLLBACK: $backup" >&2
}
trap rollback EXIT
for f in "${files[@]}"; do
  cp "$backup/new/$f" "$f"
  if [[ $f == *.sh ]]; then chmod +x "$f"; fi
done
systemctl restart dashboard.service
for i in {1..60}; do
  if systemctl is-active --quiet dashboard.service && curl --noproxy '*' -fs --max-time 3 http://127.0.0.1:3000/network-ops.js | cmp -s - public/network-ops.js; then
    trap - EXIT
    echo PASS_DEPLOY_STATE
    exit 0
  fi
  sleep 2
done
exit 1
