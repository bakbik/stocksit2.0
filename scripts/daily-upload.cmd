@echo off
rem Run by the Windows scheduled task "Stocksit daily upload": scrape Bizportal on this PC and
rem upload the snapshot to the site. Output goes to .data\upload.log.
cd /d "%~dp0.."
if not exist .data mkdir .data
"C:\Program Files\nodejs\node.exe" --use-system-ca --env-file-if-exists=.env --import tsx scripts\upload.ts >> .data\upload.log 2>&1
