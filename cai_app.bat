@echo off
chcp 65001 >nul
cd /d "%~dp0"
python tools\install_app.py
echo.
echo Ban co the mo ung dung "MovieLens Universe" ngay tren Desktop hoac trong Start Menu!
pause
