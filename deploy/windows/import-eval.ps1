<#
.SYNOPSIS
    Restores an EVAL move package on the NEW computer and installs it as an always-on server.

.DESCRIPTION
    Prerequisites on the new computer: Windows with a fixed IP, Git, Node.js 24 (for all users),
    this repository cloned to -AppRoot and "backend\scripts\setup-team.ps1 -Command prepare"
    already run there (it downloads the pinned PHP and MySQL).

    Steps: checks every SHA-256 in mudanza.json and the MySQL version, stops the empty MySQL
    that setup-team started, puts the copied data under <EvalHome>\data, writes eval.env with
    this computer's paths, runs install-server.ps1 and compares table counts with the backup.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File C:\EVAL\app\deploy\windows\import-eval.ps1 -Package E:\EVAL-mudanza-20270301-1400 -PublicHosts 10.10.0.10,eval.mercedes.internal
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Package,
    [string]$EvalHome = 'C:\EVAL',
    [string]$AppRoot = '',
    [string[]]$PublicHosts = @(),
    [int]$Workers = 0
)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'EvalServer.psm1') -Force
Assert-EvalAdministrator
if (!$AppRoot) { $AppRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..')) }
$Package = [IO.Path]::GetFullPath($Package)
$metaPath = Join-Path $Package 'mudanza.json'
if (!(Test-Path -LiteralPath $metaPath)) { throw "Not a move package (mudanza.json missing): $Package" }
$meta = [IO.File]::ReadAllText($metaPath) | ConvertFrom-Json

Write-Host '[1/6] Checking package integrity...' -ForegroundColor Cyan
foreach ($p in $meta.items.PSObject.Properties) {
    $file = Join-Path $Package ($p.Name.Replace('/', '\'))
    if (!(Test-Path -LiteralPath $file)) { throw "Package incomplete: $($p.Name)" }
    if ((Get-FileHash -Algorithm SHA256 -LiteralPath $file).Hash -ne $p.Value) { throw "Package corrupt: $($p.Name)" }
}

Write-Host '[2/6] Checking this computer...' -ForegroundColor Cyan
$runtimeRoot = Join-Path $AppRoot '.local\runtime'
$mysqld = Join-Path $runtimeRoot 'mysql\bin\mysqld.exe'
if (!(Test-Path -LiteralPath $mysqld)) { throw "Runtime not prepared in $AppRoot. Run backend\scripts\setup-team.ps1 -Command prepare first." }
$version = (Invoke-EvalChild $mysqld '--version').Trim()
$versionOf = { param($text) if ($text -match 'Ver\s+(\d+\.\d+\.\d+)') { $Matches[1] } else { $text } }
if ((& $versionOf $version) -ne (& $versionOf $meta.mysql_version)) { throw "MySQL version differs (package: $($meta.mysql_version); here: $version). Use the same repository version on both computers." }

$source = Read-EvalConfig (Join-Path $Package 'config\eval.env')
$dbPort = [int]$source['EVAL_DB_PORT']
if (Test-EvalPortListening $dbPort) {
    $owner = Get-NetTCPConnection -LocalPort $dbPort -State Listen | Select-Object -First 1
    $proc = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $owner.OwningProcess)
    if ($proc.ExecutablePath -ine $mysqld) { throw "Port $dbPort is used by another program ($($proc.ExecutablePath)). Stop it first." }
    Write-Host '      Stopping the empty MySQL started by setup-team...'
    Stop-Process -Id $proc.ProcessId -Force
    if ($proc.ParentProcessId) { $parent = Get-Process -Id $proc.ParentProcessId -ErrorAction SilentlyContinue; if ($parent -and $parent.Path -ieq $mysqld) { Stop-Process -Id $parent.Id -Force } }
    Start-Sleep -Seconds 3
}
$existingTask = Get-ScheduledTask -TaskName (Get-EvalTaskName) -ErrorAction SilentlyContinue
if ($existingTask) { & (Join-Path $PSScriptRoot 'eval-control.ps1') stop | Out-Host }

Write-Host '[3/6] Restoring data...' -ForegroundColor Cyan
$dataRoot = Join-Path $EvalHome 'data'
$mysqlData = Join-Path $dataRoot 'mysql'
$filesRoot = Join-Path $dataRoot 'files'
foreach ($d in @($EvalHome, $dataRoot)) { if (!(Test-Path -LiteralPath $d)) { [void](New-Item -ItemType Directory -Path $d -Force) } }
foreach ($d in @($mysqlData, $filesRoot)) {
    if (Test-Path -LiteralPath $d) {
        $aside = "$d.antes-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
        Move-Item -LiteralPath $d -Destination $aside
        Write-Host "      Kept previous $d as $aside"
    }
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::ExtractToDirectory((Join-Path $Package 'mysql-data.zip'), $mysqlData)
$backupZip = Join-Path $Package ('backup\' + $meta.backup)
$extract = Join-Path $dataRoot ('backup-extract-' + [Guid]::NewGuid().ToString('N'))
[IO.Compression.ZipFile]::ExtractToDirectory($backupZip, $extract)
[void](New-Item -ItemType Directory -Path $filesRoot -Force)
foreach ($sub in @('materials', 'deliveries')) {
    $from = Join-Path $extract "files\$sub"
    $to = Join-Path $filesRoot $sub
    if (Test-Path -LiteralPath $from) { Move-Item -LiteralPath $from -Destination $to } else { [void](New-Item -ItemType Directory -Path $to -Force) }
}
$backupManifest = [IO.File]::ReadAllText((Join-Path $extract 'manifest.json')) | ConvertFrom-Json
foreach ($f in @($backupManifest.files.manifest)) {
    $relative = $f.relative_path -replace '^files/', ''
    $target = Join-Path $filesRoot ($relative.Replace('/', '\'))
    if (!(Test-Path -LiteralPath $target) -or (Get-FileHash -Algorithm SHA256 -LiteralPath $target).Hash -ne $f.sha256) { throw "Restored file differs: $($f.relative_path)" }
}
Remove-Item -LiteralPath $extract -Recurse -Force
Protect-EvalPath $dataRoot -Directory
Write-Host "      $(@($backupManifest.files.manifest).Count) files verified."

Write-Host '[4/6] Writing configuration for this computer...' -ForegroundColor Cyan
$config = $source
$config['EVAL_HOME'] = $EvalHome
$config['EVAL_APP_ROOT'] = $AppRoot
$config['EVAL_RUNTIME_ROOT'] = $runtimeRoot
$config['EVAL_MYSQL_DATADIR'] = $mysqlData
$config['EVAL_DATA_ROOT'] = $filesRoot
$config['EVAL_TLS_CERT'] = Join-Path $EvalHome 'config\tls\cert.pem'
$config['EVAL_TLS_KEY'] = Join-Path $EvalHome 'config\tls\key.pem'
$config['EVAL_BACKUP_DIR'] = Join-Path $EvalHome 'backups'
$config['EVAL_NODE_EXE'] = ''
if ($Workers -gt 0) { $config['EVAL_WORKERS'] = [string]$Workers }
$renew = $false
if ($PublicHosts.Count -and (($PublicHosts -join ',') -ne $source['EVAL_PUBLIC_HOSTS'])) { $config['EVAL_PUBLIC_HOSTS'] = ($PublicHosts -join ','); $renew = $true }
$configDir = Join-Path $EvalHome 'config'
foreach ($d in @($configDir, (Join-Path $configDir 'tls'))) { if (!(Test-Path -LiteralPath $d)) { [void](New-Item -ItemType Directory -Path $d -Force) } }
Protect-EvalPath $configDir -Directory
if (!$renew) {
    foreach ($f in @('cert.pem', 'key.pem')) {
        $from = Join-Path $Package "config\tls\$f"
        if (Test-Path -LiteralPath $from) { Copy-Item -LiteralPath $from -Destination (Join-Path $configDir "tls\$f") -Force }
    }
}
$configPath = Join-Path $configDir 'eval.env'
Write-EvalConfig $configPath $config "EVAL server configuration (imported from $($meta.source_host) on $(Get-Date -Format 'yyyy-MM-dd')).`nContains secrets: readable only by SYSTEM and Administrators."

Write-Host '[5/6] Installing and starting the server...' -ForegroundColor Cyan
$installArgs = @{ ConfigPath = $configPath }
if ($renew) { $installArgs['RenewCertificate'] = $true }
& (Join-Path $PSScriptRoot 'install-server.ps1') @installArgs

Write-Host '[6/6] Comparing data with the backup...' -ForegroundColor Cyan
$paths = Get-EvalPaths (Read-EvalConfig $configPath)
try {
    $now = (Invoke-EvalChild $paths.php ('-c "' + $paths.phpIni + '" -d display_errors=0 "' + $paths.inspect + '"') (Get-EvalDbEnvironment (Read-EvalConfig $configPath) 'runtime') $AppRoot) | ConvertFrom-Json
    $before = $backupManifest.database
    $ok = ($now.tables -eq $before.table_count) -and ($now.migrations -eq $before.migration_count) -and ([string]$now.ordinal -eq [string]$before.last_ordinal)
    Write-Host "      Tables $($now.tables)/$($before.table_count), migrations $($now.migrations)/$($before.migration_count), accounts $($now.accounts), last write $($now.ordinal)/$($before.last_ordinal)"
    if ($ok) { Write-Host '      Data matches the backup.' -ForegroundColor Green } else { Write-Warning 'Counts differ from the backup. Do not delete the old computer data; check logs.' }
} catch {
    Write-Warning ('Could not compare counts: ' + $_.Exception.Message)
}
if ($renew) { Write-Warning "The certificate was recreated for $($PublicHosts -join ', '). Install $EvalHome\certificado-para-tablets.crt on the tablets again." }
Write-Output 'Import finished. Delete the move package from the USB disk once you have checked EVAL with a tablet.'
