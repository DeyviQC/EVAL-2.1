<#
.SYNOPSIS
    A14: runs the EVAL MySQL as a real Windows service ("EVAL-MySQL", automatic start, restart on failure).
    UNTESTED: needs Administrator; run it at school after install-server.ps1.

.DESCRIPTION
    Writes C:\EVAL\config\my.ini with exactly the options the supervisor uses (Get-EvalMysqlOptions),
    stops the supervised mysqld cleanly, registers the service with "mysqld --install", sets
    EVAL_MYSQL_SERVICE so the supervisor stops launching mysqld itself (no PID file that can go
    stale after a power cut), starts it and checks /health.
    Closure test (by hand): unplug the server, plug it back, wait 2 minutes, run "Estado servidor EVAL".
    Rollback: install-mysql-service.ps1 -Remove
#>
[CmdletBinding()]
param([string]$ConfigPath = '', [string]$ServiceName = 'EVAL-MySQL', [switch]$Remove)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'EvalServer.psm1') -Force
Assert-EvalAdministrator
if (!$ConfigPath) { $ConfigPath = Get-EvalDefaultConfigPath }
$config = Read-EvalConfig $ConfigPath
$paths = Get-EvalPaths $config
$dbPort = [int]$config['EVAL_DB_PORT']

& (Join-Path $PSScriptRoot 'eval-control.ps1') stop      # supervisor shuts its mysqld down cleanly
if ($Remove) {
    if (Get-Service -Name $ServiceName -ErrorAction SilentlyContinue) {
        Stop-Service -Name $ServiceName -ErrorAction SilentlyContinue
        & $paths.mysqld --remove $ServiceName | Out-Null
    }
    $config.Remove('EVAL_MYSQL_SERVICE')
    Write-EvalConfig $ConfigPath $config 'EVAL server configuration (rewritten by install-mysql-service.ps1 -Remove)'
    & (Join-Path $PSScriptRoot 'eval-control.ps1') start
    return
}
if (Test-EvalPortListening $dbPort) { throw "Port $dbPort is still in use; stop the other MySQL first." }

$ini = Join-Path $config['EVAL_HOME'] 'config\my.ini'
$lines = @('[mysqld]')
foreach ($option in (Get-EvalMysqlOptions $config).GetEnumerator()) {
    if ($null -eq $option.Value) { $lines += $option.Key } else { $lines += ($option.Key + '="' + $option.Value.Replace('\', '/') + '"') }
}
[IO.File]::WriteAllLines($ini, $lines, [Text.UTF8Encoding]::new($false))
Protect-EvalPath $ini

if (!(Get-Service -Name $ServiceName -ErrorAction SilentlyContinue)) {
    $out = & $paths.mysqld --install $ServiceName "--defaults-file=$ini" 2>&1
    if ($LASTEXITCODE -ne 0) { throw "mysqld --install failed: $out" }
}
& sc.exe config $ServiceName start= delayed-auto | Out-Null
& sc.exe failure $ServiceName reset= 86400 actions= restart/5000/restart/15000/restart/60000 | Out-Null
Start-Service -Name $ServiceName
if (!(Wait-EvalPort $dbPort 60)) { throw "Service $ServiceName did not open port $dbPort; see $($config['EVAL_HOME'])\logs\mysql-error.log" }

$config['EVAL_MYSQL_SERVICE'] = $ServiceName
Write-EvalConfig $ConfigPath $config 'EVAL server configuration (rewritten by install-mysql-service.ps1)'
& (Join-Path $PSScriptRoot 'eval-control.ps1') start
Write-Host "[EVAL] MySQL now runs as service $ServiceName (delayed automatic start, restarts on failure)."
