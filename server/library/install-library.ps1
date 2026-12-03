# company-library-v1, company-upscale-v1: the routes of the library page and the upscale button in the site's Caddy
# (library.caddy in runtime\caddy\ext), so desks that reach the site from outside get to the people service. Without
# them the catch-all file server answers /company/ext/library/* and /company/ext/upscale/* with 405.
# Caddy is reloaded, or restarted when it has no admin endpoint (once no model reply streams through it, 3 minutes
# at most). Run after server\library\ is in place under $Repo; the site's upgrade runs it after every update. A second
# run changes nothing. Prints LIBRARY_INSTALL_OK=1. Keep this file ASCII: Windows PowerShell 5.1 reads BOM-less UTF-8
# as ANSI.
param([string]$Root = 'D:\dsh', [string]$Repo = 'C:\TDHarness')
$ErrorActionPreference = 'Stop'
$Rt = Join-Path $Root 'runtime'
$Src = Join-Path $Repo 'server\library\library.caddy'

function Native([string]$exe, [string[]]$argv) {
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = & $exe @argv 2>&1 | ForEach-Object { [string]$_ } } finally { $ErrorActionPreference = $old }
  return @{ code = $LASTEXITCODE; out = $out }
}

if (-not (Test-Path -LiteralPath $Src)) { throw ('missing ' + $Src) }
$ext = Join-Path $Rt 'caddy\ext\library.caddy'
$same = (Test-Path -LiteralPath $ext) -and ((Get-FileHash -LiteralPath $ext).Hash -eq (Get-FileHash -LiteralPath $Src).Hash)
if ($same) {
  Write-Output 'CADDY=unchanged'
} else {
  $old = $null
  if (Test-Path -LiteralPath $ext) { $old = [IO.File]::ReadAllBytes($ext) }
  Copy-Item -LiteralPath $Src -Destination $ext -Force
  $caddy = Join-Path $Rt 'caddy\caddy.exe'
  $cfile = Join-Path $Rt 'caddy\Caddyfile'
  $r = Native $caddy @('validate', '--config', $cfile, '--adapter', 'caddyfile')
  if ($r.code -ne 0) {
    if ($old) { [IO.File]::WriteAllBytes($ext, $old) } else { Remove-Item -LiteralPath $ext -Force }
    throw ('caddy-validate-failed ' + (($r.out | Select-Object -Last 3) -join ' | '))
  }
  if (Select-String -LiteralPath $cfile -Pattern '^\s*admin\s+off' -Quiet) {
    $pids = @(Get-Process -Name caddy -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
    for ($i = 0; $i -lt 90; $i++) {
      $busy = @(Get-NetTCPConnection -RemotePort 8450 -State Established -ErrorAction SilentlyContinue | Where-Object { $pids -contains $_.OwningProcess }).Count
      if ($busy -eq 0) { break }
      Start-Sleep 2
    }
    Write-Output ('CADDY_WAITED_S=' + ($i * 2))
    Stop-ScheduledTask -TaskName 'Autostart-Caddy-8443'
    Start-Sleep 1
    Start-ScheduledTask -TaskName 'Autostart-Caddy-8443'
    for ($i = 0; $i -lt 30; $i++) {
      if (Get-NetTCPConnection -LocalPort 8443 -State Listen -ErrorAction SilentlyContinue) { break }
      Start-Sleep 1
    }
    if (-not (Get-NetTCPConnection -LocalPort 8443 -State Listen -ErrorAction SilentlyContinue)) { throw 'caddy-not-listening' }
    Write-Output 'CADDY=restarted'
  } else {
    $r = Native $caddy @('reload', '--config', $cfile, '--adapter', 'caddyfile')
    if ($r.code -ne 0) { throw ('caddy-reload-failed ' + (($r.out | Select-Object -Last 3) -join ' | ')) }
    Write-Output 'CADDY=reloaded'
  }
}
Write-Output 'LIBRARY_INSTALL_OK=1'
