<#
.SYNOPSIS
    Installs EVAL as an always-on server on this Windows computer (laptop today, school server later).

.DESCRIPTION
    Safe to run more than once. Requires eval.env (from export-config.ps1 on the current
    computer, or import-eval.ps1 on a new one). It:
      1. creates C:\EVAL\{config,logs,run,backups} with restricted permissions;
      2. creates a stable TLS certificate for the hosts in EVAL_PUBLIC_HOSTS (kept between restarts);
      3. opens the HTTPS port in Windows Firewall (Private/Domain networks);
      4. disables sleep on AC power;
      5. registers the "EVAL Servidor" task (starts at boot as SYSTEM, checked every 5 minutes)
         and the "EVAL Respaldo" task (13:30 and 23:00);
      6. starts EVAL.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File deploy\windows\install-server.ps1
#>
[CmdletBinding()]
param(
    [string]$ConfigPath = '',
    [switch]$RenewCertificate,
    [switch]$NoStart,
    [string[]]$BackupTimes = @('13:30', '23:00')
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'EvalServer.psm1') -Force
Assert-EvalAdministrator
if (!$ConfigPath) { $ConfigPath = Get-EvalDefaultConfigPath }
$config = Read-EvalConfig $ConfigPath
$paths = Get-EvalPaths $config
$evalHome = $config['EVAL_HOME']

function Step([string]$Text) { Write-Host "[EVAL] $Text" -ForegroundColor Cyan }

# 1. Folders ------------------------------------------------------------------------------
Step 'Preparing folders'
foreach ($dir in @((Join-Path $evalHome 'config'), (Join-Path $evalHome 'config\tls'), (Get-EvalRunDirectory $config), (Get-EvalLogDirectory $config), $config['EVAL_BACKUP_DIR'], $paths.materials, $paths.deliveries)) {
    if (!(Test-Path -LiteralPath $dir)) { [void](New-Item -ItemType Directory -Path $dir -Force) }
}
foreach ($dir in @((Join-Path $evalHome 'config'), (Get-EvalRunDirectory $config), $config['EVAL_BACKUP_DIR'])) { Protect-EvalPath $dir -Directory }
Protect-EvalPath $ConfigPath

$missing = @()
foreach ($p in @($paths.php, $paths.phpIni, $paths.mysqld, $paths.router, $paths.proxy, $paths.dist, $config['EVAL_MYSQL_DATADIR'], $paths.dbCa, $paths.dbCert, $paths.dbKey)) {
    if (!(Test-Path -LiteralPath $p)) { $missing += $p }
}
if ($missing.Count) { throw ("Missing files (run backend\scripts\setup-team.ps1 -Command prepare on this computer first):`n  " + ($missing -join "`n  ")) }
$node = Get-EvalNodeExe $config
Write-Host "      Node: $node"
if (!(Test-Path -LiteralPath $paths.opcacheDll) -and ([IO.File]::ReadAllText($paths.phpIni) -notmatch '(?im)^\s*zend_extension\s*=\s*(php_)?opcache')) {
    Write-Warning 'php_opcache.dll not found: EVAL will run without OPcache (slower).'
}

# 2. Certificate --------------------------------------------------------------------------
$cert = $config['EVAL_TLS_CERT']; $key = $config['EVAL_TLS_KEY']
if ($RenewCertificate -or !(Test-Path -LiteralPath $cert) -or !(Test-Path -LiteralPath $key)) {
    Step 'Creating TLS certificate (valid 825 days)'
    $san = @('IP:127.0.0.1', 'DNS:localhost')
    foreach ($h in (Get-EvalPublicHosts $config)) {
        if ($h -match '^\d{1,3}(\.\d{1,3}){3}$') { $san += "IP:$h" } else { $san += "DNS:$h" }
    }
    $out = Invoke-EvalChild $paths.php ('-c "' + $paths.phpIni + '" "' + (Join-Path $PSScriptRoot 'new-certificate.php') + '" "' + $cert + '" "' + $key + '" "' + (($san | Select-Object -Unique) -join ',') + '" 825')
    Protect-EvalPath $key
    Copy-Item -LiteralPath $cert -Destination (Join-Path $evalHome 'certificado-para-tablets.crt') -Force
    Write-Host "      SAN: $($san -join ', ')"
    Write-Host "      Install $evalHome\certificado-para-tablets.crt on the tablets once to avoid the 'not secure' warning."
} else {
    Step 'Keeping existing TLS certificate'
}

# 3. Firewall -----------------------------------------------------------------------------
$port = [int]$config['EVAL_HTTPS_PORT']
Step "Firewall: allowing TCP $port on Private/Domain networks"
$rule = Get-NetFirewallRule -Name 'EVAL_HTTPS_SERVER' -ErrorAction SilentlyContinue
if ($rule) { Remove-NetFirewallRule -Name 'EVAL_HTTPS_SERVER' }
New-NetFirewallRule -Name 'EVAL_HTTPS_SERVER' -DisplayName "EVAL servidor (HTTPS $port)" -Direction Inbound -LocalPort $port -Protocol TCP -Action Allow -Profile Domain,Private | Out-Null
$public = @(Get-NetConnectionProfile -ErrorAction SilentlyContinue | Where-Object { $_.NetworkCategory -eq 'Public' })
if ($public.Count) { Write-Warning ('These networks are marked Public and will block tablets: ' + (($public | ForEach-Object { $_.InterfaceAlias }) -join ', ') + '. Fix with: Set-NetConnectionProfile -InterfaceAlias <name> -NetworkCategory Private') }

# 4. Power --------------------------------------------------------------------------------
Step 'Disabling sleep and hibernation on AC power'
& powercfg.exe /change standby-timeout-ac 0 | Out-Null
& powercfg.exe /change hibernate-timeout-ac 0 | Out-Null
& powercfg.exe /change disk-timeout-ac 0 | Out-Null

# 5. Scheduled tasks ----------------------------------------------------------------------
$powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$taskName = Get-EvalTaskName
Step "Registering task '$taskName' (at boot + watchdog every 5 minutes)"
$action = New-ScheduledTaskAction -Execute $powershell -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $PSScriptRoot 'eval-supervisor.ps1') + '" -ConfigPath "' + $ConfigPath + '"') -WorkingDirectory $PSScriptRoot
$atBoot = New-ScheduledTaskTrigger -AtStartup
$watchdog = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration (New-TimeSpan -Days 3650)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger @($atBoot, $watchdog) -Principal $principal -Settings $settings -Force | Out-Null

Step "Registering task 'EVAL Respaldo' ($($BackupTimes -join ', '))"
$backupAction = New-ScheduledTaskAction -Execute $powershell -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $PSScriptRoot 'backup-server.ps1') + '" -ConfigPath "' + $ConfigPath + '"') -WorkingDirectory $PSScriptRoot
$backupTriggers = @($BackupTimes | ForEach-Object { New-ScheduledTaskTrigger -Daily -At $_ })
$backupSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)
Register-ScheduledTask -TaskName 'EVAL Respaldo' -Action $backupAction -Trigger $backupTriggers -Principal $principal -Settings $backupSettings -Force | Out-Null

Step "Registering task 'EVAL Auth Cleanup' (daily at 02:30)"
$cleanupAction = New-ScheduledTaskAction -Execute $powershell -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $PSScriptRoot 'cleanup-auth-server.ps1') + '" -ConfigPath "' + $ConfigPath + '"') -WorkingDirectory $PSScriptRoot
$cleanupTrigger = New-ScheduledTaskTrigger -Daily -At '02:30'
$cleanupSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 1)
Register-ScheduledTask -TaskName 'EVAL Auth Cleanup' -Action $cleanupAction -Trigger $cleanupTrigger -Principal $principal -Settings $cleanupSettings -Force | Out-Null

$legacy = Get-ScheduledTask -TaskName 'EVAL_Daily_Backup' -ErrorAction SilentlyContinue
if ($legacy) {
    Disable-ScheduledTask -TaskName 'EVAL_Daily_Backup' | Out-Null
    Write-Host "      Disabled the old 'EVAL_Daily_Backup' task (it depends on the user-bound state.json)."
}

# 6. Start --------------------------------------------------------------------------------
$busy = @(@($port, [int]$config['EVAL_DB_PORT']) | Where-Object { Test-EvalPortListening $_ })
if ($busy.Count) {
    Write-Warning ("Ports in use: $($busy -join ', '). If EVAL was started with the old .bat/.cmd launchers, stop it with 'Detener EVAL.cmd' (or close that console). The task will take over within 5 minutes.")
}
if ($NoStart) { Write-Output 'Installed. Start with: deploy\windows\eval-control.ps1 start'; exit 0 }
Enable-ScheduledTask -TaskName $taskName | Out-Null
Start-ScheduledTask -TaskName $taskName
Step 'Starting EVAL'
if (Wait-EvalPort $port 90) {
    foreach ($h in (@('127.0.0.1') + (Get-EvalPublicHosts $config))) { Write-Host "      https://${h}:$port" -ForegroundColor Green }
    Write-Output 'EVAL is running as a background task. Status: deploy\windows\eval-control.ps1 status'
} else {
    Write-Warning "EVAL did not open port $port within 90 s. See $(Get-EvalLogDirectory $config)\supervisor.log"
    exit 1
}
