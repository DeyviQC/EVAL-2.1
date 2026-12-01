[CmdletBinding()]
param([switch]$CheckOnly)

$ErrorActionPreference = 'Stop'
$institutionalRoot = Join-Path (Split-Path $PSScriptRoot) 'mercedeseval-worktrees\team-main'
$launcher = Join-Path $institutionalRoot 'backend\scripts\manage-dev.ps1'
$statePath = Join-Path $institutionalRoot '.local\eval-dev\state.json'

if (!(Test-Path -LiteralPath $launcher -PathType Leaf) -or !(Test-Path -LiteralPath $statePath -PathType Leaf)) {
    throw 'The prepared institutional checkout was not found. EVAL was not started.'
}
$state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
if ($state.database -cne 'eval_institucional' -or $state.prepared -ne $true) {
    throw 'Expected a prepared eval_institucional database. EVAL was not started.'
}

$addresses = @(Get-NetAdapter -Physical | Where-Object {
    $_.Status -eq 'Up' -and $_.PhysicalMediaType -eq '802.3'
} | ForEach-Object {
    (Get-NetIPConfiguration -InterfaceIndex $_.InterfaceIndex).IPv4Address
} | Where-Object {
    $_.AddressState -eq 'Preferred' -and -not $_.SkipAsSource -and
    $_.IPAddress -and $_.IPAddress -notlike '169.254.*'
} | Select-Object -ExpandProperty IPAddress -Unique)
if ($addresses.Count -ne 1) {
    throw 'Expected exactly one usable Ethernet IPv4 address. Check the network cable and adapter configuration.'
}

$lanIp = $addresses[0]
Write-Output 'Database: eval_institucional'
Write-Output "Ethernet URL: https://${lanIp}:8443"
if ($CheckOnly) {
    Write-Output 'No services changed.'
    exit 0
}
if (Get-NetTCPConnection -State Listen -LocalPort 8443 -ErrorAction SilentlyContinue) {
    throw 'Port 8443 is already in use. No service was stopped or restarted.'
}

& powershell.exe -NoProfile -ExecutionPolicy Bypass -File $launcher -Command start -Tablet -LanIp $lanIp -Workers 8
exit $LASTEXITCODE
