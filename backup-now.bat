@echo off
chcp 65001 >nul
cd /d "%~dp0"
color 0B
title Backup Gemini Anime UI (Git Local)

echo ==================================================
echo   BACKUP DU AN GEMINI ANIME UI (GIT LOCAL)
echo ==================================================
echo.

where git >nul 2>nul
if errorlevel 1 (
    color 0C
    echo [LOI] May chua cai Git hoac Git chua co trong PATH.
    pause
    exit /b 1
)

if not exist ".git" (
    color 0C
    echo [LOI] Thu muc nay chua duoc khoi tao Git ^(khong thay .git^).
    pause
    exit /b 1
)

set "MSG="
set /p "MSG=Nhap ghi chu backup (Enter de dung ngay gio hien tai): "

if "%MSG%"=="" (
    for /f "delims=" %%I in ('powershell -NoProfile -Command "Get-Date -Format \"yyyy-MM-dd HH:mm\""') do set "MSG=Backup %%I"
)

echo.
echo [1/2] Dang quet thay doi (git add .)...
git add .

git diff --cached --quiet
if not errorlevel 1 (
    color 0E
    echo.
    echo [THONG BAO] Khong co thay doi moi nao de backup.
    echo.
    git log --oneline -n 3
    echo.
    pause
    exit /b 0
)

echo [2/2] Dang luu moc backup: "%MSG%"
git commit -m "%MSG%"

if errorlevel 1 (
    color 0C
    echo.
    echo [LOI] Backup that bai! Vui long kiem tra thong bao phia tren.
) else (
    color 0A
    echo.
    echo ==================================================
    echo   [THANH CONG] Da luu backup an toan!
    echo ==================================================
    echo.
    git log --oneline -n 5
)

echo.
pause
