#!/bin/sh
# ==============================================================================
# Quectel WebUI (QManager 5G V2) — Interactive Installer for RM502Q / RM520N
# https://github.com/CHIENNT97/Quectel_Webui
#
# Quick Install (SSH or ADB shell on modem):
#   curl -fsSL -o /tmp/webui-install.sh \
#     https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install.sh && \
#     sh /tmp/webui-install.sh
#
# Environment variables:
#   WEBUI_VERSION   Pin a specific release tag (default: latest release)
#   WEBUI_REPO      Override GitHub repo (default: CHIENNT97/Quectel_Webui)
#
# Flags:
#   --install       Non-interactive install / upgrade
#   --restore       Non-interactive restore original QManager UI
#   --status        Show current installation status
# ==============================================================================

PATH="/opt/bin:/opt/sbin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export PATH

GITHUB_REPO="${WEBUI_REPO:-CHIENNT97/Quectel_Webui}"
GITHUB_API="https://api.github.com/repos/${GITHUB_REPO}/releases"
QMANAGER_INSTALLER_URL="https://github.com/dr-dolomite/QManager-RM520N/raw/refs/heads/main/qmanager-installer.sh"
QMANAGER_UNINSTALLER_URL="https://github.com/dr-dolomite/QManager-RM520N/raw/refs/heads/main/scripts/uninstall_rm520n.sh"

ARCHIVE_PATH="/tmp/quectel-webui.tar.gz"
CHECKSUM_PATH="/tmp/quectel-webui_sha256sum.txt"

WWW_ROOT="/usrdata/qmanager/www"
WWW_ORIG="/usrdata/qmanager/www.orig"
WWW_NEW="/usrdata/qmanager/www.new"
WWW_PREV="/usrdata/qmanager/www.prev"
CGI_CHECK="${WWW_ROOT}/cgi-bin/quecmanager/auth/check.sh"
VERSION_FILE="${WWW_ROOT}/.webui-version"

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

# --- System Checks -----------------------------------------------------------
check_root() {
    [ "$(id -u)" -eq 0 ] || die "Vui long chay script voi quyen root (sudo / root shell)."
}

check_platform() {
    [ -d "/usrdata" ] || die "Khong tim thay thu muc /usrdata (khong phai modem Quectel Linux)."
}

get_lan_ip() {
    _ip=$(ip -4 addr show bridge0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -n 1)
    [ -n "$_ip" ] && printf "%s" "$_ip" || printf "192.168.225.1"
}

get_installed_version() {
    if [ -f "$VERSION_FILE" ]; then
        cat "$VERSION_FILE" 2>/dev/null | head -n 1
    else
        printf ""
    fi
}

# --- Downloader (curl / wget auto-detect) ------------------------------------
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
        curl) curl -fsSL --connect-timeout 15 --max-time 90 -o "$_dest" "$_url" 2>/dev/null ;;
        wget) wget -q -T 60 -O "$_dest" "$_url" 2>/dev/null ;;
    esac
    _rc=$?
    [ "$_rc" -ne 0 ] && rm -f "$_dest"
    return "$_rc"
}

fetch_release_tag() {
    _api="$1"
    _tmp="/tmp/webui_release_api.json"
    rm -f "$_tmp"
    download_file "$_api" "$_tmp" || return 1

    if command -v jq >/dev/null 2>&1; then
        case "$_api" in
            */releases|*/releases\?*)
                RELEASE_TAG=$(jq -r '.[0].tag_name // empty' "$_tmp" 2>/dev/null)
                ;;
            *)
                RELEASE_TAG=$(jq -r '.tag_name // empty' "$_tmp" 2>/dev/null)
                ;;
        esac
    else
        RELEASE_TAG=$(grep -o '"tag_name"[[:space:]]*:[[:space:]]*"[^"]*"' "$_tmp" | head -n 1 | cut -d'"' -f4)
    fi
    rm -f "$_tmp"
    [ -n "$RELEASE_TAG" ]
}

restart_lighttpd() {
    if command -v systemctl >/dev/null 2>&1; then
        systemctl restart lighttpd 2>/dev/null || true
    elif [ -x /etc/init.d/lighttpd ]; then
        /etc/init.d/lighttpd restart 2>/dev/null || true
    fi
}

# --- Backend check (auto-offer QManager install if missing) ------------------
ensure_backend() {
    if [ -x "$CGI_CHECK" ]; then
        return 0
    fi

    warn "Chua tim thay backend QManager ($CGI_CHECK)."
    warn "Quectel WebUI can nen tang QManager CGI de giao tiep voi modem."
    if [ "$NON_INTERACTIVE" = "1" ]; then
        die "Hay cai QManager truoc roi chay lai script nay."
    fi

    printf "\n  Ban co muon tai va chay bo cai QManager goc ngay bay gio khong? [y/N] "
    read -r _ans
    case "$_ans" in
        y|Y|yes|YES)
            step "Dang tai QManager installer..."
            download_file "$QMANAGER_INSTALLER_URL" /tmp/qmanager-installer.sh || die "Tai QManager installer that bai."
            if command -v bash >/dev/null 2>&1; then
                bash /tmp/qmanager-installer.sh
            else
                sh /tmp/qmanager-installer.sh
            fi
            info "Sau khi modem khoi dong lai xong, chay lai lenh cai Quectel WebUI nay."
            exit 0
            ;;
        *)
            die "Da huy cai dat. Hay cai QManager truoc."
            ;;
    esac
}

# ==============================================================================
# Action 1: Install / Upgrade
# ==============================================================================
do_install() {
    check_root
    check_platform
    resolve_downloader || die "Khong tim thay curl hoac wget. Hay cai bang: opkg update && opkg install curl"
    ensure_backend

    _cur=$(get_installed_version)
    if [ -n "$_cur" ]; then
        info "Phien ban hien tai: $_cur"
    fi

    step "Kiem tra ban phat hanh moi nhat tren GitHub (${GITHUB_REPO})..."
    RELEASE_TAG=""
    if [ -n "${WEBUI_VERSION:-}" ]; then
        info "Phien ban chi dinh: $WEBUI_VERSION"
        fetch_release_tag "${GITHUB_API}/tags/${WEBUI_VERSION}" || die "Khong tim thay release $WEBUI_VERSION tren GitHub."
    else
        fetch_release_tag "${GITHUB_API}?per_page=1" || die "Khong the lay thong tin release tu GitHub. Kiem tra ket noi mang hoac tao Release truoc."
    fi
    info "Phien ban se cai: ${RELEASE_TAG}"

    _base="https://github.com/${GITHUB_REPO}/releases/download/${RELEASE_TAG}"
    _tar_url="${_base}/quectel-webui.tar.gz"
    _sha_url="${_base}/sha256sum.txt"

    step "Dang tai quectel-webui.tar.gz (${RELEASE_TAG})..."
    rm -f "$ARCHIVE_PATH" "$CHECKSUM_PATH"
    download_file "$_tar_url" "$ARCHIVE_PATH" || die "Tai file that bai: $_tar_url"
    _sz=$(du -k "$ARCHIVE_PATH" 2>/dev/null | awk '{print $1 " KB"}')
    info "Da tai xong (${_sz})"

    # Verify SHA-256 checksum
    if download_file "$_sha_url" "$CHECKSUM_PATH" && [ -s "$CHECKSUM_PATH" ]; then
        if command -v sha256sum >/dev/null 2>&1; then
            _exp=$(awk '{print $1}' "$CHECKSUM_PATH" | head -n 1)
            _got=$(sha256sum "$ARCHIVE_PATH" | awk '{print $1}')
            if [ "$_exp" != "$_got" ]; then
                rm -f "$ARCHIVE_PATH" "$CHECKSUM_PATH"
                die "Loi kiem tra SHA-256! File tai ve co the bi hong."
            fi
            info "Da xac thuc SHA-256 hop le"
        else
            warn "Thieu lenh sha256sum, bo qua buoc kiem tra checksum."
        fi
    else
        warn "Khong co sha256sum.txt trong release, tiep tuc cai dat..."
    fi
    rm -f "$CHECKSUM_PATH"

    step "Sao luu ban QManager goc & trien khai giao dien moi..."
    if [ ! -d "$WWW_ORIG" ]; then
        cp -a "$WWW_ROOT" "$WWW_ORIG" || die "Khong the tao ban sao luu $WWW_ORIG"
        info "Da sao luu giao dien goc tai $WWW_ORIG"
    else
        info "Giu nguyen ban sao luu goc tai $WWW_ORIG"
    fi

    rm -rf "$WWW_NEW" "$WWW_PREV"
    mkdir -p "$WWW_NEW"
    tar -xzf "$ARCHIVE_PATH" -C "$WWW_NEW" || die "Giai nen that bai!"
    [ -f "$WWW_NEW/index.html" ] || die "File nen khong chua index.html hop le!"

    # Preserve CGI backend and locale packs with exact execute permissions
    cp -a "$WWW_ROOT/cgi-bin" "$WWW_NEW/" || die "Khong the sao chep cgi-bin!"
    if [ -d "$WWW_ROOT/locales-packs" ]; then
        cp -a "$WWW_ROOT/locales-packs" "$WWW_NEW/"
    fi

    printf "%s\n" "$RELEASE_TAG" > "$WWW_NEW/.webui-version"

    # Normalize static permissions while skipping cgi-bin
    find "$WWW_NEW" -path "$WWW_NEW/cgi-bin" -prune -o -type d -exec chmod 755 {} +
    find "$WWW_NEW" -path "$WWW_NEW/cgi-bin" -prune -o -type f -exec chmod 644 {} +

    [ -x "$WWW_NEW/cgi-bin/quecmanager/auth/check.sh" ] || die "Kiem tra quyen thuc thi cgi-bin that bai!"

    # Atomic swap
    mv "$WWW_ROOT" "$WWW_PREV" || die "Loi hoan doi thu muc web!"
    mv "$WWW_NEW" "$WWW_ROOT" || {
        mv "$WWW_PREV" "$WWW_ROOT" 2>/dev/null || true
        die "Loi hoan doi thu muc web — da khoi phuc lai trang thai cu."
    }
    rm -rf "$WWW_PREV" "$ARCHIVE_PATH"
    sync

    step "Khoi dong lai lighttpd..."
    restart_lighttpd

    _ip=$(get_lan_ip)
    printf "\n"
    info "${GREEN}${BOLD}CAI DAT THANH CONG Quectel WebUI ${RELEASE_TAG}!${NC}"
    info "Truy cap ngay: ${CYAN}https://${_ip}/${NC}  (nhan Ctrl + F5 neu trinh duyet con cache cu)"
    info "Dung luong /usrdata/qmanager/www: $(du -sh "$WWW_ROOT" 2>/dev/null | awk '{print $1}')"
    printf "\n"
}

# ==============================================================================
# Action 2: Restore Original QManager UI
# ==============================================================================
do_restore() {
    check_root
    check_platform

    [ -d "$WWW_ORIG" ] || die "Khong tim thay ban sao luu goc tai $WWW_ORIG."

    if [ "$NON_INTERACTIVE" != "1" ]; then
        printf "\n  Khoi phuc lai giao dien QManager goc tu %s? [y/N] " "$WWW_ORIG"
        read -r _ans
        case "$_ans" in y|Y|yes|YES) ;; *) printf "\n  Da huy.\n\n"; return ;; esac
    fi

    step "Dang khoi phuc giao dien QManager goc..."
    rm -rf "$WWW_NEW" "$WWW_PREV"
    cp -a "$WWW_ORIG" "$WWW_NEW" || die "Sao chep ban goc that bai."
    # Always keep the latest live cgi-bin in case backend was updated
    if [ -d "$WWW_ROOT/cgi-bin" ]; then
        rm -rf "$WWW_NEW/cgi-bin"
        cp -a "$WWW_ROOT/cgi-bin" "$WWW_NEW/"
    fi

    mv "$WWW_ROOT" "$WWW_PREV"
    mv "$WWW_NEW" "$WWW_ROOT"
    rm -rf "$WWW_PREV"
    sync

    restart_lighttpd
    printf "\n"
    info "${GREEN}${BOLD}Da khoi phuc giao dien QManager goc thanh cong!${NC}"
    info "Truy cap: ${CYAN}https://$(get_lan_ip)/${NC} (nhan Ctrl + F5)"
    printf "\n"
}

# ==============================================================================
# Action 3: Full Uninstall (QManager + Quectel WebUI)
# ==============================================================================
do_uninstall() {
    check_root
    check_platform
    resolve_downloader || die "Khong tim thay curl hoac wget de tai script go cai dat."

    _flags="--force"
    if [ "$NON_INTERACTIVE" != "1" ]; then
        printf "\n"
        warn "Thao tac nay se GO SACH toan bo QManager + Quectel WebUI khoi card!"
        warn "Entware (/opt) duoc giu nguyen."
        printf "\n  Ban co chac chan muon go bo hoan toan khong? [y/N] "
        read -r _ans
        case "$_ans" in y|Y|yes|YES) ;; *) printf "\n  Da huy.\n\n"; return ;; esac

        printf "  Xoa luon mat khau & cau hinh (/etc/qmanager --purge)? [y/N] "
        read -r _pans
        case "$_pans" in y|Y|yes|YES) _flags="--force --purge" ;; esac
    else
        [ "${PURGE_MODE:-0}" = "1" ] && _flags="--force --purge"
    fi

    step "Dang tai script go cai dat chuan (uninstall_rm520n.sh)..."
    rm -f /tmp/uninstall_rm520n.sh
    download_file "$QMANAGER_UNINSTALLER_URL" /tmp/uninstall_rm520n.sh || die "Tai uninstall_rm520n.sh that bai."
    chmod +x /tmp/uninstall_rm520n.sh

    step "Dang go cai dat QManager + Quectel WebUI..."
    rm -rf "$WWW_ORIG" "$WWW_PREV" "$WWW_NEW" /usrdata/qmanager/www.v2
    if command -v bash >/dev/null 2>&1; then
        bash /tmp/uninstall_rm520n.sh $_flags
    else
        sh /tmp/uninstall_rm520n.sh $_flags
    fi
    rm -f /tmp/uninstall_rm520n.sh
}

# ==============================================================================
# Action 4: Show Status
# ==============================================================================
do_status() {
    _ver=$(get_installed_version)
    _ip=$(get_lan_ip)
    printf "\n"
    info "Repo:           ${GITHUB_REPO}"
    info "Dia chi Web:    https://${_ip}/"
    if [ -x "$CGI_CHECK" ]; then
        info "QManager CGI:   San sang"
    else
        warn "QManager CGI:   Chua cai dat"
    fi
    if [ -n "$_ver" ]; then
        info "Quectel WebUI:  Da cai (${_ver})"
    else
        info "Quectel WebUI:  Chua cai (dang dung giao dien goc)"
    fi
    if [ -d "$WWW_ORIG" ]; then
        info "Sao luu goc:    Co (${WWW_ORIG})"
    else
        info "Sao luu goc:    Chua tao"
    fi
    printf "\n"
}

# ==============================================================================
# Banner & Interactive Menu
# ==============================================================================
show_banner() {
    printf "\n"
    printf "  ${CYAN}${BOLD}======================================================${NC}\n"
    printf "  ${BOLD}   Quectel WebUI — QManager 5G V2 Installer${NC}\n"
    printf "  ${DIM}   https://github.com/${GITHUB_REPO}${NC}\n"
    printf "  ${CYAN}${BOLD}======================================================${NC}\n"
}

NON_INTERACTIVE=0
PURGE_MODE=0
case "${1:-}" in
    --install|-i)
        NON_INTERACTIVE=1
        show_banner
        do_install
        exit 0
        ;;
    --restore|-r)
        NON_INTERACTIVE=1
        show_banner
        do_restore
        exit 0
        ;;
    --uninstall|-u)
        NON_INTERACTIVE=1
        [ "${2:-}" = "--purge" ] && PURGE_MODE=1
        show_banner
        do_uninstall
        exit 0
        ;;
    --status|-s)
        show_banner
        do_status
        exit 0
        ;;
esac

show_banner
do_status
printf "  ${BOLD}Chon thao tac:${NC}\n"
printf "    ${CYAN}[1]${NC} Cai dat / Cap nhat Quectel WebUI (moi nhat tu GitHub)\n"
printf "    ${CYAN}[2]${NC} Chi go WebUI V2 -> quay ve giao dien QManager goc\n"
printf "    ${YELLOW}[3]${NC} Go sach hoan toan QManager + WebUI khoi card\n"
printf "    ${CYAN}[4]${NC} Kiem tra trang thai\n"
printf "    ${CYAN}[0]${NC} Thoat\n\n"
printf "  Nhap lua chon [1]: "
read -r _choice
[ -z "$_choice" ] && _choice="1"

case "$_choice" in
    1) do_install ;;
    2) do_restore ;;
    3) do_uninstall ;;
    4) do_status ;;
    0|q|Q) printf "\n  Tam biet!\n\n" ;;
    *) err "Lua chon khong hop le: $_choice"; exit 1 ;;
esac
