@echo off
echo === DT Super Admin - Firebase deploy (project led-manufacturing-erp-dt) ===
call npm install || goto :fail
call npm run build || goto :fail
call npm run login || goto :fail
call npm run deploy || goto :fail
echo.
echo DONE. Panel: https://led-manufacturing-erp-dt.web.app
echo Licence Cloud Functions are separate: run 3-SETUP-LICENSE-KEY.bat (needs Blaze plan).
pause
exit /b 0
:fail
echo.
echo ERROR - please copy the text above and send it.
pause
exit /b 1
