@echo off
cd /d "%~dp0"
node --no-warnings tools/demo.mjs --live --open
pause
