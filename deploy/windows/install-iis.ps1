<#
.SYNOPSIS
    Phase 1 (C2, A8, A12): serves EVAL from IIS + FastCGI (PHP 8.4 NTS with OPcache).
    UNTESTED on a real IIS: written at home without administrator rights; run it at school.

.DESCRIPTION
    Prerequisites: step A installed (eval.env, "EVAL Servidor" task), frontend built, and IIS URL
    Rewrite 2.1 installed by hand (https://www.iis.net/downloads/microsoft/url-rewrite; this script
    never downloads anything). Run from PowerShell as Administrator:

        deploy\windows\install-iis.ps1 [-ConfigPath C:\EVAL\config\eval.env] [-RenewCertificate]

    Steps:
      1. enables the IIS features (static content, CGI/FastCGI, request filtering, compression);
      2. registers the FastCGI application (php-cgi.exe + Get-EvalPhpCgiArguments, EVAL_CONFIG);
      3. creates the "EVAL" application pool (no managed code, AlwaysRunning, no idle timeout);
      4. issues the server certificate from the internal CA (new-internal-ca.php) and imports it;
      5. creates the "EVAL" site on C:\EVAL\www with an HTTPS binding on EVAL_HTTPS_PORT;
      6. permissions: eval.env and TLS keys readable, data and logs writable by IIS AppPool\EVAL only;
      7. registers the "EVAL" event source (alerts from /health);
      8. sets EVAL_WEB_SERVER=iis so the supervisor stops php -S and Node and only keeps MySQL;
      9. publishes the site (publish-iis.ps1) and restarts the supervisor task.
    Rollback: deploy\windows\install-iis.ps1 -Rollback (removes the site, sets EVAL_WEB_SERVER=node).
#>
[CmdletBinding()]
param([string]$ConfigPath = '', [switch]$RenewCertificate, [switch]$Rollback)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'EvalServer.psm1') -Force
Assert-EvalAdministrator
if (!$ConfigPath) { $ConfigPath = Get-EvalDefaultConfigPath }
$config = Read-EvalConfig $ConfigPath
$paths = Get-EvalPaths $config
$evalHome = $config['EVAL_HOME']
$siteName = 'EVAL'; $poolName = 'EVAL'
$siteRoot = $(if ($config.Contains('EVAL_IIS_ROOT') -and $config['EVAL_IIS_ROOT']) { $config['EVAL_IIS_ROOT'] } else { Join-Path $evalHome 'www' })
$port = [int]$config['EVAL_HTTPS_PORT']
$appcmd = Join-Path $env:windir 'System32\inetsrv\appcmd.exe'
function Step([string]$Text) { Write-Host "[EVAL] $Text" -ForegroundColor Cyan }
function AppCmd { param([Parameter(ValueFromRemainingArguments)][string[]]$Arguments) $out = & $appcmd @Arguments 2>&1; if ($LASTEXITCODE -ne 0) { throw "appcmd $($Arguments -join ' ') failed: $out" }; return $out }
function Restart-Supervisor {
    & (Join-Path $PSScriptRoot 'eval-control.ps1') restart
    Write-Host "      Supervisor task '$(Get-EvalTaskName)' restarted."
}

if ($Rollback) {
    Step 'Rollback: removing the IIS site and returning to php -S + Node'
    if (Test-Path -LiteralPath $appcmd) { & $appcmd delete site $siteName 2>&1 | Out-Null }
    $config['EVAL_WEB_SERVER'] = 'node'
    Write-EvalConfig $ConfigPath $config 'EVAL server configuration (rewritten by install-iis.ps1 -Rollback)'
    Restart-Supervisor
    return
}

# 1. Features ------------------------------------------------------------------------------
Step 'Enabling IIS features'
if (Get-Command Install-WindowsFeature -ErrorAction SilentlyContinue) {
    [void](Install-WindowsFeature -Name Web-Server, Web-Static-Content, Web-Default-Doc, Web-Http-Errors, Web-Stat-Compression, Web-Filtering, Web-CGI, Web-Mgmt-Console)
} else {
    foreach ($feature in @('IIS-WebServerRole', 'IIS-WebServer', 'IIS-CommonHttpFeatures', 'IIS-StaticContent', 'IIS-HttpErrors', 'IIS-HttpCompressionStatic', 'IIS-RequestFiltering', 'IIS-CGI', 'IIS-ManagementConsole')) {
        [void](Enable-WindowsOptionalFeature -Online -FeatureName $feature -All -NoRestart)
    }
}
if (!(Test-Path -LiteralPath (Join-Path $env:windir 'System32\inetsrv\rewrite.dll'))) {
    throw 'IIS URL Rewrite 2.1 is not installed. Install it from https://www.iis.net/downloads/microsoft/url-rewrite and run this script again.'
}

# 2. FastCGI application ------------------------------------------------------------------
Step 'Registering PHP FastCGI'
$cgi = Get-EvalPhpCgiPath $config
$cgiArgs = Get-EvalPhpCgiArguments $config
if (!(Test-Path -LiteralPath $cgi)) { throw "php-cgi.exe not found: $cgi" }
$key = "[fullPath='$cgi',arguments='$cgiArgs']"
& $appcmd set config -section:system.webServer/fastCgi "/-$key" 2>&1 | Out-Null   # replace an older entry
$maxInstances = [Math]::Max(4, [int]$config['EVAL_WORKERS'])
AppCmd set config -section:system.webServer/fastCgi "/+[fullPath='$cgi',arguments='$cgiArgs',maxInstances='$maxInstances',instanceMaxRequests='10000',activityTimeout='600',requestTimeout='600',idleTimeout='1800']" | Out-Null
AppCmd set config -section:system.webServer/fastCgi "/+$key.environmentVariables.[name='EVAL_CONFIG',value='$ConfigPath']" | Out-Null
AppCmd set config -section:system.webServer/fastCgi "/+$key.environmentVariables.[name='PHP_FCGI_MAX_REQUESTS',value='10000']" | Out-Null

# 3. Application pool ----------------------------------------------------------------------
Step "Application pool $poolName"
if (!(& $appcmd list apppool $poolName 2>$null)) { AppCmd add apppool "/name:$poolName" | Out-Null }
AppCmd set apppool $poolName '/managedRuntimeVersion:' '/startMode:AlwaysRunning' '/processModel.idleTimeout:00:00:00' '/processModel.identityType:ApplicationPoolIdentity' '/recycling.periodicRestart.time:00:00:00' | Out-Null
$poolSid = (New-Object Security.Principal.NTAccount("IIS AppPool\$poolName")).Translate([Security.Principal.SecurityIdentifier]).Value

# 4. Certificate (A8) ----------------------------------------------------------------------
$tls = Join-Path $evalHome 'config\tls'
if (!(Test-Path -LiteralPath $tls)) { [void](New-Item -ItemType Directory -Path $tls -Force) }
$san = @('IP:127.0.0.1', 'DNS:localhost')
foreach ($h in (Get-EvalPublicHosts $config)) { if ($h -match '^\d{1,3}(\.\d{1,3}){3}$') { $san += "IP:$h" } else { $san += "DNS:$h" } }
$existing = Get-ChildItem Cert:\LocalMachine\My | Where-Object { $_.FriendlyName -eq 'EVAL server' } | Sort-Object NotAfter -Descending | Select-Object -First 1
if ($RenewCertificate -or !$existing -or $existing.NotAfter -lt (Get-Date).AddDays(30)) {
    Step 'Issuing the server certificate from the EVAL internal CA'
    $pfxPassword = New-EvalSecret 16
    $out = Invoke-EvalChild $paths.php ('-c "' + $paths.phpIni + '" "' + (Join-Path $PSScriptRoot 'new-internal-ca.php') + '" "' + $tls + '" "' + (($san | Select-Object -Unique) -join ',') + '" 825 ' + $pfxPassword)
    Write-Host ('      ' + ($out -replace "`r?`n", ' '))
    $pfx = Join-Path $tls 'server.pfx'
    $imported = Import-PfxCertificate -FilePath $pfx -CertStoreLocation Cert:\LocalMachine\My -Password (ConvertTo-SecureString $pfxPassword -AsPlainText -Force)
    Remove-Item -LiteralPath $pfx -Force
    $existing = $imported | Where-Object { $_.HasPrivateKey } | Select-Object -First 1
    $existing.FriendlyName = 'EVAL server'
    foreach ($secret in @('ca-key.pem', 'key.pem')) { Protect-EvalPath (Join-Path $tls $secret) }
    Copy-Item -LiteralPath (Join-Path $tls 'ca.pem') -Destination (Join-Path $evalHome 'CA-EVAL-para-tablets.crt') -Force
    Write-Host "      SAN: $($san -join ', ')"
    Write-Host "      Install $evalHome\CA-EVAL-para-tablets.crt ONCE on each tablet (valid 10 years); renewing the server certificate later does not need it again."
}

# 5. Site and binding ----------------------------------------------------------------------
Step "Site $siteName on https port $port"
if (!(Test-Path -LiteralPath $siteRoot)) { [void](New-Item -ItemType Directory -Path $siteRoot -Force) }
if (!(& $appcmd list site $siteName 2>$null)) { AppCmd add site "/name:$siteName" "/physicalPath:$siteRoot" "/bindings:https/*:${port}:" | Out-Null }
AppCmd set site $siteName "/applicationDefaults.applicationPool:$poolName" '/serverAutoStart:true' | Out-Null
& netsh http delete sslcert "ipport=0.0.0.0:$port" 2>&1 | Out-Null
$netsh = & netsh http add sslcert "ipport=0.0.0.0:$port" "certhash=$($existing.Thumbprint)" "appid={8b0c6f4e-6a3b-4c57-9b1e-0e5a4d3f2a11}" certstorename=MY 2>&1
if ($LASTEXITCODE -ne 0) { throw "netsh http add sslcert failed: $netsh" }

# 6. Permissions ---------------------------------------------------------------------------
Step "Permissions for IIS AppPool\$poolName"
Protect-EvalPath $ConfigPath -ExtraSids @($poolSid)                 # read secrets: SYSTEM, Administrators, the pool
foreach ($dir in @($paths.materials, $paths.deliveries, (Get-EvalLogDirectory $config))) {
    if (!(Test-Path -LiteralPath $dir)) { [void](New-Item -ItemType Directory -Path $dir -Force) }
    & icacls.exe $dir /grant "*${poolSid}:(OI)(CI)M" | Out-Null
}
foreach ($dir in @($siteRoot, $config['EVAL_APP_ROOT'], $config['EVAL_RUNTIME_ROOT'])) { & icacls.exe $dir /grant "*${poolSid}:(OI)(CI)RX" | Out-Null }

# 7. Event source --------------------------------------------------------------------------
if (![Diagnostics.EventLog]::SourceExists('EVAL')) { New-EventLog -LogName Application -Source 'EVAL'; Step 'Event source EVAL registered' }

# 8-9. Switch the supervisor, publish, restart -------------------------------------------------
$config['EVAL_WEB_SERVER'] = 'iis'
Write-EvalConfig $ConfigPath $config 'EVAL server configuration (rewritten by install-iis.ps1)'
Protect-EvalPath $ConfigPath -ExtraSids @($poolSid)
& (Join-Path $PSScriptRoot 'publish-iis.ps1') -ConfigPath $ConfigPath -SiteRoot $siteRoot
Restart-Supervisor
AppCmd start site $siteName | Out-Null
Start-Sleep -Seconds 3
$health = Invoke-EvalHealth $config
Write-Host "[EVAL] /health: HTTP $($health.status)" -ForegroundColor $(if ($health.ok) { 'Green' } else { 'Red' })
if (!$health.ok) { Write-Warning "Check $(Get-EvalLogDirectory $config) (error-*.log, php-errors.log) and the IIS logs. Rollback: install-iis.ps1 -Rollback" }
