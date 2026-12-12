@echo off
rem Sehirler Yarisiyor - TikTok LIVE Studio icin Cloudflare tuneli (Windows).
rem Cift tiklayin. Kapatmak icin bu pencerede Ctrl + C.
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kurup tekrar deneyin.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Ilk acilis: bagimliliklar kuruluyor - npm install...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

call npm run tunnel
pause
