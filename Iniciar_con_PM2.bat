@echo off
REM ============================================================
REM  Iniciar el sistema con PM2 (recuperacion automatica)
REM  Valery's American Boutique
REM ------------------------------------------------------------
REM  PM2 mantiene el servidor corriendo y lo reinicia solo
REM  si se cae. Requiere instalar PM2 una sola vez con:
REM     npm install -g pm2
REM ============================================================

cd /d "%~dp0"

echo Iniciando el sistema con PM2...
echo.

REM Arranca (o reinicia si ya existe) el proceso
call pm2 start server.js --name boutique
call pm2 save

echo.
echo ============================================
echo  Sistema iniciado con PM2.
echo  Comandos utiles:
echo    pm2 status        -^> ver estado
echo    pm2 logs boutique -^> ver registros
echo    pm2 restart boutique -^> reiniciar
echo    pm2 stop boutique -^> detener
echo ============================================
echo.
pause
