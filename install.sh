#!/bin/sh
# ==============================================================================
# Quectel 5G Standalone WebUI (qwebui) — Direct Modem Installer (SSH / ADB Shell)
# 100% Independent Single ARMv7 Binary — Zero Entware / lighttpd / QManager needed!
# https://github.com/CHIENNT97/Quectel_Webui
#
# Quick Install (SSH or ADB shell on modem with Internet):
#   curl -fsSL -o /tmp/qwebui-install.sh \
#     https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh && \
#     sh /tmp/qwebui-install.sh
#
# Flags:
#   --install          Non-interactive install / upgrade
#   --reset-password   Clear admin web password
#   --uninstall        Non-interactive clean uninstall
#   --status           Show installation status
# ==============================================================================

PATH="/opt/bin:/opt/sbin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export PATH

GITHUB_REPO="${WEBUI_REPO:-CHIENNT97/Quectel_Webui}"
GITHUB_API="https://api.github.com/repos/${GITHUB_REPO}/releases"

DATA_DIR="/usrdata/qwebui"
BIN_PATH="${DATA_DIR}/qwebui"
CFG_PATH="${DATA_DIR}/config.json"
UNIT_PATH="/etc/systemd/system/qwebui.service"
TMP_BIN="/tmp/qwebui-armv7"
TMP_SHA="/tmp/qwebui_sha256sum.txt"

# --- Colors ------------------------------------------------------------------
if [ -t 1 ]; then
    BOLD='\033[1m'
    DIM='\033[2m'
    RED='\033[0;31m'
    GREEN='\033[0;32m'
    YELLOW='\033[1;33m'
    CYAN='\033[0;36m'
    NC='\033[0m'
else
    BOLD='' DIM='' RED='' GREEN='' YELLOW='' CYAN='' NC=''
fi

info() { printf "  ${GREEN}*${NC}  %s\n" "$1"; }
warn() { printf "  ${YELLOW}!${NC}  %s\n" "$1"; }
err()  { printf "  ${RED}x${NC}  %s\n" "$1"; }
step() { printf "\n  ${CYAN}>${NC}  ${BOLD}%s${NC}\n" "$1"; }
die()  { err "$1"; exit 1; }

check_root() {
    [ "$(id -u)" -eq 0 ] || die "Vui long chay script voi quyen root."
}

check_platform() {
    [ -d "/usrdata" ] || die "Khong tim thay thu muc /usrdata (khong phai modem Quectel Linux)."
}

get_lan_ip() {
    _ip=$(ip -4 addr show bridge0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -n 1)
    [ -n "$_ip" ] && printf "%s" "$_ip" || printf "192.168.225.1"
}

_DL_TOOL=""
resolve_downloader() {
    if [ -z "$_DL_TOOL" ]; then
        if command -v curl >/dev/null 2>&1; then
            _DL_TOOL="curl"
        elif command -v wget >/dev/null 2>&1; then
            _DL_TOOL="wget"
        else
            _DL_TOOL="none"
        fi
    fi
    [ "$_DL_TOOL" != "none" ]
}

download_file() {
    _url="$1"
    _dest="$2"
    resolve_downloader || return 1
    case "$_DL_TOOL" in
        curl) curl -fsSL --connect-timeout 15 --max-time 120 -o "$_dest" "$_url" 2>/dev/null ;;
        wget) wget -q -T 90 -O "$_dest" "$_url" 2>/dev/null ;;
    esac
    _rc=$?
    [ "$_rc" -ne 0 ] && rm -f "$_dest"
    return "$_rc"
}

fetch_release_tag() {
    _api="$1"
    _tmp="/tmp/qwebui_release_api.json"
    rm -f "$_tmp"
    download_file "$_api" "$_tmp" || return 1
    RELEASE_TAG=$(grep -o '"tag_name"[[:space:]]*:[[:space:]]*"[^"]*"' "$_tmp" | head -n 1 | cut -d'"' -f4)
    rm -f "$_tmp"
    [ -n "$RELEASE_TAG" ]
}

# ==============================================================================
# Action 1: Standalone Install / Upgrade
# ==============================================================================
do_install() {
    check_root
    check_platform
    if [ -s "$TMP_BIN" ] && [ "${WEBUI_USE_PUSHED:-0}" = "1" ]; then
        info "Dung file qwebui-armv7 da day san tu may tinh ($TMP_BIN)"
        _pushed=1
    else
        _pushed=0
        resolve_downloader || die "Card chua co curl/wget (hoac khong co mang). Dung lenh ADB tren Windows (xem README)."
    fi

    _free_kb=$(df -k /usrdata 2>/dev/null | awk 'NR==2 {print $4}')
    if [ -n "$_free_kb" ] && [ "$_free_kb" -lt 10240 ]; then
        die "Bo nho /usrdata con qua it (${_free_kb} KB). Can toi thieu 10 MB trong."
    fi

    RELEASE_TAG="local"
    if [ "$_pushed" = "0" ]; then
    step "Kiem tra ban phat hanh moi nhat tren GitHub (${GITHUB_REPO})..."
    RELEASE_TAG=""
    if [ -n "${WEBUI_VERSION:-}" ]; then
        fetch_release_tag "${GITHUB_API}/tags/${WEBUI_VERSION}" || die "Khong tim thay release ${WEBUI_VERSION}."
    else
        fetch_release_tag "${GITHUB_API}?per_page=1" || die "Khong lay duoc thong tin release tu GitHub. Kiem tra ket noi mang."
    fi
    info "Phien ban se cai: ${RELEASE_TAG}"

    _base="https://github.com/${GITHUB_REPO}/releases/download/${RELEASE_TAG}"
    rm -f "$TMP_BIN" "$TMP_SHA"

    step "Dang tai qwebui-armv7 (${RELEASE_TAG})..."
    download_file "${_base}/qwebui-armv7" "$TMP_BIN" || die "Tai qwebui-armv7 that bai."
    _sz=$(du -m "$TMP_BIN" 2>/dev/null | awk '{print $1 " MB"}')
    info "Da tai xong (${_sz})"

    if download_file "${_base}/sha256sum.txt" "$TMP_SHA" && [ -s "$TMP_SHA" ]; then
        if command -v sha256sum >/dev/null 2>&1; then
            _exp=$(awk '{print $1}' "$TMP_SHA" | head -n 1)
            _got=$(sha256sum "$TMP_BIN" | awk '{print $1}')
            if [ "$_exp" != "$_got" ]; then
                rm -f "$TMP_BIN" "$TMP_SHA"
                die "Loi kiem tra SHA-256! File tai ve khong khop."
            fi
            info "Da xac thuc SHA-256 hop le"
        fi
    fi
    rm -f "$TMP_SHA"
    fi

    step "Cai dat dich vu doc lap qwebui.service..."
    systemctl stop qwebui 2>/dev/null || true
    killall qwebui 2>/dev/null || true

    # Stop & disable conflicting port 80/443 or /dev/smd11 services if present
    _conflicts="lighttpd qmanager-poller qmanager-ping qmanager-sites qmanager-console qmanager-firewall-watch qmanager-firewall qmanager-watchcat qmanager-tower-failover qmanager-atd qmanager-ttl qmanager-mtu qmanager-sms-storage qmanager-setup simpleadmin"
    for _svc in $_conflicts; do
        if systemctl is-active "$_svc" >/dev/null 2>&1 || [ -L "/lib/systemd/system/multi-user.target.wants/${_svc}.service" ] || [ -L "/etc/systemd/system/multi-user.target.wants/${_svc}.service" ]; then
            systemctl stop "$_svc" 2>/dev/null || true
            systemctl disable "$_svc" 2>/dev/null || true
            rm -f "/lib/systemd/system/multi-user.target.wants/${_svc}.service" 2>/dev/null || true
            rm -f "/etc/systemd/system/multi-user.target.wants/${_svc}.service" 2>/dev/null || true
        fi
    done
    killall lighttpd 2>/dev/null || true

    mkdir -p "$DATA_DIR"
    # Unit must live in the rootfs (/lib/systemd/system): /etc is mounted after systemd starts on RM520N.
    RW_REMOUNTED=0
    UNIT_DIR="/lib/systemd/system"
    if ! touch "$UNIT_DIR/.qw" 2>/dev/null; then
        mount -o remount,rw / 2>/dev/null && RW_REMOUNTED=1
    fi
    if touch "$UNIT_DIR/.qw" 2>/dev/null; then
        rm -f "$UNIT_DIR/.qw"
    else
        UNIT_DIR="/etc/systemd/system"
    fi
    UNIT_PATH="$UNIT_DIR/qwebui.service"
    mkdir -p "$UNIT_DIR/multi-user.target.wants"
    rm -f /etc/systemd/system/qwebui.service /etc/systemd/system/multi-user.target.wants/qwebui.service
    chmod 755 "$TMP_BIN"
    mv -f "$TMP_BIN" "$BIN_PATH"
    sync

    cat > "$UNIT_PATH" << 'EOF'
[Unit]
Description=Quectel 5G Standalone WebUI (qwebui)
After=network.target

[Service]
Type=simple
ExecStart=/usrdata/qwebui/qwebui -data /usrdata/qwebui
Restart=always
RestartSec=3
LimitNOFILE=4096

[Install]
WantedBy=multi-user.target
EOF

    ln -sf "$UNIT_PATH" "$UNIT_DIR/multi-user.target.wants/qwebui.service"
    sync
    [ "$RW_REMOUNTED" = "1" ] && mount -o remount,ro / 2>/dev/null
    systemctl daemon-reload
    systemctl enable qwebui 2>/dev/null || true
    systemctl restart qwebui

    sleep 2
    systemctl is-active qwebui >/dev/null 2>&1 || die "qwebui khong the khoi chay. Kiem tra: journalctl -u qwebui -n 20"

    _ip=$(get_lan_ip)
    _ver=$("$BIN_PATH" --version 2>/dev/null || echo "$RELEASE_TAG")
    printf "\n"
    info "${GREEN}${BOLD}CAI DAT THANH CONG Quectel 5G Standalone WebUI (${_ver})!${NC}"
    info "Truy cap ngay: ${CYAN}https://${_ip}/${NC}"
    if [ ! -f "$CFG_PATH" ] || ! grep -q '"password_hash": "[0-9a-f]' "$CFG_PATH" 2>/dev/null; then
        info "Lan dau su dung: Mo Web va dat mat khau quan tri moi."
    fi
    printf "\n"
}

# ==============================================================================
# Action 2: Reset Web Admin Password
# ==============================================================================
do_reset_password() {
    check_root
    [ -x "$BIN_PATH" ] || die "Quectel WebUI chua duoc cai dat."
    step "Dat lai mat khau quan tri Web..."
    "$BIN_PATH" -data "$DATA_DIR" --reset-password
    systemctl restart qwebui 2>/dev/null || true
    info "Da xoa mat khau cu! Mo https://$(get_lan_ip)/#/login de tao mat khau moi."
    printf "\n"
}

# ==============================================================================
# Action 3: Clean Uninstall
# ==============================================================================
do_uninstall() {
    check_root
    check_platform

    if [ "$NON_INTERACTIVE" != "1" ]; then
        printf "\n"
        warn "Thao tac nay se GO SACH Quectel WebUI Standalone (/usrdata/qwebui va dich vu qwebui)."
        printf "\n  Ban co chac chan muon go cai dat khong? [y/N] "
        read -r _ans
        case "$_ans" in y|Y|yes|YES) ;; *) printf "\n  Da huy.\n\n"; return ;; esac
    fi

    step "Dang go cai dat sach Quectel WebUI..."
    systemctl stop qwebui 2>/dev/null || true
    systemctl disable qwebui 2>/dev/null || true
    killall qwebui 2>/dev/null || true

    RW_REMOUNTED=0
    if ! touch /lib/systemd/system/.qw 2>/dev/null; then mount -o remount,rw / 2>/dev/null && RW_REMOUNTED=1; fi
    rm -f /lib/systemd/system/.qw
    rm -f /etc/systemd/system/qwebui.service \
          /etc/systemd/system/multi-user.target.wants/qwebui.service \
          /lib/systemd/system/qwebui.service \
          /lib/systemd/system/multi-user.target.wants/qwebui.service
    sync
    [ "$RW_REMOUNTED" = "1" ] && mount -o remount,ro / 2>/dev/null
    systemctl daemon-reload 2>/dev/null || true

    for _bin in iptables ip6tables; do
        if command -v "$_bin" >/dev/null 2>&1; then
            "$_bin" -D INPUT -j QWEBUI_FW 2>/dev/null || true
            "$_bin" -F QWEBUI_FW 2>/dev/null || true
            "$_bin" -X QWEBUI_FW 2>/dev/null || true
            for _ch in QWEBUI_TTL QWEBUI_HL; do
                "$_bin" -t mangle -D POSTROUTING ! -o lo -j "$_ch" 2>/dev/null || true
                "$_bin" -t mangle -D PREROUTING ! -i lo -j "$_ch" 2>/dev/null || true
                "$_bin" -t mangle -F "$_ch" 2>/dev/null || true
                "$_bin" -t mangle -X "$_ch" 2>/dev/null || true
            done
        fi
    done

    if [ -f /etc/data/dnsmasq.conf ] && grep -q "# BEGIN QWEBUI-DNS" /etc/data/dnsmasq.conf 2>/dev/null; then
        sed '/# BEGIN QWEBUI-DNS/,/# END QWEBUI-DNS/d' /etc/data/dnsmasq.conf > /tmp/dnsmasq.clean && mv /tmp/dnsmasq.clean /etc/data/dnsmasq.conf
        killall -HUP dnsmasq 2>/dev/null || true
    fi

    rm -rf "$DATA_DIR"
    sync
    printf "\n"
    info "${GREEN}${BOLD}Da go cai dat hoan toan Quectel WebUI khoi card!${NC}"
    printf "\n"
}

# ==============================================================================
# Action 4: Show Status
# ==============================================================================
do_status() {
    _ip=$(get_lan_ip)
    _free_mb=$(df -m /usrdata 2>/dev/null | awk 'NR==2 {print $4}')
    printf "\n"
    info "Repo:            ${GITHUB_REPO}"
    info "Dia chi Web:     https://${_ip}/"
    info "Trong /usrdata:  ${_free_mb:-?} MB"
    if [ -x "$BIN_PATH" ]; then
        _ver=$("$BIN_PATH" --version 2>/dev/null || echo "unknown")
        _st=$(systemctl is-active qwebui 2>/dev/null || echo "inactive")
        info "Quectel WebUI:   Da cai (${_ver})"
        info "Dich vu qwebui:  ${_st}"
        if [ -f "$CFG_PATH" ] && grep -q '"password_hash": "[0-9a-f]' "$CFG_PATH" 2>/dev/null; then
            info "Mat khau Web:    Da thiet lap"
        else
            warn "Mat khau Web:    Chua thiet lap (mo Web de tao lan dau)"
        fi
    else
        warn "Quectel WebUI:   Chua cai dat"
    fi
    printf "\n"
}

show_banner() {
    printf "\n"
    printf "  ${CYAN}${BOLD}==========================================================${NC}\n"
    printf "  ${BOLD}   Quectel 5G WebUI (Standalone) — Direct Installer${NC}\n"
    printf "  ${DIM}   100%% Doc lap | 1 File ARMv7 | https://github.com/${GITHUB_REPO}${NC}\n"
    printf "  ${CYAN}${BOLD}==========================================================${NC}\n"
}

NON_INTERACTIVE=0
case "${1:-}" in
    --install|-i)
        NON_INTERACTIVE=1; show_banner; do_install; exit 0 ;;
    --reset-password|-p)
        NON_INTERACTIVE=1; show_banner; do_reset_password; exit 0 ;;
    --uninstall|-u)
        NON_INTERACTIVE=1; show_banner; do_uninstall; exit 0 ;;
    --status|-s)
        show_banner; do_status; exit 0 ;;
esac

show_banner
do_status
printf "  ${BOLD}Chon thao tac:${NC}\n"
printf "    ${CYAN}[1]${NC} Cai dat / Cap nhat Quectel WebUI (Doc lap 100%%)\n"
printf "    ${CYAN}[2]${NC} Dat lai mat khau quan tri Web\n"
printf "    ${YELLOW}[3]${NC} Go cai dat sach Quectel WebUI khoi card\n"
printf "    ${CYAN}[4]${NC} Kiem tra trang thai\n"
printf "    ${CYAN}[0]${NC} Thoat\n\n"
printf "  Nhap lua chon [1]: "
read -r _choice
[ -z "$_choice" ] && _choice="1"

case "$_choice" in
    1) do_install ;;
    2) do_reset_password ;;
    3) do_uninstall ;;
    4) do_status ;;
    0|q|Q) printf "\n  Tam biet!\n\n" ;;
    *) err "Lua chon khong hop le: $_choice"; exit 1 ;;
esac
