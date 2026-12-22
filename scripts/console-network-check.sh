#!/usr/bin/env bash
# Run from tmux after verifying no benchmark or fault study is active.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
dir="$PWD/test-tools/network-checks"
mkdir -p "$dir"
exec 9>>"$dir/worker.lock"
flock -n 9 || { echo 'Deployment already active' >&2; exit 73; }
run=$(mktemp -d "$dir/console.XXXXXXXX")
echo "Report: $run"
code=0
bash scripts/web-network-check.sh "$run" >"$run/run.log" 2>&1 || code=$?
echo "$code" > "$run/exit.tmp"
mv "$run/exit.tmp" "$run/exit"
tail -n 5 "$run/run.log"
exit "$code"
