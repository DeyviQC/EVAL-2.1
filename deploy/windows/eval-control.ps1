<#
.SYNOPSIS
    Status, start, stop and restart for the always-on EVAL server.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File deploy\windows\eval-control.ps1 status
#>
[CmdletBinding()]
param(
    [Parameter(Position = 0)][ValidateSet('status', 'start', 'stop', 'restart', 'logs')][string]$Command = 'status',
    [string]$ConfigPath = ''
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'EvalServer.psm1') -Force
if (!(Test-EvalAdministrator)) {
    # eval.env and the run folder are readable only by Administrators: reopen elevated.
    $argList = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-NoExit', '-File', ('"' + $PSCommandPath + '"'), $Command)
    if ($ConfigPath) { $argList += @('-ConfigPath', ('"' + $ConfigPath + '"')) }
    Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $argList
    exit 0
}
if (!$ConfigPath) { $ConfigPath = Get-EvalDefaultConfigPath }
$config = Read-EvalConfig $ConfigPath
$taskName = Get-EvalTaskName
$run = Get-EvalRunDirectory $config
$logs = Get-EvalLogDirectory $config
$port = [int]$config['EVAL_HTTPS_PORT']
$dbPort = [int]$config['EVAL_DB_PORT']

function Show-Status {
    $task = Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    if (!$task) { Write-Host "Task '$taskName' is not installed. Run install-server.ps1." -ForegroundColor Yellow; return }
    $info = Get-ScheduledTaskInfo -TaskName $taskName
    Write-Host "Task:        $($task.State) (last result $($info.LastTaskResult), last run $($info.LastRunTime))"
    Write-Host ("MySQL  :$dbPort  " + $(if (Test-EvalPortListening $dbPort) { 'listening' } else { 'DOWN' }))
    Write-Host ("HTTPS  :$port  " + $(if (Test-EvalPortListening $port) { 'listening' } else { 'DOWN' }))
    $recordPath = Join-Path $run 'processes.json'
    if (Test-Path -LiteralPath $recordPath) {
        $records = @([IO.File]::ReadAllText($recordPath) | ConvertFrom-Json)
        $alive = @($records | Where-Object { Get-Process -Id $_.pid -ErrorAction SilentlyContinue })
        Write-Host "Processes:   $($alive.Count) of $($records.Count) running ($((($records | ForEach-Object { $_.name }) -join ', ')))"
    }
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        [Net.ServicePointManager]::ServerCertificateValidationCallback = { $true }
        $response = Invoke-WebRequest -Uri "https://127.0.0.1:$port/auth/session" -UseBasicParsing -TimeoutSec 10
        Write-Host "Health:      HTTP $($response.StatusCode) from /auth/session" -ForegroundColor Green
    } catch {
        Write-Host ("Health:      FAILED (" + $_.Exception.Message + ")") -ForegroundColor Red
    } finally { [Net.ServicePointManager]::ServerCertificateValidationCallback = $null }
    foreach ($h in (Get-EvalPublicHosts $config)) { Write-Host "Tablets:     https://${h}:$port" }
    Write-Host "Logs:        $logs"
}

function Stop-Eval {
    Assert-EvalAdministrator
    Disable-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue | Out-Null   # keeps the watchdog from restarting it
    if (!(Test-Path -LiteralPath $run)) { [void](New-Item -ItemType Directory -Path $run -Force) }
    [IO.File]::WriteAllText((Join-Path $run 'stop.flag'), 'stop')
    $deadline = (Get-Date).AddSeconds(60)
    while (((Test-EvalPortListening $port) -or (Test-EvalPortListening $dbPort)) -and (Get-Date) -lt $deadline) { Start-Sleep -Seconds 1 }
    Stop-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue
    $recordPath = Join-Path $run 'processes.json'
    if (Test-Path -LiteralPath $recordPath) {
        foreach ($r in @([IO.File]::ReadAllText($recordPath) | ConvertFrom-Json)) {
            $p = Get-Process -Id $r.pid -ErrorAction SilentlyContinue
            if ($p -and $p.Path -ieq $r.exe) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
        }
        Remove-Item -LiteralPath $recordPath -Force -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath (Join-Path $run 'stop.flag') -Force -ErrorAction SilentlyContinue
    Write-Output 'EVAL stopped. It stays off (also after reboot) until: eval-control.ps1 start'
}

function Start-Eval {
    Assert-EvalAdministrator
    Remove-Item -LiteralPath (Join-Path $run 'stop.flag') -Force -ErrorAction SilentlyContinue
    Enable-ScheduledTask -TaskName $taskName | Out-Null
    Start-ScheduledTask -TaskName $taskName
    if (Wait-EvalPort $port 90) { Write-Output 'EVAL started.'; Show-Status } else { Write-Warning "Port $port not open after 90 s. See $logs\supervisor.log"; exit 1 }
}

switch ($Command) {
    'status'  { Show-Status }
    'start'   { Start-Eval }
    'stop'    { Stop-Eval }
    'restart' { Stop-Eval; Start-Eval }
    'logs'    { Get-Content -LiteralPath (Join-Path $logs 'supervisor.log') -Tail 60 }
}
