#!/usr/bin/env bash
# Apply the released web/API files over a known installed console, preserving host patches.
set -euo pipefail
cd /root/6g-network-raft
target=${1:?Pass the fetched release commit}
[[ $target =~ ^[0-9a-f]{40}$ ]] || { echo 'Expected a full commit SHA'; exit 1; }
git cat-file -e "$target^{commit}"
patch=$(mktemp)
trap 'rm -f "$patch"' EXIT
updated=0
restart=0
for base in 886d451 b23e8ec e64cc40 8bcaf81 148bde8 5c6dfae 45102a9; do
  git diff --binary "$base" "$target" -- public/ server/ > "$patch"
  if git apply --reverse --check "$patch" 2>/dev/null; then
    updated=1
    break
  fi
  if git apply --check "$patch" 2>/dev/null; then
    if ! git diff --quiet "$base" "$target" -- server/; then restart=1; fi
    git apply "$patch"
    updated=1
    break
  fi
done
if (( ! updated )); then
  echo 'STOP: installed files differ from supported releases; review local edits'
  git status --short -- public server
  exit 1
fi
node --check server/research.js
node --check public/research.js
if (( restart )); then systemctl restart dashboard; fi
url=http://127.0.0.1:3000
curl --noproxy '*' -fsS --retry 8 --retry-all-errors --retry-delay 1 "$url/research.html" | grep -F 'comparisonBars' >/dev/null
for asset in studies.js run-compare.js atlas.css atlas.js console.css assets/arabic-regular.woff assets/arabic-bold.woff assets/fabric-terrain.webp; do
  curl --noproxy '*' -fsS "$url/$asset" >/dev/null
done
echo 'PASS_CONSOLE_UI'
