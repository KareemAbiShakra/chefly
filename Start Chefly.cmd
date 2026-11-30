@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required to run Chefly.
  pause
  exit /b 1
)
echo Starting Chefly. Keep this window open while using the app.
echo Open http://127.0.0.1:3000 in your browser once the server is ready.
node server.js
echo Chefly has stopped. If the port is already in use, close the other Chefly server first.
pause
