@echo off
cd /d "%~dp0"
title PodStudio
set "PYEXE="
if exist ".venv\Scripts\python.exe" set "PYEXE=.venv\Scripts\python.exe"
if not defined PYEXE if exist ".python_path" set /p PYEXE=<".python_path"
if not defined PYEXE (
  call install.bat
  if exist ".venv\Scripts\python.exe" set "PYEXE=.venv\Scripts\python.exe"
  if not defined PYEXE if exist ".python_path" set /p PYEXE=<".python_path"
)
if not defined PYEXE (
  echo Installation did not complete. See install_log.txt
  pause
  exit /b 1
)
"%PYEXE%" -m server.update
set "ARGS="
if not "%~1"=="" set ARGS=--open "%~1"
:run
"%PYEXE%" -m server %ARGS%
if %errorlevel%==3 (
  echo Restarting after update...
  set "ARGS=--no-browser"
  goto run
)
