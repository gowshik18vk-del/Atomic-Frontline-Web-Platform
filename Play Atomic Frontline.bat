@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  if exist "%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe" (
    set "PATH=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin;%PATH%"
  )
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or newer is required. Install it from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)
if not exist node_modules\vite\bin\vite.js (
  echo Setting up Atomic Frontline for first launch...
  call npm install
  if errorlevel 1 (
    echo Setup failed. Check your internet connection and run this file again.
    pause
    exit /b 1
  )
)
if not exist dist\index.html (
  echo Building Atomic Frontline for high-speed launch...
  call npm run build
  if errorlevel 1 pause & exit /b 1
) else if "%1"=="--build" (
  echo Rebuilding Atomic Frontline...
  call npm run build
  if errorlevel 1 pause & exit /b 1
)
rem Sync the cinematic loading-screen key art into the built app when present.
if exist "public\assets\loading-squad.jpg" (
  if not exist "dist\assets" mkdir "dist\assets" >nul 2>nul
  copy /y "public\assets\loading-squad.jpg" "dist\assets\loading-squad.jpg" >nul
)
start "Atomic Frontline relay" /min cmd /c "node server\multiplayer.js"
start "Atomic Frontline game" /min cmd /c "node_modules\.bin\vite.cmd preview"
timeout /t 1 /nobreak >nul
start "" http://localhost:5173
