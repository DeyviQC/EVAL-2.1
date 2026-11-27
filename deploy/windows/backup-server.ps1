<#
.SYNOPSIS
    Backup of the always-on EVAL server, driven by eval.env (works as SYSTEM).

.DESCRIPTION
    Same contents as backend\scripts\backup.ps1 (mysqldump --single-transaction, materials,
    deliveries, manifest with SHA-256 and table counts), but without the Windows-user-bound
    state.json, so the scheduled task can run it while nobody is logged in. Keeps
    EVAL_BACKUP_RETENTION archives and, if EVAL_BACKUP_COPY_DIR is set (USB disk or NAS),
    copies each archive there too. The archive is compatible with backend\scripts\restore.ps1.
#>
[CmdletBinding()]
param([string]$ConfigPath = '', [string]$OutputDir = '', [switch]$NoCopy)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'EvalServer.psm1') -Force
if (!$ConfigPath) { $ConfigPath = Get-EvalDefaultConfigPath }
$config = Read-EvalConfig $ConfigPath
$paths = Get-EvalPaths $config
if (!$OutputDir) { $OutputDir = $config['EVAL_BACKUP_DIR'] }
if (!(Test-Path -LiteralPath $OutputDir)) { [void](New-Item -ItemType Directory -Path $OutputDir -Force) }
$retention = 14
if ($config.Contains('EVAL_BACKUP_RETENTION') -and $config['EVAL_BACKUP_RETENTION']) { $retention = [int]$config['EVAL_BACKUP_RETENTION'] }

function Log([string]$m) { Write-EvalLog $config $m 'backup'; Write-Host "[EVAL Backup] $m" }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$name = "eval-backup-$stamp"
$temp = Join-Path (Get-EvalRunDirectory $config) $name
[void](New-Item -ItemType Directory -Path $temp -Force)
$cnf = $null
try {
    if (!(Test-EvalPortListening ([int]$config['EVAL_DB_PORT']))) { throw 'MySQL is not running; nothing was backed up.' }
    Log "Starting $name"
    # 1. Database
    $cnf = New-EvalMysqlDefaultsFile $config 'migration'
    $sql = Join-Path $temp 'eval_database.sql'
    $info = New-EvalProcessStartInfo $paths.mysqldump ('--defaults-extra-file="' + $cnf + '" --default-character-set=utf8mb4 --single-transaction --quick --routines --triggers --hex-blob --no-tablespaces --result-file="' + $sql + '" ' + $config['EVAL_DB_NAME']) @{} $temp
    $info.RedirectStandardError = $true
    $p = [Diagnostics.Process]::Start($info); $err = $p.StandardError.ReadToEnd(); $p.WaitForExit()
    if ($p.ExitCode -ne 0) { throw "mysqldump failed: $err" }
    $sqlHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $sql).Hash

    # 2. Files
    $fileManifest = New-Object Collections.Generic.List[object]
    foreach ($pair in @(@('delivery', $paths.deliveries, 'deliveries'), @('material', $paths.materials, 'materials'))) {
        $source = $pair[1]; $dest = Join-Path $temp ('files\' + $pair[2])
        [void](New-Item -ItemType Directory -Path $dest -Force)
        if (!(Test-Path -LiteralPath $source)) { continue }
        foreach ($f in Get-ChildItem -LiteralPath $source -File -Recurse) {
            $rel = $f.FullName.Substring($source.Length).TrimStart('\', '/')
            $target = Join-Path $dest $rel
            $dir = Split-Path -Parent $target
            if (!(Test-Path -LiteralPath $dir)) { [void](New-Item -ItemType Directory -Path $dir -Force) }
            Copy-Item -LiteralPath $f.FullName -Destination $target -Force
            $fileManifest.Add([ordered]@{ category = $pair[0]; relative_path = ('files/' + $pair[2] + '/' + $rel.Replace('\', '/')); size = $f.Length; sha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $target).Hash })
        }
    }

    # 3. Counts (same probe the launcher uses)
    $counts = $null
    try {
        $json = Invoke-EvalChild $paths.php ('-c "' + $paths.phpIni + '" -d display_errors=0 "' + $paths.inspect + '"') (Get-EvalDbEnvironment $config 'runtime') $config['EVAL_APP_ROOT']
        $counts = $json | ConvertFrom-Json
    } catch { Log ('Count probe unavailable: ' + $_.Exception.Message) }

    $manifest = [ordered]@{
        product = 'EVAL'; version = '2.1'; backup_id = $name; source = 'backup-server.ps1'; host = $env:COMPUTERNAME
        created_at = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
        database = [ordered]@{
            name = $config['EVAL_DB_NAME']; sql_file = 'eval_database.sql'; sql_sha256 = $sqlHash; sql_size_bytes = (Get-Item -LiteralPath $sql).Length
            table_count = $(if ($counts) { $counts.tables } else { $null }); migration_count = $(if ($counts) { $counts.migrations } else { $null }); last_ordinal = $(if ($counts) { $counts.ordinal } else { $null })
            table_metrics = $(if ($counts) { [ordered]@{ accounts = $counts.accounts; periods = $counts.periods; assignments = $counts.assignments; enrollments = $counts.enrollments; materials = $counts.materials } } else { $null })
        }
        files = [ordered]@{ total_count = $fileManifest.Count; manifest = $fileManifest.ToArray() }
    }
    [IO.File]::WriteAllText((Join-Path $temp 'manifest.json'), ($manifest | ConvertTo-Json -Depth 8), [Text.UTF8Encoding]::new($false))

    # 4. Archive, retention, external copy
    $zip = Join-Path $OutputDir "$name.zip"
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::CreateFromDirectory($temp, $zip, [IO.Compression.CompressionLevel]::Optimal, $false)
    $zipHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash
    [IO.File]::WriteAllText("$zip.sha256", "$zipHash  $name.zip`r`n")
    Log "Created $zip ($([Math]::Round((Get-Item -LiteralPath $zip).Length / 1MB, 1)) MB, $($fileManifest.Count) files)"
    $old = @(Get-ChildItem -LiteralPath $OutputDir -Filter 'eval-backup-*.zip' | Sort-Object Name -Descending | Select-Object -Skip $retention)
    foreach ($o in $old) { Remove-Item -LiteralPath $o.FullName -Force; Remove-Item -LiteralPath "$($o.FullName).sha256" -Force -ErrorAction SilentlyContinue; Log "Removed old $($o.Name)" }
    $copyDir = ''
    if ($config.Contains('EVAL_BACKUP_COPY_DIR')) { $copyDir = $config['EVAL_BACKUP_COPY_DIR'] }
    if ($copyDir -and !$NoCopy) {
        if (Test-Path -LiteralPath $copyDir) {
            Copy-Item -LiteralPath $zip -Destination $copyDir -Force
            Copy-Item -LiteralPath "$zip.sha256" -Destination $copyDir -Force
            $copied = Join-Path $copyDir "$name.zip"
            if ((Get-FileHash -Algorithm SHA256 -LiteralPath $copied).Hash -ne $zipHash) { throw "Copy to $copyDir is corrupt." }
            $oldCopies = @(Get-ChildItem -LiteralPath $copyDir -Filter 'eval-backup-*.zip' | Sort-Object Name -Descending | Select-Object -Skip ($retention * 2))
            foreach ($o in $oldCopies) { Remove-Item -LiteralPath $o.FullName -Force; Remove-Item -LiteralPath "$($o.FullName).sha256" -Force -ErrorAction SilentlyContinue }
            Log "Copied to $copyDir"
        } else {
            Log "WARNING: external copy folder $copyDir is not available (USB unplugged?). Only the local copy exists."
        }
    }
    Write-Output $zip
} catch {
    Log ('FAILED: ' + $_.Exception.Message)
    throw
} finally {
    if ($cnf) { Remove-Item -LiteralPath $cnf -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $temp -Recurse -Force -ErrorAction SilentlyContinue
}
