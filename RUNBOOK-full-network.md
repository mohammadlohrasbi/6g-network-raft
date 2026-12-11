# راهنمای صفر تا صد شبکهٔ Fabric برای پروژهٔ سلولی 6G

از Ubuntu تازه تا دریافت گزارش آزمون همهٔ قراردادها از داشبورد. مبنای راهنما نسخهٔ `852a92a` مخزن `mohammadlohrasbi/6g-network-raft`، هشت سازمان با یک peer برای هر سازمان، سه orderer با Raft و TLS، و یک میزبان با ۲ vCPU و ۴ GB RAM است. دستورها برای Bash و کاربر `root` روی سرور نوشته شده‌اند.

| نقطهٔ شروع | مسیر اجرا |
|---|---|
| سرور تازه و اختصاصی، بدون دفترکل | از گام ۱ شروع کن. |
| سرور فعلی پایان‌نامه با `datachannel` فعال | **مستقیم به گام ۴ برو.** سه orderer، هشت peer، چهار قرارداد و هشت آنتن برای هر قرارداد در این سرور قبلاً تأیید شده‌اند. |
| قطع SSH در میانهٔ کار | ابتدا نشست `tmux` یا وضعیت job قبلی را بررسی کن. روش ادامه در گام ۷ آمده است. |

معیار اتمام: عضویت ۸ peer در ۲۰ کانال، خواندن موفق ۹۰ جفت کانال و قرارداد، و ثبت موفق ۱۰ تراکنش برای هر ۸۹ هدف نوشتنی. ۸۶ نام قرارداد یکتا داریم؛ برخی روی دو کانال مستقر می‌شوند. `GetPolicy` فقط در آزمون خواندن شرکت می‌کند. این پوشش عملکرد پایهٔ قراردادهاست؛ برای توابع رادیویی، بازار یا تحمل خرابی باید سناریوی جدا تعریف کرد.

## ۱. آماده‌سازی سرور تازه

پیش از نصب، دیسک، swap و معماری را ثبت کن. راهنمای مخزن حداقل ۴۰ GB دیسک و swap کنار ۴ GB RAM را پیشنهاد می‌کند. برای ثبت ۲۰ دفترکل و نگهداری نتایج، فضای آزاد را در طول کار نیز پایش کن.

```bash
uname -m
nproc
free -h
swapon --show
df -h /
```

روی Ubuntu 24.04 تازه با بسته‌های Ubuntu:

```bash
apt-get update && apt-get install -y docker.io docker-compose-v2 golang-go nodejs npm git jq curl openssl apache2-utils tmux python3 build-essential ca-certificates
systemctl enable --now docker
docker compose version
docker info --format '{{.Architecture}}'
go version
node --version
```

ابزار میزبان `configtxgen` از Fabric سری ۲٫۵ لازم است. اگر از قبل نصب شده، `configtxgen --version` را بررسی کن. روی سرور تازه می‌توان باینری انتشار رسمی را مانند نمونهٔ زیر نصب کرد. `amd64` معادل `x86_64` و `arm64` معادل `aarch64` است.

```bash
(
  set -eu
  version=2.5.12
  arch=$(dpkg --print-architecture)
  case "$arch" in amd64|arm64) ;; *) echo "Unsupported architecture: $arch"; exit 1 ;; esac
  tmp=$(mktemp -d)
  archive="hyperledger-fabric-linux-${arch}-${version}.tar.gz"
  curl -fL "https://github.com/hyperledger/fabric/releases/download/v${version}/${archive}" -o "$tmp/fabric.tgz"
  tar -xzf "$tmp/fabric.tgz" -C "$tmp" bin/configtxgen
  install -m 0755 "$tmp/bin/configtxgen" /usr/local/bin/configtxgen
  configtxgen --version
)
```

## ۲. نصب پایه و اولین کانال روی سرور تازه

`bootstrap-secure.sh` در مرحلهٔ ساخت شبکه، کانتینرها، volumeهای دفترکل و مواد رمزنگاری قبلی را پاک می‌کند و `network.sh` دستور `docker volume prune` هم دارد. این گام مخصوص سرور تازه و اختصاصی است. روی سرور فعلی از گام ۴ ادامه بده.

```bash
git clone https://github.com/mohammadlohrasbi/6g-network-raft.git /root/6g-network-raft
cd /root/6g-network-raft
git checkout --detach 852a92a
chmod +x scripts/*.sh server/*.sh
mkdir -p test-tools/full-network-logs
cd scripts
DRY_RUN=1 ./bootstrap-secure.sh
```

پس از بررسی مسیر، تعداد نودها و نام کانال در پیش‌نمایش، اجرای واقعی را در نشست پایدار شروع کن (`tmux new -s fabric` قبل از اجرا؛ پس از اتصال دوباره `tmux attach -t fabric`). در پاسخ تعاملی، `yes` ساخت شبکه را آغاز می‌کند.

```bash
cd /root/6g-network-raft/scripts
set -o pipefail
NODES=3 CHANNELS=datachannel ./bootstrap-secure.sh 2>&1 | tee "../test-tools/full-network-logs/bootstrap-$(date +%Y%m%d-%H%M%S).log"
```

انتظار داریم سه orderer شروع شوند، بلوک صفر دریافت شود و `datachannel` چهار تعریف commitشده داشته باشد. یک خطای گذرای دریافت بلوک که پس از آن `Received block: 0` آمده با توقف نهایی فرق دارد. در صورت توقف، اولین خطای مرحله را بررسی کن. اجرای دوبارهٔ bootstrap بازسازی کامل انجام می‌دهد.

## ۳. راه‌اندازی داشبورد و ابزارهای تست روی سرور تازه

پس از bootstrap، مراحل نصب ابزار مخزن و تولید پروفایل‌های TLS را اجرا کن. خروجی `add-test-endpoint.sh` باید بررسی‌های زیرساخت تست را موفق گزارش کند.

```bash
(
  set -e
  cd /root/6g-network-raft
  node scripts/update-fn-map.js
  bash server/patch-index.sh
  cd scripts
  ./install-test-tools.sh
  ./patch-tls-detect.sh
  node gen-caliper-network.js
  ./fix-tape-policy.sh
  ./fix-tape-tls.sh
  ./add-test-endpoint.sh
  systemctl restart dashboard
  systemctl is-active dashboard
  curl -fsS http://127.0.0.1:3000/api/bench/catalog >/dev/null
)
```

برای دسترسی وب، اسکریپت پروژه nginx، HTTPS و احراز هویت را تنظیم می‌کند. **قبل از اجرای آن پورت SSH را بررسی کن** (`echo "$SSH_CONNECTION"`، عدد آخر پورت سرور است). این نسخه تنظیمات UFW را بازنشانی می‌کند و پورت‌های ۲۲، ۸۰ و ۴۴۳ را باز می‌کند. اگر SSH روی پورت دیگری است یا قواعد فعلی را لازم داری، ابتدا بخش UFW اسکریپت را با آن قواعد تطبیق بده. روی سرور فعلی این نصب قبلاً انجام شده است.

```bash
cd /root/6g-network-raft/scripts
./secure-dashboard.sh
./harden-docker-ports.sh
cd ../config
docker compose -f docker-compose.yml --profile raft up -d
```

اگر CAها نیز فعال‌اند، انتشار پورت‌های آن‌ها را در `docker ps` جداگانه بررسی کن. با مرورگر `https://IP-سرور` را باز کن و وارد **Benchmark** شو. در نصب پیش‌فرض گواهی وب خودامضاست. API ترمینال روی `127.0.0.1:3000` در دسترس است.

## ۴. بررسی نقطهٔ شروع و نگهداری شواهد

روی سرور فعلی **از اینجا شروع کن**. مرحله‌های ۴ تا ۶ را در یک نشست Bash یا `tmux` اجرا کن. پوشهٔ `evidence` خروجی این نوبت را از نوبت‌های قبلی جدا می‌کند.

```bash
cd /root/6g-network-raft
export evidence="$PWD/test-tools/full-network-logs/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$evidence"
git rev-parse HEAD > "$evidence/revision.txt"
git status --short > "$evidence/worktree.txt"
docker ps --format 'table {{.Names}}\t{{.Ports}}' | tee "$evidence/containers.txt"
free -h; swapon --show; df -h /
systemctl is-active dashboard
VERIFY_ONLY=1 bash scripts/seed-network.sh datachannel
```

ادامه بده وقتی سه orderer و هشت peer بالا هستند، نگاشت‌های منتشرشدهٔ آن‌ها با `127.0.0.1` شروع می‌شوند و چهار قرارداد هر کدام `8 antennas` برمی‌گردانند. benchmark قبلی سرور با ۳۰۰۰ تراکنش موفق، شاهد عملکرد `RecordSignalStrength` در یک کانال است؛ برای پوشش بقیهٔ قراردادها گام بعد را اجرا کن.

## ۵. افزودن کانال‌ها و خواندن هر قرارداد

این بلوک از نگاشت واقعی مخزن استفاده می‌کند. ابتدا وجود artifact هر کانال را می‌سنجد، کانال‌های تازه را یکی‌یکی می‌سازد، عضویت هشت سازمان و نام هر تعریف را بررسی می‌کند و با `QueryAllAssets` هر قرارداد را روی peer سازمان اول صدا می‌زند. روی کانال تازهٔ دارای قرارداد مکانی، بذر ۴۲ با هشت آنتن اعمال می‌شود. روی کانال موجود فقط چیدمان را می‌خواند. پاسخ خالی برای قرارداد تازه‌ای که هنوز رکورد کاربردی ندارد مجاز است؛ معیار آزمون موفقیت فراخوانی است.

```bash
set -o pipefail
bash -s <<'CHECK_NETWORK' 2>&1 | tee "$evidence/deploy-read.log"
set -euo pipefail
cd /root/6g-network-raft/scripts
source ./channel_contract_map.sh
peer_cli() {
  local org=$1
  shift
  local host="peer0.org${org}.example.com" port=$((7051 + (org-1)*1000))
  docker exec -e CORE_PEER_LOCALMSPID="org${org}MSP" \
    -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/fabric/admin-msp \
    -e CORE_PEER_ADDRESS="$host:$port" -e CORE_PEER_TLS_ENABLED=true \
    -e CORE_PEER_TLS_ROOTCERT_FILE=/etc/hyperledger/fabric/tls/ca.crt \
    "$host" peer "$@"
}
for ch in "${CHANNELS[@]}"; do
  file="../config/channel-artifacts/$ch.tx"
  [[ -s "$file" ]] || { echo "MISSING ARTIFACT $file"; exit 1; }
done
count=0
for ch in "${CHANNELS[@]}"; do
  echo "CHANNEL $ch"
  joined=$(peer_cli 1 channel list)
  fresh=0
  if ! grep -Fxq "$ch" <<< "$joined"; then
    bash ./deploy-staged.sh channel "$ch"
    fresh=1
  fi
  for org in {1..8}; do
    joined=$(peer_cli "$org" channel list)
    grep -Fxq "$ch" <<< "$joined" || { echo "MISSING MEMBERSHIP $org $ch"; exit 1; }
  done
  defs=$(peer_cli 1 lifecycle chaincode querycommitted -C "$ch" --output json)
  for cc in ${CHANNEL_CONTRACTS[$ch]}; do
    jq -e --arg n "$cc" 'any(.chaincode_definitions[]?; .name==$n)' <<< "$defs" >/dev/null || {
      echo "MISSING DEFINITION $ch $cc"; exit 1;
    }
  done
  if grep -Fq "\"${ch}:" ./seed-network.sh; then
    if (( fresh )); then SEED=42 ANTENNAS=8 GRID=10000 bash ./seed-network.sh "$ch"; fi
    # SeedNetwork can return before the peer has committed the block.
    for cc in ${CHANNEL_CONTRACTS[$ch]}; do
      grep -Fq "\"${ch}:${cc}\"" ./seed-network.sh || continue
      ready=0
      for attempt in {1..12}; do
        if layout=$(peer_cli 1 chaincode query -C "$ch" -n "$cc" -c '{"Args":["NetworkStatus"]}') &&
           jq -e 'type=="array" and length==8 and all(.[]; .antennaID != null)' <<< "$layout" >/dev/null; then
          ready=1
          break
        fi
        sleep 5
      done
      if (( ! ready )); then
        echo "LAYOUT UNVERIFIED $ch $cc"
        printf '%s\n' "${layout:-empty response}"
        exit 1
      fi
    done
  fi
  for cc in ${CHANNEL_CONTRACTS[$ch]}; do
    echo "READ $ch $cc"
    peer_cli 1 chaincode query -C "$ch" -n "$cc" -c '{"Args":["QueryAllAssets"]}' >/dev/null
    echo "PASS_READ $ch $cc"
    count=$((count+1))
  done
done
[[ ${#CHANNELS[@]} -eq 20 && $count -eq 90 ]]
echo 'PASS_FULL_READ channels=20 peers_per_channel=8 reads=90'
CHECK_NETWORK
```

فقط پس از دیدن `PASS_FULL_READ` به آزمون نوشتن برو. پاسخ `deploy-staged.sh list` برای مرور سریع مناسب است، ولی این اسکریپت خطای query را پنهان می‌کند. نام هر قرارداد در لاگ بالا شواهد دقیق‌تری می‌دهد.

## ۶. آزمون نوشتن از وب و دریافت فایل نتایج

پیش از زدن Start در وب، خط نهایی `PASS_FULL_READ` را در لاگ همین اجرا تأیید کن. پیش‌نمایش اهداف را از کاتالوگ می‌سازد و حتی با دو کانال فعال هم می‌تواند ۸۹ هدف نشان بدهد.

در **Benchmark** دامنهٔ کل شبکه (`All`)، ابزار `Caliper`، سیاست `any`، سازمان ۱، یک worker و یک هدف هم‌زمان را انتخاب کن. عملیات بازار و فاز خواندن را خاموش بگذار. برای این دور ۱۰ تراکنش، نرخ هدف ۵ TPS و یک تکرار انتخاب کن. در پیش‌نمایش انتظار ۸۹ هدف داریم. اجرای هم‌زمان ابزار روی چند هدف در سرور ۴ GB می‌تواند نتیجه را تحت تأثیر فشار حافظه قرار دهد.

می‌توانی اجرا را از وب شروع کنی و شناسه را یادداشت کنی، یا از API زیر استفاده کنی. هر دو مسیر یک job می‌سازند؛ فقط یکی را اجرا کن. برای ثبت فهرست مورد انتظار، حتی هنگام اجرای وب، ساخت فایل تنظیمات و پیش‌نمایش زیر مفید است.

```bash
api=http://127.0.0.1:3000/api/bench
cat > "$evidence/request.json" <<'JSON'
{"tool":"caliper","selection":{"mode":"all"},"includeMarket":false,"policy":"any","org":1,"workers":1,"concurrency":1,"repeat":1,"tps":5,"txNumber":10,"readPhase":false}
JSON
curl -fsS -H 'Content-Type: application/json' --data-binary @"$evidence/request.json" "$api/preview" -o "$evidence/preview.json"
jq '{count,runs,txPerTarget}' "$evidence/preview.json"
```

**شروع از ترمینال** (اگر از وب Start زده‌ای، این بلوک را رد کن):

```bash
if grep -Fxq 'PASS_FULL_READ channels=20 peers_per_channel=8 reads=90' "$evidence/deploy-read.log" &&
   jq -e '.count==89 and .runs==89'  "$evidence/preview.json" >/dev/null; then
  curl -sS --fail-with-body -H 'Content-Type: application/json' --data-binary @"$evidence/request.json" "$api/run" | tee "$evidence/start.json"
  job=$(jq -er .id "$evidence/start.json")
else
  echo "STOP: full read coverage or preview count missing"
fi
```

برای اجرای وب، متغیر `job` را برابر شناسهٔ صفحه قرار بده. می‌توانی CSV را از وب یا با دستور زیر دریافت کنی. پایان job به‌تنهایی موفقیت هر هدف را ثابت نمی‌کند. دریافت گزارش جزئی یا اجرای ناموفق برای عیب‌یابی نیز مفید است.

```bash
(
  set -eu
  : "${job:?شناسهٔ job را وارد کن}"
  while true; do
    curl -fsS "$api/job/$job" -o "$evidence/job.json"
    state=$(jq -er .status "$evidence/job.json")
    echo "$job $state"
    case "$state" in running) sleep 10 ;; *) break ;; esac
  done
  curl -fsS "$api/job/$job/csv" -o "$evidence/results.csv"
)
```

راستی‌آزمایی زیر نتیجه را با جفت‌های واقعی کانال‌ـ‌قراردادِ خوانده‌شده در گام ۵ تطبیق می‌دهد. دو قرارداد هم‌نام روی دو کانال جدا، دو هدف مستقل‌اند.

```bash
python3 - "$evidence" <<'PY'
import csv, json, sys
from collections import Counter
from pathlib import Path
p = Path(sys.argv[1])
reads = {tuple(line.split()[1:]) for line in (p/'deploy-read.log').read_text().splitlines() if line.startswith('PASS_READ ')}
expected = reads - {('policychannel', 'GetPolicy')}
with (p/'results.csv').open(newline='') as f:
    rows = list(csv.DictReader(f))
seen = Counter((r['channel'], r['contract']) for r in rows)
bad = [r for r in rows if (r['ok'], r['committed'], r['rejected']) != ('true', '10', '0')]
for key in sorted(expected - seen.keys()): print('MISSING', *key)
for key in sorted(seen.keys() - expected): print('UNEXPECTED', *key)
for key, n in seen.items():
    if n > 1: print('DUPLICATE', *key, n)
for r in bad: print('FAILED', r['channel'], r['contract'], r['error'], r['committed'], r['rejected'])
finished = json.loads((p/'job.json').read_text())['status'] == 'finished'
ok = finished and len(expected) == 89 and len(rows) == 89 and set(seen) == expected and not bad
print('PASS_FULL_WRITE: 89 targets, 890 committed' if ok else 'INCOMPLETE: inspect rows and job.json')
sys.exit(0 if ok else 1)
PY
```

برای پایان‌نامه، `request.json`، `preview.json`، `job.json`، `results.csv`، `revision.txt` و `deploy-read.log` را کنار هم نگه دار. در مرحلهٔ سنجش کارایی، برای هر سناریو دست‌کم سه تکرار ثبت کن. نرخ هدف، گذردهی ثبت‌شده و تأخیر واحدهای متفاوت دارند؛ خانهٔ خالی تأخیر یعنی ابزار آن را گزارش نکرده است.

## ۷. ادامه پس از وقفه یا خطا

| نشانه | اقدام بعدی |
|---|---|
| قطع SSH | با `tmux ls` نشست قبلی را پیدا کن. برای job وب، `curl -fsS http://127.0.0.1:3000/api/bench/jobs` را بخوان و با شناسهٔ قبلی گزارش را بگیر. |
| ترمینال تازه برای دریافت گزارش | `evidence` را به پوشهٔ همان اجرا، `api` را به آدرس گام ۶ و `job` را به شناسهٔ ثبت‌شده تنظیم کن. |
| `MISSING ARTIFACT` | ابتدا `ls -lh config/channel-artifacts` را از ریشهٔ مخزن بررسی کن. با شبکهٔ تأییدشدهٔ فعلی `cd scripts && bash deploy-staged.sh artifacts` فایل‌های تراکنش کانال را تولید می‌کند. بعد از بررسی خروجی، گام ۵ را تکرار کن. |
| `MISSING MEMBERSHIP` یا `MISSING DEFINITION` | نام کانال، org یا قرارداد در آخرین خط هست. `tail -n 100 "$evidence/deploy-read.log"` را نگه دار. به‌ترتیب خطاهای join، install، approve و commit همان کانال را بررسی کن. کانال نیمه‌کاره نیاز به ترمیم همان مرحله دارد؛ راه‌اندازی از صفر داده‌های قبلی را از بین می‌برد. |
| کانال تازه قبل از seed متوقف شده | پس از تأیید تعریف‌های کامل و خالی‌بودن چیدمان، فقط همان کانال تازه را seed کن (`SEED=42 ANTENNAS=8 bash scripts/seed-network.sh نام‌کانال` از ریشه). برای کانال دارای داده ابتدا `VERIFY_ONLY=1` را اجرا کن و علت خطا را بررسی کن. |
| `READ` بدون `PASS_READ` | اولین پیام peer بعد از آن خط را بخوان. query با نام کانال و قرارداد ثبت‌شده قابل تکرار است. اگر `QueryAllAssets` در پیاده‌سازی خطا دارد، همان هدف را شکست‌خورده ثبت کن. |
| کمبود فضا، توقف کانتینر یا OOM | `df -h /`، `free -h`، `docker stats --no-stream` و `journalctl -k -g 'Out of memory\|Killed process'` را بررسی کن. بعد از رفع علت، از شبکهٔ موجود ادامه بده. volumeهای دفترکل را برای آزادسازی فضا حذف نکن. |
| داشبورد یا Caliper خطا داد | `journalctl -u dashboard -n 80 --no-pager` و خطای هدف در `job.json` را بخوان. مسیرهای گواهی را با پروفایل Caliper در `test-tools/caliper-workspace/networks` تطبیق بده. هدف ناموفق را از انتخاب تک‌قراردادی داشبورد بازآزمایی کن و هر دو نتیجه را نگه دار. |

مرجع اسکریپت‌ها و نسخهٔ بررسی‌شده: [مخزن پروژه](https://github.com/mohammadlohrasbi/6g-network-raft/tree/852a92a) · [RUNBOOK اصلی](https://github.com/mohammadlohrasbi/6g-network-raft/blob/852a92a/RUNBOOK.md).

### آزمایش ظرفیت و اندازهٔ داده در وب

در آزمایشگاه پژوهش، دامنهٔ «یک قرارداد»، کانال datachannel و قرارداد LocationBasedSignalStrength را انتخاب کن. برای منحنی بار، نرخ‌های ۵، ۱۰ و ۲۰ TPS را با ارقام انگلیسی، اندازهٔ ثابت ۲۵۶ بایت و سه تکرار وارد کن. برای آزمون اندازه، TPS را روی ۱۰ ثابت نگه دار و اندازه‌های ۱۲۸، ۲۵۶ و ۵۱۲ بایت را مقایسه کن. همان دو پروفایل در دامنهٔ کل شبکه روی قراردادهای نوشتنی اجرا می‌شوند. پروفایل پرس‌وجو تمام اهداف خواندنی از جمله GetPolicy را از طریق QueryAllAssets می‌سنجد. مدت پاسخ به تعداد رکوردهای دفترکل نیز وابسته است.

اندازه، مجموع بایت UTF-8 آرگومان‌هاست. ابزار برای رسیدن به اندازهٔ دقیق، شناسهٔ متغیر یا فیلد متنی را طولانی می‌کند. این انتخاب می‌تواند اندازهٔ کلید دفترکل را هم تغییر دهد. CSV هر درخواست زمان ارسال و پاسخ کلاینت را برحسب میلی‌ثانیه دارد. در هر دور با N درخواست، نرخ ارسال از ۱۰۰۰ × (N−۱) تقسیم بر فاصلهٔ آخرین و اولین ارسال به دست می‌آید. نرخ ثبت معتبر در پنجرهٔ اولین ارسال تا آخرین پاسخ و نرخ دادهٔ کاربردی از بایت آرگومان درخواست‌های معتبر به دست می‌آید. برای kB/s ده‌دهی، نرخ bit/s را بر ۸۰۰۰ تقسیم کن. ستون خالی نشان‌دهندهٔ سنجهٔ ناموجود است. زمان ثبت مستقل هر peer و ترافیک رادیویی از این داده‌ها استخراج نمی‌شود.

از تاریخچه یک اجرا و سپس اجرای مبنا را انتخاب کن. CSV اختلاف‌ها ردیف‌های متناظر را با کانال، قرارداد، نوع عملیات، ابزار، نرخ، worker، اندازه، هم‌زمانی و تکرار تطبیق می‌دهد. سیاست، تعداد درخواست و نسخهٔ کد را بررسی کن. RAM مصرفی در این گزارش کل حافظه منهای حافظهٔ آزاد است و cache را در بر می‌گیرد. Swap بیشترین مقدار مصرف میزبان در نمونه‌های همان دور است. برای نمودارهای مقاله، داده‌های قدیمی فاقد ردگیری را خالی نگه دار. اطلس تاریخچهٔ ۱۰۰ مشاهدهٔ اخیر انتخاب را می‌خواند و تا هشت اجرای هم‌شرط اخیر را نشان می‌دهد.

### آزمایش‌های سلولی و تاب‌آوری

در آزمایشگاه پژوهش به فرم «آزمایش‌های سلولی و تاب‌آوری» برو. ابتدا پوشش استقرار و خواندن را در مرکز عملیات تأیید کن. آزمون‌ها از قراردادهای موجود استفاده می‌کنند و نوشتن‌ها روی دفترکل باقی می‌مانند. برای مقایسه، نسخهٔ کد و وضعیت اولیهٔ دفترکل را کنار شناسهٔ هر اجرا ثبت کن. برای نرخ‌های ۵، ۱۰ و ۲۰، در هر سطح سه اجرای جدا با شمار درخواست یکسان بگیر. روی میزبان کوچک از هم‌زمان‌کردن شبیه‌سازی و این آزمون‌ها خودداری کن.

|آزمایش|روش و تفسیر|
|---|---|
|تازگی گزارش|یک شناسهٔ ثابت و آرگومان‌های مجموعاً ۲۵۶ بایتی روی مسیر بین دو آنتن بذرگذاری‌شده استفاده می‌شوند. مختصات یکتای هر نقطه شمارهٔ گزارش را مشخص می‌کند. نیمهٔ اول از سازمان ۱ و نیمهٔ دوم از سازمان ۲ ارسال می‌شود؛ خواننده سازمان ۲ است. پس از گرم‌کردن، گزارش مشاهده‌شده را با آخرین گزارش تولیدشده در آغاز خواندن مقایسه کن. سن برابر پایان خواندن منهای زمان تولید همان گزارش است. حد مهلت قابل تنظیم است. این جابه‌جایی در بار کاربردی مدل می‌شود.|
|هشت همتا|در هر نوبت یک LogAccessAudit ثبت می‌شود. از پیش از submit، شناسه روی هر هشت peer با QSCC به‌صورت موازی بررسی می‌شود. فاصلهٔ ۲۰۰ ms بین تلاش‌ها به‌علاوهٔ هزینهٔ CLI و Docker بر تفکیک‌پذیری اثر دارد. spread_ms فقط با هشت مشاهدهٔ VALID گزارش می‌شود. زمان‌ها روی ساعت مشترک کلاینت‌اند.|
|تمرکز بار|تابع SetPower مقدار فعلی توان را روی همان رکورد آنتن می‌نویسد تا خواندن و نوشتن کلید مشترک رخ دهد. کاربران مدل‌شده ابتدا یکنواخت و سپس به نسبت تقریبی ۸۰٪ روی یک سلول قرار می‌گیرند. برای نسبت دقیق تعداد را مضرب ۱۰ بگیر. کد اعتبارسنجی ۱۱ نشان‌دهندهٔ تعارض MVCC است؛ سهم آن با مخرج پاسخ‌های دارای کد اعتبارسنجی محاسبه می‌شود.|
|رقابت کانال‌ها|نرخ RecordSignalStrength در datachannel ثابت و نرخ LogAccessAudit در auditchannel به‌ترتیب صفر، برابر و دو برابر آن است. P95 جریان monitor و نرخ واقعی ارسال را بین سطوح مقایسه کن. بار ایجادشده روی همین میزبان مشترک اعمال می‌شود.|
|رشد دفترکل|در سه مرحله کلیدهای تازه به قرارداد ممیزی اضافه می‌شوند. سپس QueryAsset و QueryAllAssets با نرخ هدف یکسان اجرا می‌شوند. records شمار برگشتی واقعی است؛ اندازهٔ پاسخ UTF-8 برحسب بایت، نرخ پاسخ و P95 را به تفکیک مرحله مقایسه کن.|
|بازیابی Raft|رهبر و پیرو دو اجرای مستقل‌اند. اجرای پیرو را اول انجام بده. فقط روی استقرار آزمایشی، هنگام فراغت کانال‌ها، توقف موقت یک orderer را در فرم تأیید کن. سه گرهٔ پروژه باید فعال و آخرین شواهد انتخاب رهبر datachannel هم‌نظر باشند. ترافیک CLI با هدف یک درخواست در ثانیه در تمام بازه به یک orderer دیگر می‌رود. پس از خط پایه، systemd توقف و راه‌اندازی مجدد را مستقل از داشبورد مدیریت می‌کند. زمان تقاضای توقف، مشاهدهٔ توقف و مشاهدهٔ اجرای مجدد در JSON ثبت می‌شوند. روشن‌شدن کانتینر و بازگشت نرخ ثبت دو مشاهدهٔ جدا هستند. بازیابی نرخ با شمار ثبت در پنجره‌های ۵ ثانیه‌ای مقایسه می‌شود؛ نبود پنجرهٔ واجد شرط یعنی زمان بازیابی نرخ تعیین نشده است.|

در پایین فرم، شناسهٔ اجرا و سنجهٔ نمودار را انتخاب کن. CSV مشاهدات برای تحلیل دوباره، CSV سنجه‌ها برای رسم و JSON برای تنظیمات و زمان‌های رخداد است. unconfirmed را شکست قطعی دفترکل نشمار. client_busy نشان می‌دهد مولد بار به سقف هم‌زمانی رسیده است. در اجرای partial یا interrupted، ردیف‌های موجود و شرایط پوشش را گزارش کن. با قطع مرورگر اجرای سمت سرور ادامه دارد. اگر بازگشت orderer تأیید نشد، نام target را از JSON بخوان و با docker inspect و docker logs وضعیت همان کانتینر را بررسی کن.

### محدودیت حافظه در نصب بسته‌ها

در این نسخه سقف پیش‌فرض هر peer در Compose برابر ۵۱۲ MiB و سقف مجموع RAM و swap برابر ۱ GiB است. در نصب وب، بسته‌ها یکی‌یکی نصب می‌شوند. پیش از نصب، worker سقف پایین‌تر کانتینر فعال را به ۵۱۲ MiB می‌رساند؛ پس از پاسخ نصب، شناسهٔ کامل بسته را در موجودی همان peer کنترل می‌کند. در صورت OOM ثبت‌شده در بازهٔ همان تلاش، اگر بسته غایب باشد و میزبان دست‌کم ۲۵۶ MiB حافظهٔ قابل‌دسترس گزارش کند، فقط یک تلاش مجدد با سقف حداقل ۷۶۸ MiB انجام می‌شود. سقف بالاتر مرحلهٔ بازیابی روی کانتینر جاری است. ایجاد مجدد از Compose سقف پایه را برقرار می‌کند. سقف‌ها RAM رزروشده نیستند. خطای مستقل از OOM یا کمبود حافظهٔ میزبان در لاگ گزارش می‌شود.

برای نصب موجود، پس از پایان بررسی جاری، در پوشهٔ مخزن دستور git fetch origin full-network-ui را اجرا کن. شناسهٔ کامل انتشار این اصلاح را در release بگذار و دستور زیر را اجرا کن. سپس در مرکز عملیات «بررسی و ادامهٔ استقرار» را بزن. نصب قبلی و دفترکل حفظ می‌شوند.

```bash
git show "$release:scripts/update-install-memory.sh" | bash -s -- "$release"
```
نشانگر ارتقای فایل‌ها PASS_INSTALL_MEMORY_UPDATE است. قبولی کل خواندن‌ها با PASS_FULL_READ channels=20 peers_per_channel=8 reads=90 ثبت می‌شود. برای نوشتن، نتیجهٔ جداگانهٔ هر هدف را در CSV آزمون نوشتن بررسی کن.
