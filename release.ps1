param(
  [Parameter(Mandatory=$true)][string]$Version,
  [string]$Notes = "Обновление o!rdr Local Studio"
)

$ErrorActionPreference = "Stop"
$proj = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $proj

# 1. Bump package.json version
$pkgPath = Join-Path $proj "package.json"
$pkg = Get-Content $pkgPath -Raw | ConvertFrom-Json
$pkg.version = $Version
$pkg | ConvertTo-Json -Depth 10 | Set-Content $pkgPath -Encoding UTF8

# 2. Build NSIS Setup.exe
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
npm.cmd run dist
if ($LASTEXITCODE -ne 0) { throw "Build failed" }

$exe = Join-Path $proj "dist\o!rdr Local Studio Setup $Version.exe"
if (-not (Test-Path $exe)) { throw "Installer not found: $exe" }

# 3. Copy to Downloads
Copy-Item $exe "$env:USERPROFILE\Downloads\" -Force

# 4. Commit, push & publish GitHub Release
git add .
git commit -m "v$Version: $Notes"
git push origin main
gh release create "v$Version" $exe --title "v$Version" --notes $Notes
Write-Host "Published release v$Version successfully!" -ForegroundColor Green
