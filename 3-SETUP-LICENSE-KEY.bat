@echo off
echo === Licence key setup (once) ===
call npm run login:supabase || goto :fail
call npm run setup:licence || goto :fail
pause
exit /b 0
:fail
echo ERROR - please copy the text above and send it.
pause
exit /b 1
