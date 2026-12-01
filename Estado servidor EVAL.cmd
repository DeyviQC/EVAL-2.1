@echo off
title EVAL - estado del servidor
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy\windows\eval-control.ps1" status
if errorlevel 1 pause
