# ==============================================================================
# Quectel 5G Standalone WebUI — Local Build (Vite + Go ARMv7) & ADB Deploy
# ==============================================================================
param(
    [string]$Version = "v2.0.0-local",
    [string]$GoExe = "go",
    [switch]$BuildOnly
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

Write-Host "`n  >  [1/3] Build giao dien React/Vite..." -ForegroundColor Cyan
if (-not (Test-Path "node_modules")) {
    npm install
    if ($LASTEXITCODE -ne 0) { throw "npm install failed" }
}
npm run build
if ($LASTEXITCODE -ne 0) { throw "npm run build failed" }

if (Test-Path "server\web") { Remove-Item "server\web" -Recurse -Force }
Copy-Item "dist" "server\web" -Recurse -Force

Write-Host "`n  >  [2/3] Cross-compile Go standalone ARMv7 binary..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path "build" | Out-Null
Push-Location "server"
try {
    $env:GOOS = "linux"
    $env:GOARCH = "arm"
    $env:GOARM = "7"
    $env:CGO_ENABLED = "0"
    & $GoExe build -trimpath -ldflags="-s -w -X main.appVersion=$Version" -o "..\build\qwebui-armv7" .
    if ($LASTEXITCODE -ne 0) { throw "go build failed" }
} finally {
    Pop-Location
}

$mb = [math]::Round((Get-Item "build\qwebui-armv7").Length / 1MB, 2)
Write-Host "  *  Build thanh cong: build\qwebui-armv7 ($mb MB)" -ForegroundColor Green

if ($BuildOnly) { return }

Write-Host "`n  >  [3/3] Cai dat truc tiep len modem qua ADB..." -ForegroundColor Cyan
& "$root\install-adb.ps1" -Action install -LocalBinary "$root\build\qwebui-armv7"
