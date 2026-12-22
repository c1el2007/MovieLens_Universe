@echo off
chcp 65001 >nul
cd /d "%~dp0"
python tools\install_app.py --uninstall
echo.
pause
