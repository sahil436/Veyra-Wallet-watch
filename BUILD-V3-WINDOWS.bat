@echo off
setlocal
cd /d "%~dp0"
echo Installing dependencies...
call npm install || goto :error
echo Building Veyra Wallet v3...
call npm run build || goto :error
echo Syncing Android project...
call npx cap sync android || goto :error
echo Opening Android Studio...
call npx cap open android || goto :error
exit /b 0
:error
echo Build stopped because a command failed.
pause
exit /b 1
