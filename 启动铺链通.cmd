@echo off
setlocal
pushd "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 22.13 or higher is required.
  pause
  popd
  exit /b 1
)
echo Open http://127.0.0.1:4190/ in your browser.
echo Keep this window open. Press Ctrl+C to stop.
node.exe server.mjs
if errorlevel 1 pause
popd
endlocal
