@echo off
chcp 65001 >nul
cd /d "%~dp0"
REM Pede permissao de administrador para ler disco, inicializacao e temperaturas
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -Command "Start-Process -FilePath \"%~f0\" -Verb RunAs"
    exit /b
)
python src\interface_web.py
pause
