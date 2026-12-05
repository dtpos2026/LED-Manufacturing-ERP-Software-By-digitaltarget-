@echo off
echo === Licence signing key + Cloud Functions deploy ===
echo Needs Firebase Blaze plan. Do this BEFORE building the Windows app (script 1).
if not exist license-private.pem ( node firebase\scripts\gen-license-keys.mjs || goto :fail )
echo.
echo Copy the JSON-ready public key printed above into desktop\cloud.config.json  ("licensePublicKey").
echo Keep license-private.pem safe. Never share it.
pause
call npx firebase login || goto :fail
call npx firebase functions:secrets:set LICENSE_SIGNING_KEY < license-private.pem || goto :fail
call npm run build -w functions || goto :fail
call npx firebase deploy --only functions || goto :fail
echo DONE.
pause
exit /b 0
:fail
echo ERROR - please copy the text above and send it.
pause
exit /b 1
