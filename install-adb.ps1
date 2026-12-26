# ==============================================================================
# Quectel 5G Standalone WebUI (qwebui) — Windows ADB 1-Line Installer
# 100% Independent Single ARMv7 Binary — Zero Entware / lighttpd / QManager needed!
# https://github.com/CHIENNT97/Quectel_Webui
#
# Quick Install (Windows PowerShell):
#   irm https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install-adb.ps1 | iex
#
# Local / Automation flags:
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action install
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action install -LocalBinary .\build\qwebui-armv7
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action reset-password
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action uninstall
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action status
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Version v2.0.0
# ==============================================================================

param(
    [ValidateSet("", "install", "reset-password", "uninstall", "status")]
    [string]$Action = $(if ($env:WEBUI_ACTION) { $env:WEBUI_ACTION } else { "" }),
    [string]$LocalBinary = $env:WEBUI_LOCAL_BINARY,
    [string]$Version = $env:WEBUI_VERSION,
    [string]$Repo = $(if ($env:WEBUI_REPO) { $env:WEBUI_REPO } else { "CHIENNT97/Quectel_Webui" })
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

function Write-Info($msg) { Write-Host "  *  $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Host "  !  $msg" -ForegroundColor Yellow }
function Write-Err($msg)  { Write-Host "  x  $msg" -ForegroundColor Red }
function Write-Step($msg) { Write-Host "`n  >  $msg" -ForegroundColor Cyan }

function Show-Banner {
    Write-Host ""
    Write-Host "  ==========================================================" -ForegroundColor Cyan
    Write-Host "     Quectel 5G WebUI (Standalone) - ADB Installer" -ForegroundColor White
    Write-Host "     100% Doc lap | 1 File ARMv7 | Khong can Entware/SIM" -ForegroundColor DarkCyan
    Write-Host "     https://github.com/$Repo" -ForegroundColor DarkGray
    Write-Host "  ==========================================================" -ForegroundColor Cyan
}

function Assert-AdbDevice {
    if (-not (Get-Command adb -ErrorAction SilentlyContinue)) {
        throw "Khong tim thay lenh 'adb'. Hay cai Android Platform Tools va them vao PATH."
    }
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $raw = @(& adb devices)
    $ErrorActionPreference = $prev
    $connected = @($raw | Where-Object { $_ -match "\tdevice$" })
    if ($connected.Count -eq 0) {
        throw "Khong tim thay modem qua ADB. Hay cam cap USB (bat ADB tren card) va kiem tra 'adb devices'."
    }
    $serial = ($connected[0] -split "\t")[0].Trim()
    Write-Info "Da ket noi modem ADB: $serial"
}

function Invoke-AdbScript([string]$ScriptBody) {
    $tmpLocal = Join-Path $env:TEMP ("qwebui-adb-" + [guid]::NewGuid().ToString("N").Substring(0, 8) + ".sh")
    $tmpRemote = "/tmp/qwebui-adb-run.sh"
    $prev = $ErrorActionPreference
    try {
        $lf = $ScriptBody -replace "`r`n", "`n"
        [System.IO.File]::WriteAllText($tmpLocal, $lf, (New-Object System.Text.UTF8Encoding($false)))
        $ErrorActionPreference = "Continue"
        $pushOut = & adb push $tmpLocal $tmpRemote 2>&1
        $pushRc = $LASTEXITCODE
        if ($pushRc -ne 0) {
            throw "adb push script that bai: $pushOut"
        }
        & adb shell "sh $tmpRemote" | Out-Host
        $rc = $LASTEXITCODE
        $null = & adb shell "rm -f $tmpRemote" 2>&1
        return $rc
    } finally {
        $ErrorActionPreference = $prev
        Remove-Item -Force -ErrorAction SilentlyContinue $tmpLocal
    }
}

function Invoke-WebuiStatus {
    Assert-AdbDevice
    Write-Host ""
    $rc = Invoke-AdbScript @'
#!/bin/sh
BIN="/usrdata/qwebui/qwebui"
CFG="/usrdata/qwebui/config.json"
IP=$(ip -4 addr show bridge0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -n 1)
[ -z "$IP" ] && IP="192.168.225.1"
FREE_MB=$(df -m /usrdata 2>/dev/null | awk 'NR==2 {print $4}')
echo "  *  Dia chi Web:     https://${IP}/"
echo "  *  Bo nho /usrdata: Con trong ${FREE_MB:-?} MB"
if [ -x "$BIN" ]; then
  VER=$("$BIN" --version 2>/dev/null || echo "unknown")
  echo "  *  Quectel WebUI:   Da cai (${VER})"
  STATE=$(systemctl is-active qwebui 2>/dev/null || echo "inactive")
  echo "  *  Dich vu qwebui:  ${STATE}"
  PID=$(pidof qwebui 2>/dev/null | awk '{print $1}')
  if [ -n "$PID" ] && [ -f "/proc/$PID/status" ]; then
    RSS=$(awk '/VmRSS:/ {print $2 " " $3}' "/proc/$PID/status" 2>/dev/null)
    [ -n "$RSS" ] && echo "  *  RAM dang dung:   ${RSS}"
  fi
  if [ -f "$CFG" ] && grep -q '"password_hash": "[0-9a-f]' "$CFG" 2>/dev/null; then
    echo "  *  Mat khau Web:    Da thiet lap"
  else
    echo "  !  Mat khau Web:    Chua thiet lap (mo Web de tao lan dau)"
  fi
else
  echo "  !  Quectel WebUI:   Chua cai dat (card trang san sang cai 1 buoc!)"
fi
'@
    if ($rc -ne 0) { throw "Kiem tra trang thai that bai." }
    Write-Host ""
}

function Invoke-WebuiInstall {
    Assert-AdbDevice

    $tmpBin = Join-Path $env:TEMP "qwebui-armv7"
    $tmpSha = Join-Path $env:TEMP "qwebui_sha256sum.txt"
    $usingLocal = $false
    $tag = "local"

    try {
        if ($LocalBinary) {
            if (-not (Test-Path $LocalBinary)) {
                throw "Khong tim thay file binary cuc bo: $LocalBinary"
            }
            $tmpBin = (Resolve-Path $LocalBinary).Path
            $usingLocal = $true
            $mb = [math]::Round((Get-Item $tmpBin).Length / 1MB, 2)
            Write-Step "Su dung file binary cuc bo ($mb MB): $tmpBin"
        } else {
            Remove-Item -Force -ErrorAction SilentlyContinue $tmpBin, $tmpSha
            Write-Step "Lay thong tin ban phat hanh moi nhat tu GitHub ($Repo)..."
            $headers = @{ "User-Agent" = "Quectel-WebUI-Standalone-Installer" }
            $release = $null
            if ($Version) {
                $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/tags/$Version" -Headers $headers -TimeoutSec 20
            } else {
                $list = @(Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases?per_page=1" -Headers $headers -TimeoutSec 20)
                if ($list.Count -gt 0) { $release = $list[0] }
            }

            if (-not $release -or -not $release.tag_name) {
                throw "Chua co Release nao tren GitHub ($Repo). Hay push len main de GitHub Actions tu dong build."
            }

            $tag = [string]$release.tag_name
            Write-Info "Phien ban se cai: $tag"

            $baseUrl = "https://github.com/$Repo/releases/download/$tag"
            $binUrl = "$baseUrl/qwebui-armv7"
            $shaUrl = "$baseUrl/sha256sum.txt"

            Write-Step "Dang tai qwebui-armv7 ($tag) ve may tinh..."
            Invoke-WebRequest -Uri $binUrl -OutFile $tmpBin -Headers $headers -UseBasicParsing -TimeoutSec 120
            $mb = [math]::Round((Get-Item $tmpBin).Length / 1MB, 2)
            Write-Info "Da tai xong ($mb MB)"

            try {
                Invoke-WebRequest -Uri $shaUrl -OutFile $tmpSha -Headers $headers -UseBasicParsing -TimeoutSec 20
                $expected = ((Get-Content $tmpSha -First 1) -split "\s+")[0].Trim().ToLowerInvariant()
                $actual = (Get-FileHash -Path $tmpBin -Algorithm SHA256).Hash.ToLowerInvariant()
                if ($expected -and ($expected -ne $actual)) {
                    throw "Loi SHA-256 khong khop! Expected=$expected Got=$actual"
                }
                Write-Info "Da xac thuc SHA-256 hop le"
            } catch {
                if ($_.Exception.Message -like "Loi SHA-256*") { throw }
                Write-Warn "Bo qua kiem tra sha256sum.txt (khong tim thay trong release)."
            }
        }

        Write-Step "Day qwebui-armv7 len modem qua ADB (khong can mang tren card)..."
        $prev = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        & adb push $tmpBin /tmp/qwebui-armv7
        $pushRc = $LASTEXITCODE
        $ErrorActionPreference = $prev
        if ($pushRc -ne 0) { throw "adb push qwebui-armv7 that bai." }

        Write-Step "Cai dat dich vu doc lap qwebui.service va khoi chay..."
        $installScript = @'
#!/bin/sh
set -e

DATA_DIR="/usrdata/qwebui"
BIN_PATH="${DATA_DIR}/qwebui"
UNIT_PATH="/etc/systemd/system/qwebui.service"
TMP_BIN="/tmp/qwebui-armv7"

[ -f "$TMP_BIN" ] || { echo "  x  Khong tim thay $TMP_BIN"; exit 1; }

# Check free space on /usrdata (need >= 10 MB)
FREE_KB=$(df -k /usrdata 2>/dev/null | awk 'NR==2 {print $4}')
if [ -n "$FREE_KB" ] && [ "$FREE_KB" -lt 10240 ]; then
  echo "  x  Bo nho /usrdata con qua it (${FREE_KB} KB). Can toi thieu 10 MB trong."
  rm -f "$TMP_BIN"
  exit 1
fi

# Stop existing qwebui if upgrading
systemctl stop qwebui 2>/dev/null || true
killall qwebui 2>/dev/null || true

# Cleanly stop & disable conflicting port 80/443 or /dev/smd11 services if present
CONFLICTS="lighttpd qmanager-poller qmanager-ping qmanager-sites qmanager-console qmanager-firewall-watch qmanager-firewall qmanager-watchcat qmanager-tower-failover qmanager-atd qmanager-ttl qmanager-mtu qmanager-sms-storage qmanager-setup simpleadmin"
STOPPED_ANY=0
for svc in $CONFLICTS; do
  if systemctl is-active "$svc" >/dev/null 2>&1 || [ -L "/lib/systemd/system/multi-user.target.wants/${svc}.service" ] || [ -L "/etc/systemd/system/multi-user.target.wants/${svc}.service" ]; then
    systemctl stop "$svc" 2>/dev/null || true
    systemctl disable "$svc" 2>/dev/null || true
    rm -f "/lib/systemd/system/multi-user.target.wants/${svc}.service" 2>/dev/null || true
    rm -f "/etc/systemd/system/multi-user.target.wants/${svc}.service" 2>/dev/null || true
    STOPPED_ANY=1
  fi
done
if [ "$STOPPED_ANY" = "1" ]; then
  killall lighttpd 2>/dev/null || true
  echo "  *  Da tat cac dich vu web/AT cu xung dot cong 80/443"
fi

# Install single binary atomically (preserving existing config.json & TLS cert)
mkdir -p "$DATA_DIR"
chmod 755 "$TMP_BIN"
mv -f "$TMP_BIN" "$BIN_PATH"
sync

# Write the systemd unit into the rootfs (/lib/systemd/system) so systemd sees it at boot.
# (/etc is mounted later than systemd start on RM520N, units there are ignored after power cycle.)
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

# Wait up to 6 seconds for qwebui to start cleanly
i=0
while [ "$i" -lt 12 ]; do
  if systemctl is-active qwebui >/dev/null 2>&1; then
    break
  fi
  sleep 0.5 2>/dev/null || sleep 1
  i=$((i + 1))
done

if ! systemctl is-active qwebui >/dev/null 2>&1; then
  echo "  x  qwebui khong the khoi chay! Log gan nhat:"
  journalctl -u qwebui -n 20 --no-pager 2>/dev/null || true
  exit 1
fi

VER=$("$BIN_PATH" --version 2>/dev/null || echo "standalone")
IP=$(ip -4 addr show bridge0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -n 1)
[ -z "$IP" ] && IP="192.168.225.1"
echo "  *  Phien ban:       ${VER}"
echo "  *  Trang thai:      active (tu dong chay khi khoi dong)"
echo "  *  Truy cap Web:    https://${IP}/"
if [ ! -f "${DATA_DIR}/config.json" ] || ! grep -q '"password_hash": "[0-9a-f]' "${DATA_DIR}/config.json" 2>/dev/null; then
  echo "  *  Lan dau su dung: Mo https://${IP}/ -> nhan 'Thiet lap mat khau lan dau' de tao mat khau!"
fi
'@
        $rc = Invoke-AdbScript $installScript
        if ($rc -ne 0) { throw "Cai dat tren modem that bai (exit $rc)." }

        Write-Host ""
        Write-Info "CAI DAT THANH CONG Quectel 5G Standalone WebUI ($tag)!"
        Write-Host ""
    } finally {
        if (-not $usingLocal) {
            Remove-Item -Force -ErrorAction SilentlyContinue $tmpBin, $tmpSha
        }
    }
}

function Invoke-ResetPassword {
    Assert-AdbDevice
    Write-Step "Dat lai mat khau quan tri Web..."
    $rc = Invoke-AdbScript @'
#!/bin/sh
set -e
BIN="/usrdata/qwebui/qwebui"
[ -x "$BIN" ] || { echo "  x  Quectel WebUI chua duoc cai dat."; exit 1; }
"$BIN" -data /usrdata/qwebui --reset-password
systemctl restart qwebui 2>/dev/null || true
IP=$(ip -4 addr show bridge0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -n 1)
[ -z "$IP" ] && IP="192.168.225.1"
echo "  *  Da xoa mat khau cu! Mo https://${IP}/#/login de tao mat khau moi."
'@
    if ($rc -ne 0) { throw "Dat lai mat khau that bai." }
    Write-Host ""
}

function Invoke-Uninstall {
    Assert-AdbDevice

    if (-not $Action) {
        Write-Host ""
        Write-Warn "Thao tac nay se GO SACH Quectel WebUI Standalone (/usrdata/qwebui va dich vu qwebui)."
        $ok = Read-Host "  Ban co chac chan muon go cai dat khong? [y/N]"
        if ($ok -notmatch "^(y|yes)$") {
            Write-Host "`n  Da huy go cai dat.`n"
            return
        }
    }

    Write-Step "Dang go cai dat sach Quectel WebUI khoi modem..."
    $rc = Invoke-AdbScript @'
#!/bin/sh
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

# Clean QWEBUI_FW and QWEBUI_TTL/QWEBUI_HL iptables chains if present
for bin in iptables ip6tables; do
  if command -v "$bin" >/dev/null 2>&1; then
    "$bin" -D INPUT -j QWEBUI_FW 2>/dev/null || true
    "$bin" -F QWEBUI_FW 2>/dev/null || true
    "$bin" -X QWEBUI_FW 2>/dev/null || true
    for ch in QWEBUI_TTL QWEBUI_HL; do
      "$bin" -t mangle -D POSTROUTING ! -o lo -j "$ch" 2>/dev/null || true
      "$bin" -t mangle -D PREROUTING ! -i lo -j "$ch" 2>/dev/null || true
      "$bin" -t mangle -F "$ch" 2>/dev/null || true
      "$bin" -t mangle -X "$ch" 2>/dev/null || true
    done
  fi
done

# Clean managed DNS block in dnsmasq.conf if present
if [ -f /etc/data/dnsmasq.conf ] && grep -q "# BEGIN QWEBUI-DNS" /etc/data/dnsmasq.conf 2>/dev/null; then
  sed '/# BEGIN QWEBUI-DNS/,/# END QWEBUI-DNS/d' /etc/data/dnsmasq.conf > /tmp/dnsmasq.clean && mv /tmp/dnsmasq.clean /etc/data/dnsmasq.conf
  killall -HUP dnsmasq 2>/dev/null || true
fi

rm -rf /usrdata/qwebui
sync
echo "  *  Da go sach /usrdata/qwebui va dich vu qwebui.service!"
'@
    if ($rc -ne 0) { throw "Go cai dat that bai." }
    Write-Host ""
    Write-Info "Da go cai dat hoan toan Quectel WebUI!"
    Write-Host ""
}

# --- Entrypoint (safe for both `irm ... | iex` and `.\install-adb.ps1`) ------
function Start-WebuiAdbInstaller {
    Show-Banner

    try {
        if ($Action -eq "install")        { Invoke-WebuiInstall; return }
        if ($Action -eq "reset-password") { Invoke-ResetPassword; return }
        if ($Action -eq "uninstall")      { Invoke-Uninstall; return }
        if ($Action -eq "status")         { Invoke-WebuiStatus; return }

        Invoke-WebuiStatus
        Write-Host "  Chon thao tac (ADB):" -ForegroundColor White
        Write-Host "    [1] Cai dat / Cap nhat Quectel WebUI (Doc lap 100%)" -ForegroundColor Cyan
        Write-Host "    [2] Dat lai mat khau quan tri Web (quen mat khau)" -ForegroundColor Cyan
        Write-Host "    [3] Go cai dat sach Quectel WebUI khoi card" -ForegroundColor Yellow
        Write-Host "    [4] Kiem tra trang thai" -ForegroundColor Cyan
        Write-Host "    [0] Thoat" -ForegroundColor Cyan
        Write-Host ""
        $choice = Read-Host "  Nhap lua chon [1]"
        if ([string]::IsNullOrWhiteSpace($choice)) { $choice = "1" }

        switch ($choice.Trim()) {
            "1" { Invoke-WebuiInstall }
            "2" { Invoke-ResetPassword }
            "3" { Invoke-Uninstall }
            "4" { Invoke-WebuiStatus }
            "0" { Write-Host "`n  Tam biet!`n" }
            default { Write-Err "Lua chon khong hop le: $choice" }
        }
    } catch {
        Write-Err $_.Exception.Message
    }
}

Start-WebuiAdbInstaller
