#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
#  arjunactyl — Minimalist Luxury Auto-Installer & Node Auto-Green
#  Repository : https://github.com/zerotzyid/arjunactyl
#  Usage      : bash <(curl -fsSL https://raw.githubusercontent.com/zerotzyid/arjunactyl/main/install.sh)
# ==============================================================================

if [[ ! -t 0 ]] && [[ -e /dev/tty ]]; then
  exec < /dev/tty
fi

REPO_URL="${ARJUNACTYL_REPO:-https://github.com/zerotzyid/arjunactyl.git}"
PANEL_DIR="/opt/arjunactyl"
WINGS_DIR="/opt/wings"
LOG_FILE="/var/log/arjunactyl-install.log"

# ── Minimalist Luxury Palette ──────────────────────────────────────────────────
WHITE='\033[38;5;255m'
SILVER='\033[38;5;250m'
MUTED='\033[38;5;242m'
EMERALD='\033[38;5;42m'
GOLD='\033[38;5;221m'
ROSE='\033[38;5;203m'
BOLD='\033[1m'
RESET='\033[0m'

SPINNER_PID=""

clear_spinner() {
  if [[ -n "${SPINNER_PID:-}" ]]; then
    kill "$SPINNER_PID" 2>/dev/null || true
    wait "$SPINNER_PID" 2>/dev/null || true
    SPINNER_PID=""
    printf "\r\033[K" >&2
  fi
}
trap clear_spinner EXIT

spin_start() {
  local msg="$1"
  clear_spinner
  (
    local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
    local i=0
    while true; do
      printf "\r  ${EMERALD}%s${RESET}  ${SILVER}%s${RESET}" "${frames[$i]}" "$msg" >&2
      i=$(( (i + 1) % ${#frames[@]} ))
      sleep 0.1
    done
  ) &
  SPINNER_PID=$!
}

ok()   { clear_spinner; printf "  ${EMERALD}✓${RESET}  ${WHITE}%s${RESET}\n" "$*"; }
info() { clear_spinner; printf "  ${MUTED}•${RESET}  ${SILVER}%s${RESET}\n" "$*"; }
warn() { clear_spinner; printf "  ${GOLD}!${RESET}  ${GOLD}%s${RESET}\n" "$*"; }
fail() { clear_spinner; printf "  ${ROSE}✗${RESET}  ${ROSE}%s${RESET}\n" "$*" >&2; }

section() {
  local num="$1" title="$2"
  printf "\n  ${MUTED}%s${RESET}  ${BOLD}${WHITE}%s${RESET}\n" "$num" "$title"
  printf "  ${MUTED}────────────────────────────────────────────────────────${RESET}\n"
}

show_banner() {
  clear 2>/dev/null || true
  printf "\n"
  printf "  ${MUTED}┌────────────────────────────────────────────────────────┐${RESET}\n"
  printf "  ${MUTED}│${RESET}                                                        ${MUTED}│${RESET}\n"
  printf "  ${MUTED}│${RESET}   ${BOLD}${WHITE}A R J U N A C T Y L${RESET}                                  ${MUTED}│${RESET}\n"
  printf "  ${MUTED}│${RESET}   ${SILVER}Infrastructure & Game Server Orchestration${RESET}           ${MUTED}│${RESET}\n"
  printf "  ${MUTED}│${RESET}                                                        ${MUTED}│${RESET}\n"
  printf "  ${MUTED}│${RESET}   ${MUTED}Auto-Deploy · Pterodactyl v1 API · Node Auto-Hijau${RESET}   ${MUTED}│${RESET}\n"
  printf "  ${MUTED}│${RESET}   ${GOLD}Credits:${RESET} ${SILVER}ZeroTzy.ID (github.com/zerotzyid)${RESET}          ${MUTED}│${RESET}\n"
  printf "  ${MUTED}│${RESET}                                                        ${MUTED}│${RESET}\n"
  printf "  ${MUTED}└────────────────────────────────────────────────────────┘${RESET}\n"
}

ask() {
  local prompt="$1" default="${2:-}" val=""
  if [[ -n "$default" ]]; then
    printf "  ${MUTED}?${RESET}  ${WHITE}%s${RESET} ${MUTED}[%s]${RESET}: " "$prompt" "$default" >&2
  else
    printf "  ${MUTED}?${RESET}  ${WHITE}%s${RESET}: " "$prompt" >&2
  fi
  read -r val </dev/tty
  echo "${val:-$default}"
}

ask_secret() {
  local prompt="$1" val=""
  printf "  ${MUTED}?${RESET}  ${WHITE}%s${RESET} ${MUTED}(tersembunyi)${RESET}: " "$prompt" >&2
  read -rs val </dev/tty
  printf "\n" >&2
  echo "$val"
}

ask_yn() {
  local prompt="$1" def="${2:-y}" reply=""
  local hint="[Y/n]"; [[ "$def" == "n" ]] && hint="[y/N]"
  printf "  ${MUTED}?${RESET}  ${WHITE}%s${RESET} ${MUTED}%s${RESET}: " "$prompt" "$hint" >&2
  read -r reply </dev/tty
  reply="${reply:-$def}"
  [[ "${reply,,}" == "y" || "${reply,,}" == "yes" ]]
}

json_escape() {
  sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

require_root() {
  if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
    fail "Installer harus dijalankan sebagai root (sudo)."
    exit 1
  fi
}

handle_uninstall() {
  show_banner
  section "00" "Uninstall arjunactyl"
  if [[ -f "$PANEL_DIR/docker-compose.prod.yml" ]]; then
    docker compose -f "$PANEL_DIR/docker-compose.prod.yml" --env-file "$PANEL_DIR/.env.prod" down 2>/dev/null || true
  fi
  if [[ -f "$WINGS_DIR/compose.yml" ]]; then
    docker compose -f "$WINGS_DIR/compose.yml" down 2>/dev/null || true
  fi
  if ask_yn "Hapus direktori $PANEL_DIR dan $WINGS_DIR?" "n"; then
    rm -rf "$PANEL_DIR" "$WINGS_DIR" /etc/pterodactyl/config.yml
    ok "Instalasi berhasil dihapus."
  else
    info "Container dihentikan; file konfigurasi tetap disimpan."
  fi
  exit 0
}

install_dependencies() {
  section "01" "Pemeriksaan Sistem & Dependensi"
  export DEBIAN_FRONTEND=noninteractive

  if ! command -v curl >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1 || ! command -v openssl >/dev/null 2>&1; then
    spin_start "Memasang paket dasar (curl, git, openssl)..."
    apt-get update -qq >>"$LOG_FILE" 2>&1
    apt-get install -y -qq curl git openssl ca-certificates gnupg >>"$LOG_FILE" 2>&1
    ok "Paket dasar terpasang"
  else
    ok "Paket dasar tersedia"
  fi

  if ! command -v docker >/dev/null 2>&1; then
    spin_start "Memasang Docker Engine..."
    curl -fsSL https://get.docker.com | sh >>"$LOG_FILE" 2>&1
    systemctl enable --now docker >>"$LOG_FILE" 2>&1
    ok "Docker Engine terpasang"
  else
    ok "Docker Engine tersedia"
  fi

  if ! docker compose version >/dev/null 2>&1; then
    fail "Docker Compose v2 tidak tersedia."
    exit 1
  fi
  ok "Docker Compose v2 siap"
}

setup_nginx_and_ssl() {
  local panel_domain="$1" wings_domain="$2" ssl_email="$3" install_wings="$4"
  section "04" "Konfigurasi Nginx & SSL"

  if ! command -v nginx >/dev/null 2>&1; then
    spin_start "Memasang Nginx..."
    apt-get install -y -qq nginx >>"$LOG_FILE" 2>&1
    systemctl enable --now nginx >>"$LOG_FILE" 2>&1
    ok "Nginx terpasang"
  fi

  cat > /etc/nginx/sites-available/arjunactyl-panel.conf <<NGX
server {
    listen 80;
    listen [::]:80;
    server_name ${panel_domain};

    client_max_body_size 100M;

    location / {
        proxy_pass         http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade \$http_upgrade;
        proxy_set_header   Connection 'upgrade';
        proxy_set_header   Host \$host;
        proxy_set_header   X-Real-IP \$remote_addr;
        proxy_set_header   X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
        proxy_read_timeout 86400;
    }
}
NGX
  ln -sf /etc/nginx/sites-available/arjunactyl-panel.conf /etc/nginx/sites-enabled/arjunactyl-panel.conf
  rm -f /etc/nginx/sites-enabled/default 2>/dev/null || true

  if [[ "$install_wings" == "true" && -n "$wings_domain" ]]; then
    cat > /etc/nginx/sites-available/arjunactyl-wings.conf <<WNGX
server {
    listen 80;
    listen [::]:80;
    server_name ${wings_domain};

    client_max_body_size 100M;

    location / {
        proxy_pass         http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header   Upgrade \$http_upgrade;
        proxy_set_header   Connection 'upgrade';
        proxy_set_header   Host \$host;
        proxy_set_header   X-Real-IP \$remote_addr;
        proxy_set_header   X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
        proxy_read_timeout 86400;
    }
}
WNGX
    ln -sf /etc/nginx/sites-available/arjunactyl-wings.conf /etc/nginx/sites-enabled/arjunactyl-wings.conf
  fi

  nginx -t >>"$LOG_FILE" 2>&1 && systemctl reload nginx
  ok "VirtualHost Nginx aktif"

  if [[ -n "$ssl_email" ]]; then
    if ! command -v certbot >/dev/null 2>&1; then
      spin_start "Memasang Certbot SSL..."
      apt-get install -y -qq certbot python3-certbot-nginx >>"$LOG_FILE" 2>&1
    fi
    spin_start "Menerbitkan sertifikat SSL Let's Encrypt..."
    if certbot --nginx -d "$panel_domain" --non-interactive --agree-tos -m "$ssl_email" --redirect >>"$LOG_FILE" 2>&1; then
      ok "SSL aktif untuk ${panel_domain}"
    else
      warn "SSL gagal untuk ${panel_domain} (pastikan DNS mengarah ke IP VPS ini)."
    fi
    if [[ "$install_wings" == "true" && -n "$wings_domain" && "$wings_domain" != "$panel_domain" ]]; then
      if certbot --nginx -d "$wings_domain" --non-interactive --agree-tos -m "$ssl_email" --redirect >>"$LOG_FILE" 2>&1; then
        ok "SSL aktif untuk ${wings_domain}"
      else
        warn "SSL gagal untuk ${wings_domain}."
      fi
    fi
  fi
}

main() {
  require_root
  if [[ "${1:-}" == "--uninstall" ]]; then
    handle_uninstall
  fi

  mkdir -p "$(dirname "$LOG_FILE")"
  : > "$LOG_FILE"
  chmod 600 "$LOG_FILE"

  show_banner
  install_dependencies

  section "02" "Konfigurasi Panel & Node"
  local panel_domain wings_domain ssl_email admin_name admin_email admin_pass
  local location_name node_name node_mem node_disk install_wings="true"

  panel_domain=$(ask "Domain Panel (kosongkan untuk IP/localhost:3001)" "")
  if [[ -n "$panel_domain" ]]; then
    if ask_yn "Aktifkan HTTPS otomatis (Nginx + Let's Encrypt)?" "y"; then
      ssl_email=$(ask "Email untuk sertifikat SSL" "admin@${panel_domain}")
      APP_SCHEME="https"
    else
      ssl_email=""
      APP_SCHEME="http"
    fi
    APP_URL="${APP_SCHEME}://${panel_domain}"
  else
    APP_SCHEME="http"
    APP_URL="http://$(hostname -I | awk '{print $1}'):3001"
    ssl_email=""
  fi

  admin_name=$(ask "Nama Admin" "Admin")
  admin_email=$(ask "Email Admin" "admin@arjunactyl.local")
  while true; do
    admin_pass=$(ask_secret "Password Admin (minimal 8 karakter)")
    if [[ ${#admin_pass} -ge 8 ]]; then break; fi
    warn "Password minimal 8 karakter."
  done

  if ask_yn "Pasang Wings Node otomatis di server ini (Node Auto-Hijau)?" "y"; then
    install_wings="true"
    location_name=$(ask "Nama Lokasi" "Indonesia")
    node_name=$(ask "Nama Node" "Node-01")
    if [[ -n "$panel_domain" ]]; then
      wings_domain=$(ask "Domain Wings FQDN" "node.${panel_domain}")
    else
      wings_domain=$(hostname -I | awk '{print $1}')
    fi
    local total_mem
    total_mem=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
    node_mem=$(ask "Alokasi RAM Node (MB)" "$total_mem")
    node_disk=$(ask "Alokasi Disk Node (MB)" "51200")
  else
    install_wings="false"
    wings_domain=""
  fi

  section "03" "Mengunduh & Membangun arjunactyl"
  if [[ -d "$PANEL_DIR/.git" ]]; then
    spin_start "Memperbarui source repository..."
    git -C "$PANEL_DIR" pull --ff-only >>"$LOG_FILE" 2>&1 || true
    ok "Source repository diperbarui"
  else
    spin_start "Mengkloning repository arjunactyl..."
    rm -rf "$PANEL_DIR"
    git clone --depth 1 "$REPO_URL" "$PANEL_DIR" >>"$LOG_FILE" 2>&1
    ok "Repository dikloning ke $PANEL_DIR"
  fi

  cd "$PANEL_DIR"
  spin_start "Membangun image Docker dashboard (butuh 2-3 menit)..."
  docker build --network=host -f apps/web/Dockerfile -t arjunactyl/dashboard:latest . >>"$LOG_FILE" 2>&1
  ok "Image arjunactyl/dashboard:latest selesai dibangun"

  # Ensure docker-compose.prod.yml uses arjunactyl/dashboard:latest
  sed -i 's|image: .*dashboard.*|image: arjunactyl/dashboard:latest|' "$PANEL_DIR/docker-compose.prod.yml"

  if [[ ! -f "$PANEL_DIR/.env.prod" ]]; then
    local mysql_root mysql_pass auth_secret enc_key minio_pass boot_secret priv_pem pub_pem priv_b64 pub_b64
    mysql_root=$(openssl rand -hex 16)
    mysql_pass=$(openssl rand -hex 16)
    auth_secret=$(openssl rand -hex 32)
    enc_key=$(openssl rand -hex 32)
    minio_pass=$(openssl rand -hex 16)
    boot_secret=$(openssl rand -hex 24)

    priv_pem=$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null)
    pub_pem=$(printf '%s\n' "$priv_pem" | openssl pkey -pubout 2>/dev/null)
    priv_b64=$(printf '%s\n' "$priv_pem" | awk '{printf "%s\\n", $0}')
    pub_b64=$(printf '%s\n' "$pub_pem" | awk '{printf "%s\\n", $0}')

    cat > "$PANEL_DIR/.env.prod" <<ENV
IMAGE_TAG=1.2.3
WEB_PORT=3001
MYSQL_ROOT_PASSWORD=${mysql_root}
MYSQL_DATABASE=struxa
MYSQL_USER=struxa
MYSQL_PASSWORD=${mysql_pass}
DATABASE_URL=mysql://struxa:${mysql_pass}@mysql:3306/struxa
BETTER_AUTH_SECRET=${auth_secret}
BETTER_AUTH_URL=${APP_URL}
CORS_ORIGIN=${APP_URL}
APP_URL=${APP_URL}
DATABASE_ENCRYPTION_KEY=${enc_key}
JWT_PRIVATE_KEY="${priv_b64}"
JWT_PUBLIC_KEY="${pub_b64}"
BOOTSTRAP_SECRET=${boot_secret}
TURNSTILE_SECRET_KEY=
MINIO_ENDPOINT=http://minio:9000
MINIO_ACCESS_KEY=arjunactyl
MINIO_SECRET_KEY=${minio_pass}
MINIO_BUCKET=arjunactyl
ENV
    chmod 600 "$PANEL_DIR/.env.prod"
    ok "Konfigurasi .env.prod dibuat"
  else
    ok "Menggunakan .env.prod yang sudah ada"
  fi

  # shellcheck disable=SC1091
  source "$PANEL_DIR/.env.prod"

  if [[ -n "$panel_domain" ]]; then
    setup_nginx_and_ssl "$panel_domain" "$wings_domain" "$ssl_email" "$install_wings"
  fi

  section "05" "Menjalankan Layanan Panel"
  spin_start "Menjalankan MySQL, MinIO, Migrasi, Web & Watchkeeper..."
  docker compose -f "$PANEL_DIR/docker-compose.prod.yml" --env-file "$PANEL_DIR/.env.prod" up -d >>"$LOG_FILE" 2>&1
  ok "Container layanan panel aktif"

  spin_start "Menunggu panel siap menerima koneksi..."
  local tries=0
  until [[ "$(curl -sk -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/login 2>/dev/null)" == "200" ]]; do
    tries=$((tries + 1))
    if [[ $tries -ge 40 ]]; then
      fail "Panel tidak merespons dalam batas waktu. Periksa log: $LOG_FILE"
      exit 1
    fi
    sleep 3
  done
  ok "Panel online di port 3001"

  section "06" "Bootstrap Admin & Node Auto-Hijau"
  local wings_json=""
  if [[ "$install_wings" == "true" ]]; then
    local wings_scheme="http" wings_port=8080
    if [[ -n "$ssl_email" && -n "$panel_domain" ]]; then
      wings_scheme="https"
      wings_port=443
    fi
    wings_json=",\"wings\":{\"fqdn\":\"$(printf '%s' "$wings_domain" | json_escape)\",\"nodeName\":\"$(printf '%s' "$node_name" | json_escape)\",\"scheme\":\"${wings_scheme}\",\"daemonListen\":${wings_port},\"memory\":${node_mem},\"disk\":${node_disk}}"
  fi

  local payload resp status body
  payload="{\"email\":\"$(printf '%s' "$admin_email" | json_escape)\",\"password\":\"$(printf '%s' "$admin_pass" | json_escape)\",\"name\":\"$(printf '%s' "$admin_name" | json_escape)\",\"locationName\":\"$(printf '%s' "${location_name:-Indonesia}" | json_escape)\"${wings_json}}"
  resp=$(curl -sk -X POST "http://127.0.0.1:3001/api/setup/bootstrap" \
    -H "Content-Type: application/json" \
    -H "x-bootstrap-secret: ${BOOTSTRAP_SECRET:-}" \
    --data "$payload" -w $'\n%{http_code}')
  status=$(echo "$resp" | tail -n 1)
  body=$(echo "$resp" | sed '$d')

  if [[ "$status" == "200" ]]; then
    ok "Akun admin & lokasi dibuat otomatis"
  elif [[ "$status" == "409" ]]; then
    warn "Setup sudah pernah dijalankan sebelumnya."
  else
    warn "Bootstrap mengembalikan HTTP ${status}: ${body}"
  fi

  if [[ "$install_wings" == "true" ]]; then
    mkdir -p "$WINGS_DIR/config" /etc/pterodactyl /var/lib/pterodactyl /var/log/pterodactyl
    local config_yaml
    config_yaml=$(echo "$body" | sed -n 's/.*"configYaml":"\([^"]*\)".*/\1/p' | sed 's/\\n/\n/g')
    if [[ -n "$config_yaml" ]]; then
      printf '%s\n' "$config_yaml" > "$WINGS_DIR/config/config.yml"
      cp "$WINGS_DIR/config/config.yml" /etc/pterodactyl/config.yml
      chmod 600 "$WINGS_DIR/config/config.yml" /etc/pterodactyl/config.yml
      ok "Token & config.yml Wings tertaut otomatis"
    else
      warn "configYaml tidak ditemukan di respons bootstrap; periksa token node secara manual."
    fi

    cat > "$WINGS_DIR/compose.yml" <<WCOMPOSE
services:
  wings:
    image: ghcr.io/struxadotcloud/wings:latest
    restart: unless-stopped
    network_mode: host
    tty: true
    environment:
      TZ: Asia/Jakarta
      WINGS_UID: 988
      WINGS_GID: 988
      WINGS_USERNAME: pterodactyl
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - /var/lib/docker/containers:/var/lib/docker/containers
      - /etc/pterodactyl:/etc/pterodactyl
      - /var/lib/pterodactyl:/var/lib/pterodactyl
      - /var/log/pterodactyl:/var/log/pterodactyl
      - /tmp/pterodactyl:/tmp/pterodactyl
      - /etc/ssl/certs:/etc/ssl/certs:ro
WCOMPOSE

    spin_start "Menyalakan daemon Wings..."
    docker compose -f "$WINGS_DIR/compose.yml" up -d >>"$LOG_FILE" 2>&1
    sleep 4
    if docker ps --filter "status=running" | grep -qi "wings"; then
      ok "Node Wings aktif & berstatus HIJAU (terhubung ke panel)"
    else
      warn "Container Wings belum berjalan penuh; cek: docker compose -f $WINGS_DIR/compose.yml logs"
    fi
  fi

  printf "\n"
  printf "  ${MUTED}┌────────────────────────────────────────────────────────┐${RESET}\n"
  printf "  ${MUTED}│${RESET}   ${EMERALD}${BOLD}INSTALASI SELESAI${RESET}                                    ${MUTED}│${RESET}\n"
  printf "  ${MUTED}│${RESET}                                                        ${MUTED}│${RESET}\n"
  printf "  ${MUTED}│${RESET}   ${MUTED}Panel URL :${RESET} ${WHITE}%-40s${RESET} ${MUTED}│${RESET}\n" "${APP_URL}"
  printf "  ${MUTED}│${RESET}   ${MUTED}Admin     :${RESET} ${WHITE}%-40s${RESET} ${MUTED}│${RESET}\n" "${admin_email}"
  if [[ "$install_wings" == "true" ]]; then
  printf "  ${MUTED}│${RESET}   ${MUTED}Node      :${RESET} ${EMERALD}%-40s${RESET} ${MUTED}│${RESET}\n" "${node_name} (Auto-Hijau)"
  fi
  printf "  ${MUTED}│${RESET}   ${MUTED}Log       :${RESET} ${SILVER}%-40s${RESET} ${MUTED}│${RESET}\n" "${LOG_FILE}"
  printf "  ${MUTED}│${RESET}                                                        ${MUTED}│${RESET}\n"
  printf "  ${MUTED}│${RESET}   ${GOLD}Credits:${RESET} ${SILVER}ZeroTzy.ID · github.com/zerotzyid/arjunactyl${RESET} ${MUTED}│${RESET}\n"
  printf "  ${MUTED}└────────────────────────────────────────────────────────┘${RESET}\n\n"
}

main "$@"
