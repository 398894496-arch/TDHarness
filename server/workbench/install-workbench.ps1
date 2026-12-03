# company-workbench-v1: the workbench (the ERP tab) on this server (server\workbench_api.py and workbench_erp.py inside the people service).
# 0. The agent's skill company-workbench into company\_skills (its source: desk\pack\common\skills).
# 1. Its route in Caddy (workbench.caddy in runtime\caddy\ext), reloaded (or restarted when Caddy has no admin endpoint):
#    desks that reach the site from outside get to the people service, not the catch-all file server's 405.
# 2. Where the site has runtime\workbench.json and ERPNext (runtime\erp-sso.json): the pack's ERPNext user, its custom
#    fields and DocTypes (server\workbench_import.py setup; a second run changes nothing).
# 3. The people service restarted, so it loads workbench_api.py; waits for 4181 again.
# Run after server\workbench_api.py, server\workbench_erp.py, server\people-api.py and server\workbench\ are in place under
# $Repo; the site's upgrade runs it after every update. A second run changes nothing. Prints WORKBENCH_INSTALL_OK=1.
# Keep this file ASCII: Windows PowerShell 5.1 reads BOM-less UTF-8 as ANSI.
param([string]$Root = 'D:\dsh', [string]$Repo = 'C:\TDHarness', [string]$Python = 'C:\Program Files\Python312\python.exe', [switch]$NoRestart)
$ErrorActionPreference = 'Stop'
$Rt = Join-Path $Root 'runtime'
$Pack = Join-Path $Repo 'server\workbench'

function Native([string]$exe, [string[]]$argv) {
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = & $exe @argv 2>&1 | ForEach-Object { [string]$_ } } finally { $ErrorActionPreference = $old }
  return @{ code = $LASTEXITCODE; out = $out }
}

foreach ($f in @((Join-Path $Repo 'server\workbench_api.py'), (Join-Path $Repo 'server\workbench_erp.py'), (Join-Path $Pack 'workbench.caddy'))) {
  if (-not (Test-Path -LiteralPath $f)) { throw ('missing ' + $f) }
}

# ---- 0. The agent's skill company-workbench in company\_skills (desks take it when TDH starts; every pack carries it too) ----
$Skill = Join-Path $Repo 'desk\pack\common\skills\company-workbench'
$skills = Join-Path $Root 'company\_skills'
if ((Test-Path -LiteralPath (Join-Path $Skill 'SKILL.md')) -and (Test-Path -LiteralPath $skills)) {
  Copy-Item -LiteralPath $Skill -Destination $skills -Recurse -Force
  Write-Output 'SKILL=company-workbench'
}

# ---- 1. Caddy ----
$ext = Join-Path $Rt 'caddy\ext\workbench.caddy'
$same = (Test-Path -LiteralPath $ext) -and ((Get-FileHash -LiteralPath $ext).Hash -eq (Get-FileHash -LiteralPath (Join-Path $Pack 'workbench.caddy')).Hash)
if ($same) {
  Write-Output 'CADDY=unchanged'
} else {
  $old = $null
  if (Test-Path -LiteralPath $ext) { $old = [IO.File]::ReadAllBytes($ext) }
  Copy-Item -LiteralPath (Join-Path $Pack 'workbench.caddy') -Destination $ext -Force
  $caddy = Join-Path $Rt 'caddy\caddy.exe'
  $cfile = Join-Path $Rt 'caddy\Caddyfile'
  $r = Native $caddy @('validate', '--config', $cfile, '--adapter', 'caddyfile')
  if ($r.code -ne 0) {
    if ($old) { [IO.File]::WriteAllBytes($ext, $old) } else { Remove-Item -LiteralPath $ext -Force }
    throw ('caddy-validate-failed ' + (($r.out | Select-Object -Last 3) -join ' | '))
  }
  if (Select-String -LiteralPath $cfile -Pattern '^\s*admin\s+off' -Quiet) {
    # No admin endpoint: restart it once no model reply is streaming through it (3 minutes at most).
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

# ---- 2. ERPNext: the pack's user, fields and DocTypes ----
if ((Test-Path -LiteralPath (Join-Path $Rt 'workbench.json')) -and (Test-Path -LiteralPath (Join-Path $Rt 'erp-sso.json'))) {
  $r = Native $Python @('-X', 'utf8', (Join-Path $Repo 'server\workbench_import.py'), 'setup', '--runtime', $Rt)
  $r.out | Select-Object -Last 4 | ForEach-Object { Write-Output ('ERP: ' + $_) }
  if ($r.code -ne 0) { Write-Output 'ERP=setup-failed (the pages still open; ERPNext parts say not ready)' } else { Write-Output 'ERP=ready' }
} else {
  Write-Output 'ERP=skipped (no runtime\workbench.json or no ERPNext)'
}

# ---- 3. The people service ----
if ($NoRestart) { Write-Output 'PEOPLE_API=not-restarted'; Write-Output 'WORKBENCH_INSTALL_OK=1'; exit 0 }
Stop-ScheduledTask -TaskName 'Autostart-PeopleApi'
Get-CimInstance Win32_Process -Filter "name like 'python%'" | Where-Object { $_.CommandLine -match 'people-api\.py' } | ForEach-Object {
  Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}
Start-Sleep 1
Start-ScheduledTask -TaskName 'Autostart-PeopleApi'
for ($i = 0; $i -lt 40; $i++) {
  if (Get-NetTCPConnection -LocalPort 4181 -State Listen -ErrorAction SilentlyContinue) { break }
  Start-Sleep 1
}
if (-not (Get-NetTCPConnection -LocalPort 4181 -State Listen -ErrorAction SilentlyContinue)) { throw 'people-api-not-listening' }
Write-Output ('PEOPLE_API=restarted ' + $i + 's')
Write-Output 'WORKBENCH_INSTALL_OK=1'
