@echo off
setlocal
cd /d "%~dp0"
if not exist ..\..\work\cloudflared.exe (
  echo Share tunnel helper is missing.
  pause
  exit /b 1
)
call npm run build
if errorlevel 1 pause & exit /b 1
start "Atomic Frontline relay" /min cmd /c "node server\multiplayer.js"
start "Atomic Frontline game" /min cmd /c "node_modules\.bin\vite.cmd preview"
timeout /t 5 /nobreak >nul
start "" http://localhost:5173
..\..\work\cloudflared.exe tunnel --url http://localhost:5173 --no-autoupdate
