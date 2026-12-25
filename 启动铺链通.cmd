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
set "PORT=4190"
echo Opening http://127.0.0.1:4190/ automatically...
echo Keep this window open. Press Ctrl+C to stop.
node.exe server.mjs --open
if errorlevel 1 pause
popd
endlocal
