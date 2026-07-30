@echo off
setlocal
cd /d "%~dp0"
echo [1/6] Installing packages...
call npm install || goto :error
echo [2/6] Building web app...
call npm run build || goto :error
echo [3/6] Syncing Android...
call npx cap sync android || goto :error
echo [4/6] Cleaning old Android build...
cd android
call gradlew.bat clean || goto :error
echo [5/6] Removing old emulator installation...
adb uninstall in.veyrawallet.app >nul 2>&1
echo [6/6] Opening Android Studio project...
cd ..
call npx cap open android
exit /b 0
:error
echo.
echo Fix stopped because a command failed.
pause
exit /b 1
