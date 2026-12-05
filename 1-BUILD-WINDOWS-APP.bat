@echo off
echo === LED BULB MANUFACTURING ERP - Windows installer build ===
call npm install || goto :fail
call npm run build:contracts || goto :fail
call npm run dist -w desktop || goto :fail
echo.
echo DONE. Installer is in: desktop\release  (the .exe file)
pause
exit /b 0
:fail
echo.
echo ERROR - please copy the text above and send it.
pause
exit /b 1
