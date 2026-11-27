<#
.SYNOPSIS
    Keeps EVAL running: MySQL, the PHP workers and the HTTPS proxy.

.DESCRIPTION
    Started by the "EVAL Servidor" scheduled task at boot (as SYSTEM, no user logged in).
    Reads everything from eval.env, starts the processes in order, checks them every
    few seconds and restarts any that stop. Ends cleanly when eval-control.ps1 writes
    run\stop.flag. Uses the same processes that were load-tested (php -S + https-proxy.mjs),
    only supervised; IIS/FastCGI is step B.
#>
[CmdletBinding()]
param([string]$ConfigPath = '')

$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'EvalServer.psm1') -Force
if (!$ConfigPath) { $ConfigPath = Get-EvalDefaultConfigPath }
$config = Read-EvalConfig $ConfigPath
$paths = Get-EvalPaths $config
$run = Get-EvalRunDirectory $config
$logs = Get-EvalLogDirectory $config
foreach ($dir in @($run, $logs, $paths.materials, $paths.deliveries)) {
    if (!(Test-Path -LiteralPath $dir)) { [void](New-Item -ItemType Directory -Path $dir -Force) }
}
$stopFlag = Join-Path $run 'stop.flag'
$recordPath = Join-Path $run 'processes.json'

$mutex = New-Object Threading.Mutex($false, 'Global\EVAL-Supervisor')
if (!$mutex.WaitOne(0)) { Write-EvalLog $config 'Another supervisor is already running; exiting.'; exit 0 }

function Log([string]$Message) { Write-EvalLog $config $Message }

# Phase 1: with EVAL_WEB_SERVER=iis, IIS serves EVAL (FastCGI) and this supervisor only keeps MySQL
# (unless EVAL_MYSQL_SERVICE names a Windows service) and watches /health.
$webServer = Get-EvalWebServer $config
$mysqlService = Get-EvalMysqlServiceName $config
$required = @($paths.mysqld, $config['EVAL_MYSQL_DATADIR'])
if ($webServer -eq 'node') { $required += @($paths.php, $paths.phpIni, $paths.router, $paths.proxy, $paths.dist, $config['EVAL_TLS_CERT'], $config['EVAL_TLS_KEY']) }
foreach ($path in $required) {
    if (!(Test-Path -LiteralPath $path)) { Log "Missing required path: $path"; exit 2 }
}
$node = $null
if ($webServer -eq 'node') { $node = Get-EvalNodeExe $config }
$httpsPort = [int]$config['EVAL_HTTPS_PORT']
$dbPort = [int]$config['EVAL_DB_PORT']
$workerCount = [int]$config['EVAL_WORKERS']
$upstreamPorts = @(18080..(18080 + $workerCount - 1))

# ---- leftovers from a previous run (crash or forced task end) ---------------------------
function Stop-RecordedProcesses {
    if (!(Test-Path -LiteralPath $recordPath)) { return }
    $records = @()
    try { $records = @([IO.File]::ReadAllText($recordPath) | ConvertFrom-Json) } catch { $records = @() }
    foreach ($r in $records) {
        $p = Get-Process -Id $r.pid -ErrorAction SilentlyContinue
        if ($p -and $p.Path -and ($p.Path -ieq $r.exe) -and ($p.StartTime.ToUniversalTime().Ticks.ToString() -eq [string]$r.started)) {
            Log "Stopping leftover $($r.name) (pid $($r.pid))."
            Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
        }
    }
    Remove-Item -LiteralPath $recordPath -Force -ErrorAction SilentlyContinue
}
Stop-RecordedProcesses
Remove-Item -LiteralPath $stopFlag -Force -ErrorAction SilentlyContinue

# ---- child definitions ----------------------------------------------------------------------
$proxyKey = New-EvalSecret 32   # 64 hex chars, new on every supervisor start
$origins = (Get-EvalOrigins $config) -join ','

$opcache = ''
$iniText = [IO.File]::ReadAllText($paths.phpIni)
if ($config.Contains('EVAL_OPCACHE') -and $config['EVAL_OPCACHE'] -eq '0') {
    $opcache = ''
} elseif ($iniText -match '(?im)^\s*zend_extension\s*=\s*(php_)?opcache') {
    $opcache = ' -d opcache.enable=1 -d opcache.enable_cli=1'
} elseif (Test-Path -LiteralPath $paths.opcacheDll) {
    $opcache = ' -d zend_extension=opcache -d opcache.enable=1 -d opcache.enable_cli=1 -d opcache.memory_consumption=128 -d opcache.max_accelerated_files=20000 -d opcache.validate_timestamps=1 -d opcache.revalidate_freq=60'
}

$uploadMax = '155M'; $postMax = '160M'
if ($config.Contains('EVAL_UPLOAD_MAX') -and $config['EVAL_UPLOAD_MAX']) { $uploadMax = $config['EVAL_UPLOAD_MAX'] }
if ($config.Contains('EVAL_POST_MAX') -and $config['EVAL_POST_MAX']) { $postMax = $config['EVAL_POST_MAX'] }

$phpEnv = Get-EvalDbEnvironment $config 'runtime'
$phpEnv['EVAL_PROXY_KEY'] = $proxyKey
$phpEnv['EVAL_RUNTIME_KEY'] = $config['EVAL_RUNTIME_KEY']
$phpEnv['EVAL_RUNTIME_ORIGIN'] = $origins
$phpEnv['EVAL_UI_ENABLED'] = '1'
$phpEnv['EVAL_MATERIAL_ROOT'] = $paths.materials
$sessionMinutes = '30'
if ($config.Contains('EVAL_SESSION_MINUTES') -and $config['EVAL_SESSION_MINUTES']) { $sessionMinutes = $config['EVAL_SESSION_MINUTES'] }
$phpEnv['EVAL_SESSION_MINUTES'] = $sessionMinutes
foreach ($passThrough in @('EVAL_LAN_CIDRS', 'EVAL_EXTERNAL_HOSTS', 'EVAL_ACCESS_TEAM_DOMAIN', 'EVAL_ACCESS_AUD', 'EVAL_STUDENT_LOGIN_ORIGINS', 'EVAL_STUDENT_QR_SOURCES', 'EVAL_STUDENT_PASSWORD_LOGIN')) {
    if ($config.Contains($passThrough) -and $config[$passThrough]) { $phpEnv[$passThrough] = $config[$passThrough] }
}

$allowedHosts = @('127.0.0.1', 'localhost') + (Get-EvalPublicHosts $config)
$proxyEnv = [ordered]@{
    EVAL_PROXY_KEY     = $proxyKey
    EVAL_UI_ENABLED    = '1'
    EVAL_BIND_ADDRESS  = $config['EVAL_BIND_ADDRESS']
    EVAL_ALLOWED_HOSTS = (($allowedHosts | Select-Object -Unique) -join ',')
}
foreach ($passThrough in @('EVAL_EXTERNAL_HOSTS', 'EVAL_LAN_CIDRS')) {
    if ($config.Contains($passThrough) -and $config[$passThrough]) { $proxyEnv[$passThrough] = $config[$passThrough] }
}

$mysqlArgs = @('--no-defaults')
foreach ($option in (Get-EvalMysqlOptions $config).GetEnumerator()) {
    if ($null -eq $option.Value) { $mysqlArgs += ('--' + $option.Key) }
    elseif ($option.Value -match '[\\/:]') { $mysqlArgs += ('--' + $option.Key + '="' + $option.Value + '"') }
    else { $mysqlArgs += ('--' + $option.Key + '=' + $option.Value) }
}

$phpErrorLog = Join-Path $logs 'php-errors.log'
$children = New-Object Collections.Generic.List[object]
if (!$mysqlService) {
    $children.Add([pscustomobject]@{ name = 'mysql'; exe = $paths.mysqld; args = ($mysqlArgs -join ' '); env = @{}; port = $dbPort; process = $null; restarts = (New-Object 'Collections.Generic.List[datetime]'); holdUntil = [datetime]::MinValue })
}
if ($webServer -eq 'node') {
    foreach ($port in $upstreamPorts) {
        $phpArgs = '-c "' + $paths.phpIni + '" -d display_errors=0 -d log_errors=1 -d error_log="' + $phpErrorLog + '" -d upload_max_filesize=' + $uploadMax + ' -d post_max_size=' + $postMax + ' -d max_execution_time=120' + $opcache + ' -S 127.0.0.1:' + $port + ' "' + $paths.router + '"'
        $children.Add([pscustomobject]@{ name = "php-$port"; exe = $paths.php; args = $phpArgs; env = $phpEnv; port = $port; process = $null; restarts = (New-Object 'Collections.Generic.List[datetime]'); holdUntil = [datetime]::MinValue })
    }
    $proxyArgs = '"' + $paths.proxy + '" ' + $httpsPort + ' ' + ($upstreamPorts -join ',') + ' "' + $config['EVAL_TLS_CERT'] + '" "' + $config['EVAL_TLS_KEY'] + '"'
    $children.Add([pscustomobject]@{ name = 'proxy'; exe = $node; args = $proxyArgs; env = $proxyEnv; port = $httpsPort; process = $null; restarts = (New-Object 'Collections.Generic.List[datetime]'); holdUntil = [datetime]::MinValue })
}

function Test-MySqlUp {
    if ($mysqlService) { return (Test-EvalPortListening $dbPort) }
    return (Test-ChildAlive ($children | Where-Object { $_.name -eq 'mysql' } | Select-Object -First 1))
}

function Confirm-MySqlService {
    # A14: with MySQL as a Windows service there is no PID file to go stale; just make sure it runs.
    if (!$mysqlService) { return }
    $service = Get-Service -Name $mysqlService -ErrorAction SilentlyContinue
    if (!$service) { Log "MySQL service '$mysqlService' not found (run install-mysql-service.ps1)."; return }
    if ($service.Status -ne 'Running') {
        Log "MySQL service '$mysqlService' is $($service.Status); starting it."
        try { Start-Service -Name $mysqlService -ErrorAction Stop } catch { Log ('Could not start MySQL service: ' + $_.Exception.Message) }
    }
}

# A12: /health every 60 s; an event is written when it turns bad (two failures in a row) and when it recovers.
$healthState = [pscustomobject]@{ next = (Get-Date).AddSeconds(30); failures = 0; alerted = $false }
function Watch-Health {
    if ((Get-Date) -lt $healthState.next) { return }
    $healthState.next = (Get-Date).AddSeconds(60)
    $result = Invoke-EvalHealth $config
    if ($result.ok) {
        if ($healthState.alerted) { Write-EvalEvent $config 'EVAL /health is OK again.' 'Information' 1000; Log 'Health recovered.' }
        $healthState.failures = 0; $healthState.alerted = $false
        return
    }
    $healthState.failures++
    $detail = if ($result.checks) { ($result.checks.PSObject.Properties | ForEach-Object { $_.Name + '=' + $_.Value }) -join ', ' } else { "HTTP $($result.status)" }
    Log "Health check failed ($($healthState.failures)): $detail"
    if ($healthState.failures -ge 2 -and !$healthState.alerted) {
        Write-EvalEvent $config "EVAL /health is failing: $detail. See $logs." 'Error' 1001
        $healthState.alerted = $true
    }
}

function Save-Records {
    $records = @()
    foreach ($c in $children) {
        if ($c.process -and !$c.process.HasExited) {
            $records += [ordered]@{ name = $c.name; pid = $c.process.Id; exe = [IO.Path]::GetFullPath($c.exe); started = $c.process.StartTime.ToUniversalTime().Ticks.ToString() }
        }
    }
    [IO.File]::WriteAllText($recordPath, (ConvertTo-Json -InputObject @($records) -Depth 4), [Text.UTF8Encoding]::new($false))
}

function Start-EvalChildProcess($child) {
    if (Test-EvalPortListening $child.port) {
        Log "Port $($child.port) for $($child.name) is held by another process; waiting."
        $child.holdUntil = (Get-Date).AddSeconds(30)
        return
    }
    $info = New-EvalProcessStartInfo $child.exe $child.args $child.env $config['EVAL_APP_ROOT']
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $process = New-Object Diagnostics.Process
    $process.StartInfo = $info
    [void]$process.Start()
    $info.EnvironmentVariables.Clear()
    # php -S writes one access line per request; read and discard so the pipe never blocks.
    $process.BeginOutputReadLine()
    $process.BeginErrorReadLine()
    $child.process = $process
    $child.restarts.Add((Get-Date))
    Log "Started $($child.name) (pid $($process.Id))."
}

function Test-ChildAlive($child) {
    if (!$child.process) { return $false }
    if (!$child.process.HasExited) { return $true }
    # MySQL on Windows may hand over to a child process; the port is the source of truth.
    if ($child.name -eq 'mysql' -and (Test-EvalPortListening $child.port)) { return $true }
    return $false
}

function Stop-MySqlGracefully {
    $mysqlChild = $children | Where-Object { $_.name -eq 'mysql' } | Select-Object -First 1
    if (!(Test-EvalPortListening $dbPort)) { return }
    if (Test-Path -LiteralPath $paths.mysqladmin) {
        $run = Get-EvalRunDirectory $config
        $cnf = Join-Path $run ('admin-' + [Guid]::NewGuid().ToString('N') + '.cnf')
        $rootPassword = ''
        if ($config.Contains('EVAL_MYSQL_ROOT_PASSWORD')) { $rootPassword = $config['EVAL_MYSQL_ROOT_PASSWORD'] }
        try {
            [IO.File]::WriteAllText($cnf, '', [Text.UTF8Encoding]::new($false)); Protect-EvalPath $cnf
            [IO.File]::WriteAllText($cnf, "[client]`r`nhost=127.0.0.1`r`nport=$dbPort`r`nuser=root`r`npassword=`"$rootPassword`"`r`nssl-mode=REQUIRED`r`nconnect-timeout=5`r`n", [Text.UTF8Encoding]::new($false))
            $null = Invoke-EvalChild $paths.mysqladmin ('--defaults-extra-file="' + $cnf + '" shutdown')
            Log 'MySQL shutdown requested.'
        } catch {
            Log ('Graceful MySQL shutdown unavailable: ' + $_.Exception.Message)
        } finally { Remove-Item -LiteralPath $cnf -Force -ErrorAction SilentlyContinue }
    }
    $deadline = (Get-Date).AddSeconds(30)
    while ((Test-EvalPortListening $dbPort) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
    if (Test-EvalPortListening $dbPort) {
        Log 'MySQL still running; forcing stop (InnoDB recovers on next start).'
        $owner = (Get-NetTCPConnection -LocalPort $dbPort -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess
        if ($owner) { Stop-Process -Id $owner -Force -ErrorAction SilentlyContinue }
    }
    if ($mysqlChild -and $mysqlChild.process -and !$mysqlChild.process.HasExited) { Stop-Process -Id $mysqlChild.process.Id -Force -ErrorAction SilentlyContinue }
}

function Stop-AllChildren {
    for ($i = $children.Count - 1; $i -ge 0; $i--) {
        $c = $children[$i]
        if ($c.name -eq 'mysql') { continue }
        if ($c.process -and !$c.process.HasExited) { Stop-Process -Id $c.process.Id -Force -ErrorAction SilentlyContinue; Log "Stopped $($c.name)." }
    }
    if (!$mysqlService) { Stop-MySqlGracefully }   # a MySQL Windows service keeps its own lifecycle
    Remove-Item -LiteralPath $recordPath -Force -ErrorAction SilentlyContinue
}

# ---- main loop ---------------------------------------------------------------------------
Log "Supervisor starting: web server $webServer, MySQL $(if ($mysqlService) { 'service ' + $mysqlService } else { 'child' }), $(if ($webServer -eq 'node') { "$workerCount PHP workers, " })HTTPS port $httpsPort, origins $origins, opcache $([bool]$opcache)."
$exitCode = 0
try {
    if (!$mysqlService -and (Test-EvalPortListening $dbPort)) {
        Log "MySQL port $dbPort already in use; another MySQL is running. Stop it (Detener EVAL / manage-dev) and the supervisor will retry."
    }
    while ($true) {
        if (Test-Path -LiteralPath $stopFlag) { Log 'Stop requested.'; break }
        Confirm-MySqlService
        Watch-Health
        foreach ($c in $children) {
            if (Test-ChildAlive $c) { continue }
            if ((Get-Date) -lt $c.holdUntil) { continue }
            if ($c.process) { Log "$($c.name) stopped (exit $(try { $c.process.ExitCode } catch { '?' }))." ; $c.process = $null }
            if ($c.name -ne 'mysql' -and !(Test-MySqlUp)) { continue }   # PHP needs MySQL first
            $recent = @($c.restarts | Where-Object { $_ -gt (Get-Date).AddMinutes(-5) })
            if ($recent.Count -ge 5) {
                Log "$($c.name) restarted $($recent.Count) times in 5 minutes; pausing 60 s. Check logs."
                $c.holdUntil = (Get-Date).AddSeconds(60)
                $c.restarts.Clear()
                continue
            }
            Start-EvalChildProcess $c
            if ($c.name -eq 'mysql') {
                if (!(Wait-EvalPort $dbPort 60)) { Log 'MySQL did not open its port within 60 s.' }
            } elseif ($c.name -eq 'proxy') {
                if (Wait-EvalPort $httpsPort 15) { Log "EVAL ready on https://<servidor>:$httpsPort" }
            }
            Save-Records
        }
        Start-Sleep -Seconds 3
    }
} catch {
    Log ('Supervisor error: ' + $_.Exception.Message)
    $exitCode = 1   # non-zero lets the scheduled task restart us
} finally {
    Stop-AllChildren
    Remove-Item -LiteralPath $stopFlag -Force -ErrorAction SilentlyContinue
    Log "Supervisor exiting ($exitCode)."
    $mutex.ReleaseMutex(); $mutex.Dispose()
}
exit $exitCode
