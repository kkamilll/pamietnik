@echo off
chcp 65001 >nul
title Kopia zapasowa
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Brakuje programu Node.js. Pobierz go z https://nodejs.org i uruchom ten plik ponownie.
  pause
  exit /b 1
)
node chmura\dane.mjs pobierz
pause
