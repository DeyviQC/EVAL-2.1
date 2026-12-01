# Shared helpers for the EVAL always-on Windows server (step A).
# Configuration lives in one machine-wide file (default C:\EVAL\config\eval.env) protected by
# NTFS permissions, so the server can move to another computer without Windows-user-bound DPAPI.
Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'

$script:SystemSid = 'S-1-5-18'
$script:AdministratorsSid = 'S-1-5-32-544'

$script:RequiredKeys = @(
    'EVAL_HOME', 'EVAL_APP_ROOT', 'EVAL_RUNTIME_ROOT', 'EVAL_MYSQL_DATADIR', 'EVAL_DATA_ROOT',
    'EVAL_DB_NAME', 'EVAL_DB_USER_PREFIX', 'EVAL_DB_PORT',
    'EVAL_DB_RUNTIME_PASSWORD', 'EVAL_DB_MIGRATION_PASSWORD', 'EVAL_RUNTIME_KEY',
    'EVAL_HTTPS_PORT', 'EVAL_BIND_ADDRESS', 'EVAL_WORKERS', 'EVAL_TLS_CERT', 'EVAL_TLS_KEY', 'EVAL_BACKUP_DIR'
)

function Get-EvalDefaultConfigPath {
    if ($env:EVAL_CONFIG) { return [IO.Path]::GetFullPath($env:EVAL_CONFIG) }
    return 'C:\EVAL\config\eval.env'
}

function Read-EvalConfig {
    param([string]$Path = (Get-EvalDefaultConfigPath), [switch]$AllowMissingKeys)
    if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { throw "EVAL configuration not found: $Path" }
    $config = [ordered]@{}
    $lineNumber = 0
    foreach ($line in [IO.File]::ReadAllLines($Path)) {
        $lineNumber++
        $trimmed = $line.Trim()
        if ($trimmed -eq '' -or $trimmed.StartsWith('#')) { continue }
        $index = $trimmed.IndexOf('=')
        if ($index -lt 1) { throw "Invalid line $lineNumber in ${Path}: expected KEY=VALUE." }
        $key = $trimmed.Substring(0, $index).Trim()
        $value = $trimmed.Substring($index + 1).Trim()
        if ($key -notmatch '^EVAL_[A-Z0-9_]+$') { throw "Invalid key '$key' on line $lineNumber of $Path." }
        $config[$key] = $value
    }
    if (!$AllowMissingKeys) {
        $missing = @($script:RequiredKeys | Where-Object { !$config.Contains($_) -or [string]::IsNullOrWhiteSpace($config[$_]) })
        if ($missing.Count) { throw ('EVAL configuration is missing: ' + ($missing -join ', ')) }
        $workers = 0
        if (![int]::TryParse($config['EVAL_WORKERS'], [ref]$workers) -or $workers -lt 1 -or $workers -gt 32) { throw 'EVAL_WORKERS must be between 1 and 32.' }
        if ($config['EVAL_RUNTIME_KEY'].Length -lt 32) { throw 'EVAL_RUNTIME_KEY looks invalid.' }
    }
    return $config
}

function Write-EvalConfig {
    param([Parameter(Mandatory)][string]$Path, [Parameter(Mandatory)]$Config, [string]$Header = '')
    $directory = Split-Path -Parent $Path
    if (!(Test-Path -LiteralPath $directory)) { [void](New-Item -ItemType Directory -Path $directory -Force) }
    $lines = New-Object Collections.Generic.List[string]
    if ($Header) { foreach ($h in $Header -split "`r?`n") { $lines.Add('# ' + $h) } ; $lines.Add('') }
    foreach ($key in $Config.Keys) { $lines.Add($key + '=' + [string]$Config[$key]) }
    $temp = $Path + '.tmp'
    [IO.File]::WriteAllLines($temp, $lines, [Text.UTF8Encoding]::new($false))
    $readers = @(Get-EvalConfigReaderSids $Config)
    Protect-EvalPath $temp -ExtraSids $readers
    Move-Item -LiteralPath $temp -Destination $Path -Force
    Protect-EvalPath $Path -ExtraSids $readers
}

function Get-EvalConfigReaderSids {
    # With IIS, the EVAL application pool identity must keep reading eval.env after every rewrite.
    param($Config)
    if (!($Config.Contains('EVAL_WEB_SERVER') -and $Config['EVAL_WEB_SERVER'] -eq 'iis')) { return @() }
    try { return @((New-Object Security.Principal.NTAccount('IIS AppPool\EVAL')).Translate([Security.Principal.SecurityIdentifier]).Value) } catch { return @() }
}

function Protect-EvalPath {
    # Leaves access only to SYSTEM, local Administrators and optional extra SIDs (read only).
    param([Parameter(Mandatory)][string]$Path, [switch]$Directory, [string[]]$ExtraSids = @())
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Protected path cannot be a link: $Path" }
    $acl = Get-Acl -LiteralPath $Path
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($rule in @($acl.GetAccessRules($true, $false, [Security.Principal.SecurityIdentifier]))) { [void]$acl.RemoveAccessRuleSpecific($rule) }
    $inherit = [Security.AccessControl.InheritanceFlags]::None
    if ($Directory) { $inherit = [Security.AccessControl.InheritanceFlags]'ContainerInherit,ObjectInherit' }
    foreach ($id in (@($script:SystemSid, $script:AdministratorsSid) + $ExtraSids)) {
        if (!$id) { continue }
        $principal = New-Object Security.Principal.SecurityIdentifier($id)
        # SYSTEM and Administrators: full control. Extra SIDs (the IIS pool): read only.
        $rights = $(if ($id -eq $script:SystemSid -or $id -eq $script:AdministratorsSid) { [Security.AccessControl.FileSystemRights]::FullControl } else { [Security.AccessControl.FileSystemRights]::ReadAndExecute })
        $rule = New-Object Security.AccessControl.FileSystemAccessRule($principal, $rights, $inherit, [Security.AccessControl.PropagationFlags]::None, [Security.AccessControl.AccessControlType]::Allow)
        $acl.AddAccessRule($rule)
    }
    if ($Directory) { [IO.Directory]::SetAccessControl($Path, $acl) } else { [IO.File]::SetAccessControl($Path, $acl) }
}

function Test-EvalAdministrator {
    $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Assert-EvalAdministrator {
    if (!(Test-EvalAdministrator)) { throw 'Run this script from PowerShell opened as Administrator.' }
}

function New-EvalSecret {
    param([int]$Bytes = 32)
    $buffer = New-Object byte[] $Bytes
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($buffer) } finally { $rng.Dispose() }
    return ([BitConverter]::ToString($buffer)).Replace('-', '').ToLowerInvariant()
}

function Get-EvalRunDirectory { param($Config) return (Join-Path $Config['EVAL_HOME'] 'run') }
function Get-EvalLogDirectory { param($Config) return (Join-Path $Config['EVAL_HOME'] 'logs') }

function Write-EvalLog {
    param([Parameter(Mandatory)]$Config, [Parameter(Mandatory)][string]$Message, [string]$Name = 'supervisor')
    $directory = Get-EvalLogDirectory $Config
    if (!(Test-Path -LiteralPath $directory)) { [void](New-Item -ItemType Directory -Path $directory -Force) }
    $path = Join-Path $directory ($Name + '.log')
    if ((Test-Path -LiteralPath $path) -and (Get-Item -LiteralPath $path).Length -gt 5MB) {
        Move-Item -LiteralPath $path -Destination ($path + '.1') -Force
    }
    $stamp = (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
    [IO.File]::AppendAllText($path, "$stamp $Message`r`n", [Text.UTF8Encoding]::new($false))
}

function Get-EvalPublicHosts {
    param($Config)
    $hosts = @()
    if ($Config.Contains('EVAL_PUBLIC_HOSTS')) {
        $hosts = @($Config['EVAL_PUBLIC_HOSTS'] -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
    }
    return $hosts
}

function Get-EvalOrigins {
    # First origin must be the loopback one: router.php reads its port.
    param($Config)
    $port = $Config['EVAL_HTTPS_PORT']
    $origins = @("https://127.0.0.1:$port")
    foreach ($h in (Get-EvalPublicHosts $Config)) { $origins += "https://${h}:$port" }
    if ($Config.Contains('EVAL_EXTERNAL_HOSTS') -and $Config['EVAL_EXTERNAL_HOSTS']) {
        # Cloudflare Tunnel publishes the teacher subdomain on 443, so the browser origin has no port.
        foreach ($h in @($Config['EVAL_EXTERNAL_HOSTS'] -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })) { $origins += "https://$h" }
    }
    return ($origins | Select-Object -Unique)
}

function Get-EvalPaths {
    param($Config)
    $runtime = $Config['EVAL_RUNTIME_ROOT']
    # Same preference as manage-dev.ps1: the checkout's own backend\vendor wins over the shared one.
    $vendor = Join-Path $Config['EVAL_APP_ROOT'] 'backend\vendor'
    if (!(Test-Path -LiteralPath $vendor)) { $vendor = Join-Path $runtime 'vendor' }
    return [ordered]@{
        php        = Join-Path $runtime 'php\php.exe'
        phpIni     = Join-Path $runtime 'php.ini'
        opcacheDll = Join-Path $runtime 'php\ext\php_opcache.dll'
        vendor     = $vendor
        mysqld     = Join-Path $runtime 'mysql\bin\mysqld.exe'
        mysqladmin = Join-Path $runtime 'mysql\bin\mysqladmin.exe'
        mysqldump  = Join-Path $runtime 'mysql\bin\mysqldump.exe'
        mysql      = Join-Path $runtime 'mysql\bin\mysql.exe'
        mysqlBase  = Join-Path $runtime 'mysql'
        dbCa       = Join-Path $runtime 'tls\ca.pem'
        dbCert     = Join-Path $runtime 'tls\server-cert.pem'
        dbKey      = Join-Path $runtime 'tls\server-key.pem'
        router     = Join-Path $Config['EVAL_APP_ROOT'] 'backend\dev-runtime\router.php'
        proxy      = Join-Path $Config['EVAL_APP_ROOT'] 'backend\dev-runtime\https-proxy.mjs'
        inspect    = Join-Path $Config['EVAL_APP_ROOT'] 'backend\dev-runtime\inspect.php'
        dist       = Join-Path $Config['EVAL_APP_ROOT'] 'frontend\dist\index.html'
        materials  = Join-Path $Config['EVAL_DATA_ROOT'] 'materials'
        deliveries = Join-Path $Config['EVAL_DATA_ROOT'] 'deliveries'
    }
}

function Get-EvalNodeExe {
    param($Config)
    if ($Config.Contains('EVAL_NODE_EXE') -and $Config['EVAL_NODE_EXE']) { return $Config['EVAL_NODE_EXE'] }
    $node = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($node) { return $node.Source }
    foreach ($candidate in @("$env:ProgramFiles\nodejs\node.exe", "${env:ProgramFiles(x86)}\nodejs\node.exe")) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
    }
    throw 'node.exe not found. Install Node.js 24 for all users or set EVAL_NODE_EXE.'
}

function Get-EvalDbEnvironment {
    # Matches the variables manage-dev.ps1 passes to the PHP runtime.
    param($Config, [ValidateSet('runtime', 'migration')][string]$Role = 'runtime')
    $paths = Get-EvalPaths $Config
    $password = $Config['EVAL_DB_RUNTIME_PASSWORD']
    if ($Role -eq 'migration') { $password = $Config['EVAL_DB_MIGRATION_PASSWORD'] }
    return [ordered]@{
        EVAL_VENDOR_DIR     = $paths.vendor
        EVAL_UNIT           = 'Dev'
        EVAL_DB_HOST        = '127.0.0.1'
        EVAL_DB_PORT        = $Config['EVAL_DB_PORT']
        EVAL_DB_NAME        = $Config['EVAL_DB_NAME']
        EVAL_DB_USER        = $Config['EVAL_DB_USER_PREFIX'] + $Role
        EVAL_DB_PASSWORD    = $password
        EVAL_DB_CA          = $paths.dbCa
        EVAL_DB_SSL_VERIFY  = '0'
        EVAL_DB_ROLE        = $Role
    }
}

function New-EvalProcessStartInfo {
    param([string]$Exe, [string]$Arguments, $Environment, [string]$WorkingDirectory)
    $info = New-Object Diagnostics.ProcessStartInfo
    $info.FileName = $Exe
    $info.Arguments = $Arguments
    $info.WorkingDirectory = $WorkingDirectory
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.EnvironmentVariables.Clear()
    foreach ($name in @('SystemRoot', 'SystemDrive', 'TEMP', 'TMP', 'LOCALAPPDATA', 'APPDATA', 'PATH', 'ComSpec', 'PATHEXT')) {
        $value = [Environment]::GetEnvironmentVariable($name)
        if ($value) { $info.EnvironmentVariables[$name] = $value }
    }
    foreach ($name in $Environment.Keys) { $info.EnvironmentVariables[$name] = [string]$Environment[$name] }
    return $info
}

function Invoke-EvalChild {
    # Runs a short command and returns stdout; throws with a trimmed message on failure.
    param([string]$Exe, [string]$Arguments, $Environment = @{}, [string]$WorkingDirectory = $env:SystemRoot, [string]$InputText = $null)
    $info = New-EvalProcessStartInfo $Exe $Arguments $Environment $WorkingDirectory
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.RedirectStandardInput = ($null -ne $InputText -and $InputText -ne '')
    $process = New-Object Diagnostics.Process
    $process.StartInfo = $info
    [void]$process.Start()
    $info.EnvironmentVariables.Clear()
    if ($info.RedirectStandardInput) { $process.StandardInput.Write($InputText); $process.StandardInput.Close() }
    $errTask = $process.StandardError.ReadToEndAsync()
    $output = $process.StandardOutput.ReadToEnd()
    $process.WaitForExit()
    $errors = $errTask.Result
    if ($process.ExitCode -ne 0) {
        $diag = ($(if ($errors.Trim()) { $errors } else { $output }) -replace '[\r\n]+', ' ')
        throw ("$([IO.Path]::GetFileName($Exe)) failed (exit $($process.ExitCode)): " + $diag.Substring(0, [Math]::Min(400, $diag.Length)))
    }
    return $output
}

function New-EvalMysqlDefaultsFile {
    # Credentials for mysql client tools without putting the password on the command line.
    param($Config, [ValidateSet('runtime', 'migration')][string]$Role = 'migration')
    $run = Get-EvalRunDirectory $Config
    if (!(Test-Path -LiteralPath $run)) { [void](New-Item -ItemType Directory -Path $run -Force) }
    $path = Join-Path $run ('client-' + [Guid]::NewGuid().ToString('N') + '.cnf')
    $password = $Config['EVAL_DB_MIGRATION_PASSWORD']
    if ($Role -eq 'runtime') { $password = $Config['EVAL_DB_RUNTIME_PASSWORD'] }
    $text = "[client]`r`nhost=127.0.0.1`r`nport=$($Config['EVAL_DB_PORT'])`r`nuser=$($Config['EVAL_DB_USER_PREFIX'])$Role`r`npassword=`"$password`"`r`nssl-mode=REQUIRED`r`n"
    [IO.File]::WriteAllText($path, '', [Text.UTF8Encoding]::new($false))
    Protect-EvalPath $path
    [IO.File]::WriteAllText($path, $text, [Text.UTF8Encoding]::new($false))
    return $path
}

function Test-EvalPortListening {
    param([int]$Port)
    return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Wait-EvalPort {
    param([int]$Port, [int]$Seconds = 30)
    $deadline = [DateTime]::UtcNow.AddSeconds($Seconds)
    do {
        if (Test-EvalPortListening $Port) { return $true }
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $deadline)
    return $false
}

function Get-EvalTaskName { return 'EVAL Servidor' }

# ---- Phase 1: IIS, MySQL service, health ----------------------------------------------------
function Get-EvalWebServer {
    # 'node' (php -S workers + https-proxy.mjs, step A) or 'iis' (FastCGI, phase 1).
    param($Config)
    if ($Config.Contains('EVAL_WEB_SERVER') -and $Config['EVAL_WEB_SERVER'] -eq 'iis') { return 'iis' }
    return 'node'
}

function Get-EvalMysqlServiceName {
    # Empty when the supervisor runs mysqld as its child; otherwise the Windows service name.
    param($Config)
    if ($Config.Contains('EVAL_MYSQL_SERVICE') -and $Config['EVAL_MYSQL_SERVICE']) { return $Config['EVAL_MYSQL_SERVICE'] }
    return ''
}

function Get-EvalMysqlOptions {
    # Same server options for the supervised child and for the Windows service (my.ini). $null = flag.
    param($Config)
    $paths = Get-EvalPaths $Config
    $options = [ordered]@{
        basedir = $paths.mysqlBase; datadir = $Config['EVAL_MYSQL_DATADIR']; 'bind-address' = '127.0.0.1'; port = $Config['EVAL_DB_PORT']
        mysqlx = 'OFF'; 'skip-log-bin' = $null; 'require-secure-transport' = 'ON'
        'ssl-ca' = $paths.dbCa; 'ssl-cert' = $paths.dbCert; 'ssl-key' = $paths.dbKey
        'log-error' = (Join-Path (Get-EvalLogDirectory $Config) 'mysql-error.log'); 'max-connections' = '200'
    }
    if ($Config.Contains('EVAL_MYSQL_BUFFER_POOL') -and $Config['EVAL_MYSQL_BUFFER_POOL']) { $options['innodb-buffer-pool-size'] = $Config['EVAL_MYSQL_BUFFER_POOL'] }
    return $options
}

function Get-EvalPhpCgiPath { param($Config) return (Join-Path $Config['EVAL_RUNTIME_ROOT'] 'php\php-cgi.exe') }

function Get-EvalPhpCgiArguments {
    # Must be byte-identical in the fastCgi application entry and in the web.config handler.
    param($Config)
    $paths = Get-EvalPaths $Config
    $uploadMax = '155M'; $postMax = '160M'
    if ($Config.Contains('EVAL_UPLOAD_MAX') -and $Config['EVAL_UPLOAD_MAX']) { $uploadMax = $Config['EVAL_UPLOAD_MAX'] }
    if ($Config.Contains('EVAL_POST_MAX') -and $Config['EVAL_POST_MAX']) { $postMax = $Config['EVAL_POST_MAX'] }
    $list = @('-c', $paths.phpIni, '-d', 'display_errors=0', '-d', 'log_errors=1', '-d', ('error_log=' + (Join-Path (Get-EvalLogDirectory $Config) 'php-errors.log')),
        '-d', 'expose_php=0', '-d', 'cgi.fix_pathinfo=1', '-d', "upload_max_filesize=$uploadMax", '-d', "post_max_size=$postMax", '-d', 'max_execution_time=120')
    if (!($Config.Contains('EVAL_OPCACHE') -and $Config['EVAL_OPCACHE'] -eq '0')) {
        if ([IO.File]::ReadAllText($paths.phpIni) -notmatch '(?im)^\s*zend_extension\s*=\s*(php_)?opcache') { $list += @('-d', 'zend_extension=opcache') }
        # validate_timestamps=1 + revalidate_freq=60: a publish takes effect within a minute without recycling the pool.
        $list += @('-d', 'opcache.enable=1', '-d', 'opcache.memory_consumption=128', '-d', 'opcache.max_accelerated_files=20000', '-d', 'opcache.validate_timestamps=1', '-d', 'opcache.revalidate_freq=60')
    }
    foreach ($a in $list) { if ($a -match '[\s,|"]') { throw "FastCGI argument contains a space, comma, pipe or quote: $a (keep EVAL under a path without spaces)." } }
    return ($list -join ' ')
}

function Invoke-EvalHealth {
    # GET https://127.0.0.1:<port>/health; returns @{ ok; status; checks } and never throws.
    param($Config, [int]$TimeoutSeconds = 10)
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $request = [Net.HttpWebRequest]::Create("https://127.0.0.1:$($Config['EVAL_HTTPS_PORT'])/health")
    $request.Timeout = $TimeoutSeconds * 1000
    $request.ServerCertificateValidationCallback = { $true }   # loopback probe of our own certificate
    $status = 0; $body = ''; $response = $null
    try { $response = $request.GetResponse() } catch [Net.WebException] { $response = $_.Exception.Response } catch { $response = $null }
    if ($response) {
        $status = [int]$response.StatusCode
        $reader = New-Object IO.StreamReader($response.GetResponseStream()); $body = $reader.ReadToEnd(); $reader.Dispose(); $response.Dispose()
    }
    $checks = $null
    try { $checks = ($body | ConvertFrom-Json).checks } catch { $checks = $null }
    return [pscustomobject]@{ ok = ($status -eq 200); status = $status; checks = $checks }
}

function Write-EvalEvent {
    # Windows Application event log, source "EVAL" (registered by install-iis.ps1); falls back to the log file.
    param($Config, [string]$Message, [ValidateSet('Error', 'Warning', 'Information')][string]$Type = 'Error', [int]$EventId = 1001)
    try {
        if ([Diagnostics.EventLog]::SourceExists('EVAL')) { Write-EventLog -LogName Application -Source 'EVAL' -EntryType $Type -EventId $EventId -Message $Message; return }
    } catch { }
    Write-EvalLog $Config ("EVENT($Type) $Message")
}

Export-ModuleMember -Function *
