@echo off
pushd "%~dp0"
echo Open http://127.0.0.1:4191/merchant and http://127.0.0.1:4191/
node.exe server.mjs --demo
if errorlevel 1 pause
popd
