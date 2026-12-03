# company-schedule-v1: the bookings on this server (server\schedule_api.py inside the people service).
# 1. The agent's skill company-schedule in company\_skills (desks take it when TDH starts). Its source is
#    desk\pack\common\skills\company-schedule: every pack carries it too, so a desk
#    that cannot read the share still has it; the share copy reaches desks before their next update.
# 2. Its route in Caddy (schedule.caddy in runtime\caddy\ext), reloaded (or restarted when Caddy has no admin endpoint).
# 3. The people service restarted, so it loads schedule_api.py; waits for 4181 again.
# Run after server\schedule_api.py, server\people-api.py and server\schedule\ are in place under $Repo. A second run changes
# nothing. Prints SCHEDULE_INSTALL_OK=1. The bookings are on where runtime\schedule.json is (or an industry branch's
# server\industry\schedule.json). Keep this file ASCII: Windows PowerShell 5.1 reads BOM-less UTF-8 as ANSI.
param([string]$Root = 'D:\dsh', [string]$Repo = 'C:\TDHarness')
$ErrorActionPreference = 'Stop'
$Rt = Join-Path $Root 'runtime'
$Pack = Join-Path $Repo 'server\schedule'
$Skill = Join-Path $Repo 'desk\pack\common\skills\company-schedule'

function Native([string]$exe, [string[]]$argv) {
  $old = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { $out = & $exe @argv 2>&1 | ForEach-Object { [string]$_ } } finally { $ErrorActionPreference = $old }
  return @{ code = $LASTEXITCODE; out = $out }
}

foreach ($f in @((Join-Path $Repo 'server\schedule_api.py'), (Join-Path $Pack 'schedule.caddy'), (Join-Path $Skill 'SKILL.md'))) {
  if (-not (Test-Path -LiteralPath $f)) { throw ('missing ' + $f) }
}

# ---- 1. The skill ----
$skills = Join-Path $Root 'company\_skills'
if (Test-Path -LiteralPath $skills) {
  Copy-Item -LiteralPath $Skill -Destination $skills -Recurse -Force
  Write-Output 'SKILL=company-schedule'
}

# ---- 2. Caddy ----
$ext = Join-Path $Rt 'caddy\ext\schedule.caddy'
$same = (Test-Path -LiteralPath $ext) -and ((Get-FileHash -LiteralPath $ext).Hash -eq (Get-FileHash -LiteralPath (Join-Path $Pack 'schedule.caddy')).Hash)
if ($same) {
  Write-Output 'CADDY=unchanged'
} else {
  Copy-Item -LiteralPath (Join-Path $Pack 'schedule.caddy') -Destination $ext -Force
  $caddy = Join-Path $Rt 'caddy\caddy.exe'
  $cfile = Join-Path $Rt 'caddy\Caddyfile'
  $r = Native $caddy @('validate', '--config', $cfile, '--adapter', 'caddyfile')
  if ($r.code -ne 0) {
    Remove-Item -LiteralPath $ext -Force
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

# ---- 3. The people service ----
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
Write-Output 'SCHEDULE_INSTALL_OK=1'
