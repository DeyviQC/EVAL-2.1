<#
.SYNOPSIS
    Moves the EVAL secrets out of the Windows-user-bound state.json into C:\EVAL\config\eval.env.

.DESCRIPTION
    manage-dev.ps1 keeps the database passwords and the session key encrypted with DPAPI, which
    only the Windows user who created them can read, on that computer only. A scheduled task
    running as SYSTEM, or a new server, cannot decrypt them. This script (run once, as that same
    user, from an elevated PowerShell) decrypts them and writes eval.env readable only by
    SYSTEM and Administrators. Data stays where it is; eval.env just points at it.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File deploy\windows\export-config.ps1 -PublicHosts 10.10.0.10,eval.mercedes.internal
#>
[CmdletBinding()]
param(
    [string]$AppRoot = '',
    [string]$RuntimeRoot = '',
    [string]$EvalHome = 'C:\EVAL',
    [string[]]$PublicHosts = @(),
    [string]$DbUserPrefix = '',
    [int]$Workers = 8,
    [switch]$Force
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'EvalServer.psm1') -Force
Assert-EvalAdministrator

if (!$AppRoot) { $AppRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..')) }
$devRoot = Join-Path $AppRoot '.local\eval-dev'
$runtimeRoot = $RuntimeRoot
if (!$runtimeRoot) {
    # Same lookup as manage-dev.ps1: a worktree without its own runtime uses ..\..\mercedeseval\.local\runtime.
    $runtimeRoot = Join-Path $AppRoot '.local\runtime'
    $fallbackRuntime = [IO.Path]::GetFullPath((Join-Path $AppRoot '..\..\mercedeseval\.local\runtime'))
    if (!(Test-Path -LiteralPath $runtimeRoot) -and (Test-Path -LiteralPath $fallbackRuntime)) { $runtimeRoot = $fallbackRuntime }
}
if (!(Test-Path -LiteralPath (Join-Path $runtimeRoot 'mysql\data'))) { throw "No MySQL data found under $runtimeRoot. Pass -RuntimeRoot." }
$statePath = Join-Path $devRoot 'state.json'
if (!(Test-Path -LiteralPath $statePath)) { throw "No prepared EVAL found at $statePath. Run setup-team.ps1 and manage-dev.ps1 prepare first." }
$configPath = Join-Path $EvalHome 'config\eval.env'
if ((Test-Path -LiteralPath $configPath) -and !$Force) { throw "$configPath already exists. Use -Force to overwrite it." }

function Unprotect([string]$Value) {
    $secure = ConvertTo-SecureString $Value
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer); $secure.Dispose() }
}

$state = [IO.File]::ReadAllText($statePath) | ConvertFrom-Json
try {
    $migration = Unprotect $state.migration
    $runtime = Unprotect $state.runtime
    $key = Unprotect $state.key
} catch {
    throw 'Cannot decrypt state.json. Run this as the Windows user who prepared EVAL (elevated), on the computer where it was prepared.'
}
$database = 'eval_dev'
if ($state.PSObject.Properties.Name -contains 'database' -and $state.database) { $database = [string]$state.database }
if (!$DbUserPrefix) { $DbUserPrefix = $database + '_' }   # manage-dev.ps1 uses <database>_<role>
if ($database -ne 'eval_dev') {
    Write-Warning "state.json names database '$database'. The code on main only accepts eval_dev (backend/dev-runtime/config.php). Make sure this checkout has the changes that allow '$database' and check -DbUserPrefix (now '$DbUserPrefix')."
}
if (!$PublicHosts.Count) {
    $ip = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
        $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.InterfaceAlias -notlike '*Loopback*' -and $_.InterfaceAlias -notlike '*vEthernet*'
    } | Select-Object -First 1
    if ($ip) { $PublicHosts = @($ip.IPAddress); Write-Warning "No -PublicHosts given; using $($ip.IPAddress). Set a fixed IP and a local name later in eval.env." }
}

$config = [ordered]@{
    EVAL_HOME                  = $EvalHome
    EVAL_APP_ROOT              = $AppRoot
    EVAL_RUNTIME_ROOT          = $runtimeRoot
    EVAL_MYSQL_DATADIR         = (Join-Path $runtimeRoot 'mysql\data')
    EVAL_DATA_ROOT             = $devRoot
    EVAL_DB_NAME               = $database
    EVAL_DB_USER_PREFIX        = $DbUserPrefix
    EVAL_DB_PORT               = '3307'
    EVAL_DB_RUNTIME_PASSWORD   = $runtime
    EVAL_DB_MIGRATION_PASSWORD = $migration
    EVAL_RUNTIME_KEY           = $key
    EVAL_HTTPS_PORT            = '8443'
    EVAL_BIND_ADDRESS          = '0.0.0.0'
    EVAL_PUBLIC_HOSTS          = ($PublicHosts -join ',')
    EVAL_EXTERNAL_HOSTS        = ''
    EVAL_ACCESS_TEAM_DOMAIN    = ''
    EVAL_ACCESS_AUD            = ''
    EVAL_LAN_CIDRS             = ''
    EVAL_WORKERS               = [string]$Workers
    EVAL_SESSION_MINUTES       = '30'
    EVAL_MYSQL_BUFFER_POOL     = '1G'
    EVAL_TLS_CERT              = (Join-Path $EvalHome 'config\tls\cert.pem')
    EVAL_TLS_KEY               = (Join-Path $EvalHome 'config\tls\key.pem')
    EVAL_BACKUP_DIR            = (Join-Path $EvalHome 'backups')
    EVAL_BACKUP_COPY_DIR       = ''
    EVAL_BACKUP_RETENTION      = '14'
}
foreach ($dir in @($EvalHome, (Join-Path $EvalHome 'config'))) {
    if (!(Test-Path -LiteralPath $dir)) { [void](New-Item -ItemType Directory -Path $dir -Force) }
}
Protect-EvalPath (Join-Path $EvalHome 'config') -Directory
Write-EvalConfig $configPath $config ("EVAL server configuration. Contains secrets: readable only by SYSTEM and Administrators.`nKeep a copy in a safe place; without EVAL_RUNTIME_KEY and the DB passwords the data cannot be used.")
$migration = $null; $runtime = $null; $key = $null
Write-Output "Configuration written to $configPath (database $database)."
Write-Output 'Next: deploy\windows\install-server.ps1'
