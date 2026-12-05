@echo off
echo === LED BULB MANUFACTURING ERP - Windows installer build ===
echo Needs Node.js 22 (https://nodejs.org). If you see a "symbolic link" error, right-click this file - Run as administrator.
call npm install || goto :fail
call npm run build || goto :fail
call npm run dist || goto :fail
echo.
echo DONE. Installer is in: desktop\release  (LED-Bulb-ERP-Setup-x.x.x.exe)
pause
exit /b 0
:fail
echo.
echo ERROR - please copy the text above and send it.
pause
exit /b 1
