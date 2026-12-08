@echo off
chcp 65001 >nul
cd /d "%~dp0"
REM Versao de terminal (sem interface). Pede administrador; se nao der, abre mesmo assim.
net session >nul 2>&1
if %errorlevel% equ 0 goto abrir
powershell -NoProfile -Command "try { Start-Process -FilePath '%~f0' -Verb RunAs -ErrorAction Stop; exit 0 } catch { exit 1 }"
if %errorlevel% equ 0 exit /b
echo.
echo  Sem permissao de administrador: o DiagnoPC abre mesmo assim, sem temperaturas,
echo  erros do disco e tempo de inicializacao.
echo.
:abrir
python src\app.py
pause
