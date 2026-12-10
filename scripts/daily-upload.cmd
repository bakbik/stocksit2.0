@echo off
rem Daily scrape and upload. Task Scheduler only restarts a task that fails to
rem start, not one that exits with an error, so the retries live here: up to 4
rem tries, 15 minutes apart. ping is the wait because timeout refuses to run
rem without console input.
cd /d "%~dp0.."
if not exist .data mkdir .data
for /l %%i in (1,1,4) do (
  "C:\Program Files\nodejs\node.exe" --use-system-ca --env-file-if-exists=.env --import tsx scripts\upload.ts >> .data\upload.log 2>&1 && exit /b 0
  if %%i lss 4 ping -n 901 127.0.0.1 >nul
)
exit /b 1
