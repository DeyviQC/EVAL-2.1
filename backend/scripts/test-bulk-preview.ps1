# Test Subdirección Bulk Import Preview with Playwright

$repo = [IO.Path]::GetFullPath((Split-Path (Split-Path $PSScriptRoot)))
$devRoot = Join-Path $repo '.local\eval-dev'
$statePath = Join-Path $devRoot 'state.json'

$state = [IO.File]::ReadAllText($statePath) | ConvertFrom-Json

function Decrypt([string]$Value) {
    if ([string]::IsNullOrEmpty($Value)) { return '' }
    $secure = ConvertTo-SecureString $Value
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

$karina = @($state.accounts | Where-Object { $_.username -eq 'karina.alarcon' }) | Select-Object -First 1
if (!$karina) {
    throw 'Account karina.alarcon not found in state.json'
}

$password = Decrypt $karina.password
$node = (Get-Command node.exe).Source
$testScript = Join-Path $repo 'backend\scripts\test-bulk-preview.mjs'

& $node $testScript $devRoot $karina.username $password
