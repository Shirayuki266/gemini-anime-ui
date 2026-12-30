@echo off
chcp 65001 >nul
cd /d "%~dp0"
color 0E
title Khoi Phuc Backup Gemini Anime UI

echo ==================================================
echo   KHOI PHUC BACKUP GEMINI ANIME UI (GIT LOCAL)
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

echo Danh sach 10 moc backup gan nhat:
echo --------------------------------------------------
git log --oneline -n 10
echo --------------------------------------------------
echo.

set "COMMIT="
set /p "COMMIT=Dan ma commit muon quay ve (hoac nhap 0 de huy): "

if "%COMMIT%"=="" goto :cancel
if "%COMMIT%"=="0" goto :cancel

git cat-file -e "%COMMIT%^{commit}" >nul 2>nul
if errorlevel 1 (
    color 0C
    echo.
    echo [LOI] Ma commit "%COMMIT%" khong ton tai hoac khong hop le.
    pause
    exit /b 1
)

echo.
echo Ban sap khoi phuc code ve moc:
git log --oneline -n 1 "%COMMIT%"
echo.
echo [CANH BAO] Thao tac nay se ghi de cac thay doi CHUA DUOC BACKUP!
echo ^(Cac file video nang trong assets/*.mp4, *.webm KHONG bi anh huong.^)
echo.
set "CONFIRM="
set /p "CONFIRM=Ban co chac chan muon khoi phuc? (Y/N): "

if /i not "%CONFIRM%"=="Y" goto :cancel

echo.
git reset --hard "%COMMIT%"
if errorlevel 1 (
    color 0C
    echo.
    echo [LOI] Khoi phuc that bai!
) else (
    color 0A
    echo.
    echo ==================================================
    echo   [THANH CONG] Da khoi phuc ve moc %COMMIT%!
    echo   Hay bam Reload o chrome://extensions/ va F5 Gemini.
    echo ==================================================
)

echo.
pause
exit /b 0

:cancel
color 0B
echo.
echo [DA HUY] Khong co thay doi nao duoc thuc hien.
echo.
pause
exit /b 0
