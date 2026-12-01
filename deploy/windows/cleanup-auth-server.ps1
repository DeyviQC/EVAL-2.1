<#
.SYNOPSIS
    Prunes expired EVAL session and login-limit rows once a day.
.DESCRIPTION
    Runs with the named migration account from eval.env; never uses the app's runtime account
    or the login-time session garbage collector. Installed by install-server.ps1.
#>
[CmdletBinding()]
param([string]$ConfigPath = '')
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'EvalServer.psm1') -Force
if (!$ConfigPath) { $ConfigPath = Get-EvalDefaultConfigPath }
$config = Read-EvalConfig $ConfigPath
$paths = Get-EvalPaths $config
$environment = Get-EvalDbEnvironment $config 'migration'
$environment.EVAL_UNIT = 'Production'
if ($environment.EVAL_DB_USER -ne ($environment.EVAL_DB_NAME + '_migration')) {
    throw 'Migration account does not match the selected EVAL database.'
}
$script = Join-Path $config['EVAL_APP_ROOT'] 'backend\scripts\cleanup-auth.php'
if (!(Test-Path -LiteralPath $script)) { throw 'EVAL authentication cleanup script is missing.' }
$result = Invoke-EvalChild $paths.php ('-c "' + $paths.phpIni + '" "' + $script + '"') $environment $config['EVAL_APP_ROOT']
Write-EvalLog $config ('Authentication cleanup: ' + $result.Trim()) 'maintenance'
Write-Output $result.Trim()
