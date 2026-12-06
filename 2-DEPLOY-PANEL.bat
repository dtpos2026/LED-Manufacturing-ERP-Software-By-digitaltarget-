@echo off
echo === DT Super Admin panel - build for Netlify / Cloudflare (free) ===
call npm install || goto :fail
call npm run build -w admin || goto :fail
echo.
echo DONE. The ready panel is in the folder:  admin\dist
echo Upload that folder at https://app.netlify.com/drop  (drag the "dist" folder onto the page). You get a free web link.
pause
exit /b 0
:fail
echo.
echo ERROR - please copy the text above and send it.
pause
exit /b 1
