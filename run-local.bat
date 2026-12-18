@echo off
rem run-local.bat: build client + server on port 3100 (page, /api, /ws on one port; tunnel 3100 to share).
rem run-local.bat dev: server :3100 + Vite :3000 with hot reload. Data: data-local\ (not the live data\).
rem An old local server still on port 3100 is stopped first (asks Y/N); the browser opens when the page is up.
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules call npm install || goto :fail

set PORT=3100
set GAME_PORT=3100
set VITE_PORT=3000
set DATA_DIR=%~dp0data-local
set CLIENT_DIST=%~dp0data-local\client-dist
rem MySQL (server\.env): its own database, not the live one.
set DB_NAME=wood_survival_local
if not defined ADMIN_PASSWORD if exist "%DATA_DIR%\local-admin-password.txt" set /p ADMIN_PASSWORD=<"%DATA_DIR%\local-admin-password.txt"

call :freeport %PORT% || goto :fail

if /i "%~1"=="dev" goto :dev

pushd client
call npx vite build --outDir "%CLIENT_DIST%" --emptyOutDir || (popd & goto :fail)
popd
call :openwhenup %PORT%
call npm run dev -w server
goto :end

rem ---- dev: server :3100 + Vite :3000. Port 3000 may be the LIVE server: never stopped here.
:dev
call :portpid %VITE_PORT%
if defined OLDPID goto :vitebusy
set CLIENT_DIST=
call :openwhenup %VITE_PORT%
call npm run dev
goto :end
:vitebusy
echo [run-local] Cong %VITE_PORT% dang co chuong trinh khac dung (PID %OLDPID%), co the la server that. Tat no roi chay lai.
goto :fail

rem ---- OLDPID = PID listening on port %1 (empty if free)
:portpid
set OLDPID=
for /f "tokens=5" %%p in ('netstat -ano ^| findstr /r /c:"TCP.*:%1 .*LISTENING"') do set OLDPID=%%p
exit /b 0

rem ---- Port %1 busy: ask, then stop that process.
:freeport
call :portpid %1
if not defined OLDPID exit /b 0
echo [run-local] Cong %1 dang bi chiem boi PID %OLDPID% (thuong la server local lan truoc chua tat).
tasklist /fi "PID eq %OLDPID%" /fo list | findstr /i "Image"
choice /c YN /m "Tat no de chay ban moi"
if errorlevel 2 exit /b 1
taskkill /pid %OLDPID% /t /f >nul || exit /b 1
timeout /t 1 /nobreak >nul
call :portpid %1
if defined OLDPID (
  echo [run-local] Van chua giai phong duoc cong %1.
  exit /b 1
)
exit /b 0

rem ---- Opens http://localhost:%1 in the browser once something listens there (gives up after 2 minutes).
:openwhenup
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 120;$i++){ if(Get-NetTCPConnection -LocalPort %1 -State Listen -ErrorAction SilentlyContinue){ Start-Process 'http://localhost:%1'; break }; Start-Sleep 1 }"
exit /b 0

:end
echo.
echo [run-local] Server da dung.
:fail
pause
