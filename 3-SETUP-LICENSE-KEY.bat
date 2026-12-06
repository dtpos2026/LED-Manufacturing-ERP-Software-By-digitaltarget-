@echo off
echo === Licence signing key (do this ONCE, before building the Windows app) ===
if exist license-private.pem ( echo license-private.pem already exists - keep using it. Nothing to do. & pause & exit /b 0 )
node supabase\scripts\gen-license-keys.mjs || goto :fail
echo.
echo NEXT (2 small steps):
echo  1) Paste the one line from license-public-key.txt into desktop\cloud.config.json as "licensePublicKey".
echo  2) In Supabase: Edge Functions - Secrets - add LICENSE_SIGNING_KEY = full text of license-private.pem
echo Keep license-private.pem safe. Never share it with anyone.
pause
exit /b 0
:fail
echo ERROR - please copy the text above and send it.
pause
exit /b 1
