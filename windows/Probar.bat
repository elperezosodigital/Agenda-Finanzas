@echo off
rem Prueba rapida sin instalar: doble clic. Se apaga al cerrar esta ventana.
where node >nul 2>nul || (echo Falta Node.js. Descarguelo de https://nodejs.org & pause & exit /b 1)
start "" http://localhost:8377
node "%~dp0..\servidor\servidor.js"
pause
