#!/bin/bash
# harden-docker-ports.sh — مقید کردن پورت‌های publish شده فابریک به loopback
#
# چرا: Docker قوانین iptables خودش را می‌نویسد و از UFW عبور می‌کند؛ با فایروال
# فعال هم پورت‌های peer/orderer/CA (7050-14051) روی IP عمومی باز می‌مانند —
# آن هم در شبکه‌ای که TLS ندارد. چون همه اجزا (server، tape، caliper، CLI)
# روی همین هاست هستند، دسترسی از 127.0.0.1 برای همه‌چیز کافی است.
#
# چه می‌کند: در docker-compose.yml و docker-compose-root-ca.yml هر نگاشت
#   "PORT:PORT"  →  "127.0.0.1:PORT:PORT"
# با backup و اعتبارسنجی؛ اجرای چندباره بی‌ضرر است.
set -e

CONFIG_DIR="/root/6g-network/config"
CHANGED=0

for f in docker-compose.yml docker-compose-root-ca.yml; do
    F="${CONFIG_DIR}/${f}"
    [ ! -f "$F" ] && { echo "⚠ یافت نشد: $F (رد شد)"; continue; }

    if grep -qE '"[0-9]{4,5}:[0-9]{4,5}"' "$F"; then
        cp "$F" "${F}.bak_$(date +%Y%m%d_%H%M%S)"
        sed -i -E 's/"([0-9]{4,5}):([0-9]{4,5})"/"127.0.0.1:\1:\2"/g' "$F"
        echo "✓ ${f}: پورت‌ها به 127.0.0.1 مقید شدند"
        CHANGED=1
    else
        echo "✓ ${f}: از قبل مقید است یا نگاشت پورتی ندارد"
    fi
done

# اعتبارسنجی compose
cd "$CONFIG_DIR"
if docker compose version >/dev/null 2>&1; then
    docker compose -f docker-compose.yml config -q && echo "✓ compose معتبر است"
elif command -v docker-compose >/dev/null 2>&1; then
    docker-compose -f docker-compose.yml config -q && echo "✓ compose معتبر است"
else
    docker compose -f docker-compose.yml config -q && echo "✓ compose معتبر است"
fi

if [ "$CHANGED" -eq 1 ]; then
    echo ""
    # اوردررهای Raft با profile تعریف شده‌اند. اگر بدون profile بالا بیاورید،
    # compose آنها را مدیریت نمی‌کند و خوشه با پیکربندی نیم‌بند می‌ماند.
    PROFILE_ARG=""
    if grep -q 'etcdraft' "${CONFIG_DIR}/configtx.yaml" 2>/dev/null; then
        NRAFT=$(grep -cE '^\s*-\s*Host:' "${CONFIG_DIR}/configtx.yaml" 2>/dev/null || echo 0)
        [ "$NRAFT" -ge 5 ] && PROFILE_ARG="--profile raft5" || PROFILE_ARG="--profile raft"
    fi
    echo "برای اعمال بدون از دست دادن لجر (volume ها حفظ می‌شوند):"
    echo "  cd ${CONFIG_DIR}"
    echo "  docker compose ${PROFILE_ARG} up -d   # (v2؛ v1 در recreate باگ ContainerConfig دارد)"
    [ -n "$PROFILE_ARG" ] && \
        echo "  ↑ profile لازم است — configtx شبکه را etcdraft اعلام کرده"
    echo ""
    echo "بعد از اعمال، از بیرونِ سرور پورت 7051 نباید در دسترس باشد ولی"
    echo "همه ابزارهای روی هاست (server/tape/caliper/CLI) مثل قبل کار می‌کنند."
fi
