@echo off
title OpenWA-OTP Gateway (Port 4000)
set "OPENWA_DIR=C:\Users\sumit\Downloads\OpenWA-OTP-main\OpenWA-OTP-main"
if not exist "%OPENWA_DIR%\src\index.js" (
  echo OpenWA-OTP directory not found at %OPENWA_DIR%
  pause
  exit /b 1
)
cd /d "%OPENWA_DIR%"
echo Starting OpenWA-OTP Gateway on http://127.0.0.1:4000 ...
echo Open http://127.0.0.1:4000 in your browser to link your WhatsApp sender number.
node src/index.js
pause
