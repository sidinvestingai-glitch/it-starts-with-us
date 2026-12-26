@echo off
rem Start It Starts With Us on port 5080 in a minimised window, then open it in the browser.
cd /d "%~dp0"
if not exist "data" mkdir "data"
set "PORT=5080"
start "It Starts With Us" /min cmd /c "python app.py >> data\between_us.log 2>&1"
echo Starting It Starts With Us at http://127.0.0.1:5080 ...
timeout /t 2 /nobreak >nul
start "" "http://127.0.0.1:5080"
