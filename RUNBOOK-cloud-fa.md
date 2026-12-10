# راهنمای راه‌اندازی شبکهٔ 6G Fabric روی سرور ابری
از اتصال SSH تا اجرای آزمون همهٔ کانال‌ها و دریافت گزارش از وب

این راهنما برای شاخهٔ `full-network-ui` و نسخهٔ منتشرشدهٔ `45102a9` نوشته شده است. معماری آزمایش شامل Hyperledger Fabric 2.5، سه orderer با Raft، هشت سازمان با یک peer برای هر سازمان و TLS است. یک بار نصب را در SSH انجام می‌دهی؛ ادامهٔ استقرار، مکث، تست و دانلود گزارش از داشبورد انجام می‌شود.

| وضعیت شروع | از کجا شروع کنم؟ |
|---|---|
| یک VM تازه برای پایان‌نامه ساخته‌ام | گام‌های ۱، ۲، ۳الف و سپس ۴ تا ۸ |
| همان سرور `ubuntu-wq7vg3` با دفترکل و قراردادهای قبلی را دارم | گام‌های ۲، ۳ب و سپس ۴ تا ۸. از شبکهٔ موجود استفاده کن. |
| صفحهٔ «استقرار و آزمون شبکه» همین حالا باز می‌شود | از گام ۵ شروع کن. |
| نصب یا آزمون متوقف شده است | لاگ همان اجرا را نگه دار و به جدول عیب‌یابی انتهای راهنما برو. |

**معیار پایان کار:** در یک اجرای کامل، ۹۰ جفت کانال و قرارداد روی ۲۰ کانال خوانده شوند. سپس، در آزمون Caliper، هر یک از ۸۹ هدف نوشتنی ۱۰ تراکنش موفق داشته باشد. خروجی مورد انتظار ۸۹۰ تراکنش ثبت‌شده و صفر ردشده است. ۸۶ نام قرارداد یکتا وجود دارد و بعضی نام‌ها در دو کانال مستقرند. `GetPolicy` در آزمون خواندن پوشش داده می‌شود.

## ۱. ساخت VM و تنظیم دسترسی

- در پنل سرویس‌دهنده، یک VM اختصاصی با Ubuntu Server 24.04 LTS، معماری AMD64 یا ARM64، آدرس عمومی و کلید SSH بساز. برای نصب تازه، میزبان Docker باید خالی از volumeهای قبلی باشد. روی سروری که پروژهٔ دیگری میزبانی می‌کند از مسیر نصب تازه استفاده نکن.
- سرور فعلی پروژه ۲ vCPU، حدود ۳٫۷ GiB RAM، چهار GiB swap و پارتیشن ۳۸ GiB دارد. روی همین دستگاه محدودیت حافظهٔ یک peer و کاهش فضای دیسک مشاهده شده است. **پیشنهاد برای VM جدید:** ۴ vCPU، هشت GiB RAM و دیسک قابل‌افزایش با ظرفیت اولیهٔ ۸۰ GiB. این یک انتخاب عملی برای حاشیهٔ منابع است؛ ظرفیت لازم برای بار آزمایشی تو با اندازه‌گیری مشخص می‌شود.
- در فایروال ابری، پورت SSH انتخاب‌شده را برای IP مدیریت و TCP/443 را برای کاربران داشبورد مجاز کن. TCP/80 برای هدایت HTTP به HTTPS اختیاری است. پورت ۳۰۰۰ و پورت‌های peer، orderer و CA برای دسترسی عمومی مورد نیاز نیستند. دسترسی خروجی سرور به مخازن Ubuntu، GitHub، رجیستری Docker، npm و وابستگی‌های Go باید برقرار باشد.
- در نصب پیش‌فرض، داشبورد گواهی HTTPS خودامضا و حساب ورود دارد. شبکهٔ آزمایش از تنظیمات هویتی نمونهٔ مخزن استفاده می‌کند. دسترسی مستقیم به سرویس‌های Fabric را در شبکهٔ مدیریت نگه دار.

از **کامپیوتر خودت** متصل شو؛ به‌جای `SERVER_IP` آدرس واقعی VM را وارد کن:

```bash
ssh ubuntu@SERVER_IP
```

اگر حساب اولیهٔ سرویس‌دهنده `root` است، از `root@SERVER_IP` استفاده کن. برای حساب `ubuntu`، پس از ورود `sudo -i` را اجرا کن. باقی دستورهای راهنما در SSH و با کاربر root اجرا می‌شوند.

## ۲. ثبت وضعیت اولیه و آماده‌سازی نشست

```bash
id -u
cat /etc/os-release
uname -m
nproc
free -h
swapon --show
df -hT /
lsblk -o NAME,SIZE,TYPE,FSTYPE,MOUNTPOINT
```

خروجی `id -u` باید صفر باشد. در خواندن `free -h` ستون `available` و میزان swap را ثبت کن. اگر VM کوچک و بدون swap است، پیش از استقرار کامل برای آن RAM یا swap فراهم کن. راه‌انداز swap نمی‌سازد.

```bash
apt-get update && apt-get install -y git tmux ca-certificates
tmux new-session -A -s fabric-install
```

برای ترک نشست بدون توقف نصب، `Ctrl+b` و سپس `d` بزن. بعد از اتصال مجدد با `tmux attach -t fabric-install` بازگرد. پس از راه‌اندازی وب، کارهای داشبورد در سمت سرور اجرا می‌شوند.

## ۳الف. دریافت پروژه روی سرور تازه

```bash
git clone --branch full-network-ui \
  https://github.com/mohammadlohrasbi/6g-network-raft.git \
  /root/6g-network-raft
cd /root/6g-network-raft
git branch --show-current
git rev-parse --short HEAD
ls -l install.sh scripts/install-web.sh public/network-ops.html
```

نام شاخه باید `full-network-ui` باشد. شناسهٔ نسخهٔ مبنای راهنما `45102a9` است. اگر شاخه بعداً به‌روز شد، برای تکرار دقیق آزمایش روی **کلون تازه** می‌توانی `git switch --detach 45102a9` را اجرا کنی. مسیر نصب را عیناً حفظ کن؛ اسکریپت وب `/root/6g-network-raft` را بررسی می‌کند. از اینجا به گام ۴ برو.

## ۳ب. ورود به شاخهٔ وب روی سرور دارای شبکه

قبل از تغییر نسخه، اجرای فعال benchmark یا استقرار را تمام کن. برای شبکه‌ای که دفترکل آن ارزش پژوهشی دارد، یک snapshot قابل بازیابی از دیسک و داده‌های متصل طبق روش سرویس‌دهنده داشته باش. فایل‌های CSV و لاگ‌های قبلی را نیز جداگانه نگه دار. خروجی `git diff` به‌تنهایی backup دفترکل نیست.

```bash
cd /root/6g-network-raft
git status --short --branch
docker ps -a --format 'table {{.Names}}\t{{.Status}}'
docker volume ls
docker inspect -f 'org8 memory={{.HostConfig.Memory}} swap={{.HostConfig.MemorySwap}}' peer0.org8.example.com
git fetch origin refs/heads/full-network-ui:refs/remotes/origin/full-network-ui
git switch full-network-ui
```

اگر Git به دلیل فایل‌های تغییرکرده از تعویض شاخه جلوگیری کرد، همان‌جا توقف کن. اسکریپت‌های TLS، مسیرها و Compose روی سرور تو ممکن است عمداً تغییر کرده باشند. با `git status --short` و `git diff --stat` فهرست تغییرها را ثبت کن و فایل‌های متعارض را جداگانه ادغام کن. `git reset --hard`، `git clean` و کلون روی مسیر موجود می‌توانند تنظیمات لازم را از بین ببرند.

روی سرور فعلی، نصب `LocationBasedStatus` پس از افزایش سقف حافظهٔ `org8` به ۵۱۲ MiB موفق شد. اگر این تنظیم فقط با `docker update` اعمال شده است، پیش از **بازسازی بعدی کانتینر** زیر سرویس `peer0.org8.example.com` در `config/docker-compose.yml` مقدار موجود `mem_limit` را به `512m` تغییر بده و `memswap_limit: 1g` را هم‌سطح آن بنویس. با `docker compose -f config/docker-compose.yml --profile raft config -q` صحت YAML را بسنج. برای اجرای نصب وب روی شبکهٔ موجود، راه‌انداز از `--no-recreate` استفاده می‌کند.

## ۴. اجرای نصب با یک فرمان

ابتدا پیش‌نمایش را ببین. این فرمان فقط ترتیب کلی مراحل را چاپ می‌کند:

```bash
cd /root/6g-network-raft
DRY_RUN=1 bash install.sh --web
```

اجرای واقعی را در همان نشست تعاملی انجام بده. لاگ نصب و نسخهٔ کد با دسترسی محدود ذخیره می‌شوند:

```bash
cd /root/6g-network-raft
umask 077
evidence="/root/fabric-evidence/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$evidence"
git rev-parse HEAD > "$evidence/revision.txt"
git status --short > "$evidence/worktree.txt"
set -o pipefail
bash install.sh --web 2>&1 | tee "$evidence/install.log"
install_rc=$?
printf 'Installer exit=%s\nEvidence=%s\n' "$install_rc" "$evidence"
```

| مرحله | رفتار مورد انتظار |
|---|---|
| VM تازه | ابزارهای میزبان و Compose آماده می‌شوند. در صورت نبودن `configtxgen`، نسخهٔ ۲٫۵٫۱۲ متناسب با معماری نصب می‌شود. Bootstrap برای ساخت شبکهٔ پایه، سه orderer و `datachannel` فراخوانی می‌شود. درخواست تعاملی `yes` را فقط روی همین VM تازه و اختصاصی تأیید کن. |
| شبکهٔ موجود | پیام `Reusing existing ledgers and runtime limits.` ظاهر می‌شود. راه‌انداز فایل پیدایش و پوشهٔ هویت‌ها را بررسی و کانتینرها را با پروفایل `raft` بالا می‌آورد. اگر داده یا هویت ناقص تشخیص داده شود، نصب متوقف می‌شود. |
| ابزارها | وابستگی‌های سرور، Tape، Caliper، نگاشت توابع و پروفایل‌های TLS آماده می‌شوند. نصب تازه به اینترنت و زمان کافی نیاز دارد. |
| ورود وب | در نصب اول، نام کاربری و رمز **داشبورد** را وارد می‌کنی. در مسیر ارتقا، تنظیمات کامل احراز هویت قبلی استفاده می‌شوند. سرویس `dashboard` زیر systemd فعال و Node روی loopback تنظیم می‌شود. |
| پایان نصب | `Installer exit=0` و پیام `Dashboard ready: https://…/network-ops.html` را می‌بینی. نصب موفق، نقطهٔ شروع استقرار باقی کانال‌ها از وب است. |

اگر نصب قطع شد، ابتدا `tail -n 80 "$evidence/install.log"` را بخوان. در صورت قطع نشست، مسیر آخرین لاگ را با `ls -td /root/fabric-evidence/* | head -1` پیدا کن. پیش از ارسال لاگ، اطلاعات ورود و مقادیر حساس را حذف کن.

## ۵. کنترل سلامت و ورود به وب‌سایت

```bash
systemctl is-active docker dashboard nginx
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
curl --noproxy '*' -fsS http://127.0.0.1:3000/api/bench/catalog >/dev/null && echo 'Catalog OK'
curl --noproxy '*' -ksS -o /dev/null -w 'HTTPS before login: %{http_code}\n' https://localhost/network-ops.html
cd /root/6g-network-raft
VERIFY_ONLY=1 bash scripts/seed-network.sh datachannel
```

انتظار: سه سرویس `active`، سه orderer، هشت peer، پاسخ `Catalog OK` و وضعیت HTTPS برابر `401` پیش از ورود. روی شبکهٔ پایهٔ موفق، چهار قرارداد `datachannel` هر کدام هشت آنتن برمی‌گردانند. `127.0.0.1:7051->…` انتشار محلی روی میزبان است؛ نگاشت `0.0.0.0:…->…` یا `[::]:…->…` انتشار روی همهٔ رابط‌ها را نشان می‌دهد. اگر چنین نگاشتی دیدی، دسترسی بیرونی آن را در فایروال ابری محدود و تنظیمات Compose را بررسی کن.

در مرورگر **کامپیوتر خودت**، `https://SERVER_IP/network-ops.html` را باز کن. اگر نصب‌کننده IP خصوصی را چاپ کرد، IP عمومی یا نام دامنهٔ متصل به سرور را جایگزین کن. برای گواهی خودامضا می‌توانی اثرانگشت را در SSH با دستور زیر بگیری و با گواهی نمایش‌داده‌شده در مرورگر مقایسه کنی:

```bash
openssl x509 -in /etc/nginx/ssl/dashboard.crt -noout -fingerprint -sha256
```

پس از ورود با حساب داشبورد، عنوان **«استقرار و آزمون شبکه»** را می‌بینی. برای عملیات مدیریتی از همین نشانی HTTPS استفاده کن؛ پورت محلی ۳۰۰۰ برای بررسی سرویس است.

## ۶. استقرار ۲۰ کانال و آزمون ۹۰ خواندن

۱. در صفحهٔ **Network tests** روی **«بررسی و ادامهٔ استقرار»** یک بار کلیک کن. هم‌زمان حلقهٔ دستی استقرار را در SSH اجرا نکن.

۲. ردیف‌های لاگ و شمارندهٔ پیشرفت را دنبال کن. راه‌انداز کانال‌های جدید را می‌سازد، عضویت هشت peer را بررسی می‌کند، بسته‌های جاافتاده را نصب می‌کند و تعریف‌های غایب را ثبت می‌کند. برای قراردادهای مکانی، چیدمان را می‌خواند؛ هنگام تشخیص نبود آنتن، همان قرارداد را با بذر ۴۲، هشت آنتن و شبکهٔ ۱۰٬۰۰۰ متری مقداردهی می‌کند.

۳. برای هر قرارداد، فراخوانی واقعی `QueryAllAssets` روی peer سازمان اول انجام می‌شود. پاسخ خالی برای قرارداد تازه می‌تواند معتبر باشد. هر ردیف `PASS` در CSV نشانهٔ اجرای موفق همان فراخوانی روی همان کانال است. کنترل عضویت و نصب روی هشت سازمان انجام می‌شود؛ این دور شامل ۹۰ خواندن جداگانه از تک‌تک هشت peer نیست.

۴. مرورگر را می‌توانی ببندی و دوباره باز کنی. برای توقف کنترل‌شده، دکمهٔ **«مکث پس از قرارداد جاری»** را بزن. پس از مکث، خطا یا restart سرویس، «بررسی و ادامهٔ استقرار» یک اجرای جدید با بررسی وضعیت واقعی شبکه آغاز می‌کند. نتایج هر اجرا جدا ذخیره می‌شوند.

۵. وقتی شمارنده به **۹۰ از ۹۰** رسید و در لاگ خط زیر ظاهر شد، **«CSV آزمون خواندن»** و **«دانلود لاگ»** را دریافت کن:

```text
PASS_FULL_READ channels=20 peers_per_channel=8 reads=90
```

## ۷. آزمون نوشتن، بنچمارک و شبیه‌سازی

| هدف | صفحه و تنظیم | نتیجه‌ای که بررسی می‌کنی |
|---|---|---|
| پوشش نوشتن کل شبکه | در همان صفحه، پس از قبولی خواندن، **«اجرای آزمون نوشتن»** را بزن. تنظیم پیش‌فرض Caliper یک worker، یک هدف هم‌زمان، ۱۰ تراکنش برای هر هدف، نرخ هدف ۵ TPS و یک تکرار است. | ۸۹ هدف، هر ردیف ۱۰ ثبت معتبر و صفر ردشده. هنگام اجرای job، CSV می‌تواند جزئی باشد؛ برای گزارش نهایی تا پایان صبر کن. |
| مقایسهٔ کارایی | از پیوند **«آزمون‌های Tape و Caliper»** وارد Benchmark شو. ابتدا یک قرارداد مشخص مثل `datachannel / LocationBasedSignalStrength`، یک سیاست ثابت و حداقل سه تکرار انتخاب کن. | نتیجهٔ هر تکرار، گذردهی، ردشدن‌ها و تأخیر در صورت گزارش ابزار. نرخ درخواستی و گذردهی را در دو ستون جدا ثبت کن. |
| سناریوی سلولی | از **«شبیه‌سازی سلولی»** سناریو را انتخاب کن. بذر، تعداد آنتن‌ها و ورودی‌های سناریو را با نتیجه نگه دار. | داده‌های کاربردی مدل رادیویی را جدا از سنجه‌های زمانی ثبت تراکنش گزارش کن. |

پس از تکمیل آزمون نوشتن، **«CSV آزمون نوشتن»** را دانلود کن. در **«نتایج اجراهای قبلی»** به فایل‌های اجراهای قبلی دسترسی داری. برای تحلیل پایان‌نامه، ابتدا پوشش عملکردی کامل را ثبت کن و سپس بار را پله‌ای تغییر بده. آزمون ده‌تراکنشی برای تشخیص اهداف قابل اجرا طراحی شده است.

## ۸. بررسی مستقل فایل‌های خروجی

دو CSV نهایی همان اجرا را در یک پوشه با نام‌های `reads.csv` و `writes.csv` قرار بده. دستور زیر را در همان پوشه اجرا کن. این بررسی ردیف تکراری، جفت کانال و قرارداد جاافتاده و آزمون نوشتن ناموفق را آشکار می‌کند.

```bash
python3 - <<'PY'
import csv
from collections import Counter

def load(name):
    with open(name, encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))

def key(row):
    return row['channel'], row['contract']

reads, writes = load('reads.csv'), load('writes.csv')
passed = {key(r) for r in reads if r['result'] == 'PASS'}
expected = passed - {('policychannel', 'GetPolicy')}
seen = Counter(key(r) for r in writes)
bad = [r for r in writes if r['ok'].lower() != 'true'
       or r['committed'] != '10' or r['rejected'] != '0']
for pair in sorted(expected - seen.keys()): print('MISSING', *pair)
for pair in sorted(seen.keys() - expected): print('UNEXPECTED', *pair)
for pair, n in seen.items():
    if n > 1: print('DUPLICATE', *pair, n)
for r in bad: print('FAILED', *key(r), r['committed'], r['rejected'], r.get('error',''))
ok = (len(reads) == len(passed) == 90 and len({ch for ch, _ in passed}) == 20
      and len(expected) == len(writes) == 89 and set(seen) == expected and not bad)
print('PASS: 20 channels, 90 reads, 89 write targets, 890 committed' if ok else 'INCOMPLETE')
raise SystemExit(0 if ok else 1)
PY
```

روی سرور، مسیر پیش‌فرض لاگ و CSV خواندن `test-tools/network-checks/<run-id>/` است. Caliper خروجی نهایی را در `test-tools/bench-runs/<job-id>/` می‌نویسد. همراه دو CSV، فایل‌های `run.log`، `run.json`، `job.json`، نسخهٔ Git، مشخصات میزبان و محدودیت حافظهٔ هر peer را نگه دار. پیش از هر اجرای مقایسه‌ای، همین مشخصات را دوباره ثبت کن.

## ۹. راه‌اندازی مجدد و عیب‌یابی

بعد از reboot، ابتدا `systemctl is-active docker nginx dashboard` و `docker ps` را بررسی کن. برای سه orderer و هشت peer موجود، اگر سرویسی از Compose بالا نیامده است:

```bash
cd /root/6g-network-raft
docker compose -f config/docker-compose.yml --profile raft up -d --no-recreate
systemctl start nginx dashboard
```

| نشانه | قدم بعدی |
|---|---|
| `Fresh bootstrap requires a dedicated Docker host` | میزبان volumeهای Docker دارد. برای نصب از صفر یک VM اختصاصی انتخاب کن. برای شبکهٔ قبلی، دیسک و پوشهٔ اصلی پروژه را بازیابی کن. |
| `Existing or partial Fabric deployment detected` | `config/channel-artifacts/genesis.block` و `config/crypto-config/peerOrganizations` را با backup همان شبکه بررسی کن. bootstrap مجدد می‌تواند دفترکل قبلی را پاک کند. |
| پورت ۴۴۳ در مرورگر باز نمی‌شود | ابتدا گام ۵ را روی خود میزبان اجرا کن. اگر localhost پاسخ ۴۰۱ می‌دهد، IP عمومی، قوانین ورودی سرویس‌دهنده و پورت ۴۴۳ را بررسی کن. برای ۵۰۲، وضعیت `dashboard` و لاگ nginx را ببین. |
| صفحه باز است ولی عملیات ۴۰۳ می‌دهد | از نشانی HTTPS پروژه با ورود nginx استفاده کن. در reverse proxy سفارشی، مبدأ صفحه و هدرهای Host و `X-Forwarded-Proto` باید با پیکربندی داشبورد سازگار باشند. |
| `EOF` هنگام نصب chaincode | نام سازمان در خط `INSTALL` را یادداشت کن. دستورهای تشخیص پایین را برای همان peer اجرا کن. کد `EOF` به‌تنهایی کمبود حافظه را اثبات نمی‌کند. |
| `OOMKilled=true` یا `CONSTRAINT_MEMCG` | سقف واقعی حافظهٔ همان کانتینر و حافظهٔ در دسترس میزبان را بررسی کن. در اجرای قبلی `org8`، افزایش از ۳۲۰ به ۵۱۲ MiB با سقف مجموع حافظه و swap یک GiB مشکل نصب را رفع کرد. بعد از رفع علت از دکمهٔ ادامه استفاده کن. |
| `chaincode registration failed` در خواندن | نام قرارداد و peer، لاگ همان بازه و شمارندهٔ restart را بررسی کن. اگر `NetworkStatus` در تلاش بعدی هشت آنتن برگرداند، از وب ادامه بده. بذرگذاری مجدد برای خطای راه‌اندازی فرایند ضرورت ندارد. |
| دیسک رو به پرشدن است | `df -h /`، `docker system df` و اندازهٔ کش Go را ببین. پاک‌سازی کش ساخت با `go clean -cache` باعث کامپایل مجدد می‌شود. volumeهای peer/orderer حاوی دفترکل‌اند. برای رشد پایدار، دیسک VM را افزایش بده. |
| job تمام شده ولی CSV ناقص یا ناموفق است | `job.json` و ردیف خراب را با نام کانال و قرارداد تطبیق بده. آزمون تک‌قراردادی را از Benchmark اجرا کن. نتیجهٔ اصلی و آزمون مجدد را جدا نگه دار. |

تشخیص نمونه برای org8؛ برای خطای سازمان دیگر مقدار `peer` را تغییر بده:

```bash
peer=peer0.org8.example.com
docker inspect -f 'status={{.State.Status}} restarts={{.RestartCount}} oom={{.State.OOMKilled}} memory={{.HostConfig.Memory}}' "$peer"
docker logs --since 10m --tail 100 "$peer" 2>&1
journalctl -k --since '10 minutes ago' --no-pager | grep -Ei 'oom|out of memory|killed process|I/O error|no space' || true
journalctl -u dashboard -n 60 --no-pager
docker stats --no-stream
free -h
df -h /
```

**حدود اعتبار این راهنما:** رفتار نصب‌کننده، دکمه‌ها و قالب خروجی با کد شاخهٔ منتشرشده تطبیق داده شده است. لاگ‌های سرور فعلی قبولی برخی کانال‌ها و تست‌های موردی را ثبت کرده‌اند. راه‌اندازی کامل از یک VM تازه و قبولی ۸۹۰ تراکنش روی سرور تو باید با خروجی گام ۸ تأیید شود.

**مرجع نسخه:** [کد پروژه در کامیت مبنا](https://github.com/mohammadlohrasbi/6g-network-raft/tree/45102a9420d83831ccfa449508ab8c56b8221266) · [نصب‌کنندهٔ وب](https://github.com/mohammadlohrasbi/6g-network-raft/blob/45102a9420d83831ccfa449508ab8c56b8221266/scripts/install-web.sh) · [بررسی کانال‌ها و قراردادها](https://github.com/mohammadlohrasbi/6g-network-raft/blob/45102a9420d83831ccfa449508ab8c56b8221266/scripts/web-network-check.sh).
