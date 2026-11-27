<#
.SYNOPSIS
    Starts an isolated EVAL load-test listener using only disposable eval_carga.
.DESCRIPTION
    Use a dedicated checkout and port 8543 (baseline) or 8544 (candidate). Credentials,
    logs, process identities, and uploaded files stay outside the repository.
#>
[CmdletBinding()]
param(
    [ValidateSet('start', 'stop', 'status')][string]$Action = 'status',
    [ValidateSet(8543, 8544)][int]$Port = 8543,
    [string]$Checkout = '',
    [string]$SecretsPath = '',
    # PHP built-in server workers (one request each at a time); ranges never overlap between ports.
    [ValidateRange(1, 16)][int]$Workers = 8,
    # Optional teacher subdomain (no port) to test the external host; Access settings come from
    # EVAL_ACCESS_TEAM_DOMAIN / EVAL_ACCESS_AUD in the calling environment.
    [ValidatePattern('^$|^[a-z0-9.-]+$')][string]$ExternalHost = ''
)
$ErrorActionPreference = 'Stop'
if (!$SecretsPath) { throw 'Explicit local eval_carga secrets path required.' }
$SecretsPath = [IO.Path]::GetFullPath($SecretsPath)
$runtime = Join-Path (Split-Path (Split-Path $SecretsPath)) 'runtime'
$secrets = Get-Content -LiteralPath $SecretsPath -Raw | ConvertFrom-Json
if ($secrets.database -ne 'eval_carga' -or $secrets.host -ne '127.0.0.1' -or $secrets.port -ne 3307) {
    throw 'Only the disposable local eval_carga database is permitted.'
}
$data = Join-Path (Split-Path $SecretsPath) "server-$Port"
$stateFile = Join-Path $data 'processes.json'
$php = Join-Path $runtime 'php\php.exe'
$ini = Join-Path $runtime 'php.ini'
$cert = Join-Path (Split-Path $runtime) 'eval-dev\cert.pem'
$key = Join-Path (Split-Path $runtime) 'eval-dev\key.pem'

function Owned($record) {
    $p = Get-Process -Id $record.id -ErrorAction SilentlyContinue
    if (!$p) { return $null }
    if ($p.Path -ne $record.exe -or $p.StartTime.ToUniversalTime().Ticks -ne $record.started) {
        throw "Process identity mismatch for port $Port; will not stop process $($record.id)."
    }
    return $p
}

if ($Action -ne 'start') {
    if (!(Test-Path -LiteralPath $stateFile)) { Write-Output 'No owned load-test processes recorded.'; return }
    $state = Get-Content -LiteralPath $stateFile -Raw | ConvertFrom-Json
    if ($state.database -ne 'eval_carga' -or $state.port -ne $Port) { throw 'Invalid load process state.' }
    foreach ($record in $state.processes) {
        $p = Owned $record
        if ($p -and $Action -eq 'stop') { Stop-Process -Id $p.Id; $p.WaitForExit(10000) | Out-Null }
        if ($p -and $Action -eq 'status') { Write-Output "Owned load process $($p.Id) is running." }
    }
    if ($Action -eq 'stop') { Remove-Item -LiteralPath $stateFile; Write-Output 'Stopped only owned load-test processes.' }
    return
}

if (!$Checkout) { throw 'Explicit baseline or candidate checkout required.' }
$Checkout = [IO.Path]::GetFullPath($Checkout)
$router = Join-Path $Checkout 'backend\dev-runtime\router.php'
$proxy = Join-Path $Checkout 'backend\dev-runtime\https-proxy.mjs'
$vendor = Join-Path $Checkout 'backend\vendor'
foreach ($path in @($router, $proxy, (Join-Path $vendor 'autoload.php'), (Join-Path $Checkout 'frontend\dist\index.html'), $php, $ini, $cert, $key)) {
    if (!(Test-Path -LiteralPath $path)) { throw "Missing local load prerequisite: $path" }
}
if (Test-Path -LiteralPath $stateFile) { throw 'Previous load-test process state exists; stop it first.' }
$firstUpstream = if ($Port -eq 8543) { 8640 } else { 8660 }
$upstream = $firstUpstream..($firstUpstream + $Workers - 1)
foreach ($p in @($Port) + @($upstream)) {
    if (Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) {
        throw "Load-test port $p is already occupied; no process was started."
    }
}
New-Item -ItemType Directory -Path $data -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $data 'materials') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $data 'deliveries') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $data 'logs') -Force | Out-Null
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $bytes = [byte[]]::new(32); $rng.GetBytes($bytes)
    $runtimeKey = [Convert]::ToBase64String($bytes)
    $bytes = [byte[]]::new(32); $rng.GetBytes($bytes)
} finally { $rng.Dispose() }
# BitConverter works in Windows PowerShell 5.1 and newer runtimes.
$proxyKey = ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
$origin = "https://127.0.0.1:$Port"
$runtimeOrigin = if ($ExternalHost) { "$origin,https://$ExternalHost" } else { $origin }
$variables = @{
    EVAL_UNIT = 'Dev'; EVAL_DB_HOST = '127.0.0.1'; EVAL_DB_PORT = '3307';
    EVAL_DB_NAME = 'eval_carga'; EVAL_DB_ROLE = 'runtime';
    EVAL_DB_USER = 'eval_carga_runtime'; EVAL_DB_PASSWORD = $secrets.runtime_password;
    EVAL_DB_CA = (Join-Path $runtime 'tls\ca.pem'); EVAL_DB_SSL_VERIFY = '0';
    EVAL_VENDOR_DIR = $vendor; EVAL_RUNTIME_ORIGIN = $runtimeOrigin; EVAL_EXTERNAL_HOSTS = $ExternalHost;
    EVAL_RUNTIME_KEY = $runtimeKey; EVAL_PROXY_KEY = $proxyKey;
    EVAL_MATERIAL_ROOT = (Join-Path $data 'materials');
    EVAL_LOG_DIR = (Join-Path $data 'logs'); EVAL_UI_ENABLED = '1'
}
$saved = @{}
$processes = @()
try {
    foreach ($name in $variables.Keys) {
        $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
        [Environment]::SetEnvironmentVariable($name, [string] $variables[$name], 'Process')
    }
    foreach ($p in $upstream) {
        $worker = Start-Process -FilePath $php -ArgumentList @('-c', "`"$ini`"", '-d', 'display_errors=0', '-d', 'upload_max_filesize=155M', '-d', 'post_max_size=160M', '-S', "127.0.0.1:$p", "`"$router`"") -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $data "php-$p.out.log") -RedirectStandardError (Join-Path $data "php-$p.err.log")
        $processes += @{id=$worker.Id;exe=$php;started=$worker.StartTime.ToUniversalTime().Ticks}
    }
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $proxyProcess = Start-Process -FilePath $node -ArgumentList @("`"$proxy`"", $Port, ($upstream -join ','), "`"$cert`"", "`"$key`"") -PassThru -WindowStyle Hidden -RedirectStandardOutput (Join-Path $data 'proxy.out.log') -RedirectStandardError (Join-Path $data 'proxy.err.log')
    $processes += @{id=$proxyProcess.Id;exe=$node;started=$proxyProcess.StartTime.ToUniversalTime().Ticks}
    $deadline = (Get-Date).AddSeconds(12)
    while (!(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 200 }
    if (!(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)) { throw 'Isolated HTTPS listener did not start.' }
    [IO.File]::WriteAllText($stateFile, (@{port=$Port;database='eval_carga';processes=$processes} | ConvertTo-Json -Depth 5), [Text.UTF8Encoding]::new($false))
    Write-Output "Isolated eval_carga listener ready on $origin."
} catch {
    foreach ($record in $processes) { $p = Owned $record; if ($p) { Stop-Process -Id $p.Id } }
    throw
} finally {
    foreach ($name in $variables.Keys) { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
}
