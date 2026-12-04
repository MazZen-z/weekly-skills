@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run.ps1" %*
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo [Error] Execution failed. Check the messages above.
    pause
    exit /b %ERRORLEVEL%
)
