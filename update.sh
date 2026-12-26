#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/pilaksasa-game}"
SERVICE_NAME="${SERVICE_NAME:-pilaksasa-game}"

log()  { echo -e "\033[1;36m[UPDATE]\033[0m $*"; }
ok()   { echo -e "\033[1;32m[OK]\033[0m $*"; }
err()  { echo -e "\033[1;31m[ERROR]\033[0m $*" >&2; }

trap 'err "Сбой на строке $LINENO (код $?)."' ERR

if [[ "${EUID}" -ne 0 ]]; then
    err "Запустите от root: sudo bash $0"
    exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

log "Обновляю файлы игры в ${APP_DIR}..."
mkdir -p "${APP_DIR}"

if command -v rsync >/dev/null 2>&1; then
    rsync -a --delete \
        --exclude 'node_modules' \
        --exclude 'jukebox_cache' \
        --exclude '.git' \
        --exclude '*.zip' \
        --exclude '*.tar.gz' \
        --exclude 'deploy.sh' \
        --exclude 'update.sh' \
        "${SCRIPT_DIR}/" "${APP_DIR}/"
else
    cp -a "${SCRIPT_DIR}/." "${APP_DIR}/"
    rm -f "${APP_DIR}/deploy.sh" "${APP_DIR}/update.sh" "${APP_DIR}/"*.zip "${APP_DIR}/"*.tar.gz
fi
ok "Файлы обновлены."

cd "${APP_DIR}"
if [[ ! -d "${APP_DIR}/node_modules" ]]; then
    log "Устанавливаю зависимости npm..."
    npm install --omit=dev --no-audit --no-fund
fi

log "Перезапускаю сервис ${SERVICE_NAME}..."
systemctl restart "${SERVICE_NAME}"
sleep 1
if systemctl is-active --quiet "${SERVICE_NAME}"; then
    ok "Сервер обновлён и перезапущен (${SERVICE_NAME})!"
else
    err "Сервер не запустился! Последние логи:"
    journalctl -u "${SERVICE_NAME}" -n 30 --no-pager || true
    exit 1
fi
