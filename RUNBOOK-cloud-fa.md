# راهنمای راه‌اندازی شبکهٔ 6G Fabric روی سرور ابری
از اتصال SSH تا اجرای آزمون همهٔ کانال‌ها و دریافت گزارش از وب

این راهنما برای شاخهٔ `full-network-ui` و نسخهٔ منتشرشدهٔ `886d451` نوشته شده است. معماری آزمایش شامل Hyperledger Fabric 2.5، سه orderer با Raft، هشت سازمان با یک peer برای هر سازمان و TLS است. یک بار نصب را در SSH انجام می‌دهی؛ ادامهٔ استقرار، مکث، تست و دانلود گزارش از داشبورد انجام می‌شود.

**برای سرور فعلی از بخش «ارتقای داشبورد فعال» شروع کن.** اگر نصب قبلی با `Installer exit=0` پایان یافته و API محلی پاسخ می‌دهد، ارتقای داشبورد کافی است. اگر نصب متوقف شده، ابتدا از بخش نصب و بررسی گام ۵ ادامه بده. پاک‌سازی گام صفر مخصوص تصمیم جداگانه برای حذف دفترکل است. نصب دوباره برای این به‌روزرسانی لازم نیست.

## ارتقای داشبورد فعال

در پایان آزمون یا استقرار جاری، بلوک زیر را در SSH اجرا کن. فرمان، نسخهٔ منتشرشده را دریافت و تغییرات فایل‌های وب و API را با نصب محلی تطبیق می‌دهد. اگر API هم نیازمند ارتقا باشد، سرویس داشبورد بازراه‌اندازی می‌شود. در صورت تضاد فایل‌های محلی، فهرست تغییرها را بررسی کن. اسکریپت ledger و volumeها را حذف نمی‌کند.

```bash
(
  set -euo pipefail
  cd /root/6g-network-raft
  git fetch origin full-network-ui
  release=886d451b8689d46259f3b238679c54e4a64c7680
  git show "$release:scripts/update-console.sh" | bash -s -- "$release"
)
```

پس از `PASS_CONSOLE_UI`، مرورگر را با `Ctrl+Shift+R` تازه کن. ناوبری افقی بالای صفحه است. با حساب داشبورد وارد [مرکز عملیات](https://91.107.179.178/network-ops.html) یا [آزمایشگاه پژوهش](https://91.107.179.178/research.html) شو. بررسی سلامت در گام ۵ و روش آزمون در گام‌های ۶ و ۷ آمده است. برای بازتولید نتیجه، این شناسهٔ انتشار را کنار شناسهٔ اجرا نگه دار؛ در ارتقای وصله‌ای، HEAD کلون ممکن است همچنان نسخهٔ پایه باشد.

مسیر اجرای کامل از یک شبکهٔ قدیمی: گام ۰ (حذف دفترکل) ← گام ۱ (بررسی volumeهای باقی‌مانده) ← گام‌های ۲ تا ۴ (نشست، نسخه و نصب) ← گام‌های ۵ تا ۸ (ورود، آزمون و خروجی). گام ۹ برای عیب‌یابی است.

**معیار پایان کار:** در یک اجرای کامل، ۹۰ جفت کانال و قرارداد روی ۲۰ کانال خوانده شوند. سپس، در آزمون Caliper، هر یک از ۸۹ هدف نوشتنی ۱۰ تراکنش موفق داشته باشد. خروجی مورد انتظار ۸۹۰ تراکنش ثبت‌شده و صفر ردشده است. ۸۶ نام قرارداد یکتا وجود دارد و بعضی نام‌ها در دو کانال مستقرند. `GetPolicy` در آزمون خواندن پوشش داده می‌شود.

### استفاده از اطلس

در «مرکز عملیات» روی سایت موردنظر بزن یا سازمان را از فهرست انتخاب کن. با تغییر کانال، جدول قراردادهای همان کانال به‌روز می‌شود. «خواندن رکوردها» پرس‌وجو را با سازمان انتخابی انجام می‌دهد. برای قراردادهای دارای تابع نوشتن، «آزمایش این قرارداد» فرم پژوهش را با کانال و قرارداد انتخاب‌شده باز می‌کند. تنظیمات اجرا را در همان فرم بررسی کن. دکمه‌های ادامهٔ استقرار و مکث کل شبکه را کنترل می‌کنند.

نقشه موقعیت نسبی آنتن‌ها را با مختصات آخرین سناریوی موجود نشان می‌دهد. در نبود مختصات، چیدمان شماتیک است. زمینهٔ خیابان‌ها تصویرسازی است. برای گزارش پایان‌نامه، مختصات سناریو و خروجی اندازه‌گیری همان اجرا را ثبت کن.

## ۰. حذف دفترکل بدون پشتیبان روی سرور قبلی

**فقط روی `ubuntu-wq7vg3` اجرا کن.** این انتخاب، داده‌های دفترکل ۸ peer و ۳ orderer و پوشهٔ پروژه را حذف می‌کند. فایل‌های CSV، لاگ‌ها و کلیدهایی که تنها نسخهٔ آن‌ها در این مسیرهاست نیز از دست می‌روند. پاک‌سازی با نام دقیق منابع و برچسب Compose انجام می‌شود. حذف سراسری Docker یا فرمت‌کردن دیسک بخشی از این فرایند نیست.

از لپ‌تاپ وارد سرور قبلی شو:

```bash
ssh root@91.107.179.178
```

در نشست SSH سرور قبلی، بلوک زیر را یک‌جا اجرا کن. ابتدا مالکیت منابع باقی‌مانده بررسی می‌شود. اگر در اجرای قبلی بخشی از منابع حذف شده باشد، بلوک از روی وضعیت واقعی ادامه می‌دهد.

```bash
(
  set -euo pipefail
  cd /root
  repo=/root/6g-network-raft
  [[ $(id -u) == 0 && $(hostname -s) == ubuntu-wq7vg3 ]] || {
    echo 'STOP: wrong host or user'; exit 1
  }
  ips=$(hostname -I)
  [[ " $ips " == *" 91.107.179.178 "* ]] || { echo 'STOP: old IP missing'; exit 1; }
  if [[ -L "$repo" ]] || mountpoint -q "$repo"; then
    echo 'STOP: unexpected checkout path'; exit 1
  fi

  names=(orderer.example.com orderer2.example.com orderer3.example.com)
  for org in {1..8}; do names+=("peer0.org${org}.example.com"); done
  container_list=$(docker ps -a --format '{{.Names}}')
  volume_list=$(docker volume ls --format '{{.Name}}')
  containers=()
  volumes=()
  for c in "${names[@]}"; do
    v="config_$c"
    if grep -Fxq "$c" <<< "$container_list"; then
      owner=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$c")
      dir=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project.working_dir"}}' "$c")
      mounts=$(docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name}}{{end}}{{end}}' "$c")
      [[ "$owner" == config && "$dir" == "$repo/config" ]] &&
        grep -Fxq "$v" <<< "$mounts" || { echo "STOP: unexpected owner or mount: $c"; exit 1; }
      containers+=("$c")
    fi
    if grep -Fxq "$v" <<< "$volume_list"; then
      owner=$(docker volume inspect -f '{{index .Labels "com.docker.compose.project"}}' "$v")
      [[ "$owner" == config ]] || { echo "STOP: volume owner mismatch: $v"; exit 1; }
      users=$(docker ps -a --filter "volume=$v" --format '{{.Names}}')
      [[ -z "$users" || "$users" == "$c" ]] || { echo "STOP: shared volume: $v"; exit 1; }
      volumes+=("$v")
    fi
  done

  printf 'Containers: %s\n' "${containers[*]}"
  printf 'Ledger volumes: %s\n' "${volumes[*]}"
  printf 'Checkout: %s\n' "$repo"
  if systemctl cat dashboard.service 2>/dev/null | grep -F "$repo/" >/dev/null; then
    systemctl disable --now dashboard.service
  fi
  if (( ${#containers[@]} )); then docker rm -f -v "${containers[@]}"; fi
  if (( ${#volumes[@]} )); then docker volume rm "${volumes[@]}"; fi
  rm -rf --one-file-system -- "$repo"

  container_list=$(docker ps -a --format '{{.Names}}')
  volume_list=$(docker volume ls --format '{{.Name}}')
  for c in "${names[@]}"; do
    if grep -Fxq "$c" <<< "$container_list" || grep -Fxq "config_$c" <<< "$volume_list"; then
      echo "STOP: resource remains: $c"; exit 1
    fi
  done
  [[ ! -e "$repo" ]]
  echo 'PASS_CLEANUP: old peer and orderer containers, ledger volumes and checkout absent'
  df -h /
)
```

**اگر `STOP` یا خطای Docker دیدی،** آخرین خط خطا و نام منبع را ثبت کن. برای خطای مالکیت یا volume مشترک، برچسب‌ها و کانتینر استفاده‌کننده را بررسی کن. اگر فقط اتصال SSH قطع شد، دوباره به همین سرور وصل شو و همان بلوک را اجرا کن. پس از `PASS_CLEANUP` در همان SSH به گام ۱ برو.

## ۱. پاک‌سازی volumeهای باقی‌مانده روی همین میزبان

این مرحله فقط پیش از ساخت شبکهٔ تازه انجام می‌شود. اگر بعد از نصب برای ادامهٔ تست به راهنما برگشتی، از گام ۵ شروع کن. در نشست root روی `ubuntu-wq7vg3` اجرا کن:

```bash
hostname
hostname -I
docker ps -a --format 'table {{.Names}}	{{.Status}}'
docker system df -v | sed -n '/Local Volumes space usage:/,/Build cache usage:/p'
```

در آخرین خروجی، همهٔ volumeها `LINKS=0` داشتند و بعضی چند کیلوبایت داده داشتند. این عدد فقط می‌گوید هیچ کانتینری به آن‌ها متصل نیست. **اگر داده‌های بلااستفادهٔ این میزبان اختصاصی قابل حذف‌اند**، بلوک زیر را اجرا کن و اعلان Docker را بخوان. پاسخ `y` حذف را تأیید می‌کند. اگر دربارهٔ دادهٔ پروژهٔ دیگری تردید داری، در همین مرحله توقف کن.

```bash
(
  set -euo pipefail
  [[ $(hostname -s) == ubuntu-wq7vg3 && $(id -u) == 0 ]] || exit 1
  cs=$(docker ps -aq)
  [[ -z "$cs" ]] || { echo 'STOP: containers present'; exit 1; }
  vs=$(docker volume ls -q)
  if [[ -n "$vs" ]]; then docker volume prune; fi
  vs=$(docker volume ls -q)
  if [[ -n "$vs" ]]; then
    docker volume ls
    echo 'STOP: inspect remaining volumes before installation'
    exit 1
  fi
  echo 'PASS_EMPTY_DOCKER'
)
```

اگر volume باقی ماند، با `docker volume inspect VOLUME_NAME` درایور و برچسب‌های همان مورد را بررسی کن. در صورت اطمینان از قابل حذف بودن داده، فقط همان نام کامل را به `docker volume rm VOLUME_NAME` بده و کنترل گام ۱ را تکرار کن. برای نصب تازه باید `PASS_EMPTY_DOCKER` چاپ شود. لاگ تلاش قبلی در `/root/fabric-evidence/install-n6DF93JA/install.log` باقی می‌ماند.

## ۲. مشخصات سرور و نشست نصب

اگر اتصال قطع شده، از لپ‌تاپ با `ssh root@91.107.179.178` وارد شو. مشخصات ثبت‌شدهٔ میزبان عبارت‌اند از Ubuntu 24.04 روی ARM64، دو vCPU، حدود ۳٫۷ GiB حافظه و ۴ GiB swap. پس از پاک‌سازی حدود ۲۳ GiB دیسک آزاد گزارش شد. برای مقایسهٔ اجراهای پایان‌نامه مقادیر فعلی را ثبت کن. در فایروال ابری SSH و HTTPS را برای IP مدیریت مجاز کن؛ API روی پورت ۳۰۰۰ و پورت‌های Fabric به دسترسی عمومی نیاز ندارند.

```bash
hostname
hostname -I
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

## ۳. دریافت نسخهٔ مشخص پروژه

داخل tmux اجرا کن. اگر پوشه وجود ندارد، پروژه دریافت می‌شود. برای کلون فعلی، بلوک فقط مسیر مخزن و شناسهٔ نسخه را بررسی می‌کند.

```bash
(
  set -euo pipefail
  repo=/root/6g-network-raft
  url=https://github.com/mohammadlohrasbi/6g-network-raft.git
  rev=886d451b8689d46259f3b238679c54e4a64c7680
  if [[ ! -e "$repo" ]]; then
    git clone --branch full-network-ui "$url" "$repo"
    git -C "$repo" switch --detach "$rev"
  fi
  cd "$repo"
  [[ $(git remote get-url origin) == "$url" && $(git rev-parse HEAD) == "$rev" ]] ||
    { echo 'STOP: unexpected origin or revision'; exit 1; }
  git status --short --branch
  echo 'PASS_REVISION'
)
```

## ۴. اجرای نصب با یک فرمان

ابتدا پیش‌نمایش را ببین. این فرمان فقط ترتیب کلی مراحل را چاپ می‌کند:

```bash
cd /root/6g-network-raft
DRY_RUN=1 bash install.sh --web
```

فقط پس از `PASS_EMPTY_DOCKER` و `PASS_REVISION`، اجرای واقعی را در همان نشست تعاملی انجام بده. لاگ نصب و نسخهٔ کد با دسترسی محدود ذخیره می‌شوند:

```bash
cd /root/6g-network-raft
install -d -m 700 /root/fabric-evidence
evidence=$(mktemp -d /root/fabric-evidence/install-XXXXXXXX)
touch "$evidence/install.log"
chmod 600 "$evidence/install.log"
git rev-parse HEAD > "$evidence/revision.txt"
git status --short > "$evidence/worktree.txt"
set -o pipefail
bash install.sh --web 2>&1 | tee "$evidence/install.log"
install_rc=$?
printf 'Installer exit=%s\nEvidence=%s\n' "$install_rc" "$evidence"
```

| مرحله | رفتار مورد انتظار |
|---|---|
| نصب پایه روی همین سرور | ابزارهای میزبان و Compose آماده می‌شوند. در صورت نبودن `configtxgen`، نسخهٔ ۲٫۵٫۱۲ متناسب با معماری نصب می‌شود. Bootstrap برای ساخت شبکهٔ پایه، سه orderer و `datachannel` فراخوانی می‌شود. درخواست تعاملی `yes` را فقط روی همین میزبان پاک‌سازی‌شده تأیید کن. |
| ابزارها | وابستگی‌های سرور، Tape، Caliper، نگاشت توابع و پروفایل‌های TLS آماده می‌شوند. نصب تازه به اینترنت و زمان کافی نیاز دارد. |
| ورود وب | در نصب اول، نام کاربری و رمز **داشبورد** را وارد می‌کنی. در مسیر ارتقا، تنظیمات کامل احراز هویت قبلی استفاده می‌شوند. سرویس `dashboard` زیر systemd فعال و Node روی loopback تنظیم می‌شود. |
| پایان نصب | `Installer exit=0` و پیام `Dashboard ready: https://…/network-ops.html` را می‌بینی. نصب موفق، نقطهٔ شروع استقرار باقی کانال‌ها از وب است. |

اگر `Installer exit` غیرصفر بود، پیش از تست وب یا seed علت توقف را رفع کن. اگر نصب قطع شد، ابتدا `tail -n 30 "$evidence/install.log"` را بخوان. در صورت قطع نشست، مسیر آخرین لاگ را با `ls -td /root/fabric-evidence/* | head -1` پیدا کن. پیش از ارسال لاگ، اطلاعات ورود و مقادیر حساس را حذف کن.

## ۵. کنترل سلامت و ورود به وب‌سایت

```bash
systemctl is-active docker dashboard nginx
docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
curl --noproxy '*' -fsS http://127.0.0.1:3000/api/bench/catalog >/dev/null && echo 'Catalog OK'
curl --noproxy '*' -ksS -o /dev/null -w 'HTTPS before login: %{http_code}\n' https://localhost/network-ops.html
cd /root/6g-network-raft
VERIFY_ONLY=1 bash scripts/seed-network.sh datachannel
```

پاسخ ۴۰۱ محلی فقط نشان می‌دهد nginx ورود می‌خواهد. برای آماده بودن داشبورد، پاسخ API و وضعیت خود سرویس را هم بررسی کن. انتظار: سه سرویس `active`، سه orderer، هشت peer، پاسخ `Catalog OK` و وضعیت HTTPS برابر `401` پیش از ورود. روی شبکهٔ پایهٔ موفق، چهار قرارداد `datachannel` هر کدام هشت آنتن برمی‌گردانند. `127.0.0.1:7051->…` انتشار محلی روی میزبان است؛ نگاشت `0.0.0.0:…->…` یا `[::]:…->…` انتشار روی همهٔ رابط‌ها را نشان می‌دهد. اگر چنین نگاشتی دیدی، دسترسی بیرونی آن را در فایروال ابری محدود و تنظیمات Compose را بررسی کن.

در مرورگر **کامپیوتر خودت**، `https://91.107.179.178/network-ops.html` را باز کن. اگر نصب‌کننده IP خصوصی را چاپ کرد، IP عمومی یا نام دامنهٔ متصل به سرور را جایگزین کن. برای گواهی خودامضا می‌توانی اثرانگشت را در SSH با دستور زیر بگیری و با گواهی نمایش‌داده‌شده در مرورگر مقایسه کنی:

```bash
openssl x509 -in /etc/nginx/ssl/dashboard.crt -noout -fingerprint -sha256
```

پس از ورود با حساب داشبورد، عنوان **«استقرار و آزمون شبکه»** را می‌بینی. برای عملیات مدیریتی از همین نشانی HTTPS استفاده کن؛ پورت محلی ۳۰۰۰ برای بررسی سرویس است.

## ۶. استقرار ۲۰ کانال و آزمون ۹۰ خواندن

۱. در صفحهٔ **استقرار و آزمون شبکه** روی **«بررسی و ادامهٔ استقرار»** یک بار کلیک کن. هم‌زمان حلقهٔ دستی استقرار را در SSH اجرا نکن.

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
| مقایسهٔ کارایی | از منوی **«بنچمارک»** وارد صفحهٔ مقایسهٔ Tape و Caliper شو. ابتدا یک قرارداد مشخص مثل `datachannel / LocationBasedSignalStrength`، یک سیاست ثابت و حداقل سه تکرار انتخاب کن. | نتیجهٔ هر تکرار، گذردهی، ردشدن‌ها و تأخیر در صورت گزارش ابزار. نرخ درخواستی و گذردهی را در دو ستون جدا ثبت کن. |
| سناریوی سلولی | از **«شبیه‌سازی سلولی»** سناریو را انتخاب کن. بذر، تعداد آنتن‌ها و ورودی‌های سناریو را با نتیجه نگه دار. | داده‌های کاربردی مدل رادیویی را جدا از سنجه‌های زمانی ثبت تراکنش گزارش کن. |

پس از تکمیل آزمون نوشتن، **«CSV آزمون نوشتن»** را دانلود کن. در **«نتایج اجراهای قبلی»** به فایل‌های اجراهای قبلی دسترسی داری. برای تحلیل پایان‌نامه، ابتدا پوشش عملکردی کامل را ثبت کن و سپس بار را پله‌ای تغییر بده. آزمون ده‌تراکنشی برای تشخیص اهداف قابل اجرا طراحی شده است.

### ۷الف. آزمایش کل شبکه برای مقاله

۱. بعد از `PASS_FULL_READ` در مرکز عملیات، در **آزمایشگاه پژوهش ← طراحی آزمایش** دامنهٔ «کل شبکه» را انتخاب کن. برای اولین اجرای بررسی، «منحنی بار و تأخیر»، نرخ `5` با واحد TPS، یک تکرار و ۱۰ تراکنش برای هر هدف را وارد کن. خلاصهٔ فرم باید ۸۹ اجرا و ۸۹۰ تراکنش درخواست‌شده نشان بدهد. اگر پیام تکمیل خواندن را گرفتی، گام ۶ را تا پایان اجرا کن.

۲. روی **شروع آزمایش** بزن. صفحه را می‌توانی ببندی و بعداً از فهرست «انتخاب اجرا» نتیجه را برگردانی. «توقف پس از نمونهٔ جاری» اجرای بعدی را متوقف می‌کند. نتایج ناتمام را در مقاله با نتایج کامل متمایز کن.

۳. برای بررسی اشباع، بار را با مقادیر جداشده با کاما افزایش بده. برای آزمایش برحسب `kbit/s` اندازهٔ اسمی رکورد را هم تعیین کن. برای مثال، در اندازهٔ اسمی ۱۲۵ بایت، بار ۲۰ kbit/s معادل ۲۰ TPS است. نرخ دادهٔ مشاهده‌شده از اندازهٔ واقعی آرگومان‌ها محاسبه می‌شود. برای مقایسهٔ اثر worker، رقابت دو هدف هم‌زمان، اندازهٔ بلوک یا تفاوت Caliper و Tape، پروفایل متناظر را انتخاب کن.

۴. در **مقایسهٔ شرایط آزمایش** یک کانال‌ـ‌قرارداد و یک سنجه انتخاب کن. نمودار، میانگین تکرارهای کامل و تعداد نمونه‌های دارای مقدار را نمایش می‌دهد. برای صدک ۹۵، مقدار هر نوار میانگین صدک‌های همان دورهاست. برای صدک تجمیعی در چند دور، از سطرهای معتبر CSV هر درخواست محاسبه کن.

| خروجی | کاربرد در تحلیل |
|---|---|
| CSV پوشش خواندن | پوشش ۹۰ جفت کانال و قرارداد، شامل `GetPolicy` |
| CSV نمونه‌ها و خلاصهٔ آماری | تنظیمات هر شرط، تلاش‌های کامل و ناقص، مقایسهٔ گذردهی بین تکرارها |
| CSV نرخ و ظرفیت کل دامنه | تجمیع پنجره‌های اجرا، TPS و بیت‌برثانیه، هزینهٔ CPU به‌ازای ثبت و تخمین ظرفیت تحت مهلت انتخابی |
| CSV زمان و بایت هر درخواست | در اجراهای دارای ردگیری Caliper، زمان ارسال و پاسخ و اندازهٔ آرگومان‌ها. برای تحلیل ثبت‌های معتبر ستون `round_all_valid` را کنترل کن. |
| CSV وقفهٔ پاسخ و JSON | علامت‌های دستی قطع و بازگشت و شرایط اجرا. ثبت زمان مشاهده در وب، به‌تنهایی خرابی orderer را اثبات نمی‌کند. |

برای بازبینی، CSVهای خام همان اجرا و JSON تنظیمات را کنار نمودار نگه دار. مقادیر فاقد سنجش را خالی نگه دار. در گزارش مقاله، واحد، نرخ درخواستی و نرخ مشاهده‌شده، تعداد تکرارها و مرز سنجش را ثبت کن: تأخیر از ارسال کلاینت تا پاسخ آداپتور است و نرخ داده حجم آرگومان‌های کاربردی را اندازه می‌گیرد.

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
| `Fresh bootstrap requires a dedicated Docker host` | میزبان volumeهای Docker دارد. به گام ۱ برگرد و فهرست volumeها را بررسی کن. |
| `Existing or partial Fabric deployment detected` | لاگ آخرین نصب و مسیرهای config/channel-artifacts و config/crypto-config را بررسی کن؛ ممکن است نصب قبلی نیمه‌تمام باشد. پیش از تشخیص علت، bootstrap یا پاک‌سازی را تکرار نکن. |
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

**حدود اعتبار این راهنما:** رفتار نصب‌کننده، دکمه‌ها و قالب خروجی با کد شاخهٔ منتشرشده تطبیق داده شده است. لاگ‌های سرور فعلی قبولی برخی کانال‌ها و تست‌های موردی را ثبت کرده‌اند. راه‌اندازی کامل روی میزبان پاک‌سازی‌شده و قبولی ۸۹۰ تراکنش روی سرور تو باید با خروجی گام ۸ تأیید شود.

**مرجع نسخه:** [کد پروژه در کامیت مبنا](https://github.com/mohammadlohrasbi/6g-network-raft/tree/886d451b8689d46259f3b238679c54e4a64c7680) · [نصب‌کنندهٔ وب](https://github.com/mohammadlohrasbi/6g-network-raft/blob/886d451b8689d46259f3b238679c54e4a64c7680/scripts/install-web.sh) · [بررسی کانال‌ها و قراردادها](https://github.com/mohammadlohrasbi/6g-network-raft/blob/886d451b8689d46259f3b238679c54e4a64c7680/scripts/web-network-check.sh).



### آزمایش ظرفیت و اندازهٔ داده در وب

در آزمایشگاه پژوهش، دامنهٔ «یک قرارداد»، کانال datachannel و قرارداد LocationBasedSignalStrength را انتخاب کن. برای منحنی بار، نرخ‌های ۵، ۱۰ و ۲۰ TPS را با ارقام انگلیسی، اندازهٔ ثابت ۲۵۶ بایت و سه تکرار وارد کن. برای آزمون اندازه، TPS را روی ۱۰ ثابت نگه دار و اندازه‌های ۱۲۸، ۲۵۶ و ۵۱۲ بایت را مقایسه کن. همان دو پروفایل در دامنهٔ کل شبکه روی قراردادهای نوشتنی اجرا می‌شوند. پروفایل پرس‌وجو تمام اهداف خواندنی از جمله GetPolicy را از طریق QueryAllAssets می‌سنجد. مدت پاسخ به تعداد رکوردهای دفترکل نیز وابسته است.

اندازه، مجموع بایت UTF-8 آرگومان‌هاست. ابزار برای رسیدن به اندازهٔ دقیق، شناسهٔ متغیر یا فیلد متنی را طولانی می‌کند. این انتخاب می‌تواند اندازهٔ کلید دفترکل را هم تغییر دهد. CSV هر درخواست زمان ارسال و پاسخ کلاینت را برحسب میلی‌ثانیه دارد. در هر دور با N درخواست، نرخ ارسال از ۱۰۰۰ × (N−۱) تقسیم بر فاصلهٔ آخرین و اولین ارسال به دست می‌آید. نرخ ثبت معتبر در پنجرهٔ اولین ارسال تا آخرین پاسخ و نرخ دادهٔ کاربردی از بایت آرگومان درخواست‌های معتبر به دست می‌آید. برای kB/s ده‌دهی، نرخ bit/s را بر ۸۰۰۰ تقسیم کن. ستون خالی نشان‌دهندهٔ سنجهٔ ناموجود است. زمان ثبت مستقل هر peer و ترافیک رادیویی از این داده‌ها استخراج نمی‌شود.

از تاریخچه یک اجرا و سپس اجرای مبنا را انتخاب کن. CSV اختلاف‌ها ردیف‌های متناظر را با کانال، قرارداد، نوع عملیات، ابزار، نرخ، worker، اندازه، هم‌زمانی و تکرار تطبیق می‌دهد. سیاست، تعداد درخواست و نسخهٔ کد را بررسی کن. RAM مصرفی در این گزارش کل حافظه منهای حافظهٔ آزاد است و cache را در بر می‌گیرد. Swap بیشترین مقدار مصرف میزبان در نمونه‌های همان دور است. برای نمودارهای مقاله، داده‌های قدیمی فاقد ردگیری را خالی نگه دار. اطلس تاریخچهٔ ۱۰۰ مشاهدهٔ اخیر انتخاب را می‌خواند و تا هشت اجرای هم‌شرط اخیر را نشان می‌دهد.
