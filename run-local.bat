@echo off
rem run-local.bat: build client + server on port 3100 (page, /api, /ws on one port; tunnel 3100 to share).
rem run-local.bat dev: server :3100 + Vite :3000 with hot reload. Data: data-local\ (not the live data\).
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules call npm install || goto :fail

set PORT=3100
set GAME_PORT=3100
set VITE_PORT=3000
set DATA_DIR=%~dp0data-local
set CLIENT_DIST=%~dp0data-local\client-dist
if not defined ADMIN_PASSWORD if exist "%DATA_DIR%\local-admin-password.txt" set /p ADMIN_PASSWORD=<"%DATA_DIR%\local-admin-password.txt"

if /i "%~1"=="dev" (
  set CLIENT_DIST=
  call npm run dev
  goto :eof
)

pushd client
call npx vite build --outDir "%CLIENT_DIST%" --emptyOutDir || (popd & goto :fail)
popd
call npm run dev -w server
goto :eof

:fail
pause
