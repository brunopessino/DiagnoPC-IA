@echo off
chcp 65001 >nul
cd /d "%~dp0"
REM Pede permissao de administrador (para ler temperaturas, erros do disco e inicializacao).
REM Se a pessoa nao tiver a senha ou recusar, o DiagnoPC abre mesmo assim, sem essas leituras.
net session >nul 2>&1
if %errorlevel% equ 0 goto abrir
powershell -NoProfile -Command "try { Start-Process -FilePath '%~f0' -Verb RunAs -ErrorAction Stop; exit 0 } catch { exit 1 }"
if %errorlevel% equ 0 exit /b
echo.
echo  Sem permissao de administrador.
echo  O DiagnoPC vai abrir mesmo assim: memoria, disco, saude SMART, modelos das pecas,
echo  registros do Windows, bateria e internet funcionam. Temperaturas, erros do disco
echo  e tempo de inicializacao ficam de fora (o sistema avisa e pergunta no lugar).
echo.
:abrir
python src\interface_web.py
pause
