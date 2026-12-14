@echo off
cd /d "%~dp0"
echo Dang khoi dong server Ong Vang Ve & Binh Chon...
start "" http://localhost:3000
node server.js
pause
