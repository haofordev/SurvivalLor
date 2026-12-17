@echo off
rem Run the game locally for coding / testing: game server (reloads on code changes) + Vite client.
rem Never touches the live server: ports 3100 / 5174 and its own data folder data-local\.
chcp 65001 >nul
cd /d "%~dp0"

if not exist node_modules (
  echo Cài thư viện lần đầu ^(npm install^)...
  call npm install || goto :fail
)

set PORT=3100
set GAME_PORT=3100
set VITE_PORT=5174
set DATA_DIR=%~dp0data-local
rem Local admin password: kept in data-local\accounts.json. On the very first run the server makes a random
rem one and writes it to data-local\admin-password.txt. To reset it: set ADMIN_PASSWORD=... before running.

echo.
echo   Game chạy ở máy này:  http://localhost:5174
echo   Dữ liệu riêng:        %DATA_DIR%
if defined ADMIN_PASSWORD (
  echo   Đăng nhập admin:      admin / %ADMIN_PASSWORD%
) else (
  echo   Đăng nhập admin:      mật khẩu trong %DATA_DIR%\admin-password.txt
)
echo   Sửa code là tự nạp lại. Dừng: Ctrl+C
echo.

rem Open the browser once Vite is up (set NO_BROWSER=1 to skip).
if not defined NO_BROWSER start "" /b cmd /c "timeout /t 6 /nobreak >nul & start http://localhost:5174"
call npm run dev
goto :eof

:fail
echo Lỗi khi cài thư viện.
pause
