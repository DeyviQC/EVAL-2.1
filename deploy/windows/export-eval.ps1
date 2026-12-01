<#
.SYNOPSIS
    Packs everything EVAL needs to move to another computer (run on the OLD computer).

.DESCRIPTION
    Creates <Destination>\EVAL-mudanza-<date>\ with:
      backup\eval-backup-*.zip  logical backup (SQL dump + materials + deliveries + manifest)
      mysql-data.zip            cold copy of the MySQL data folder (keeps users and grants)
      config\eval.env           configuration and secrets
      config\tls\               the server certificate (tablets that trust it keep working)
      mudanza.json              SHA-256 of every item, MySQL version and table counts
    EVAL is stopped while the data folder is copied (a few minutes) and started again after,
    unless -LeaveStopped is given (use it for the final move so no new grades are lost).

    The package contains passwords: carry it on a USB disk you control and delete it after
    import-eval.ps1 finishes on the new server.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File deploy\windows\export-eval.ps1 -Destination E:\ -LeaveStopped
#>
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Destination, [string]$ConfigPath = '', [switch]$LeaveStopped)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'EvalServer.psm1') -Force
Assert-EvalAdministrator
if (!$ConfigPath) { $ConfigPath = Get-EvalDefaultConfigPath }
$config = Read-EvalConfig $ConfigPath
$paths = Get-EvalPaths $config
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$package = Join-Path $Destination "EVAL-mudanza-$stamp"
foreach ($d in @($package, (Join-Path $package 'backup'), (Join-Path $package 'config\tls'))) { [void](New-Item -ItemType Directory -Path $d -Force) }
Protect-EvalPath $package -Directory
$control = Join-Path $PSScriptRoot 'eval-control.ps1'
$taskInstalled = [bool](Get-ScheduledTask -TaskName (Get-EvalTaskName) -ErrorAction SilentlyContinue)

Write-Host '[1/4] Logical backup (EVAL keeps running)...' -ForegroundColor Cyan
$backupZip = & (Join-Path $PSScriptRoot 'backup-server.ps1') -ConfigPath $ConfigPath -OutputDir (Join-Path $package 'backup') -NoCopy | Select-Object -Last 1
if (!$backupZip -or !(Test-Path -LiteralPath $backupZip)) { throw 'Logical backup failed; nothing was stopped.' }

Write-Host '[2/4] Stopping EVAL to copy the MySQL data folder...' -ForegroundColor Cyan
if ($taskInstalled) { & $control stop -ConfigPath $ConfigPath | Out-Host }
if ((Test-EvalPortListening ([int]$config['EVAL_DB_PORT'])) -or (Test-EvalPortListening ([int]$config['EVAL_HTTPS_PORT']))) {
    throw 'EVAL or MySQL is still running (old launcher?). Close it with "Detener EVAL.cmd" and stop MySQL, then run this again.'
}
$mysqlVersion = (Invoke-EvalChild $paths.mysqld '--version').Trim()
$dataZip = Join-Path $package 'mysql-data.zip'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($config['EVAL_MYSQL_DATADIR'], $dataZip, [IO.Compression.CompressionLevel]::Optimal, $false)

Write-Host '[3/4] Copying configuration and certificate...' -ForegroundColor Cyan
Copy-Item -LiteralPath $ConfigPath -Destination (Join-Path $package 'config\eval.env') -Force
foreach ($f in @($config['EVAL_TLS_CERT'], $config['EVAL_TLS_KEY'])) { if (Test-Path -LiteralPath $f) { Copy-Item -LiteralPath $f -Destination (Join-Path $package 'config\tls') -Force } }

$items = [ordered]@{}
foreach ($f in Get-ChildItem -LiteralPath $package -File -Recurse) {
    $items[$f.FullName.Substring($package.Length + 1).Replace('\', '/')] = (Get-FileHash -Algorithm SHA256 -LiteralPath $f.FullName).Hash
}
$meta = [ordered]@{
    product = 'EVAL'; created_at = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ'); source_host = $env:COMPUTERNAME
    mysql_version = $mysqlVersion; database = $config['EVAL_DB_NAME']; backup = [IO.Path]::GetFileName($backupZip)
    public_hosts = $config['EVAL_PUBLIC_HOSTS']; items = $items
}
[IO.File]::WriteAllText((Join-Path $package 'mudanza.json'), ($meta | ConvertTo-Json -Depth 5), [Text.UTF8Encoding]::new($false))

Write-Host '[4/4] Done.' -ForegroundColor Cyan
if (!$LeaveStopped) {
    if ($taskInstalled) { & $control start -ConfigPath $ConfigPath | Out-Host } else { Write-Host 'Start EVAL again with your usual launcher.' }
} else {
    Write-Host 'EVAL left stopped on this computer (final move).' -ForegroundColor Yellow
}
Write-Output "Package: $package"
Write-Output 'Contains passwords. On the new server run: deploy\windows\import-eval.ps1 -Package <that folder>'
