@echo off
echo === DT Super Admin panel - build and put online (Firebase Hosting, free) ===
call npm install || goto :fail
call npm run login:firebase || goto :fail
echo.
echo Choose your NEW Firebase project from the list (arrow keys + Enter), then type any short name, for example  panel
call npm run use:firebase || goto :fail
call npm run deploy:panel || goto :fail
echo.
echo DONE. The panel link is printed above as "Hosting URL".
pause
exit /b 0
:fail
echo.
echo ERROR - please copy the text above and send it.
pause
exit /b 1
