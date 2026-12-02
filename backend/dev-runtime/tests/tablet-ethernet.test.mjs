import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const launcher = readFileSync('backend/scripts/start-tablet-mode.ps1', 'utf8');
const detection = launcher.split(/# 3\. Detectar[^\r\n]*\r?\n/)[1].split('Write-Host "      [OK] Adaptador:')[0];

function detect(adapters, customIp = '') {
  return spawnSync('powershell.exe', ['-NoProfile', '-Command', `
    $ErrorActionPreference = 'Stop'
    function Get-NetAdapter { param([switch]$Physical) @(${adapters}) }
    function Get-NetIPConfiguration {
      param($InterfaceIndex)
      $ip = if ($InterfaceIndex -eq 2) { '192.168.1.42' } else { '192.168.1.77' }
      [pscustomobject]@{ IPv4Address = @([pscustomobject]@{ IPAddress = $ip; AddressState = 'Preferred'; SkipAsSource = $false }) }
    }
    $CustomIp = '${customIp}'
    ${detection}
    Write-Output $lanIp
  `], { encoding: 'utf8' });
}

const wifi = "[pscustomobject]@{ Status='Up'; MediaType='Native 802.11'; PhysicalMediaType='Native 802.11'; InterfaceIndex=1 }";
const ethernet = "[pscustomobject]@{ Status='Up'; MediaType='802.3'; PhysicalMediaType='802.3'; InterfaceIndex=2; Name='Ethernet' }";

test('tablet mode selects physical Ethernet even alongside Wi-Fi', () => {
  const result = detect(`${wifi}, ${ethernet}`);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim().split(/\r?\n/).at(-1), '192.168.1.42');
});

test('tablet mode refuses to fall back to Wi-Fi or a stale IP', () => {
  const result = detect(wifi);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Ethernet/);
});

test('an explicit tablet launcher IP still bypasses detection', () => {
  const result = detect(wifi, '192.168.1.99');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim().split(/\r?\n/).at(-1), '192.168.1.99');
});
