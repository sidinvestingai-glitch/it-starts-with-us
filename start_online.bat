@echo off
setlocal
rem Start It Starts With Us and open a temporary public link (Cloudflare Tunnel).
rem Keep this window open while you play. The link changes each time you run it.
cd /d "%~dp0"
if not exist "data" mkdir "data"
if not exist "tools\cloudflared.exe" (
  echo tools\cloudflared.exe is missing.
  echo Download it from https://github.com/cloudflare/cloudflared and put it in the tools folder.
  pause
  exit /b 1
)
set "PORT=5080"
set "LOCAL=http://127.0.0.1:5080"

call :health
if not errorlevel 1 (
  echo.
  echo It Starts With Us is already running on this computer. Using that server.
  goto :tunnel
)

"%SystemRoot%\System32\netstat.exe" -ano | "%SystemRoot%\System32\findstr.exe" /r /c:":%PORT% .*LISTENING" >nul
if not errorlevel 1 (
  echo.
  echo Port %PORT% is used by another program. Close it, then run this file again.
  pause
  exit /b 1
)

start "It Starts With Us server" /min cmd /c "python app.py >> data\between_us.log 2>&1"
for /l %%i in (1,1,15) do (
  %SystemRoot%\System32\timeout.exe /t 1 /nobreak >nul
  call :health
  if not errorlevel 1 goto :tunnel
)
echo.
echo It Starts With Us did not start. Check data\between_us.log for the reason.
pause
exit /b 1

:tunnel
echo.
echo A public link will appear below, like https://something.trycloudflare.com
echo Send that link to your person. Keep this window open while you play.
echo Press Ctrl+C to close the public link.
echo.
tools\cloudflared.exe tunnel --url %LOCAL% --no-autoupdate
pause
exit /b 0

:health
"%SystemRoot%\System32\curl.exe" -s -f -m 2 "%LOCAL%/api/health" | "%SystemRoot%\System32\findstr.exe" /c:"ok" >nul
exit /b %errorlevel%
