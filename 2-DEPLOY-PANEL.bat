@echo off
echo === DT Super Admin panel - build and put online (Firebase Hosting, free) ===
call npm install || goto :fail
call npm run login:firebase || goto :fail
call npm run deploy:panel || goto :fail
echo.
echo DONE. Panel: https://led-manufacturing-erp-dt-a789d.web.app
pause
exit /b 0
:fail
echo.
echo ERROR - please copy the text above and send it.
pause
exit /b 1
