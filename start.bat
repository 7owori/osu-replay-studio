@echo off
cd /d "%~dp0"
set PORT=47291

powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:%PORT%/api/info' -TimeoutSec 1 | Out-Null; exit 0 } catch { exit 1 }"
if %ERRORLEVEL% NEQ 0 (
    start "" /B node server.js
    timeout /t 2 /nobreak >nul
)

set EDGE="%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist %EDGE% set EDGE="%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"

if exist %EDGE% (
    start "" %EDGE% --app=http://127.0.0.1:%PORT% --window-size=1440,900
) else (
    start "" http://127.0.0.1:%PORT%
)
