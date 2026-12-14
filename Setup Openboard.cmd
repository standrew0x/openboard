@echo off
cd /d "%~dp0"
call "%ProgramFiles%\nodejs\npm.cmd" ci --cache .cache\npm
if errorlevel 1 goto failed
set "electron_config_cache=%~dp0.cache\electron-download"
"%ProgramFiles%\nodejs\node.exe" node_modules\electron\install.js
if errorlevel 1 goto failed
exit /b 0
:failed
pause
