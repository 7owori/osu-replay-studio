param(
    [string]$Version = "",
    [string]$Notes = "Обновление o!rdr Local Studio"
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$pkgPath = Join-Path $root 'package.json'
$pkg = Get-Content $pkgPath -Raw | ConvertFrom-Json
if ($Version) {
    $pkg.version = $Version
    $pkg | ConvertTo-Json -Depth 10 | Set-Content $pkgPath -Encoding UTF8
}
$ver = $pkg.version
$tag = "v$ver"

& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'build_setup.ps1')
if ($LASTEXITCODE -ne 0) { throw "build_setup.ps1 failed" }

$setupExe = Join-Path $root 'dist\OsuReplayStudio-Setup.exe'
$updateZip = Join-Path $root 'dist\OsuReplayStudio-Update.zip'
Copy-Item $setupExe (Join-Path $env:USERPROFILE 'Downloads\OsuReplayStudio-Setup.exe') -Force

git add -A
$status = git status --porcelain
if ($status) {
    git commit -m "Release $tag"
}
git push origin main

gh release create $tag "$setupExe" "$updateZip" --title "o!rdr Local Studio $tag" --notes "$Notes"
Write-Host "Released $tag to GitHub and copied installer to Downloads!" -ForegroundColor Green
