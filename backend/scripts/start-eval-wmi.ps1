# Start EVAL via WMI to detach from caller Job Object

$repo = 'C:\Users\kevin\Projects\mercedeseval-worktrees\team-main'
$cmd = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File ' + (Join-Path $repo 'backend\scripts\manage-dev.ps1') + ' -Command start -Tablet -LanIp 192.168.0.207 -Workers 8'

$res = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine = $cmd
    CurrentDirectory = $repo
}

if ($res.ReturnValue -ne 0) {
    throw "Failed to start process via WMI, code $($res.ReturnValue)"
}

Write-Output "WMI process initiated with PID $($res.ProcessId)"

# Wait up to 15 seconds for HTTPS listener on 8443
$deadline = [DateTime]::UtcNow.AddSeconds(15)
do {
    Start-Sleep -Milliseconds 500
    $conn = Get-NetTCPConnection -LocalPort 8443 -State Listen -ErrorAction SilentlyContinue
} while (!$conn -and [DateTime]::UtcNow -lt $deadline)

if ($conn) {
    Write-Output "EVAL HTTPS listener active on port 8443 (PID $($conn[0].OwningProcess))"
} else {
    throw "Timeout waiting for EVAL HTTPS listener on 8443"
}
