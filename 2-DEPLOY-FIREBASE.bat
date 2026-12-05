@echo off
echo === DT Super Admin - Firebase deploy (project led-manufacturing-erp-dt) ===
call npm install || goto :fail
call npm run build:contracts || goto :fail
call npm run build -w admin || goto :fail
call npx firebase login || goto :fail
call npx firebase deploy --only firestore:rules,firestore:indexes,hosting || goto :fail
echo.
echo Rules + website deployed. Cloud Functions (licences) need the signing key first - see 3-SETUP-LICENSE-KEY.bat
pause
exit /b 0
:fail
echo.
echo ERROR - please copy the text above and send it.
pause
exit /b 1
