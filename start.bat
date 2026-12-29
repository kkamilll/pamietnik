@echo off
chcp 65001 >nul
title Pamietnik podrozy
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Brakuje programu Node.js. Pobierz go z https://nodejs.org i uruchom ten plik ponownie.
  pause
  exit /b 1
)
if "%DANE%"=="" if exist "chmura\adres.txt" (
  for /f "usebackq delims=" %%a in ("chmura\adres.txt") do start "" "%%a"
  exit /b 0
)
node server.js
if errorlevel 1 pause
