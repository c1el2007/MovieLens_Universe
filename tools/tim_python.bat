@echo off
rem Tim Python 3.8 tro len: trong PATH truoc, sau do trong cac thu muc Anaconda va Miniconda quen thuoc.
set "PY="
call :thu "python.exe"
call :thu "py.exe"
if exist "%USERPROFILE%\.conda\environments.txt" for /f "usebackq delims=" %%E in ("%USERPROFILE%\.conda\environments.txt") do call :thu "%%E\python.exe"
for %%D in ("%USERPROFILE%" "%LOCALAPPDATA%" "%ProgramData%" "C:" "D:") do (
  call :thu "%%~D\anaconda3\python.exe"
  call :thu "%%~D\miniconda3\python.exe"
)
if not defined PY (
  echo Khong tim thay Python. Hay cai Python tai https://www.python.org/downloads/
  echo Khi cai, nho danh dau o "Add python.exe to PATH".
)
goto :eof

:thu
if defined PY goto :eof
"%~1" -c "import sys; sys.exit(sys.version_info[0] != 3 or sys.version_info[1] not in range(8, 99))" >nul 2>nul && set "PY=%~1"
goto :eof
