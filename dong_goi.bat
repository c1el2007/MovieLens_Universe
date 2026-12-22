@echo off
rem Bam dup de ghep lai web\index.html va tao ban offline mot file.
chcp 65001 >nul
cd /d "%~dp0"
call tools\tim_python.bat
if defined PY "%PY%" tools\build_web.py && "%PY%" tools\build_offline.py && "%PY%" tools\verify.py && echo Xong.
pause
