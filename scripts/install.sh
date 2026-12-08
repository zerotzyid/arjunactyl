#!/usr/bin/env bash
set -euo pipefail

# Installer satu perintah arjunactyl (Ubuntu / Debian LTS)
# Penggunaan:
#   sudo bash scripts/install.sh
#   sudo bash scripts/install.sh --uninstall

INSTALL_DIR="/opt/arjunactyl"
MIN_RAM_MB=1500
REQUIRED_PORTS=(3001)

log()  { printf "\033[1;34m[arjunactyl]\033[0m %s\n" "$*"; }
warn() { printf "\033[1;33m[peringatan]\033[0m %s\n" "$*"; }
err()  { printf "\033[1;31m[galat]\033[0m %s\n" "$*" >&2; }

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  err "Jalankan installer sebagai root (sudo)."
  exit 1
fi

if [[ "${1:-}" == "--uninstall" ]]; then
  log "Menghapus instalasi arjunactyl di $INSTALL_DIR..."
  if [[ -f "$INSTALL_DIR/docker-compose.prod.yml" ]]; then
    docker compose -f "$INSTALL_DIR/docker-compose.prod.yml" down || true
  fi
  rm -rf "$INSTALL_DIR"
  log "Uninstall selesai. Volume database tidak dihapus otomatis untuk keamanan data."
  exit 0
fi

preflight_checks() {
  log "Menjalankan pemeriksaan awal (preflight)..."

  # 1. OS check
  if [[ -f /etc/os-release ]]; then
    # shellcheck disable=SC1091
    . /etc/os-release
    if [[ "${ID:-}" != "ubuntu" && "${ID:-}" != "debian" ]]; then
      warn "OS terdeteksi '${ID:-unknown}'. Installer dioptimalkan untuk Ubuntu/Debian LTS."
    else
      log "OS: ${PRETTY_NAME:-$ID}"
    fi
  fi

  # 2. RAM check
  local total_ram_mb
  total_ram_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
  if (( total_ram_mb < MIN_RAM_MB )); then
    warn "RAM ${total_ram_mb} MB di bawah rekomendasi ${MIN_RAM_MB} MB. Pertimbangkan menambah swap."
  else
    log "RAM tersedia: ${total_ram_mb} MB"
  fi

  # 3. Docker & Compose check
  if ! command -v docker >/dev/null 2>&1; then
    log "Docker belum terpasang. Memasang Docker Engine..."
    curl -fsSL https://get.docker.com | sh
    systemctl enable --now docker
  fi
  if ! docker compose version >/dev/null 2>&1; then
    err "Docker Compose v2 plugin tidak ditemukan. Pasang docker-compose-plugin terlebih dahulu."
    exit 1
  fi
  log "Docker & Compose siap."

  # 4. Port check
  for port in "${REQUIRED_PORTS[@]}"; do
    if ss -tuln | grep -qE ":${port}\b"; then
      warn "Port ${port} sedang dipakai proses lain. Pastikan tidak bentrok saat panel dijalankan."
    else
      log "Port ${port} bebas."
    fi
  done

  # 5. Time sync check (penting untuk webhook signature & TOTP)
  if command -v timedatectl >/dev/null 2>&1; then
    local ntp_sync
    ntp_sync=$(timedatectl show -p NTPSynchronized --value 2>/dev/null || echo "unknown")
    if [[ "$ntp_sync" != "yes" ]]; then
      warn "Sinkronisasi waktu NTP belum aktif ($ntp_sync). Mengaktifkan systemd-timesyncd..."
      timedatectl set-ntp true || true
    else
      log "Waktu sistem tersinkronisasi (NTP)."
    fi
  fi
}

gen_hex() {
  openssl rand -hex "$1"
}

main() {
  preflight_checks

  local fqdn
  read -r -p "Masukkan domain/FQDN panel (contoh: panel.contoh.id, kosongkan untuk http://localhost:3001): " fqdn || true
  local app_url
  if [[ -n "${fqdn// /}" ]]; then
    if command -v getent >/dev/null 2>&1 && ! getent hosts "$fqdn" >/dev/null 2>&1; then
      warn "DNS untuk $fqdn belum resolve. Pastikan A record mengarah ke IP server ini."
    fi
    app_url="https://${fqdn}"
  else
    app_url="http://localhost:3001"
  fi

  mkdir -p "$INSTALL_DIR"
  if [[ ! -f "$INSTALL_DIR/.env.prod" ]]; then
    local mysql_root mysql_pass auth_secret enc_key minio_pass
    mysql_root=$(gen_hex 16)
    mysql_pass=$(gen_hex 16)
    auth_secret=$(gen_hex 32)
    enc_key=$(gen_hex 32)
    minio_pass=$(gen_hex 16)

    cat > "$INSTALL_DIR/.env.prod" <<EOF
IMAGE_TAG=1.2.3
WEB_PORT=3001
MYSQL_ROOT_PASSWORD=${mysql_root}
MYSQL_DATABASE=arjunactyl
MYSQL_USER=arjunactyl
MYSQL_PASSWORD=${mysql_pass}
DATABASE_URL=mysql://arjunactyl:${mysql_pass}@mysql:3306/arjunactyl
BETTER_AUTH_SECRET=${auth_secret}
BETTER_AUTH_URL=${app_url}
CORS_ORIGIN=${app_url}
APP_URL=${app_url}
DATABASE_ENCRYPTION_KEY=${enc_key}
JWT_PRIVATE_KEY=
JWT_PUBLIC_KEY=
TURNSTILE_SECRET_KEY=
MINIO_ENDPOINT=http://minio:9000
MINIO_ACCESS_KEY=arjunactyl
MINIO_SECRET_KEY=${minio_pass}
MINIO_BUCKET=arjunactyl
EOF
    chmod 600 "$INSTALL_DIR/.env.prod"
    log "File konfigurasi dibuat di $INSTALL_DIR/.env.prod"
  else
    log "Menggunakan $INSTALL_DIR/.env.prod yang sudah ada."
  fi

  log "Preflight dan konfigurasi selesai."
  log "Jalankan: docker compose -f $INSTALL_DIR/docker-compose.prod.yml --env-file $INSTALL_DIR/.env.prod up -d"
}

main "$@"
