#!/usr/bin/env bash
# One-shot addition to an existing dashboard. Does not run any Fabric operations.
set -euo pipefail
cd /root/6g-network-raft
rev=${1:?release SHA}
[[ $rev =~ ^[a-f0-9]{40}$ ]]
base=0ca12a2ab2a718955af64b8d97b196de0848dbc5
git merge-base --is-ancestor "$base" "$rev"
exec 9>/run/lock/6g-dynamic-install.lock
flock -n 9
previous=dcad748faba907e1198c673093edbf0e27cbfda4
paired=27ea97913f0a262601373863af6a2253a30162a1
suitebase=03bd42b7196883de7951a2a1d12b6160d471ad2c
gossipbase=9752baabeaa37df593643183d6015286a5fed395
files=(public/c-lab-guide.html server/dynamic-eco.js server/dynamic-eco.test.js public/gossip.html public/gossip.js server/gossip.js server/gossip-peer.js server/gossip.test.js public/dynamic-suite.js server/dynamic-suite.js public/dynamic-tests.js public/research.js public/studies.js server/research.js server/study-routes.js server/dynamic-tests.js server/dynamic-tests.test.js public/dynamic-c.html public/dynamic-c.js public/research.html public/test-guide-fa.html server/dynamic-c.js server/dynamic-routes.js server/dynamic-c.test.js server/network-ops.js)
work=$(mktemp -d /root/dynamic-backup.XXXXXXXX)
echo "Backup: $work"
mkdir -p "$work"/{old,new}/{public,server}
for f in "${files[@]}"; do
  [[ ! -L "$f" ]]
  git show "$rev:$f" > "$work/new/$f"
  if [[ -f "$f" ]]; then
    cp -p "$f" "$work/old/$f"
    if cmp -s "$f" "$work/new/$f"; then continue; fi
    if oldsha=$(git rev-parse --verify "ea883580a362a51a1eb2d84bec4cbc22c545a415:$f" 2>/dev/null) && [[ $(git hash-object "$f") == "$oldsha" ]]; then continue; fi
    if oldsha=$(git rev-parse --verify "9d2dd85730f22baf94cbdd068cd317aa9e587987:$f" 2>/dev/null) && [[ $(git hash-object "$f") == "$oldsha" ]]; then continue; fi
    if oldsha=$(git rev-parse --verify "c68a53ec39802cd335dfa3cbae036a311875a577:$f" 2>/dev/null) && [[ $(git hash-object "$f") == "$oldsha" ]]; then continue; fi
    if oldsha=$(git rev-parse --verify "$previous:$f" 2>/dev/null) && [[ $(git hash-object "$f") == "$oldsha" ]]; then continue; fi
    if oldsha=$(git rev-parse --verify "$paired:$f" 2>/dev/null) && [[ $(git hash-object "$f") == "$oldsha" ]]; then continue; fi
    if oldsha=$(git rev-parse --verify "$suitebase:$f" 2>/dev/null) && [[ $(git hash-object "$f") == "$oldsha" ]]; then continue; fi
    if oldsha=$(git rev-parse --verify "$gossipbase:$f" 2>/dev/null) && [[ $(git hash-object "$f") == "$oldsha" ]]; then continue; fi
    case "$f" in
      public/test-guide-fa.html)
        if grep -q 'id="dc-eco"' "$f" && ! grep -q 'c-lab-guide.html' "$f"; then
          git diff -U1 ea883580a362a51a1eb2d84bec4cbc22c545a415 "$rev" -- "$f" > "$work/patch"
          cp "$f" "$work/new/$f"
          (cd "$work/new" && export GIT_CEILING_DIRECTORIES="$work" && git apply --check "$work/patch" && git apply "$work/patch") || exit 1
          continue
        fi
        if grep -q 'id="dc-gossip"' "$f" && ! grep -q 'id="dc-eco"' "$f"; then
          git diff -U1 c68a53ec39802cd335dfa3cbae036a311875a577 "$rev" -- "$f" > "$work/patch"
          cp "$f" "$work/new/$f"
          (cd "$work/new" && export GIT_CEILING_DIRECTORIES="$work" && git apply --check "$work/patch" && git apply "$work/patch") || exit 1
          continue
        fi
        python3 - "$f" "$work/new/$f" <<'PYGUIDE'
from pathlib import Path
import sys
source,staged=map(Path,sys.argv[1:])
old=source.read_text()
new=staged.read_text()
if 'id="dynamic-c"' in old and 'id="dc-gossip"' not in old:
    anchor='dc-tests' if 'id="dc-tests"' in old else 'dc-results'
    first='dc-suite' if anchor=='dc-tests' else 'dc-tests'
    if 'id="dc-suite"' in old:
        first,anchor='dc-gossip','dc-suite'
    pos=old.rindex('</div>',0,old.index('</main>'))
    extra=new[new.index('<h3 id="'+first+'">'):new.rindex('</div>',0,new.index('</main>'))]
    old=old[:pos]+extra+old[pos:]
    pos=old.index('</a>',old.index('<a href="#'+anchor+'">'))+4
    link=new[new.index('<a href="#'+first+'">'):new.index('</a>',new.index('<a href="#dc-eco">'))+4]
    staged.write_text(old[:pos]+link+old[pos:])
elif 'id="dynamic-c"' in old:
    if new[new.index('<h2 id="dynamic-c">'):new.rindex('</div>',0,new.index('</main>'))] not in old:
        sys.exit("STOP: existing appendix differs")
    staged.write_text(old)
else:
    mark='<nav id="TOC"'
    pos=old.index('</nav>',old.index(mark))
    nav=new[new.index('<div class="unit"><a href="#dynamic-c" class='):new.index('</nav>',new.index(mark))]
    body=new[new.index('<h2 id="dynamic-c">'):new.rindex('</div>',0,new.index('</main>'))]
    old=old[:pos]+nav+old[pos:]
    pos=old.rindex('</div>',0,old.index('</main>'))
    old=old[:pos]+body+old[pos:]
    marker='<div class="article"><div class="jumpgrid">'
    old=old.replace(marker,marker+'<a href="#dynamic-c">پیوست C · آزمایش شبکهٔ پویا ←</a>',1)
    staged.write_text(old)
PYGUIDE
        ;;
      public/research.js|public/studies.js|server/research.js|server/study-routes.js)
        git diff -U1 "$previous" "$rev" -- "$f" > "$work/patch"
        cp "$f" "$work/new/$f"
        (cd "$work/new" && export GIT_CEILING_DIRECTORIES="$work" && git apply --check "$work/patch" && git apply "$work/patch") || {
          echo "STOP: incompatible local edits in $f"; exit 1; } ;;
      public/research.html|server/network-ops.js)
        # Apply just the additions to the currently installed file. Never replace local prose.
        git diff -U1 "$base" "$rev" -- "$f" > "$work/patch"
        cp "$f" "$work/new/$f"
        (cd "$work/new" && export GIT_CEILING_DIRECTORIES="$work" && git apply --check "$work/patch" && git apply "$work/patch") || {
          echo "STOP: incompatible local edits in $f"; exit 1; } ;;
      *) echo "STOP: local file differs: $f"; exit 1 ;;
    esac
  fi
done
for f in research-cpu.js research-energy.js research-metrics.js research-workload.js cellular-studies.js study-summary.js bench-runner.js bench-catalog.js contract-fn-map.js scenario-core.js; do
  cp "server/$f" "$work/new/server/"
done
cp server/connection.js "$work/new/server/"
grep -q '<h3 id="dc-eco">' "$work/new/public/test-guide-fa.html" || { echo "STOP: missing eco guide"; exit 1; }
for f in "$work/new"/server/*.js "$work/new"/public/*.js; do node --check "$f"; done
node --test "$work/new/server/dynamic-eco.test.js" "$work/new/server/gossip.test.js" "$work/new/server/dynamic-c.test.js" "$work/new/server/dynamic-tests.test.js"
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
trap 'rollback "$LINENO"' ERR
for f in "${files[@]}"; do
  if cmp -s "$work/new/$f" "$f"; then continue; fi
  changed+=("$f")
  install -m 644 "$work/new/$f" "$f"
done
if (( ${#changed[@]} )); then systemctl restart dashboard.service; fi
wait_api
probe c-lab-guide.html manual
cmp "$work/new/public/c-lab-guide.html" "$work/manual"
probe dynamic-c.html page
cmp "$work/new/public/dynamic-c.html" "$work/page"
probe dynamic-suite.js suite.js
cmp "$work/new/public/dynamic-suite.js" "$work/suite.js"
probe dynamic-tests.js tests.js
cmp "$work/new/public/dynamic-tests.js" "$work/tests.js"
probe dynamic-c.js client.js
cmp "$work/new/public/dynamic-c.js" "$work/client.js"
code=$(curl --noproxy '*' --connect-timeout 2 --max-time 8 -sS -o /dev/null -w '%{http_code}' "$url/api/network-ops/dynamic-c")
test "$code" = 403
trap - ERR
echo PASS_DYNAMIC_C_INSTALLED
node - <<'NODE'
const r={elapsed:0,samples:[]};
const fs=require('fs');
try {
  fs.mkdirSync('test-tools/dynamic-c',{recursive:true,mode:0o700});
  require('./server/dynamic-routes').sample(r);
  console.log('RESOURCE_CHECK_PASS');
} catch(e) {
  console.log('PREVIEW_ONLY:',e.message);
}
const s=r.samples[0];
if(s) console.log('Available MiB: disk='+s.freeDiskMiB+' RAM='+s.availableMiB+' swap='+s.freeSwapMiB);
NODE
