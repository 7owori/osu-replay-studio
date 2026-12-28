$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$sevenZip = 'C:\Program Files\7-Zip\7z.exe'
$pkg = Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
$ver = $pkg.version

Write-Host "=== Building osu! Studio v$ver (Monochrome Setup + Fast Update Zip) ===" -ForegroundColor Cyan

# Sync AppVersion in Setup.cs to package.json
$setupCsPath = Join-Path $root 'installer\Setup.cs'
$setupCs = Get-Content $setupCsPath -Raw -Encoding UTF8
$setupCs = [regex]::Replace($setupCs, 'public const string AppVersion = "[^"]+";', "public const string AppVersion = `"$ver`";")
[System.IO.File]::WriteAllText($setupCsPath, $setupCs, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "[0/5] Compiling native 60/120fps cpol overlay-render.exe..." -ForegroundColor Yellow
$ovExe = Join-Path $root 'bin\danser\overlay-render.exe'
& $csc /nologo /target:exe /platform:x64 /optimize+ `
    "/out:$ovExe" `
    /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll `
    "$root\installer\OverlayRender.cs"
if ($LASTEXITCODE -ne 0) { throw "OverlayRender.cs compile failed" }

Write-Host "[1/5] Building unpacked Electron app (dist\win-unpacked)..." -ForegroundColor Yellow
if (Test-Path (Join-Path $root 'dist\win-unpacked')) {
    Remove-Item (Join-Path $root 'dist\win-unpacked') -Recurse -Force
}
& npm.cmd run dist:dir
if ($LASTEXITCODE -ne 0) { throw "electron-builder failed with exit code $LASTEXITCODE" }

$unpacked = Join-Path $root 'dist\win-unpacked'
if (-not (Test-Path (Join-Path $unpacked 'OsuReplayStudio.exe'))) {
    throw "OsuReplayStudio.exe not found in $unpacked"
}
New-Item -ItemType Directory -Force -Path (Join-Path $unpacked 'Videos') | Out-Null

Write-Host "[2/5] Compiling Uninstall.exe..." -ForegroundColor Yellow
$uninstExe = Join-Path $unpacked 'Uninstall.exe'
& $csc /nologo /target:winexe /platform:x64 /optimize+ `
    "/out:$uninstExe" `
    "/win32icon:$root\build\icon.ico" `
    "/win32manifest:$root\installer\app.manifest" `
    /r:System.dll /r:System.Core.dll /r:System.Windows.Forms.dll `
    "$root\installer\Uninstall.cs"
if ($LASTEXITCODE -ne 0) { throw "Uninstall.cs compile failed" }

Write-Host "[3/5] Packing fast OsuStudio-Update.zip (resources\app + overlay-render.exe + Uninstall.exe)..." -ForegroundColor Yellow
$updateZip = Join-Path $root 'dist\OsuStudio-Update.zip'
$updStage = Join-Path $root 'installer\_upd_stage'
if (Test-Path $updateZip) { Remove-Item $updateZip -Force }
if (Test-Path $updStage) { Remove-Item $updStage -Recurse -Force }
New-Item -ItemType Directory -Force -Path (Join-Path $updStage 'resources\danser') | Out-Null
Copy-Item (Join-Path $unpacked 'resources\app') (Join-Path $updStage 'resources\app') -Recurse
Copy-Item $ovExe (Join-Path $updStage 'resources\danser\overlay-render.exe')
Copy-Item $uninstExe (Join-Path $updStage 'Uninstall.exe')
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory($updStage, $updateZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
Remove-Item $updStage -Recurse -Force -ErrorAction SilentlyContinue
$updKB = [math]::Round((Get-Item $updateZip).Length / 1KB, 1)
Write-Host "      -> OsuStudio-Update.zip: $updKB KB" -ForegroundColor Green

Write-Host "[4/5] Packing full payload.zip..." -ForegroundColor Yellow
$payloadZip = Join-Path $root 'installer\payload.zip'
if (Test-Path $payloadZip) { Remove-Item $payloadZip -Force }
if (Test-Path $sevenZip) {
    & $sevenZip a -tzip -mx=5 -mmt=on "$payloadZip" "$unpacked\*" | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "7z pack failed" }
} else {
    [System.IO.Compression.ZipFile]::CreateFromDirectory($unpacked, $payloadZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)
}
$payMB = [math]::Round((Get-Item $payloadZip).Length / 1MB, 1)
Write-Host "      -> payload.zip: $payMB MB" -ForegroundColor Green

Write-Host "[5/5] Compiling monochrome Setup stub & assembling OsuStudio-Setup.exe..." -ForegroundColor Yellow
$stubExe = Join-Path $root 'installer\_setup_stub.exe'
$finalExe = Join-Path $root 'dist\OsuStudio-Setup.exe'
if (Test-Path $stubExe) { Remove-Item $stubExe -Force }
if (Test-Path $finalExe) { Remove-Item $finalExe -Force }

& $csc /nologo /target:winexe /platform:x64 /optimize+ `
    "/out:$stubExe" `
    "/win32icon:$root\build\icon.ico" `
    "/win32manifest:$root\installer\app.manifest" `
    "/resource:$root\build\icon.ico,icon.ico" `
    "/resource:$root\build\logo.png,logo.png" `
    /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll `
    /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll `
    "$root\installer\Setup.cs"
if ($LASTEXITCODE -ne 0) { throw "Setup.cs compile failed" }

$stubLen = (Get-Item $stubExe).Length
$outStream = [System.IO.File]::Open($finalExe, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write)
try {
    $s1 = [System.IO.File]::OpenRead($stubExe)
    try { $s1.CopyTo($outStream) } finally { $s1.Dispose() }

    $s2 = [System.IO.File]::OpenRead($payloadZip)
    try { $s2.CopyTo($outStream) } finally { $s2.Dispose() }

    $offBytes = [BitConverter]::GetBytes([Int64]$stubLen)
    $magicBytes = [System.Text.Encoding]::ASCII.GetBytes("ORSZIP01")
    $outStream.Write($offBytes, 0, 8)
    $outStream.Write($magicBytes, 0, 8)
} finally {
    $outStream.Dispose()
}

Remove-Item $stubExe, $payloadZip -Force -ErrorAction SilentlyContinue
$setupMB = [math]::Round((Get-Item $finalExe).Length / 1MB, 1)
Write-Host "SUCCESS: $finalExe ($setupMB MB) & $updateZip ($updKB KB)" -ForegroundColor Green
