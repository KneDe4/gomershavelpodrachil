#!/usr/bin/env bash
set -Eeuo pipefail

DOMAIN="${DOMAIN:-anmine.cyou}"
APP_DIR="${APP_DIR:-/opt/pilaksasa-game}"
APP_PORT="${APP_PORT:-6767}"
SERVICE_NAME="pilaksasa-game"
CERTBOT_EMAIL="${CERTBOT_EMAIL:-}"

log()  { echo -e "\033[1;36m[DEPLOY]\033[0m $*"; }
ok()   { echo -e "\033[1;32m[OK]\033[0m $*"; }
warn() { echo -e "\033[1;33m[WARN]\033[0m $*"; }
err()  { echo -e "\033[1;31m[ERROR]\033[0m $*" >&2; }

trap 'err "Сбой на строке $LINENO (код $?). Проверьте вывод выше."' ERR

if [[ "${EUID}" -ne 0 ]]; then
    err "Запустите скрипт от root: sudo bash $0"
    exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log "============================================================"
log " Деплой Pilaksasa Game -> https://${DOMAIN} (порт 443)"
log " Каталог установки: ${APP_DIR}"
log " Внутренний порт Node.js: ${APP_PORT}"
log "============================================================"

# 1. Определение пакетного менеджера
log "[1/8] Проверка ОС и пакетного менеджера..."
if command -v apt-get >/dev/null 2>&1; then
    PKG_MGR="apt"
    export DEBIAN_FRONTEND=noninteractive
    log "Обнаружен apt-get (Debian/Ubuntu). Обновляю индекс пакетов..."
    apt-get update -y
elif command -v dnf >/dev/null 2>&1; then
    PKG_MGR="dnf"
    log "Обнаружен dnf (RHEL/Rocky/Alma/Fedora)."
elif command -v yum >/dev/null 2>&1; then
    PKG_MGR="yum"
    log "Обнаружен yum."
else
    err "Не поддерживаемый пакетный менеджер (нужен apt-get, dnf или yum)."
    exit 1
fi

install_pkg() {
    local pkg="$1"
    if [[ "$PKG_MGR" == "apt" ]]; then
        apt-get install -y "$pkg"
    else
        "$PKG_MGR" install -y "$pkg"
    fi
}

# 2. Базовые утилиты
log "[2/8] Проверка базовых утилит (curl, tar, ca-certificates, gnupg)..."
for bin in curl tar; do
    if ! command -v "$bin" >/dev/null 2>&1; then
        log "Устанавливаю $bin..."
        install_pkg "$bin"
    else
        ok "$bin уже установлен."
    fi
done
if [[ "$PKG_MGR" == "apt" ]]; then
    install_pkg ca-certificates
    install_pkg gnupg
fi

# 3. Node.js >= 18 и npm
log "[3/8] Проверка Node.js и npm..."
NEED_NODE=0
if ! command -v node >/dev/null 2>&1; then
    NEED_NODE=1
    log "Node.js не найден — будет установлен Node.js 20 LTS."
else
    NODE_VER="$(node -v | sed 's/^v//' | cut -d. -f1)"
    log "Найден Node.js v$(node -v | sed 's/^v//')."
    if [[ "${NODE_VER:-0}" -lt 18 ]]; then
        NEED_NODE=1
        warn "Версия Node.js ниже 18 — обновляю до Node.js 20 LTS."
    fi
fi

if [[ "$NEED_NODE" -eq 1 ]]; then
    if [[ "$PKG_MGR" == "apt" ]]; then
        curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
        apt-get install -y nodejs
    else
        curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
        "$PKG_MGR" install -y nodejs
    fi
    ok "Установлен Node.js $(node -v), npm $(npm -v)."
else
    ok "Node.js $(node -v) и npm $(npm -v) готовы."
fi

# 4. Nginx и Certbot
log "[4/8] Проверка Nginx и Certbot..."
if ! command -v nginx >/dev/null 2>&1; then
    log "Устанавливаю nginx..."
    install_pkg nginx
else
    ok "nginx уже установлен: $(nginx -v 2>&1)"
fi

if ! command -v certbot >/dev/null 2>&1; then
    log "Устанавливаю certbot и плагин для nginx..."
    if [[ "$PKG_MGR" == "apt" ]]; then
        apt-get install -y certbot python3-certbot-nginx
    else
        install_pkg certbot
        install_pkg python3-certbot-nginx || true
    fi
else
    ok "certbot уже установлен: $(certbot --version 2>&1)"
fi

# 5. Копирование файлов игры в /opt/pilaksasa-game и npm install
log "[5/8] Копирование игры в ${APP_DIR}..."
mkdir -p "${APP_DIR}"
if command -v rsync >/dev/null 2>&1; then
    rsync -a --delete \
        --exclude 'node_modules' \
        --exclude '.git' \
        --exclude '*.tar.gz' \
        --exclude 'deploy.sh' \
        "${SCRIPT_DIR}/" "${APP_DIR}/"
else
    cp -a "${SCRIPT_DIR}/." "${APP_DIR}/"
    rm -rf "${APP_DIR}/node_modules" "${APP_DIR}/pilaksasa-deploy.tar.gz" "${APP_DIR}/deploy.sh"
fi

log "Устанавливаю зависимости npm в ${APP_DIR}..."
cd "${APP_DIR}"
npm install --omit=dev --no-audit --no-fund
ok "Зависимости установлены (ws и др.)."

# 6. Настройка systemd-демона
log "[6/8] Настройка systemd-демона (${SERVICE_NAME}.service)..."
NODE_BIN="$(command -v node)"
cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=Pilaksasa Game Server (HTTP + WebSocket)
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=${APP_DIR}
ExecStart=${NODE_BIN} ${APP_DIR}/server.js
Environment=NODE_ENV=production
Environment=PORT=${APP_PORT}
Restart=always
RestartSec=3
LimitNOFILE=65536
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"
sleep 1
if systemctl is-active --quiet "${SERVICE_NAME}"; then
    ok "Демон ${SERVICE_NAME} запущен и добавлен в автозагрузку."
else
    err "Демон ${SERVICE_NAME} не запустился! Логи:"
    journalctl -u "${SERVICE_NAME}" -n 30 --no-pager || true
    exit 1
fi

# 7. Настройка Nginx и фаервола (80/443)
log "[7/8] Настройка Nginx для домена ${DOMAIN}..."
if command -v ufw >/dev/null 2>&1 && ufw status | grep -qi "Status: active"; then
    log "Открываю порты 80 и 443 в ufw..."
    ufw allow 80/tcp || true
    ufw allow 443/tcp || true
fi
if command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active --quiet firewalld; then
    log "Открываю порты http/https в firewalld..."
    firewall-cmd --permanent --add-service=http || true
    firewall-cmd --permanent --add-service=https || true
    firewall-cmd --reload || true
fi

if [[ -d /etc/nginx/sites-available ]]; then
    NGINX_CONF="/etc/nginx/sites-available/${DOMAIN}.conf"
    NGINX_LINK="/etc/nginx/sites-enabled/${DOMAIN}.conf"
else
    NGINX_CONF="/etc/nginx/conf.d/${DOMAIN}.conf"
    NGINX_LINK=""
fi

cat > "${NGINX_CONF}" <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    client_max_body_size 64M;

    location / {
        proxy_pass http://127.0.0.1:${APP_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}
EOF

if [[ -n "${NGINX_LINK}" ]]; then
    ln -sf "${NGINX_CONF}" "${NGINX_LINK}"
    rm -f /etc/nginx/sites-enabled/default || true
fi

nginx -t
systemctl enable nginx
systemctl restart nginx
ok "Nginx настроен и запущен."

# 8. Выпуск SSL-сертификата через Certbot (порт 443)
log "[8/8] Выпуск SSL-сертификата Let's Encrypt для ${DOMAIN}..."
CERT_ARGS=(--nginx -d "${DOMAIN}" --non-interactive --agree-tos --redirect)
if [[ -n "${CERTBOT_EMAIL}" ]]; then
    CERT_ARGS+=(--email "${CERTBOT_EMAIL}")
else
    CERT_ARGS+=(--register-unsafely-without-email)
fi

if certbot "${CERT_ARGS[@]}"; then
    ok "Сертификат выдан и HTTPS (443) настроен для https://${DOMAIN}!"
else
    warn "Certbot завершился с ошибкой. Убедитесь, что DNS A-запись ${DOMAIN} указывает на IP этого сервера и порт 80 открыт снаружи."
    warn "Повторно выпустить сертификат можно командой: certbot --nginx -d ${DOMAIN}"
fi

systemctl enable certbot.timer >/dev/null 2>&1 || true
systemctl start certbot.timer >/dev/null 2>&1 || true

log "============================================================"
ok "ДЕПЛОЙ ЗАВЕРШЁН!"
log "URL игры:        https://${DOMAIN}"
log "Каталог игры:    ${APP_DIR}"
log "Статус демона:   systemctl status ${SERVICE_NAME}"
log "Логи игры:       journalctl -u ${SERVICE_NAME} -f"
log "Перезапуск игры: systemctl restart ${SERVICE_NAME}"
log "============================================================"
