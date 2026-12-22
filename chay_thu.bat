@echo off
rem Bam dup de chay thu ung dung trong luc sua ma.
chcp 65001 >nul
title MovieLens Universe
cd /d "%~dp0"
call tools\tim_python.bat
if defined PY "%PY%" tools\dev.py %*
pause
