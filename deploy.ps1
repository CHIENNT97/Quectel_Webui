# Deploy QManager Web V2 (web-v2/dist) to plugged-in Quectel modem via ADB
# Safely preserves cgi-bin, locales-packs, and untouched stock backup at /usrdata/qmanager/www.orig

$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$DistDir = Join-Path $ScriptDir "dist"
if (-not (Test-Path (Join-Path $DistDir "index.html"))) {
  throw "dist/index.html not found. Run build first."
}

# Verify ADB device
$devices = & adb devices
if (-not ($devices -match "\tdevice")) {
  throw "No ADB device detected. Check USB connection and run 'adb devices'."
}

$TarFile = Join-Path $env:TEMP "qmv2-dist.tar.gz"
$SwapScriptLocal = Join-Path $env:TEMP "qmv2-swap.sh"

if (Test-Path $TarFile) { Remove-Item -Force $TarFile }
& "$env:SystemRoot\System32\tar.exe" -czf $TarFile -C $DistDir .
if ($LASTEXITCODE -ne 0) { throw "Failed to pack dist archive." }

$swapContent = @'
#!/bin/sh
set -e
WWW_ROOT="/usrdata/qmanager/www"
ORIG="/usrdata/qmanager/www.orig"
NEW="/usrdata/qmanager/www.new"
PREV="/usrdata/qmanager/www.prev"
TAR="/tmp/qmv2-dist.tar.gz"

# Preserve original stock UI backup if it does not already exist
if [ ! -d "$ORIG" ]; then
  cp -a "$WWW_ROOT" "$ORIG"
fi

rm -rf "$NEW" "$PREV"
mkdir -p "$NEW"
tar -xzf "$TAR" -C "$NEW"

# Copy backend CGI scripts & locale packs with original permissions
if [ -d "$WWW_ROOT/cgi-bin" ]; then
  cp -a "$WWW_ROOT/cgi-bin" "$NEW/"
fi
if [ -d "$WWW_ROOT/locales-packs" ]; then
  cp -a "$WWW_ROOT/locales-packs" "$NEW/"
fi

# Normalize static permissions while skipping cgi-bin
find "$NEW" -path "$NEW/cgi-bin" -prune -o -type d -exec chmod 755 {} +
find "$NEW" -path "$NEW/cgi-bin" -prune -o -type f -exec chmod 644 {} +

# Preflight checks before atomic swap
[ -f "$NEW/index.html" ]
[ -x "$NEW/cgi-bin/quecmanager/auth/check.sh" ]
[ -x "$NEW/cgi-bin/quecmanager/public/overview.sh" ]

mv "$WWW_ROOT" "$PREV"
mv "$NEW" "$WWW_ROOT"
rm -rf "$PREV" "$TAR"
sync

if command -v systemctl >/dev/null 2>&1; then
  systemctl restart lighttpd || true
fi

echo "DEPLOY_OK"
du -sh "$WWW_ROOT"
'@

# Always write LF line endings for BusyBox ash
[System.IO.File]::WriteAllText($SwapScriptLocal, ($swapContent -replace "`r`n", "`n"), (New-Object System.Text.UTF8Encoding($false)))

Write-Host "Pushing archive to modem..."
& adb push $TarFile /tmp/qmv2-dist.tar.gz
if ($LASTEXITCODE -ne 0) { throw "adb push tar failed." }

& adb push $SwapScriptLocal /tmp/qmv2-swap.sh
if ($LASTEXITCODE -ne 0) { throw "adb push swap script failed." }

Write-Host "Applying atomic swap on modem..."
& adb shell "chmod +x /tmp/qmv2-swap.sh && /tmp/qmv2-swap.sh && rm -f /tmp/qmv2-swap.sh"
if ($LASTEXITCODE -ne 0) { throw "Atomic swap failed on modem!" }

Remove-Item -Force -ErrorAction SilentlyContinue $TarFile, $SwapScriptLocal
Write-Host "Done! Open https://192.168.225.1/"
