@echo off
title DVD para Google Fotos (demo)
cd /d "%~dp0"
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:4747"
node server.js --demo
pause
