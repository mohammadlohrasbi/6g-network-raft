# دستورالعمل اجرا — صفر تا صد

## راه‌اندازی داشبورد و کنترل شبکه از وب

روی Ubuntu داخل مسیر `/root/6g-network-raft` با کاربر root اجرا کنید:

```bash
cd /root/6g-network-raft
bash install.sh --web
```

روی سرور تازه، نصب‌کننده شبکهٔ پایهٔ سه‌نودی Raft و TLS و کانال `datachannel` را می‌سازد و اطلاعات ورود HTTPS را می‌پرسد. روی سرور دارای شبکه، دفترکل‌ها و محدودیت‌های حافظهٔ کانتینرهای موجود را حفظ می‌کند. نصب را زمانی اجرا کنید که استقرار یا بنچمارک دیگری فعال نباشد. سرویس `dashboard` با systemd در بوت‌های بعدی اجرا می‌شود. قواعد فایروال قبلی در مسیر نصب وب حفظ می‌شوند؛ دسترسی TCP/443 به سرور باید فراهم باشد.

بعد از پیام Dashboard ready، با حساب داشبورد وارد `https://IP-سرور/network-ops.html` شوید. «بررسی و ادامهٔ استقرار» عضویت ۸ peer و بسته‌های نصب‌شده را بررسی می‌کند و نتیجهٔ خواندن ۹۰ هدف را نشان می‌دهد. پس از تکمیل خواندن، آزمون نوشتن ۸۹ هدف را از همان صفحه شروع کنید. لاگ و CSV در صفحه قابل دانلودند. صفحات Benchmark و Simulation نیز از همین صفحه در دسترس‌اند.


شبکهٔ هایپرلجر فابریک برای شبکهٔ سلولی 6G: هشت سازمان در نقش آنتن ماکروسل،
بیست کانال، هشتاد و شش قرارداد Go با مدل رادیویی واقعی، بازار منابع،
داشبورد وب، و بنچمارک با Tape و Caliper.

---

## پیش از شروع: کدام مسیر

| وضعیت شما | بروید به |
|---|---|
| از صفر می‌سازید، TLS و Raft می‌خواهید | [مسیر A](#مسیر-a--نصب-کامل-از-صفر) |
| شبکه بالاست، فقط فایل‌ها را به‌روز می‌کنید | [مسیر B](#مسیر-b--بهروزرسانی-شبکه-موجود) |
| شبکه بالاست و می‌خواهید TLS یا Raft اضافه کنید | [مسیر C](#مسیر-c--افزودن-tls-یا-raft) |

هر سه به [فاز تست](#فاز-تست) می‌رسند.

---

## پیش‌نیازها

سرور لینوکس، دست‌کم چهار گیگابایت رم به‌علاوهٔ swap، و چهل گیگابایت دیسک.

```bash
apt-get update && apt-get install -y \
    docker.io docker-compose-v2 golang nodejs npm git jq apache2-utils openssl

git clone https://github.com/mohammadlohrasbi/6g-network-raft.git /root/6g-network-raft
```

### معماری پردازنده

روی x86_64 و arm64 (aarch64) هر دو کار می‌کند، ولی باینری‌های فابریک روی
میزبان باید هم‌معماری سرور باشند. این را پیش از شروع بررسی کنید:

```bash
uname -m
configtxgen --version | grep OS/Arch
go env GOARCH
```

هر سه باید یکی باشند. اگر `configtxgen` با «exec format error» می‌افتد،
باینری‌های معماری دیگری نصب شده‌اند و باید نسخهٔ درست فابریک ۲.۵ را
بگذارید. تصویرهای داکر و کامپایل چین‌کد خودشان معماری را تشخیص می‌دهند.

### مسیر نصب

همهٔ اسکریپت‌ها `/root/6g-network-raft` را پیش‌فرض می‌گیرند. اگر جای دیگری
کار می‌کنید، با متغیر محیطی بازنویسی کنید:

```bash
ROOT_DIR=/root/6g-network ./bootstrap-secure.sh
```

**اگر شبکه‌ای از قبل در مسیر دیگری دارید**، مخزن را کپی کنید نه فقط بستهٔ
تحویلی — بستهٔ من فایل‌های پایه مثل `deploy-staged.sh` را ندارد:

```bash
cp -r /root/6g-network /root/6g-network-raft
rm -rf /root/6g-network-raft/test-tools/bench-runs
cd /path/to/6g-network-complete && ./install.sh /root/6g-network-raft
```

⚠ **دو شبکه هم‌زمان بالا نمی‌آیند** — پورت‌ها و نام کانتینرها یکی است.
پیش از راه‌اندازی این یکی، دیگری را پایین بیاورید:

```bash
cd /root/6g-network/config && docker compose down
```

برای برگشتن به شبکهٔ قبلی، عکسش را انجام دهید. دفتر و داده‌های هر کدام در
پوشهٔ خودش دست‌نخورده می‌ماند.

**همیشه `docker compose` بدون خط تیره.** نسخهٔ v1 با داکر جدید در بازسازی
کانتینر باگ `KeyError: ContainerConfig` می‌دهد.

### حافظه

| حالت | کانتینر | حافظه |
|---|---|---|
| solo | ۱۱ | حدود ۱.۵ گیگابایت |
| Raft سه نودی | ۱۳ | حدود ۱.۸ گیگابایت |
| Raft پنج نودی | ۱۵ | حدود ۲.۲ گیگابایت |

روی سرور ۳.۷ گیگابایتی **سه نود انتخاب درست است**. پنج نود جا می‌شود ولی
هنگام استقرار که dev-container بالا می‌آید تنگ می‌شود.

---

## استقرار فایل‌های تحویلی

### اگر مخزن اختصاصی دارید

اگر `6g-network-raft` مخزن جداگانه‌ای است که همه‌چیز در آن هست:

```bash
git clone https://github.com/mohammadlohrasbi/6g-network-raft.git /root/6g-network-raft
cd /root/6g-network-raft
chmod +x scripts/*.sh server/*.sh
```

`chmod` لازم است — گیت بیت اجرا را در برخی تنظیمات نگه نمی‌دارد.

**نکته:** `config/.env` معمولاً در `.gitignore` است و با کلون نمی‌آید.
`set-tls.sh` اگر نبود خودش می‌سازد، پس مشکلی پیش نمی‌آید — ولی اگر
مقادیر خاصی در آن دارید، جداگانه کپی کنید.

### اگر از بستهٔ تحویلی استفاده می‌کنید

بستهٔ تحویلی **مخزن کامل نیست** — فایل‌های پایه مثل `deploy-staged.sh`،
`deploy_functions.sh` و `docker-compose-root-ca.yml` در آن نیستند. اگر
پوشهٔ مقصد خالی است، اول مخزن را بگذارید:

```bash
git clone https://github.com/mohammadlohrasbi/6g-network-raft.git /root/6g-network-raft
```

یا اگر شبکه‌ای در مسیر دیگری دارید و می‌خواهید نسخهٔ تازه‌ای بسازید:

```bash
cp -r /root/6g-network /root/6g-network-raft
rm -rf /root/6g-network-raft/test-tools/bench-runs
```

سپس بسته:

```bash
cd /path/to/6g-network-complete
DRY_RUN=1 ./install.sh /root/6g-network-raft   # اول نقشه
./install.sh /root/6g-network-raft             # اجرای واقعی
```

**`DRY_RUN` چیزی کپی نمی‌کند.** اگر فقط آن را زدید و مستقیم سراغ گام بعد
رفتید، هیچ فایلی نرسیده و همه‌چیز با نسخهٔ قدیمی اجرا می‌شود.

تأیید — این سه باید جواب بدهند:

```bash
ls /root/6g-network-raft/scripts/set-tls.sh
ls /root/6g-network-raft/scripts/setup-raft.sh
grep -c "_issue_tls" /root/6g-network-raft/scripts/network.sh    # > 0
```

و بیت اجرا:

```bash
chmod +x /root/6g-network-raft/scripts/*.sh /root/6g-network-raft/server/*.sh
```

`config/.env` لازم نیست از قبل باشد — `set-tls.sh` اگر نبود می‌سازدش.

نصب‌کننده فقط کپی می‌کند و از هر فایل جایگزین‌شده پشتیبان می‌گیرد. هیچ
قراردادی تولید نمی‌کند و هیچ‌چیز مستقر نمی‌کند.

---

## مسیر A — نصب کامل از صفر

### گزینهٔ خودکار

```bash
cd /root/6g-network-raft/scripts
DRY_RUN=1 ./bootstrap-secure.sh
NODES=3 CHANNELS="datachannel" ./bootstrap-secure.sh
```

کل زنجیره را با ترتیب درست اجرا می‌کند و پیش از پاک کردن شبکهٔ فعلی تأیید
تعاملی می‌خواهد.

هشت گام دارد و هر کدام را با عنوان اعلام می‌کند:

```
━━━ ۰/۷  هم‌راستاسازی مسیرها ━━━
━━━ ۱/۷  مواد رمزنگاری و شبکه پایه ━━━
━━━ ۲/۷  پیکربندی Raft ━━━
━━━ ۳/۷  گواهی‌های TLS ━━━
━━━ ۴/۷  تولید قراردادها ━━━
━━━ ۵/۷  بلوک پیدایش ━━━
━━━ ۶/۷  راه‌اندازی کانتینرها ━━━
━━━ ۷/۷  استقرار کانال‌ها ━━━
```

#### ⚠ اگر جایی متوقف شد

**اسکریپت‌های قبلی را دستی تکرار نکنید.** `bootstrap` با اولین خطا
متوقف می‌شود، و اجرای دوبارهٔ `network.sh` سه دقیقه وقت می‌گیرد،
همه‌چیز را پاک می‌کند، و اگر علت جای دیگری باشد مشکل را حل نمی‌کند.

به‌جای آن، پیام خطای همان گام را بخوانید. هر گام دقیقاً می‌گوید چه چیزی
کم است.

پس از رفع مشکل، `bootstrap` را از ابتدا بزنید. گام یک دوباره اجرا
می‌شود ولی این طبیعی است — `network.sh` هر بار از صفر می‌سازد.

اگر ترجیح می‌دهید هر گام را ببینید، ادامه را دنبال کنید.

### A0 — هم‌راستاسازی مسیرها

چند اسکریپت مخزن مسیر پروژه را **ثابت** در خود دارند:

```bash
source /root/6g-network-raft/scripts/channel_contract_map.sh
```

اگر پروژه جای دیگری باشد، این خط به فایلی اشاره می‌کند که وجود ندارد. و
اگر نسخهٔ قدیمی هنوز در مسیر اصلی باشد، فایل **پیدا می‌شود** و اسکریپت با
پیکربندی اشتباه ادامه می‌دهد — که بدتر است.

```bash
cd /root/6g-network-raft/scripts
DRY_RUN=1 ./fix-paths.sh      # اول ببینید کدام فایل‌ها
./fix-paths.sh
```

مسیر را از محل خودش مشتق می‌کند، پس نیازی به آرگومان نیست. اجرای مجدد
بی‌ضرر است و از هر فایل تغییریافته پشتیبان می‌گیرد.

`bootstrap-secure.sh` این را خودکار به‌عنوان گام صفر انجام می‌دهد.

### A1 — مواد رمزنگاری و شبکهٔ پایه

**پیش از این گام، CA باید بالا باشد:**

```bash
cd /root/6g-network-raft/config
docker compose -f docker-compose-root-ca.yml up -d
sleep 10
docker ps --format '{{.Names}}' | grep -E "rca-main|root-ca"
```

**هر دو باید دیده شوند.** اگر `rca-main` نبود، `network.sh` گواهی نودها را
خودامضا می‌سازد — که برای Raft کشنده است: نودها با TLS pinning یکدیگر را
می‌شناسند و ریشه‌های جدا همدیگر را تأیید نمی‌کنند.

`bootstrap-secure.sh` این را خودکار انجام می‌دهد.

```bash
cd /root/6g-network-raft/scripts
NETWORK_TLS=true ORDERER_NODES=3 ./network.sh
```

- `NETWORK_TLS=true` — گواهی TLS برای هر هشت peer و هر orderer، و
  `tlscacerts` در MSP همهٔ سازمان‌ها
- `ORDERER_NODES=3` — هویت و گواهی سه orderer

**گواهی‌ها حتی با `NETWORK_TLS=false` ساخته می‌شوند.** عمدی است: اگر
نمی‌ساخت، روشن کردن TLS بعداً بازسازی کل شبکه را لازم داشت.

**مواد رمزنگاری در `config/crypto-config/` ساخته می‌شوند**، نه در ریشهٔ
پروژه. اگر اسکریپتی گفت «مواد رمزنگاری نیست» در حالی که `network.sh`
موفق بوده، احتمالاً جای اشتباه می‌گردد.

بررسی — هر دو باید جواب بدهند:

```bash
ls config/crypto-config/peerOrganizations/org1.example.com/peers/peer0.org1.example.com/tls/
ls config/crypto-config/ordererOrganizations/example.com/orderers/
```

اولی: `server.crt`، `server.key`، `ca.crt`، `client.crt`، `client.key`.

**و مهم‌تر از وجود گواهی، صادرکنندهٔ آن:**

```bash
cd config/crypto-config/ordererOrganizations/example.com/orderers
for n in orderer orderer2 orderer3; do
  openssl x509 -in $n.example.com/tls/server.crt -noout -issuer
done
```

هر سه باید `issuer=CN = rca-main.example.com` بدهند. اگر کدام‌یک
`issuer` خودش بود، خودامضا است و خوشهٔ Raft کار نخواهد کرد.

دومی باید **به تعداد `ORDERER_NODES`** پوشه نشان دهد. اگر فقط
`orderer.example.com` را دید، متغیر منتقل نشده و خوشهٔ Raft بعداً دو نود
بی‌گواهی خواهد داشت.

### A2 — پیکربندی Raft

```bash
./setup-raft.sh 3
```

`configtx.yaml` را عوض می‌کند و **پس از نوشتن تأیید می‌کند**: نوع اجماع،
تعداد consenter، وجود هر چهار فیلد هر consenter، نسبی بودن مسیر گواهی، و
اینکه `BatchTimeout`، `BatchSize` و `Policies` دست‌نخورده مانده‌اند. اگر
چیزی نخواند، از پشتیبان بازمی‌گرداند و متوقف می‌شود.

پورت رو‌به‌کلاینت هر نود از `docker-compose.yml` خوانده می‌شود نه از فرمول،
تا این دو فایل هرگز از هم جدا نشوند.

بازگشت: `./setup-raft.sh solo`

`configtx.yaml` را به `etcdraft` عوض می‌کند و سه consenter با مسیر
گواهی‌شان اعلام می‌کند. بازگشت: `./setup-raft.sh solo`

### A3 — روشن کردن TLS

```bash
./set-tls.sh on
```

سه کار: یک خط در `config/.env`، فلگ‌های TLS در دستورهای CLI، و drop-in
سرویس داشبورد تا `config.js` ببیند.

**`docker-compose.yml` را لمس نمی‌کند** — خود آن فایل پارامتریک است:

```yaml
- CORE_PEER_TLS_ENABLED=${NETWORK_TLS:-false}
```

### A4 — تولید قراردادها

**از داخل `scripts/` اجرا کنید.** قراردادها در `scripts/chaincode/`
می‌نشینند و `deploy_functions.sh` همان‌جا را می‌گردد.

```bash
cd /root/6g-network-raft/scripts
for f in generateChaincodes_part*.sh; do bash "$f"; done
```

اسکریپت مکانی **خودش یک قرارداد را کامپایل می‌کند** و اگر شکست بخورد
متوقف می‌شود. تا `build OK` نبینید جلو نروید.

```bash
ls chaincode | wc -l                                   # 86
grep -l SeedNetwork chaincode/*/chaincode.go | wc -l   # 34
node check-go.js generateChaincodes_spatial.sh         # ✅
```

هر قرارداد دو فایل دارد: `chaincode.go` مختص خودش و `shared.go` که مدل
رادیویی و بازار در آن است. چون همه یک `shared.go` دارند، اگر یکی کامپایل
شود بقیه هم می‌شوند.

### A5 — بلوک پیدایش

```bash
./deploy-staged.sh artifacts

cd ../config
rm -f channel-artifacts/genesis.block
configtxgen -profile OrdererGenesis -channelID system-channel \
  -outputBlock channel-artifacts/genesis.block
cd ../scripts
```

**دو دستور لازم است، نه یکی.** `deploy-staged.sh artifacts` فقط فایل‌های
`.tx` کانال‌ها را می‌سازد؛ بلوک پیدایش را `network.sh` ساخته — و آن پیش از
`setup-raft.sh` اجرا شده، وقتی `configtx.yaml` هنوز `solo` بود.

تأیید:

```bash
cd ../config
configtxgen -inspectBlock channel-artifacts/genesis.block 2>&1 | grep -ci etcdraft
```

**باید عددی بیش از صفر بدهد.** اگر صفر داد، بلوک هنوز `solo` است و orderer
با نوع اجماع اشتباه بالا می‌آید.

**ترتیب اینجا حیاتی است.** بلوک پیدایش هم نوع سرویس ترتیب‌دهی و هم مسیر
گواهی consenter‌ها را در خود دارد، پس باید پس از A2 و A3 ساخته شود.

### A6 — بالا آوردن شبکه

```bash
cd /root/6g-network-raft/config
docker compose --profile raft down
docker volume ls -q | grep -E "orderer|peer0" | xargs -r docker volume rm
docker compose --profile raft up -d
docker compose -f docker-compose-root-ca.yml up -d
```

**پاک کردن volumeها هنگام تغییر نوع اجماع لازم است.** اگر orderer در volume
خودش یک system channel پیدا کند می‌گوید «bootstrap نمی‌کنم» و بلوک پیدایش
تازه را نادیده می‌گیرد — یعنی با نوع اجماع قبلی بالا می‌آید.

سه حالت با همان یک فایل:

```bash
docker compose up -d                    # solo
docker compose --profile raft up -d     # سه نود
docker compose --profile raft5 up -d    # پنج نود
```

**profile باید با `configtx.yaml` بخواند.** اگر بلوک پیدایش سه consenter
اعلام کند و فقط یکی بالا بیاید، خوشه رهبر انتخاب نمی‌کند.

```bash
docker logs orderer.example.com 2>&1 | grep -i "leader\|raft" | tail -5
```

تا خط رهبری را نبینید جلو نروید.

### A7 — استقرار کانال‌ها

```bash
cd ../scripts
./deploy-staged.sh channel datachannel
./deploy-staged.sh list
```

**`list` تنها راه مطمئن است.** اسکریپت استقرار حتی با صفر قرارداد commit
شده «موفق» اعلام می‌کند. باید `datachannel  4/4` ببینید.

برای هر بیست کانال — سی تا چهل دقیقه، داخل `tmux`:

```bash
tmux new -s deploy
./deploy-staged.sh all
```

### A8 — بذرکاری چیدمان آنتن

**اختیاری نیست.** بدون آن هر تراکنش روی سی و چهار قرارداد مکانی با
`no antenna layout yet` رد می‌شود.

```bash
./seed-network.sh datachannel
```

سی و هفت فراخوانی `SeedNetwork` — یکی به‌ازای هر جفت کانال-قرارداد. چرا
سی و هفت و نه سی و چهار؟ سه قرارداد روی دو کانال‌اند و **هر chaincode در
فابریک فضای حالت مستقل دارد**، پس رجیستری آنتن مشترک ممکن نیست.

```bash
SEED=7 ./seed-network.sh                   # چیدمان دیگر
ANTENNAS=16 GRID=20000 ./seed-network.sh   # شبکهٔ بزرگ‌تر
CAPACITY=200 ./seed-network.sh             # برای مطالعهٔ کنترل پذیرش
VERIFY_ONLY=1 ./seed-network.sh            # فقط گزارش
```

بررسی:

```bash
docker exec -e CORE_PEER_LOCALMSPID=org1MSP \
  -e CORE_PEER_MSPCONFIGPATH=/etc/hyperledger/fabric/admin-msp \
  -e CORE_PEER_ADDRESS=peer0.org1.example.com:7051 \
  -e CORE_PEER_TLS_ENABLED=true \
  -e CORE_PEER_TLS_ROOTCERT_FILE=/etc/hyperledger/fabric/tls/ca.crt \
  peer0.org1.example.com peer chaincode query -C datachannel \
  -n LocationBasedAssignment \
  -c '{"function":"ServingCell","Args":["dev-1","3000","4000"]}'
```

باید سلول سرویس‌دهنده، فاصله، RSSI، SINR و ظرفیت شانون برگردد.

### A9 — سرور و ابزارها

⚠ **سه دستور اول از ریشهٔ پروژه اجرا می‌شوند، نه از `scripts/`.** گام قبلی
شما را در `scripts/` گذاشته، پس `cd` لازم است — وگرنه `node` دنبال
`scripts/scripts/update-fn-map.js` می‌گردد و `patch-index.sh` پیدا نمی‌شود.

```bash
cd /root/6g-network-raft
node scripts/update-fn-map.js
bash server/patch-index.sh

cd scripts
./install-test-tools.sh
./patch-tls-detect.sh          # ← پیش از خطوط بعد
node gen-caliper-network.js    # با TLS به grpcs:// می‌رود
./fix-tape-policy.sh
./fix-tape-tls.sh              # گواهی در کانفیگ‌های Tape
./add-test-endpoint.sh         # همه باید ✓ باشند
```

**`patch-tls-detect.sh` باید پیش از دو اسکریپت بعدی بیاید.** `config.js`
وضعیت TLS را از `CORE_PEER_TLS_ENABLED` می‌خواند، و آن متغیر فقط در محیط
سرویس داشبورد ست است. وقتی این اسکریپت‌ها را دستی می‌زنید ست نیست، پس
پیکربندی **بدون TLS** ساخته می‌شود:

- پروفایل Caliper با `grpc://` و بدون `tlsCACerts`
- کانفیگ Tape با `tls_ca_cert` خالی

شبکه TLS دارد، پس هر تراکنش رد می‌شود — **بدون هیچ خطای گواهی، فقط
«۰ موفق از ۵۰۰»**. این وصله `config.js` را وادار می‌کند `config/.env` را
بخواند، همان منبعی که `docker-compose` هم از آن می‌خواند.

بررسی:

```bash
grep -c grpcs ../test-tools/caliper-workspace/networks/connection-profile-org1.json
grep tls_ca_cert ../test-tools/tape-configs/config-datachannel.yaml
```

**سرویس داشبورد روی سرور تازه وجود ندارد.** تا پیش از این فقط
`secure-dashboard.sh` آن را می‌ساخت (گام A10)، و آن اسکریپت nginx و احراز
هویت و فایروال هم راه می‌اندازد. پس هر `systemctl restart dashboard` پیش از
A10 با `Unit dashboard.service not found` رد می‌شد و هیچ مسیر `/api/bench`
جواب نمی‌داد. `bootstrap-secure.sh` حالا یونیت را خودش می‌سازد. اگر
گام‌به‌گام می‌روید، یک بار:

```bash
cat > /etc/systemd/system/dashboard.service <<'UNIT'
[Unit]
Description=6G Network Dashboard Server
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/root/6g-network-raft/server
Environment="NODE_ENV=production"
Environment="CRYPTO_BASE=/root/6g-network-raft/config/crypto-config"
Environment="PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/usr/local/go/bin:/root/go/bin"
ExecStart=/usr/bin/node index.js
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload && systemctl enable --now dashboard
systemctl is-active dashboard && curl -s localhost:3000/api/bench/catalog | head -c 120
```

`PATH` صریح است چون در محیط systemd نه `/usr/local/bin` (جای Caliper) و نه
`/root/go/bin` (جای Tape) به‌طور پیش‌فرض هستند.

اولی باید بیش از صفر بدهد؛ دومی مسیر یک فایل موجود. مسیر درست گواهی
سازمان اوردرر این است:

```
config/crypto-config/ordererOrganizations/example.com/msp/tlscacerts/ca-cert.pem
```

**`fix-tape-tls.sh` مسئلهٔ دوم را حل می‌کند:** `config.js` مسیر گواهی را
با نام‌گذاری `cryptogen` می‌سازد
(`.../orderers/orderer.example.com/msp/tlscacerts/tlsca.example.com-cert.pem`)
ولی `network.sh` از `fabric-ca` استفاده می‌کند و ساختار دیگری می‌سازد
(`.../ordererOrganizations/example.com/msp/tlscacerts/ca-cert.pem`). تا وقتی
TLS خاموش بود این مسیر خوانده نمی‌شد؛ حالا Tape سر آن می‌ایستد.

`bootstrap-secure.sh` هر دو وصله را خودکار اعمال می‌کند.

### A10 — امنیت داشبورد

```bash
./secure-dashboard.sh       # رمز را تایپ کنید، paste نکنید
./harden-docker-ports.sh
systemctl restart dashboard
```

`secure-dashboard.sh` نگینکس با گواهی خودامضا، احراز هویت پایه، fail2ban و
UFW راه می‌اندازد و داشبورد را روی `https://IP-سرور` می‌گذارد. **یونیت
systemd را هم از نو می‌سازد** — اگر آن را دستی ساخته بودید، نسخهٔ این
اسکریپت جایش را می‌گیرد. drop-in مربوط به TLS در
`dashboard.service.d/tls.conf` دست‌نخورده می‌ماند.

⚠ **`harden-docker-ports.sh` پورت‌ها را به `127.0.0.1` مقید می‌کند ولی
خودش اعمال نمی‌کند** — باید کانتینرها را از نو بالا بیاورید. اسکریپت دستور
درست را با `--profile` می‌دهد؛ اگر شبکه Raft است و بدون profile بالا
بیاورید، compose اوردررهای دوم و سوم را مدیریت نمی‌کند:

```bash
cd /root/6g-network-raft/config
docker compose --profile raft up -d
docker logs orderer.example.com 2>&1 | grep -i leader | tail -3
```

تا پیش از اعمال، پورت‌های ۷۰۵۰ تا ۱۴۰۵۱ از بیرون سرور باز می‌مانند، چون
داکر قوانین iptables خودش را می‌نویسد و از UFW عبور می‌کند.

---

## مسیر B — به‌روزرسانی شبکهٔ موجود

```bash
cd /path/to/6g-network-complete && ./install.sh /root/6g-network-raft

cd /root/6g-network-raft/scripts
bash generateChaincodes_spatial.sh     # تا build OK
./upgrade-spatial.sh datachannel       # sequence را از شبکه می‌خواند
./seed-network.sh datachannel
./patch-tls-detect.sh
./fix-tape-tls.sh
node gen-caliper-assets.js --force
node update-fn-map.js
bash ../server/patch-index.sh
systemctl restart dashboard
```

`--force` ضروری است، وگرنه workloadهای قدیمی آرگومان قدیمی می‌فرستند.

---

## مسیر C — افزودن TLS یا Raft

### فقط TLS

اگر `network.sh` قبلاً گواهی ساخته:

```bash
cd /root/6g-network-raft/scripts
./set-tls.sh on
cd ../config && docker compose down && docker compose up -d
cd ../scripts && node gen-caliper-network.js && ./fix-tape-policy.sh
systemctl restart dashboard
```

**بازسازی لازم نیست** — دفتر دست‌نخورده می‌ماند.

اگر گواهی‌ها نیستند، `network.sh` با `NETWORK_TLS=true` لازم است که یعنی
بازسازی.

### افزودن Raft

Raft بازسازی می‌خواهد، چون نوع سرویس ترتیب‌دهی در بلوک پیدایش است:

```bash
./setup-raft.sh 3
./deploy-staged.sh artifacts
cd ../config && docker compose down && docker compose --profile raft up -d
cd ../scripts && ./deploy-staged.sh channel datachannel && ./seed-network.sh datachannel
```

---

## فاز تست

### پیش از هر عددی: سیاست تأیید

قراردادها با `OR('org1MSP.member', … ,'org8MSP.member')` مستقرند — **یک
امضا** کافی است. اگر Tape با آستانهٔ بالاتری بسنجد، امضاهایی جمع می‌کند که
شبکه نخواسته و اعدادش مصنوعاً بد می‌شود.

| فایل | آستانه | کاربرد |
|---|---|---|
| `endorsement-any.rego` | ۱ از ۸ | **پیش‌فرض** |
| `endorsement-majority.rego` | ۵ از ۸ | فرضی؛ در گزارش برچسب بخورد |

```bash
./fix-tape-policy.sh            # مطابق استقرار
./fix-tape-policy.sh majority   # فرضی
```

اثرش را بدانید: baseline قدیمی با ۵از۸ حدود ۶۶ tps بود؛ با سیاست درست
همان بار **۱۱۲ tps** شد.

### از رابط وب

مرورگر → `https://IP-سرور` → ورود → **Benchmark**

چهار انتخاب مستقل:

**دامنه** — یک قرارداد، یک کانال، چند کانال، دستچین، کل شبکه. هشتاد و نه
هدف پیش‌فرض؛ تنها استثنا `GetPolicy` که تابع نوشتنی ندارد.

**عملیات بازار** — «Add market operations» یا «Market operations only».
با بازار، هشتاد و نه هدف به دویست و هفتاد و چهار می‌رسد.

**ابزار** — دو تب مجزا.

**هم‌زمانی** — «Targets at once». یک یعنی هر هدف در انزوا؛ بیشتر یعنی چند
کانال با هم زیر بار، که به شبکهٔ واقعی نزدیک‌تر است.

### هم‌زمانی و متریکی که فقط آنجا معنا دارد

با هم‌زمانی بیش از یک، کارت **Network aggregate** ظاهر می‌شود. دو عدد جدا
ثبت می‌شود: مجموع نرخ اهداف، و گذردهی واقعی شبکه در زمان دیواری آن موج.

**فاصلهٔ این دو، خودِ اندازه‌گیری است.** اگر شبکه مقیاس بپذیرد مجموع با
پهنای موج بالا می‌رود؛ اگر اشباع شود صاف می‌ماند در حالی که نرخ هر هدف
پایین می‌آید.

حافظه: Tape سبک است و تا هشت هدف هم‌زمان مشکلی ندارد؛ Caliper با دو worker
هر هدف، بیش از سه هدف هم‌زمان روی سرور شما احتمالاً OOM می‌دهد. با دو شروع
کنید و `free -m` را نگاه کنید.

### از خط فرمان

رابط وب به nginx و احراز هویت گام A10 نیاز دارد. تا پیش از آن — یا برای
اجرای خودکار — همان کارها از `/api/bench` روی پورت ۳۰۰۰ انجام می‌شود.
سرویس داشبورد باید بالا باشد (گام A9).

```bash
curl -s localhost:3000/api/bench/catalog | head -c 200     # سلامت سرویس

# برآورد پیش از اجرا: چند هدف و چند دقیقه
curl -s -X POST localhost:3000/api/bench/preview \
  -H 'Content-Type: application/json' \
  -d '{"tool":"caliper","selection":{"mode":"channel","channel":"datachannel"},
       "tps":20,"txNumber":500,"repeat":3}'

# اجرا — شناسهٔ کار را برمی‌گرداند
curl -s -X POST localhost:3000/api/bench/run \
  -H 'Content-Type: application/json' \
  -d '{"tool":"caliper","selection":{"mode":"channel","channel":"datachannel"},
       "tps":20,"txNumber":500,"repeat":3}'

curl -s localhost:3000/api/bench/jobs            # فهرست کارها
curl -s localhost:3000/api/bench/job/<id>        # وضعیت و نتیجه
curl -s localhost:3000/api/bench/job/<id>/csv    # خروجی CSV
curl -s -X POST localhost:3000/api/bench/job/<id>/cancel
```

فیلدهای `selection` همان پنج حالت دامنهٔ رابط وب‌اند:

| `mode` | فیلد همراه | معنا |
|---|---|---|
| `contract` | `channel` و `contract` | یک قرارداد |
| `channel` | `channel` | یک کانال |
| `channels` | `channels: []` | چند کانال |
| `targets` | `targets: [{channel,contract}]` | دستچین |
| `all` | — | کل شبکه |

و `includeMarket: true` یا `marketOnly: true` برای عملیات بازار.

گزینه‌های بار، همه اختیاری با همین پیش‌فرض‌ها: `tps` (۲۰)، `txNumber`
(وگرنه `tps × duration` با `duration` سی ثانیه)، `repeat` (۱، سقف ۱۰)،
`concurrency` (۱، سقف ۳۲)، `workers` (۲ برای Caliper)، `org` یا
`orgs: []` (۱)، `policy` (`any` یا `majority`)، `connections` (۸)،
`clientsPerConn` (۱۰)، `timeoutMs` (۶۰۰۰۰۰).

**`repeat` را دست‌کم سه بگذارید.** با یک اجرا انحراف معیار ندارید و
اختلاف‌های کوچک — مثل آن ۴۵ میلی‌ثانیه تأخیر اضافهٔ مدل رادیویی — قابل
دفاع نیستند.

### ترتیب پیشنهادی برای اولین اعداد

```
۱. یک قرارداد، Tape، ۱۰۰۰ تراکنش
۲. همان، Caliper، ۵۰۰ با نرخ ۲۰
۳. کل datachannel — چهار قرارداد
۴. auditchannel — هفت قرارداد، تمیزترین پایه
۵. کل شبکه، ۸۹ هدف
```

اگر گام یک خطا داد، مشکل در استقرار است نه بنچمارک.

---

## آنچه باید دربارهٔ اعداد بدانید

### Tape تأخیر گزارش نمی‌کند

خروجی واقعی Tape فقط گذردهی و تعداد بلاک دارد. ستون تأخیر `n/r` است، نه
صفر. **Tape سقف گذردهی می‌دهد، Caliper تأخیر.**

### تأخیر شما گلوگاه شبکه نیست

`BatchTimeout=2s` و `MaxMessageCount=500`. در نرخ بیست، هر بازهٔ تایم‌اوت
فقط چهل تراکنش می‌گیرد — بسیار کمتر از پانصد. پس بلاک **همیشه با تایم‌اوت
بسته می‌شود**:

```
۱۰۰۰ms انتظار بلاک + ۴۰۰ms تأیید و کامیت ≈ ۱۴۰۰ms
اندازه‌گیری واقعی                          = ۱۴۷۰ms
```

نقطهٔ گذار: `۵۰۰ ÷ ۲ = ۲۵۰ tps`. زیر آن تأخیر ثابت است؛ با بالا رفتن نرخ
تأخیر **کاهش** می‌یابد چون بلاک زودتر پر می‌شود. نمودار تأخیر بر حسب نرخ
با آن کمینه، احتمالاً بهترین شکل فصل ارزیابی است.

### رد شدن همیشه خطا نیست

| پیام | خطاست؟ |
|---|---|
| `out of coverage: SINR below threshold` | ❌ خروجی مدل |
| `cell is saturated` | ❌ خروجی مدل |
| `no spectrum left` | ❌ خروجی مدل |
| `relaying gains nothing` | ❌ خروجی مدل |
| `seed does not match` | ✅ خطا |
| `no antenna layout yet` | ✅ خطا |
| `MVCC_READ_CONFLICT` | ⚠️ بستگی دارد |

`RelayFor` حدود پنجاه و سه درصد پذیرش دارد — بقیه رد واقعی‌اند چون
سایه‌فرسایی جای رله را بهتر از کاربر نکرده. **در گزارش نرخ پذیرش را جدا از
نرخ خطا بیاورید.**

### مقایسه‌های نامعتبر

اعداد پیش و پس از بازنویسی قراردادها؛ Tape و Caliper به‌عنوان دو
اندازه‌گیری از یک چیز؛ سیاست‌های تأیید متفاوت؛ بذرهای متفاوت؛ اجراهای
تک‌باره بدون تکرار.

پراکندگی پایهٔ Tape حدود **هفت درصد** است. هر تفاوتی کمتر از این معنادار
نیست.

---

## عیب‌یابی

### استقرار

| نشانه | علت | اصلاح |
|---|---|---|
| `directory not found: scripts/chaincode/X` | قراردادها در محل اشتباه | از `scripts/` بازتولید کنید |
| `undefined: ...` هنگام build | خطای کامپایل | `node check-go.js` سپس `go build` |
| `0/4 قرارداد commit شده` | کامپایل شکست خورده | خروجی build را بخوانید |
| `KeyError: ContainerConfig` | compose نسخهٔ یک | `docker compose` |

### راه‌اندازی از صفر

خطاهایی که در عمل دیده شده‌اند و علت واقعی‌شان:

| نشانه | علت | اصلاح |
|---|---|---|
| `✗ <اسکریپت> نیست` در بررسی پیش‌نیاز | بسته نصب نشده یا با `DRY_RUN` اجرا شده | `./install.sh /root/6g-network-raft` بدون `DRY_RUN` |
| `✗ مواد رمزنگاری orderer اصلی نیست` بعد از یک `network.sh` موفق | اسکریپت در مسیر اشتباه می‌گردد | نسخهٔ جدید `setup-raft.sh` |
| `Permission denied` روی اسکریپت | بیت اجرا از گیت نیامده | `chmod +x scripts/*.sh` |
| `channel_contract_map.sh: No such file` | اسکریپت مخزن مسیر قدیمی را کد کرده | `./fix-paths.sh` |
| `.env نیست` | با کلون نمی‌آید یا `install.sh` قدیمی است | نسخهٔ جدید `set-tls.sh` خودش می‌سازد |
| فقط یک پوشهٔ orderer ساخته شد | `ORDERER_NODES` منتقل نشده | `NETWORK_TLS=true ORDERER_NODES=3 ./network.sh` |
| پوشهٔ `tls/` خالی است | `network.sh` قدیمی است | `grep -c _issue_tls scripts/network.sh` باید بیش از صفر باشد |
| `mount ... not a directory` | داکر به‌جای فایل گم‌شده پوشه ساخته | آن مسیر را `rm -rf` کنید |
| `no matching manifest for linux/arm64/v8` هنگام صدور گواهی TLS | `network.sh` قدیمی تصویر `fabric-ca-tools` را به کار می‌برد که فقط amd64 است | نسخهٔ جدید `network.sh` — `fabric-ca:1.5` چندمعماری |
| `exec format error` از باینری میزبان | باینری‌های فابریک برای معماری دیگری نصب شده‌اند | خروجی `configtxgen --version` را با `uname -m` بسنجید |
| قرارداد نصب و approve می‌شود ولی کانتینرش بالا نمی‌آید | چین‌کد برای معماری دیگری کامپایل شده | نسخهٔ جدید `deploy_functions.sh` معماری را از داکر می‌خواند |
| `_tape_tls: command not found` ده‌ها بار | تابع داخل heredoc نقل‌قولی بود، پس به‌جای اجرا، متن خام در `config.yaml` می‌شد | نسخهٔ جدید `install-test-tools.sh` |
| `Unit dashboard.service not found` | یونیت فقط در گام A10 ساخته می‌شد | یونیت را بسازید — A9 بالا |
| `rca-main بالا نیامد — network.sh خودش تلاش می‌کند` | پیام بی‌ضرر؛ bootstrap اول CA را امتحان می‌کند و بعد به network.sh می‌سپارد | کاری لازم نیست |
| `Expect block, but got status: SERVICE_UNAVAILABLE` چند بار پیش از `Received block: 0` | خوشهٔ Raft چند ثانیه برای آماده شدن رهبر وقت می‌خواهد | کاری لازم نیست — تلاش مجدد خودکار است |

**تشخیص سریع پیش از هر اجرا:**

```bash
cd /root/6g-network-raft
ls config/.env                                    # باید باشد
grep -c "_issue_tls" scripts/network.sh           # باید > 0
ls scripts/set-tls.sh scripts/setup-raft.sh       # هر دو
```

اگر هرکدام جواب نداد، نصب کامل نشده و ادامه دادن فقط همان خطاها را
تکرار می‌کند.

### Raft

| نشانه | علت | اصلاح |
|---|---|---|
| رهبر انتخاب نمی‌شود | profile با configtx نمی‌خواند | `--profile raft` با `setup-raft.sh 3` |
| `refers to undefined network` | نسخهٔ قدیمی `setup-raft.sh` سرویس تزریق می‌کرد | نسخهٔ جدید — profile را به کار می‌برد |
| `no TLS certificate` | گواهی خوشه نیست | `NETWORK_TLS=true ORDERER_NODES=3 ./network.sh` |
| `tls: bad certificate` بین اوردررها | گواهی‌ها ریشهٔ مشترک ندارند | بررسی `issuer` هر سه — همه باید `rca-main` باشند |
| `consenter ... has invalid certificate: signed by unknown authority` | `tlscacerts` گواهی ریشه را دارد ولی امضاکننده `rca-main` است | نسخهٔ جدید `network.sh` زنجیرهٔ کامل می‌نویسد |
| `container exited with 0` + `handshake ... server=ChaincodeServer` | بیلدر خارجی `CORE_PEER_TLS_ENABLED=false` را ثابت داشت | نسخهٔ جدید `scripts/builders/golang/bin/run` |
| `builder 'prebuilt' run failed: exit status 127` | بیلدر داخل کانتینر peer اجرا می‌شود و آنجا `python3`/`jq` نیست | همان — نسخهٔ جدید فقط `sed` به کار می‌برد |
| بیلدر پس از هر `bootstrap` یا `network.sh` به نسخهٔ بدون TLS برمی‌گردد | `network.sh` تابع `setup_external_builders` دارد که فایل `run` را از heredoc داخلی خودش **بازمی‌نویسد** | نسخهٔ جدید `network.sh` — heredoc اصلاح شده؛ کپی دستی فایل `run` کافی نیست |
| بیلدر پس از `git pull` یا `install.sh` عوض نمی‌شود | نسخهٔ قدیمی `install.sh` زیرپوشه‌ها را کپی نمی‌کرد | `install.sh` جدید بازگشتی کپی می‌کند |
| `tls: certificate required` هنگام `logSendFailure` | listener جدای خوشه گواهی کلاینت نمی‌فرستد | در compose جدید listener جدا برداشته شده؛ خوشه از TLS عمومی ارث می‌برد |
| `client didn't provide a certificate` از هشت IP | خوشهٔ Raft روی پورت عمومی است، پس آن پورت از هر کلاینتی گواهی می‌خواهد | `CORE_PEER_TLS_CLIENTCERT_FILE` در compose و `--clientauth` در CLI — هر دو در نسخهٔ جدید |
| `consensus type: solo` با وجود `etcdraft` در configtx | بلوک پیدایش قدیمی در volume | volumeها را پاک کنید و بلوک را از نو بسازید |
| انتخابات بی‌پایان، هر نود ۱ رأی | رأی‌ها رد و بدل نمی‌شوند | همان mTLS خوشه |
| `Failed to get user: sql: no rows in result set` | اوردررهای Raft در CA ثبت‌نام نشده‌اند | نسخهٔ جدید `network.sh` — هویت‌ها را در پیکربندی CA می‌سازد |
| `Authentication failure` هنگام enroll | همان بالا | همان — و **بازسازی کامل لازم است**، چون هویت‌ها فقط هنگام ساخت CA تعریف می‌شوند |
| رهبر انتخاب نمی‌شود با وجود ۳ نود بالا | همان بالا | CA را بالا بیاورید و گواهی‌ها را بازسازی کنید |
| اوردررها همدیگر را نمی‌بینند | پورت ۷۰۵۳ | `docker logs` هر نود |
| `cacerts` پیدا نشد هنگام `configtxgen` | `crypto-config` ناقص است | `network.sh` را کامل اجرا کنید |

### TLS

| نشانه | علت | اصلاح |
|---|---|---|
| `tls: bad certificate` | گواهی و ریشه نمی‌خوانند | `network.sh` با `NETWORK_TLS=true` |
| `unable to load orderer.tls.rootcert.file` | مسیر گواهی orderer از دید کانتینر peer غلط بود | نسخهٔ جدید `docker-compose.yml` و `set-tls.sh` |
| `genesis block file not found` پس از خطای بالا | آبشاری است — کانال اصلاً ساخته نشده | ابتدا خطای اول را رفع کنید |
| `number of peer addresses (8) does not match the number of TLS root cert files (1)` | با TLS هر `--peerAddresses` یک گواهی می‌خواهد | `./set-tls.sh on` نسخهٔ جدید |
| `DeadlineExceeded ... RST_STREAM` هنگام approve | مهلت ۳۰ ثانیه با Raft و TLS کم است | `./set-tls.sh on` مهلت را ۳۰۰ ثانیه می‌کند |
| CLI بی‌پاسخ | فلگ TLS ندارد | `./set-tls.sh on` دوباره |
| Caliper ۰ موفق از N، بدون خطای گواهی | پروفایل با `grpc://` و بدون `tlsCACerts` ساخته شده | `./patch-tls-detect.sh` سپس `node gen-caliper-network.js` |
| Tape: `fail to load TLS CA Cert ... tlsca.example.com-cert.pem` | `config.js` نام‌گذاری cryptogen دارد ولی شبکه با fabric-ca ساخته شده | `./fix-tape-tls.sh` سپس `./fix-tape-policy.sh` |
| کانفیگ‌های Tape `tls_ca_cert: ""` دارند | `install-test-tools.sh` آنها را برای شبکهٔ plaintext ساخته | `./fix-tape-tls.sh` — بدون نصب دوبارهٔ ابزارها |
| اسکریپت دستی پیکربندی بدون TLS می‌سازد ولی سرویس درست کار می‌کند | `CORE_PEER_TLS_ENABLED` فقط در محیط سرویس ست است | `./patch-tls-detect.sh` — `config.js` را وادار می‌کند `.env` را بخواند |

### داشبورد

| نشانه | علت | اصلاح |
|---|---|---|
| `403 Forbidden` | `.htpasswd` نیست | `htpasswd -c /etc/nginx/auth/.htpasswd USER` |
| ریدایرکت به `localhost` | nginx از `$server_name` استفاده می‌کند | به `$host` عوض کنید |
| `/api/bench` خطای ۵۰۰ | js-yaml نصب نیست | `cd server && npm install js-yaml` |
| `داشبورد بالا نیامد` در پایان bootstrap، ولی بعداً دستی بالا می‌آید | `js-yaml` در `server/node_modules` نبود و `index.js` همان لحظه مرد. bind شدن Caliper `node_modules` را بازسازی می‌کند و آن را می‌برد | حالا `js-yaml` در `server/package.json` است و bootstrap پیش از راه‌اندازی بررسی می‌کند |
| `npm ERR! ETARGET ... @babel/code-frame` هنگام نصب ابزارها | رجیستری نسخهٔ یک وابستگی فرعی `eslint` را حل نمی‌کند | بی‌اثر بر شبکه و بنچمارک — فقط تست واحد. نسخهٔ جدید `install-test-tools.sh` ادامه می‌دهد |
| `Unit dashboard.service not found` | روی سرور تازه یونیت ساخته نشده | یونیت را بسازید (گام A9) یا `bootstrap-secure.sh` را اجرا کنید |
| سرویس بالاست ولی Caliper یا Tape پیدا نمی‌شود | `PATH` در محیط systemd `/usr/local/bin` و `~/go/bin` را ندارد | خط `Environment="PATH=..."` در یونیت |

### بنچمارک

| نشانه | علت | اصلاح |
|---|---|---|
| `could not determine executable` | باینری Caliper در PATH سرویس نیست | `CALIPER_BIN` را ست کنید |
| `ENOTEMPTY` هنگام نصب | نصب سراسری نیمه‌کاره | `rm -rf $(npm root -g)/@hyperledger/caliper-cli*` |
| `too_many_pings` | همهٔ تراکنش‌ها رد شده‌اند | اول خطای chaincode را بخوانید |
| `cannot be benchmarked with Tape` | رفتار درست | از Caliper استفاده کنید |

### اگر چیزی جا افتاده

```bash
./scripts/add-test-endpoint.sh
```

خروجی این اسکریپت بهترین نقطهٔ شروع برای گزارش مشکل است.

---

## نگه‌داری

**پس از هر reboot:**

```bash
cd /root/6g-network-raft/config
docker compose --profile raft up -d
docker compose -f docker-compose-root-ca.yml up -d
systemctl start dashboard
```

**پس از هر `git pull`:** `bash server/patch-index.sh`

**اگر واقعاً از صفر می‌خواهید:** `network.sh` کانتینرها و volumeها را پاک
می‌کند ولی شبکهٔ داکر را نه. برای پاک‌سازی کامل:

```bash
docker network rm 6g-network 2>/dev/null
```

**پاک‌سازی دیسک:** `go clean -cache` و `docker image prune -f` امن‌اند.
**هرگز `docker volume prune` یا `docker compose down -v` نزنید** — دفتر
کانال‌ها در volumeهاست.

**پیش از هر تغییر بزرگ:**

```bash
cp -r /root/6g-network-raft/test-tools/bench-runs ~/bench-backup-$(date +%F)
cd /root/6g-network-raft && git add -A && git commit -m "working state"
```

---

## اسناد مرجع

در مخزن:

| سند | محتوا |
|---|---|
| `README.md` | مستندات کامل: معماری، مدل رادیویی، بازار، هر بیست کانال |
| `6g-network-contracts-detailed.md` | تشریح قراردادها |
| `reference/radio.go` | هستهٔ رادیویی با توضیح هر تصمیم طراحی |
| `reference/radio-mirror.js` | آینهٔ جاوااسکریپت برای اعتبارسنجی اعداد رادیویی |
| `reference/analyse-contracts.js` | تحلیل ساختاری قراردادها |

⚠ **پوشهٔ `docs/` در این مخزن نیست.** اسناد تفصیلی
(`benchmark-guide.md`، `market-guide.md`، `resource-management.md`،
`network-roles.md`، `architecture-guide.md`، `contract-inventory.md`) در
بسته‌های تحویلی ساخته شده‌اند و اگر لازم‌شان دارید باید از آن بسته‌ها
کنار این مخزن گذاشته شوند. ارجاع‌های `docs/...` در `README.md` هم به
همین اسناد است.

---

## دو هشدار صادقانه

**زنجیرهٔ TLS و Raft روی فابریک واقعی کار می‌کند — روی x86_64 و arm64 هر دو.**
مسیر کامل تأیید شده است: CA دو سطحی، گواهی TLS، خوشهٔ Raft سه‌نودی با
انتخاب رهبر، ساخت کانال، استقرار قرارداد و بذرکاری. ولی هر بار که چیزی در
محیط عوض می‌شود — معماری پردازنده، نسخهٔ داکر، مقدار حافظه — گام A6 همان
نقطهٔ حقیقت می‌ماند: تا خط رهبری را در لاگ نبینید جلو نروید.

**`deploy-staged.sh` حتی با صفر قرارداد commit شده «موفق» اعلام می‌کند.**
این باگ در اسکریپت خودِ مخزن است. `./deploy-staged.sh list` را بعد از هر
استقرار بزنید — تنها راه مطمئن همین است.

### دریافت نمودارهای فصل ارزیابی از آزمایشگاه پژوهش

در `research.html`، در «اجراها و نتایج» اجرای ذخیره‌شده را انتخاب کنید. در «مقایسهٔ شرایط آزمایش» نمای «شرایط یک هدف» قرارداد را بین شرایط بار یا اندازهٔ آرگومان مقایسه می‌کند. برای مقایسه در یک شرط ثابت، «مقایسهٔ کانال‌ها» یا «مقایسهٔ همهٔ هدف‌ها» و سپس شرط آزمایش را انتخاب کنید. SVG برای چاپ برداری و PNG برای درج در واژه‌پرداز در دسترس است. در بخش آزمایش‌های تخصصی نیز پس از انتخاب اجرا و سنجه همین دو خروجی ارائه می‌شوند. دریافت شکل روی مرورگر انجام می‌شود و اجرای مجدد بنچمارک لازم نیست.

در این نمودارها هر مقدار میانگین ردیف‌های دارای آن سنجه است؛ n تعداد همین ردیف‌ها است. علامت ستاره یعنی گروه شامل نمونهٔ ناقص است. خط تیره یعنی مقدار موجود نیست. برای مهلت پاسخ، مخرج درصد تعداد درخواست‌های برنامه‌ریزی‌شده است. میانگین نرخ برای یک کانال، ظرفیت تجمیعی شبکه نیست. برای تحلیل زمان کل موج و ظرفیت، CSV نرخ و ظرفیت کل دامنه را نیز نگه دارید.

### نمودار TPS، تأخیر، نرخ داده و انرژی

در «آزمایشگاه پژوهش»، «اندازه و تعداد بلوک‌ها» با Tape اجرا می‌شود. «مقایسهٔ Caliper و Tape» یک شرط برای هر ابزار دارد. در بخش نتایج، «موضوع نمودار» را انتخاب کنید و شکل را به صورت SVG یا PNG بگیرید. برای تأخیر هر درخواست از trace یا تأخیر گزارش‌شدهٔ ابزار استفاده می‌شود. نبود مقدار به صورت دادهٔ ناموجود نمایش داده می‌شود. در اجراهای جدید Tape، نرخ اسمی آرگومان برابر مجموع بایت‌های UTF-8 آرگومان‌های پیکربندی‌شده (به‌جز نام تابع) ضرب در ۸ و TPS گزارش‌شده است. این معیار با نرخ ترافیک روی سیم متفاوت است.

برای نمودار انرژی دو روش وجود دارد. «انرژی تخمینی» با وارد کردن توان ثابت فرضی بر حسب وات، از مدت کل job شامل راه‌اندازی محاسبه می‌شود. توان در شکل ذخیره می‌شود و انتخاب آن دادهٔ خام اجرای قبلی را تغییر نمی‌دهد. «انرژی شمارنده» اختیاری است: مدیر سرور می‌تواند در محیط dashboard.service، متغیر RESEARCH_ENERGY_COUNTER_UJ را روی مسیر یک فایل محلی معتبر با شمارندهٔ تجمعی میکروژول و دامنهٔ مستند قرار دهد. پس از راه‌اندازی مجدد سرویس، آزمایش‌های جدید اختلاف ابتدا و انتهای شمارنده را بر حسب ژول ثبت می‌کنند. خطای خواندن یا کاهش شمارنده در یک پنجره، آن مقدار را ناموجود می‌کند. دامنهٔ شمارنده را در مقاله ذکر کنید؛ برای نمونه انرژی بستهٔ CPU فقط همان بسته را پوشش می‌دهد. جمع انرژی موج در JSON waves ثبت می‌شود و برای بار هم‌زمان به هر هدف جداگانه نسبت داده نمی‌شود. این سنجه‌ها نیز از انرژی مدل رادیویی آنتن‌ها جدا هستند.
