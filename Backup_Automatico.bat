@echo off
REM ============================================================
REM  Respaldo automatico de la base de datos
REM  Valery's American Boutique
REM ------------------------------------------------------------
REM  Genera un respaldo con fecha y verifica su integridad.
REM  Programar con el Programador de Tareas de Windows para
REM  que se ejecute todos los dias (ej. al cerrar la tienda).
REM ============================================================

REM --- CONFIGURACION (ajusta si cambias datos de tu PostgreSQL) ---
set PGUSER=postgres
set PGDATABASE=tienda_de_ropa
set PGPASSWORD=131095
set PGHOST=localhost
set PGPORT=5432

REM --- Carpeta donde se guardan los respaldos ---
set CARPETA_BACKUP=C:\BackupsBoutique

REM --- Ruta a las herramientas de PostgreSQL (ajusta la version) ---
REM  Normalmente: C:\Program Files\PostgreSQL\16\bin
set PGBIN=C:\Program Files\PostgreSQL\16\bin

REM ============================================================
REM  NO es necesario editar debajo de esta linea
REM ============================================================

REM Crear carpeta de respaldos si no existe
if not exist "%CARPETA_BACKUP%" mkdir "%CARPETA_BACKUP%"

REM Construir nombre del archivo con fecha y hora (AAAA-MM-DD_HH-MM)
set FECHA=%date:~-4%-%date:~3,2%-%date:~0,2%
set HORA=%time:~0,2%-%time:~3,2%
set HORA=%HORA: =0%
set ARCHIVO=%CARPETA_BACKUP%\boutique_%FECHA%_%HORA%.backup

echo.
echo ============================================
echo  Generando respaldo de la base de datos...
echo  Archivo: %ARCHIVO%
echo ============================================
echo.

REM Generar el respaldo en formato custom (comprimido y verificable)
"%PGBIN%\pg_dump.exe" -U %PGUSER% -h %PGHOST% -p %PGPORT% -F c -b -f "%ARCHIVO%" %PGDATABASE%

if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Fallo la generacion del respaldo.
    echo Revisa la ruta PGBIN y los datos de conexion.
    goto fin
)

echo [OK] Respaldo generado correctamente.
echo.
echo Verificando integridad del respaldo...

REM Verificar integridad: pg_restore --list lee el archivo sin restaurarlo
"%PGBIN%\pg_restore.exe" --list "%ARCHIVO%" > nul 2>&1

if %ERRORLEVEL% EQU 0 (
    echo [OK] Verificacion de integridad EXITOSA.
) else (
    echo [ADVERTENCIA] El respaldo podria estar danado.
)

echo.
echo ============================================
echo  Limpiando respaldos antiguos (mas de 30 dias)
echo ============================================
forfiles /p "%CARPETA_BACKUP%" /m *.backup /d -30 /c "cmd /c del @path" 2>nul

echo.
echo Respaldo finalizado: %ARCHIVO%
echo.

:fin
REM Quitar "pause" si se ejecuta de forma automatica programada.
pause
