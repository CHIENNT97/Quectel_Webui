# ==============================================================================
# Quectel WebUI (QManager 5G V2) — Windows ADB 1-Line Installer
# https://github.com/CHIENNT97/Quectel_Webui
#
# Quick Install (Windows PowerShell):
#   irm https://raw.githubusercontent.com/CHIENNT97/Quectel_Webui/main/install-adb.ps1 | iex
#
# Local usage with flags:
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action install
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action backend
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action restore
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action uninstall
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action uninstall -Purge
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Action status
#   powershell -ExecutionPolicy Bypass -File .\install-adb.ps1 -Version v2.0.0
# ==============================================================================

param(
    [ValidateSet("", "install", "backend", "restore", "uninstall", "status")]
    [string]$Action = $(if ($env:WEBUI_ACTION) { $env:WEBUI_ACTION } else { "" }),
    [switch]$Purge,
    [string]$Version = $env:WEBUI_VERSION,
    [string]$Repo = $(if ($env:WEBUI_REPO) { $env:WEBUI_REPO } else { "CHIENNT97/Quectel_Webui" })
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$QMANAGER_INSTALLER_URL   = "https://github.com/dr-dolomite/QManager-RM520N/raw/refs/heads/main/qmanager-installer.sh"
$QMANAGER_UNINSTALLER_URL = "https://github.com/dr-dolomite/QManager-RM520N/raw/refs/heads/main/scripts/uninstall_rm520n.sh"

function Write-Info($msg) { Write-Host "  *  $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Host "  !  $msg" -ForegroundColor Yellow }
function Write-Err($msg)  { Write-Host "  x  $msg" -ForegroundColor Red }
function Write-Step($msg) { Write-Host "`n  >  $msg" -ForegroundColor Cyan }

function Show-Banner {
    Write-Host ""
    Write-Host "  ======================================================" -ForegroundColor Cyan
    Write-Host "     Quectel WebUI - ADB Installer (Windows PowerShell)" -ForegroundColor White
    Write-Host "     https://github.com/$Repo" -ForegroundColor DarkGray
    Write-Host "  ======================================================" -ForegroundColor Cyan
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
    $tmpLocal = Join-Path $env:TEMP ("qmv2-adb-" + [guid]::NewGuid().ToString("N").Substring(0, 8) + ".sh")
    $tmpRemote = "/tmp/qmv2-adb-run.sh"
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

function Invoke-InstallQManagerBackend {
    Assert-AdbDevice
    Write-Step "Tai bo cai nen tang QManager (Entware + lighttpd + CGI backend)..."
    Write-Warn "Luu y: Card can co ket noi Internet (gan SIM co data) de tai goi Entware & QManager."

    $tmpLocal = Join-Path $env:TEMP "qmanager-installer.sh"
    Remove-Item -Force -ErrorAction SilentlyContinue $tmpLocal

    try {
        $headers = @{ "User-Agent" = "Quectel-WebUI-ADB-Installer" }
        Invoke-WebRequest -Uri $QMANAGER_INSTALLER_URL -OutFile $tmpLocal -Headers $headers -UseBasicParsing -TimeoutSec 60
        $lf = ([System.IO.File]::ReadAllText($tmpLocal)) -replace "`r`n", "`n"
        [System.IO.File]::WriteAllText($tmpLocal, $lf, (New-Object System.Text.UTF8Encoding($false)))
        Write-Info "Da tai xong qmanager-installer.sh"

        Write-Step "Day qmanager-installer.sh len card qua ADB va chay cai dat..."
        $prev = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        & adb push $tmpLocal /tmp/qmanager-installer.sh
        $pushRc = $LASTEXITCODE
        if ($pushRc -ne 0) {
            $ErrorActionPreference = $prev
            throw "adb push qmanager-installer.sh that bai."
        }
        & adb shell "chmod +x /tmp/qmanager-installer.sh && bash /tmp/qmanager-installer.sh"
        $ErrorActionPreference = $prev

        Write-Host ""
        Write-Info "Sau khi QManager cai xong va card khoi dong lai (~1 phut):"
        Write-Info "Chay lai lenh nay va chon [1] de cai giao dien Quectel WebUI V2!"
        Write-Host ""
    } finally {
        Remove-Item -Force -ErrorAction SilentlyContinue $tmpLocal
    }
}

function Invoke-WebuiStatus {
    Assert-AdbDevice
    Write-Host ""
    $rc = Invoke-AdbScript @'
#!/bin/sh
WWW="/usrdata/qmanager/www"
ORIG="/usrdata/qmanager/www.orig"
IP=$(ip -4 addr show bridge0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -n 1)
[ -z "$IP" ] && IP="192.168.225.1"
echo "  *  Dia chi Web:    https://${IP}/"
if [ -x "$WWW/cgi-bin/quecmanager/auth/check.sh" ]; then
  echo "  *  QManager CGI:   San sang"
else
  echo "  !  QManager CGI:   Chua cai dat (card trang chua co web)"
fi
if [ -f "$WWW/.webui-version" ]; then
  echo "  *  Quectel WebUI:  Da cai ($(head -n 1 "$WWW/.webui-version"))"
elif grep -q "QManager 5G" "$WWW/index.html" 2>/dev/null; then
  echo "  *  Quectel WebUI:  Da cai (ban build cuc bo)"
elif [ -f "$WWW/index.html" ]; then
  echo "  *  Quectel WebUI:  Chua cai (dang dung giao dien QManager goc)"
else
  echo "  !  Quectel WebUI:  Chua co web nao tren card"
fi
if [ -d "$ORIG" ]; then
  echo "  *  Sao luu goc:    Co ($ORIG)"
else
  echo "  *  Sao luu goc:    Chua tao"
fi
'@
    if ($rc -ne 0) { throw "Kiem tra trang thai that bai." }
    Write-Host ""
}

function Invoke-WebuiInstall {
    Assert-AdbDevice

    Write-Step "Kiem tra nen tang QManager CGI tren modem..."
    $hasCgi = Invoke-AdbScript @'
#!/bin/sh
[ -x /usrdata/qmanager/www/cgi-bin/quecmanager/auth/check.sh ]
'@
    if ($hasCgi -ne 0) {
        Write-Warn "Card nay chua co web / chua cai nen tang QManager (lighttpd + CGI backend)."
        Write-Info "Can cai nen tang QManager truoc, sau do moi cai giao dien Quectel WebUI V2."
        $ans = Read-Host "  Ban co muon tai va cai nen tang QManager qua ADB ngay bay gio khong? [Y/n]"
        if ([string]::IsNullOrWhiteSpace($ans) -or $ans -match "^(y|yes)$") {
            Invoke-InstallQManagerBackend
            return
        }
        throw "Da huy. Hay cai nen tang QManager truoc roi chay lai."
    }
    Write-Info "QManager CGI da san sang"

    $tmpTar = Join-Path $env:TEMP "quectel-webui.tar.gz"
    $tmpSha = Join-Path $env:TEMP "quectel-webui_sha256sum.txt"
    Remove-Item -Force -ErrorAction SilentlyContinue $tmpTar, $tmpSha

    try {
        Write-Step "Lay thong tin phien ban tu GitHub ($Repo)..."
        $headers = @{ "User-Agent" = "Quectel-WebUI-ADB-Installer" }
        $release = $null
        if ($Version) {
            $release = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/tags/$Version" -Headers $headers -TimeoutSec 20
        } else {
            $list = @(Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases?per_page=1" -Headers $headers -TimeoutSec 20)
            if ($list.Count -gt 0) { $release = $list[0] }
        }

        if (-not $release -or -not $release.tag_name) {
            throw "Chua co ban Release nao tren GitHub ($Repo). Hay push len main hoac tao Release truoc."
        }

        $tag = [string]$release.tag_name
        Write-Info "Phien ban se cai: $tag"

        $baseUrl = "https://github.com/$Repo/releases/download/$tag"
        $tarUrl = "$baseUrl/quectel-webui.tar.gz"
        $shaUrl = "$baseUrl/sha256sum.txt"

        Write-Step "Dang tai quectel-webui.tar.gz ($tag) ve may tinh..."
        Invoke-WebRequest -Uri $tarUrl -OutFile $tmpTar -Headers $headers -UseBasicParsing -TimeoutSec 60
        $kb = [math]::Round((Get-Item $tmpTar).Length / 1024, 1)
        Write-Info "Da tai xong ($kb KB)"

        try {
            Invoke-WebRequest -Uri $shaUrl -OutFile $tmpSha -Headers $headers -UseBasicParsing -TimeoutSec 20
            $expected = ((Get-Content $tmpSha -First 1) -split "\s+")[0].Trim().ToLowerInvariant()
            $actual = (Get-FileHash -Path $tmpTar -Algorithm SHA256).Hash.ToLowerInvariant()
            if ($expected -and ($expected -ne $actual)) {
                throw "Loi SHA-256 khong khop! Expected=$expected Got=$actual"
            }
            Write-Info "Da xac thuc SHA-256 hop le"
        } catch {
            if ($_.Exception.Message -like "Loi SHA-256*") { throw }
            Write-Warn "Bo qua kiem tra sha256sum.txt (khong tim thay trong release)."
        }

        Write-Step "Day goi giao dien len modem qua ADB..."
        $prev = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        & adb push $tmpTar /tmp/quectel-webui.tar.gz
        $pushRc = $LASTEXITCODE
        $ErrorActionPreference = $prev
        if ($pushRc -ne 0) { throw "adb push quectel-webui.tar.gz that bai." }

        Write-Step "Cai dat va khoi dong lai lighttpd..."
        $swapTemplate = @'
#!/bin/sh
set -e
WWW="/usrdata/qmanager/www"
ORIG="/usrdata/qmanager/www.orig"
NEW="/usrdata/qmanager/www.new"
PREV="/usrdata/qmanager/www.prev"
TAR="/tmp/quectel-webui.tar.gz"

if [ ! -d "$ORIG" ]; then
  cp -a "$WWW" "$ORIG"
  echo "  *  Da sao luu giao dien goc tai $ORIG"
fi

rm -rf "$NEW" "$PREV"
mkdir -p "$NEW"
tar -xzf "$TAR" -C "$NEW"
[ -f "$NEW/index.html" ]

cp -a "$WWW/cgi-bin" "$NEW/"
if [ -d "$WWW/locales-packs" ]; then
  cp -a "$WWW/locales-packs" "$NEW/"
fi
printf "%s\n" "__WEBUI_TAG__" > "$NEW/.webui-version"

find "$NEW" -path "$NEW/cgi-bin" -prune -o -type d -exec chmod 755 {} +
find "$NEW" -path "$NEW/cgi-bin" -prune -o -type f -exec chmod 644 {} +

[ -x "$NEW/cgi-bin/quecmanager/auth/check.sh" ]

mv "$WWW" "$PREV"
mv "$NEW" "$WWW"
rm -rf "$PREV" "$TAR"
sync

if command -v systemctl >/dev/null 2>&1; then
  systemctl restart lighttpd 2>/dev/null || true
elif [ -x /etc/init.d/lighttpd ]; then
  /etc/init.d/lighttpd restart 2>/dev/null || true
fi

IP=$(ip -4 addr show bridge0 2>/dev/null | awk '/inet / {print $2}' | cut -d/ -f1 | head -n 1)
[ -z "$IP" ] && IP="192.168.225.1"
echo "  *  Dung luong web: $(du -sh "$WWW" | awk '{print $1}')"
echo "  *  Truy cap ngay:  https://${IP}/  (nhan Ctrl + F5)"
'@
        $swapScript = $swapTemplate.Replace("__WEBUI_TAG__", $tag)
        $rc = Invoke-AdbScript $swapScript
        if ($rc -ne 0) { throw "Cai dat tren modem that bai (exit $rc)." }

        Write-Host ""
        Write-Info "CAI DAT THANH CONG Quectel WebUI $tag qua ADB!"
        Write-Host ""
    } finally {
        Remove-Item -Force -ErrorAction SilentlyContinue $tmpTar, $tmpSha
    }
}

function Invoke-WebuiRestore {
    Assert-AdbDevice
    Write-Step "Dang khoi phuc giao dien QManager goc tu /usrdata/qmanager/www.orig..."
    $rc = Invoke-AdbScript @'
#!/bin/sh
set -e
WWW="/usrdata/qmanager/www"
ORIG="/usrdata/qmanager/www.orig"
NEW="/usrdata/qmanager/www.new"
PREV="/usrdata/qmanager/www.prev"

[ -d "$ORIG" ] || { echo "  x  Khong tim thay ban sao luu goc tai $ORIG"; exit 1; }

rm -rf "$NEW" "$PREV"
cp -a "$ORIG" "$NEW"
if [ -d "$WWW/cgi-bin" ]; then
  rm -rf "$NEW/cgi-bin"
  cp -a "$WWW/cgi-bin" "$NEW/"
fi

mv "$WWW" "$PREV"
mv "$NEW" "$WWW"
rm -rf "$PREV"
sync

if command -v systemctl >/dev/null 2>&1; then
  systemctl restart lighttpd 2>/dev/null || true
elif [ -x /etc/init.d/lighttpd ]; then
  /etc/init.d/lighttpd restart 2>/dev/null || true
fi
'@
    if ($rc -ne 0) { throw "Khoi phuc that bai." }
    Write-Host ""
    Write-Info "Da khoi phuc giao dien QManager goc thanh cong!"
    Write-Host ""
}

function Invoke-FullUninstall([bool]$DoPurge = $false) {
    Assert-AdbDevice

    if (-not $Action) {
        Write-Host ""
        Write-Warn "Thao tac nay se GO SACH toan bo QManager + Quectel WebUI khoi card!"
        Write-Warn "Cac dich vu web, CGI, daemon va lighttpd config cua QManager se bi xoa (Entware /opt duoc giu nguyen)."
        $ok = Read-Host "  Ban co chac chan muon go bo hoan toan khong? [y/N]"
        if ($ok -notmatch "^(y|yes)$") {
            Write-Host "`n  Da huy go cai dat.`n"
            return
        }
        $pAns = Read-Host "  Xoa luon mat khau & cau hinh (/etc/qmanager --purge)? [y/N]"
        if ($pAns -match "^(y|yes)$") { $DoPurge = $true }
    }

    $tmpLocal = Join-Path $env:TEMP "uninstall_rm520n.sh"
    Remove-Item -Force -ErrorAction SilentlyContinue $tmpLocal

    try {
        Write-Step "Dang tai script go cai dat chuan (uninstall_rm520n.sh)..."
        $headers = @{ "User-Agent" = "Quectel-WebUI-ADB-Installer" }
        Invoke-WebRequest -Uri $QMANAGER_UNINSTALLER_URL -OutFile $tmpLocal -Headers $headers -UseBasicParsing -TimeoutSec 60
        $lf = ([System.IO.File]::ReadAllText($tmpLocal)) -replace "`r`n", "`n"
        [System.IO.File]::WriteAllText($tmpLocal, $lf, (New-Object System.Text.UTF8Encoding($false)))
        Write-Info "Da tai xong uninstall_rm520n.sh"

        Write-Step "Day len card qua ADB va chay go cai dat..."
        $prev = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        & adb push $tmpLocal /tmp/uninstall_rm520n.sh
        $pushRc = $LASTEXITCODE
        if ($pushRc -ne 0) {
            $ErrorActionPreference = $prev
            throw "adb push uninstall_rm520n.sh that bai."
        }

        $flags = "--force"
        if ($DoPurge) { $flags = "--force --purge" }

        # Remove our backup directory as well before running full QManager uninstall
        $null = & adb shell "rm -rf /usrdata/qmanager/www.orig /usrdata/qmanager/www.prev /usrdata/qmanager/www.new /usrdata/qmanager/www.v2" 2>&1
        & adb shell "chmod +x /tmp/uninstall_rm520n.sh && bash /tmp/uninstall_rm520n.sh $flags; rm -f /tmp/uninstall_rm520n.sh"
        $rc = $LASTEXITCODE
        $ErrorActionPreference = $prev

        if ($rc -ne 0) {
            Write-Warn "Script go ket thuc voi ma $rc (binh thuong neu card dang tu khoi dong lai)."
        }

        Write-Host ""
        Write-Info "Da go cai dat hoan toan QManager + Quectel WebUI khoi card!"
        Write-Host ""
    } finally {
        Remove-Item -Force -ErrorAction SilentlyContinue $tmpLocal
    }
}

# --- Entrypoint (safe for both `irm ... | iex` and `.\install-adb.ps1`) ------
function Start-WebuiAdbInstaller {
    Show-Banner

    try {
        if ($Action -eq "install")   { Invoke-WebuiInstall; return }
        if ($Action -eq "backend")   { Invoke-InstallQManagerBackend; return }
        if ($Action -eq "restore")   { Invoke-WebuiRestore; return }
        if ($Action -eq "uninstall") { Invoke-FullUninstall -DoPurge ([bool]$Purge); return }
        if ($Action -eq "status")    { Invoke-WebuiStatus; return }

        Invoke-WebuiStatus
        Write-Host "  Chon thao tac (ADB):" -ForegroundColor White
        Write-Host "    [1] Cai dat / Cap nhat Quectel WebUI (moi nhat tu GitHub)" -ForegroundColor Cyan
        Write-Host "    [2] Cai nen tang QManager goc (cho card moi chua co web)" -ForegroundColor Cyan
        Write-Host "    [3] Chi go WebUI V2 -> quay ve giao dien QManager goc" -ForegroundColor Cyan
        Write-Host "    [4] Go sach hoan toan QManager + WebUI khoi card" -ForegroundColor Yellow
        Write-Host "    [5] Kiem tra trang thai" -ForegroundColor Cyan
        Write-Host "    [0] Thoat" -ForegroundColor Cyan
        Write-Host ""
        $choice = Read-Host "  Nhap lua chon [1]"
        if ([string]::IsNullOrWhiteSpace($choice)) { $choice = "1" }

        switch ($choice.Trim()) {
            "1" { Invoke-WebuiInstall }
            "2" { Invoke-InstallQManagerBackend }
            "3" { Invoke-WebuiRestore }
            "4" { Invoke-FullUninstall -DoPurge $false }
            "5" { Invoke-WebuiStatus }
            "0" { Write-Host "`n  Tam biet!`n" }
            default { Write-Err "Lua chon khong hop le: $choice" }
        }
    } catch {
        Write-Err $_.Exception.Message
    }
}

Start-WebuiAdbInstaller
