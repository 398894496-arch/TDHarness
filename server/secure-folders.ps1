# Who can open what on the company share, and who can read the server's own folders.
# The knowledge search already answers each person by role and department; this makes the
# files themselves agree, so nobody reads around the search (or writes into the handbook
# that everyone's agent trusts).
#
# Company share (D:\dsh\company), from the roster, one Windows account per person (smb-<login>):
#   root, _skills, _control, content    everyone reads, admins change
#   _handbook                           everyone reads, admins change
#   _handbook\_company                  the company's shared knowledge: everyone reads and changes it
#                                       with their own account (2026-11-20; company-kb-groups-v1)
#   _handbook\<dept>                    a department's own knowledge: everyone reads, its director
#                                       and admins change (company-kb-zones-v1). A department kept
#                                       apart (runtime\kb-zones.json "private", default: a name with
#                                       the two characters for finance in it): only its people read
#                                       and change it, with their own accounts (never dshshare)
#   _handbook\<group dir>               a zone some departments share (kb-zones.json "groups":
#                                       [{dir, depts}], e.g. customers, floor prices and costs for
#                                       sales and finance): only their people (own accounts) and
#                                       admins open and change it (company-kb-groups-v1)
#   _schedule (runtime\schedule-folders.json, company-schedule-v1)  everyone lists it, admins change;
#                                       each booking's folder in it: the people on that booking (own
#                                       accounts, never dshshare) and admins
#   _meet (runtime\meet-folders.json, company-meet-v1)  everyone lists it, admins change; each meeting's
#                                       folder in it: who recorded it and the enquiry's followers (own
#                                       accounts, never dshshare) and admins
#   _shared (company memory)            everyone reads, admins and directors change
#   _office                             admins
#   each person's folder (personal) and content\emp-<login>: the person changes, the
#     director of their department reads, admins change. Raw conversations (.dsh-desk),
#     personal memory (_memory) and task deliverables (tasks\) live there.
# Folders get SYSTEM and Administrators full control and no inherited entries; what is
# below them inherits. Access-based enumeration hides folders a person cannot open.
# Until a person has signed in once with their own account their desk still mounts as
# dshshare. dshshare stands in for those people as themselves only (their own folder, what
# everyone reads), never for a role: an admin or director still on dshshare does not lend
# it their reach, so each person who moves to their own account is shut off from dshshare
# at once. dshshare loses everything when every active person has an own account
# (smb-accounts.ps1 -RotateShared then retires its password).
#
# Server folders D:\dsh\runtime (keys, tokens, passwords) and D:\dsh\brain (raw
# conversations): SYSTEM, Administrators and each local administrator by name (an
# administrator's unelevated programs do not carry the Administrators group).
#
#   -Report   what would change (default)
#   -Apply    change it; the first change of a run saves the share's current ACLs to
#             runtime\acl-backup-<time>.txt (icacls D:\dsh\company /restore <file> undoes it)
# people-api.py runs -Apply after sign-ins that create an account and after people changes;
# setup-server.ps1 runs it at install; the task TDH-Secure-Folders runs it every night.
# Keep this file ASCII: Windows PowerShell 5.1 reads BOM-less UTF-8 as the ANSI code page.
param([string]$Root = 'D:\dsh', [switch]$Report, [switch]$Apply, [switch]$ServerOnly)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new()
$Company = Join-Path $Root 'company'
$Runtime = Join-Path $Root 'runtime'
$SID_SYSTEM = 'S-1-5-18'
$SID_ADMINS = 'S-1-5-32-544'
$RIGHTS = @{ 'F' = 0x1F01FF; 'M' = 0x1301BF; 'R' = 0x1200A9 }
$RANK = @{ 'R' = 1; 'M' = 2; 'F' = 3 }

function Sid-Of([string]$name) {
  $u = Get-LocalUser -Name $name -ErrorAction SilentlyContinue
  if ($u -and $u.Enabled) { return $u.SID.Value }
  return $null
}

# path -> @{ sid -> letter }
$rules = [ordered]@{}
function Grant([string]$path, [string]$sid, [string]$letter) {
  if (-not $sid) { return }
  $key = [IO.Path]::GetFullPath($path).TrimEnd('\')
  if (-not $rules.Contains($key)) { $rules[$key] = @{} }
  $have = $rules[$key][$sid]
  if (-not $have -or $RANK[$letter] -gt $RANK[$have]) { $rules[$key][$sid] = $letter }
}

# ---- who ----
$changed = 0
if (-not $ServerOnly) {
  $roster = Get-Content -LiteralPath (Join-Path $Runtime 'roster.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $people = @($roster.people | Where-Object { $_ -and $_.login -and ((-not $_.status) -or $_.status -eq 'active') })
  $stand = Sid-Of 'dshshare'
  $own = @{}    # login -> their own account, for anything their role gives
  $seat = @{}   # login -> what their desk mounts as today, for their own folder and reading
  $missing = @()
  foreach ($p in $people) {
    $s = Sid-Of ('smb-' + $p.login)
    if (-not $s) { $missing += [string]$p.login }
    $own[[string]$p.login] = $s
    $seat[[string]$p.login] = $(if ($s) { $s } else { $stand })
  }
  $staff = @($seat.Values | Where-Object { $_ } | Select-Object -Unique)
  $admins = @($people | Where-Object { $_.role -eq 'admin' } | ForEach-Object { $own[[string]$_.login] } | Where-Object { $_ } | Select-Object -Unique)
  $directors = @($people | Where-Object { $_.role -eq 'director' } | ForEach-Object { $own[[string]$_.login] } | Where-Object { $_ } | Select-Object -Unique)
  $depts = @(@($roster.depts | ForEach-Object { [string]$_.id }) + @($people | ForEach-Object { [string]$_.dept }) | Where-Object { $_ -and $_ -ne 'company' -and $_ -ne '*' -and $_ -match '^[A-Za-z0-9._-]+$' } | Select-Object -Unique)
  Write-Output ('PEOPLE=' + $people.Count + ' OWN_ACCOUNT=' + ($people.Count - $missing.Count) + ' VIA_DSHSHARE=' + ($missing -join ','))

  # ---- what ----
  foreach ($d in @($Company, (Join-Path $Company '_skills'), (Join-Path $Company '_control'), (Join-Path $Company 'content'), (Join-Path $Company '_handbook'))) {
    foreach ($s in $staff) { Grant $d $s 'R' }
    foreach ($s in $admins) { Grant $d $s 'M' }
  }
  # company-kb-groups-v1: the shared knowledge, everyone changes it (own accounts; dshshare only reads).
  $kbShared = Join-Path $Company '_handbook\_company'
  foreach ($s in $staff) { Grant $kbShared $s 'R' }
  foreach ($p in $people) { Grant $kbShared $own[[string]$p.login] 'M' }
  foreach ($s in $admins) { Grant $kbShared $s 'M' }
  $shared = Join-Path $Company '_shared'
  foreach ($s in $staff) { Grant $shared $s 'R' }
  foreach ($s in @($admins + $directors)) { Grant $shared $s 'M' }
  foreach ($s in $admins) { Grant (Join-Path $Company '_office') $s 'M' }
  # Departments kept apart (the same list the knowledge search uses).
  $apart = @{}
  $z = $null
  $zonesFile = Join-Path $Runtime 'kb-zones.json'
  if (Test-Path -LiteralPath $zonesFile) {
    $z = Get-Content -LiteralPath $zonesFile -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($x in @($z.private)) { if ($x) { $apart[[string]$x] = $true } }
  } else {
    $finance = [string]::new([char[]](0x8D22, 0x52A1))
    foreach ($dd in @($roster.depts)) { if ($dd -and ([string]$dd.name).Contains($finance)) { $apart[[string]$dd.id] = $true } }
  }
  Write-Output ('KB_APART=' + (@($apart.Keys) -join ','))
  foreach ($d in $depts) {
    $hb = Join-Path $Company ('_handbook\' + $d)
    if ($apart.ContainsKey($d)) {
      # Its own people with their own accounts only: never dshshare, a password every desk may hold, standing in
      # for someone not signed in yet (they open it after their first sign-in, which runs -Apply). They add to it too.
      foreach ($p in ($people | Where-Object { $_.dept -eq $d })) { Grant $hb $own[[string]$p.login] 'M' }
    } else {
      foreach ($s in $staff) { Grant $hb $s 'R' }
    }
    foreach ($p in ($people | Where-Object { $_.dept -eq $d -and $_.role -eq 'director' })) { Grant $hb $own[[string]$p.login] 'M' }
    foreach ($s in $admins) { Grant $hb $s 'M' }
  }
  # Zones some departments share (company-kb-groups-v1), the same list the knowledge search uses.
  $groups = @()
  if ($z -and $z.groups) { $groups = @($z.groups) }
  foreach ($g in $groups) {
    $gd = [string]$g.dir
    if ($gd -notmatch '^_[A-Za-z0-9._-]+$' -or $gd -eq '_company') { Write-Output ('KB_GROUP_SKIPPED=' + $gd); continue }
    $gdepts = @(@($g.depts) | ForEach-Object { [string]$_ } | Where-Object { $_ })
    $gp = Join-Path $Company ('_handbook\' + $gd)
    foreach ($p in ($people | Where-Object { $gdepts -contains [string]$_.dept })) { Grant $gp $own[[string]$p.login] 'M' }
    foreach ($s in $admins) { Grant $gp $s 'M' }
    Write-Output ('KB_GROUP=' + $gd + ':' + ($gdepts -join ','))
  }
  # company-kb-people-v1: files for named people (knowledge-search.js peopleZone). _handbook\_people: everyone lists it
  # (only hashed folder names; access-based enumeration hides the ones a person cannot open), admins change it. Each
  # _handbook\_people\p-<hash>: the readers in its readers.json, with their own accounts only (never dshshare), and
  # admins. Written here so a reset of what is below _handbook gives each its own rule back on its turn, instead of
  # leaving it to inherit "everyone reads"; a folder whose readers.json cannot be read is left to the admins.
  $pplRoot = Join-Path $Company '_handbook\_people'
  if (Test-Path -LiteralPath $pplRoot) {
    foreach ($s in $staff) { Grant $pplRoot $s 'R' }
    foreach ($s in $admins) { Grant $pplRoot $s 'M' }
    foreach ($pd in @(Get-ChildItem -LiteralPath $pplRoot -Directory -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^p-[0-9a-f]{10}$' })) {
      $readers = @()
      try { $readers = @(@((Get-Content -LiteralPath (Join-Path $pd.FullName 'readers.json') -Raw -Encoding UTF8 | ConvertFrom-Json).readers) | ForEach-Object { [string]$_ } | Where-Object { $_ }) } catch { $readers = @() }
      foreach ($l in $readers) { if ($own.ContainsKey($l)) { Grant $pd.FullName $own[$l] 'M' } }
      foreach ($s in $admins) { Grant $pd.FullName $s 'M' }
      if (-not $rules.Contains([IO.Path]::GetFullPath($pd.FullName).TrimEnd('\'))) { $rules[[IO.Path]::GetFullPath($pd.FullName).TrimEnd('\')] = @{} }
      Write-Output ('KB_PEOPLE=' + $pd.Name + ':' + ($readers -join ','))
    }
  }
  # company-schedule-v1: each booking's own folder, <company>\<root>\<name> (server\schedule_api.py). The list of who
  # is on each is runtime\schedule-folders.json, which only the people service writes (nobody on the share can add
  # themselves). The root: everyone lists it (access-based enumeration shows each person their own), admins change it.
  # Each booking's folder: the people on it with their own accounts only (never dshshare), and admins. A folder the
  # list does not name is the admins' only.
  $schedFile = Join-Path $Runtime 'schedule-folders.json'
  if (Test-Path -LiteralPath $schedFile) {
    $sf = $null
    try { $sf = Get-Content -LiteralPath $schedFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $sf = $null }
    $sroot = '_schedule'
    if ($sf -and $sf.root) { $sroot = [string]$sf.root }
    if ($sf -and $sroot -match '^_[A-Za-z0-9._-]+$') {
      $sdir = Join-Path $Company $sroot
      foreach ($s in $staff) { Grant $sdir $s 'R' }
      foreach ($s in $admins) { Grant $sdir $s 'M' }
      $listed = @{}
      if ($sf.folders) { foreach ($pr in @($sf.folders.PSObject.Properties)) { $listed[[string]$pr.Name] = @(@($pr.Value) | ForEach-Object { [string]$_ } | Where-Object { $_ }) } }
      $sdirs = @()
      if (Test-Path -LiteralPath $sdir) { $sdirs = @(Get-ChildItem -LiteralPath $sdir -Directory -Force -ErrorAction SilentlyContinue) }
      foreach ($cd in $sdirs) {
        $key = [IO.Path]::GetFullPath($cd.FullName).TrimEnd('\')
        if (-not $rules.Contains($key)) { $rules[$key] = @{} }
        $on = @()
        if ($listed.ContainsKey($cd.Name)) { $on = $listed[$cd.Name] }
        foreach ($l in $on) { if ($own.ContainsKey($l)) { Grant $cd.FullName $own[$l] 'M' } }
        foreach ($s in $admins) { Grant $cd.FullName $s 'M' }
      }
      Write-Output ('SCHEDULE_FOLDERS=' + $sdirs.Count)
    }
  }
  # company-meet-v1: each meeting's folder (server\meet_api.py, the recording, its words and the review), <company>\<root>\<name>.
  # Who opens each is runtime\meet-folders.json, which only the people service writes: the person who recorded it and the
  # enquiry's followers, with their own accounts only (never dshshare), and admins. The root: everyone lists it
  # (access-based enumeration shows each person their own), admins change it. A folder the list does not name is the
  # admins' only. The service makes a meeting's folder and waits for this run before anything is written into it.
  $meetFile = Join-Path $Runtime 'meet-folders.json'
  if (Test-Path -LiteralPath $meetFile) {
    $mf = $null
    try { $mf = Get-Content -LiteralPath $meetFile -Raw -Encoding UTF8 | ConvertFrom-Json } catch { $mf = $null }
    $mroot = '_meet'
    if ($mf -and $mf.root) { $mroot = [string]$mf.root }
    if ($mf -and $mroot -match '^_[A-Za-z0-9._-]+$' -and $mroot -ne $sroot) {
      $mdir = Join-Path $Company $mroot
      foreach ($s in $staff) { Grant $mdir $s 'R' }
      foreach ($s in $admins) { Grant $mdir $s 'M' }
      $mlisted = @{}
      if ($mf.folders) { foreach ($pr in @($mf.folders.PSObject.Properties)) { $mlisted[[string]$pr.Name] = @(@($pr.Value) | ForEach-Object { [string]$_ } | Where-Object { $_ }) } }
      $mdirs = @()
      if (Test-Path -LiteralPath $mdir) { $mdirs = @(Get-ChildItem -LiteralPath $mdir -Directory -Force -ErrorAction SilentlyContinue) }
      foreach ($cd in $mdirs) {
        $key = [IO.Path]::GetFullPath($cd.FullName).TrimEnd('\')
        if (-not $rules.Contains($key)) { $rules[$key] = @{} }
        $on = @()
        if ($mlisted.ContainsKey($cd.Name)) { $on = $mlisted[$cd.Name] }
        foreach ($l in $on) { if ($own.ContainsKey($l)) { Grant $cd.FullName $own[$l] 'M' } }
        foreach ($s in $admins) { Grant $cd.FullName $s 'M' }
      }
      Write-Output ('MEET_FOLDERS=' + $mdirs.Count)
    }
  }
  $companyFull = [IO.Path]::GetFullPath($Company).TrimEnd('\')
  foreach ($p in $people) {
    $login = [string]$p.login
    $mine = $seat[$login]
    $dirs = @()
    $personal = [string]$p.personal
    if ($personal) {
      $full = [IO.Path]::GetFullPath($personal.Replace('/', '\')).TrimEnd('\')
      if ($full.StartsWith($companyFull + '\', [StringComparison]::OrdinalIgnoreCase) -and ($full.Substring($companyFull.Length + 1) -notmatch '^(_shared|_handbook|_skills|_control|content)$')) { $dirs += $full }
    } else {
      $dirs += (Join-Path $Company ('emp-' + $login))
    }
    $dirs += (Join-Path $Company ('content\emp-' + $login))
    $bosses = @($people | Where-Object { $_.role -eq 'director' -and $_.dept -eq $p.dept -and $_.login -ne $login } | ForEach-Object { $own[[string]$_.login] } | Where-Object { $_ })
    foreach ($d in $dirs) {
      Grant $d $mine 'M'
      foreach ($s in $bosses) { Grant $d $s 'R' }
      foreach ($s in $admins) { Grant $d $s 'M' }
    }
  }
}

# ---- server folders ----
# Local administrators by SID through ADSI: Get-LocalGroupMember returns nothing when run as
# SYSTEM (people-api, the nightly task) on some machines, and an empty list would take the
# administrators' own programs off runtime.
function Local-AdminSids {
  $users = @{}
  foreach ($u in @(Get-LocalUser -ErrorAction SilentlyContinue)) { $users[$u.SID.Value] = 1 }
  $out = @()
  try {
    $name = (New-Object Security.Principal.SecurityIdentifier $SID_ADMINS).Translate([Security.Principal.NTAccount]).Value.Split('\')[-1]
    $group = [ADSI]('WinNT://' + $env:COMPUTERNAME + '/' + $name + ',group')
    foreach ($m in @($group.psbase.Invoke('Members'))) {
      $bytes = $m.GetType().InvokeMember('objectSid', 'GetProperty', $null, $m, $null)
      $sid = (New-Object Security.Principal.SecurityIdentifier($bytes, 0)).Value
      if ($users.ContainsKey($sid)) { $out += $sid }
    }
  } catch { return $null }
  return ,$out
}
$localAdmins = Local-AdminSids
$serverDirs = @($Runtime, (Join-Path $Root 'brain'))
if ($null -eq $localAdmins -or $localAdmins.Count -eq 0) {
  # Never shrink on a failed lookup: keep whoever is named on the folders now.
  Write-Output 'LOCAL_ADMINS=unknown (keeping the administrators already named on runtime and brain)'
  $localAdmins = @()
  foreach ($d in $serverDirs) {
    if (Test-Path -LiteralPath $d) {
      foreach ($r in (Get-Acl -LiteralPath $d).Access) {
        if ($r.IsInherited) { continue }
        $sid = try { $r.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value } catch { '' }
        if ($sid -match '^S-1-5-21-') { $localAdmins += $sid }
      }
    }
  }
  $localAdmins = @($localAdmins | Select-Object -Unique)
}
foreach ($d in $serverDirs) { foreach ($s in $localAdmins) { Grant $d $s 'F' } }
foreach ($d in $serverDirs) { if (-not $rules.Contains([IO.Path]::GetFullPath($d).TrimEnd('\'))) { $rules[[IO.Path]::GetFullPath($d).TrimEnd('\')] = @{} } }

# ---- compare and apply ----
function Current([string]$path) {
  $acl = Get-Acl -LiteralPath $path
  $set = @{}
  foreach ($r in $acl.Access) {
    if ($r.IsInherited) { continue }
    $sid = try { $r.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value } catch { [string]$r.IdentityReference }
    if ($r.AccessControlType -ne 'Allow' -or $r.InheritanceFlags -ne 'ContainerInherit, ObjectInherit' -or $r.PropagationFlags -ne 'None') { $set[$sid + ':?'] = 1; continue }
    $mask = [int]$r.FileSystemRights
    $letter = ($RIGHTS.Keys | Where-Object { $RIGHTS[$_] -eq $mask } | Select-Object -First 1)
    if (-not $letter) { $letter = '?' }
    $set[$sid + ':' + $letter] = 1
  }
  return @{ protected = $acl.AreAccessRulesProtected; set = (@($set.Keys | Sort-Object) -join ',') }
}

$backedUp = $false
$sorted = @($rules.Keys | Sort-Object { $_.Length })
foreach ($path in $sorted) {
  $want = @{}
  $want[$SID_SYSTEM + ':F'] = 1
  $want[$SID_ADMINS + ':F'] = 1
  foreach ($k in $rules[$path].Keys) { if ($k -ne $SID_SYSTEM -and $k -ne $SID_ADMINS) { $want[$k + ':' + $rules[$path][$k]] = 1 } }
  $wantSet = (@($want.Keys | Sort-Object) -join ',')
  $exists = Test-Path -LiteralPath $path
  $cur = if ($exists) { Current $path } else { @{ protected = $false; set = '' } }
  if ($exists -and $cur.protected -and $cur.set -eq $wantSet) { continue }
  $changed++
  $label = $path.Replace($Root, '<root>')
  Write-Output ('CHANGE ' + $label + $(if (-not $exists) { ' (create)' } elseif (-not $cur.protected) { ' (stop inheriting, reset what is below)' } else { '' }) + ' -> ' + (@($rules[$path].Keys | ForEach-Object { $rules[$path][$_] + ':' + $_ }) -join ' '))
  if (-not $Apply) { continue }
  if (-not $backedUp -and $path.StartsWith($Company, [StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $Company)) {
    $bak = Join-Path $Runtime ('acl-backup-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.txt')
    & icacls.exe $Company /save $bak /T /C /Q | Out-Null
    Write-Output ('ACL_BACKUP=' + $bak)
    $backedUp = $true
  }
  if (-not $exists) { New-Item -ItemType Directory -Force -Path $path | Out-Null }
  # The whole list in one write: protected, no inherited entries, exactly these grants.
  # Never step through /reset: for that moment the folder would inherit from D:\ (where
  # Authenticated Users may change everything).
  $sec = New-Object Security.AccessControl.DirectorySecurity
  $sec.SetAccessRuleProtection($true, $false)
  $inherit = [Security.AccessControl.InheritanceFlags]'ContainerInherit, ObjectInherit'
  $want2 = @{}
  $want2[$SID_SYSTEM] = 'F'
  $want2[$SID_ADMINS] = 'F'
  foreach ($k in $rules[$path].Keys) { if ($k -ne $SID_SYSTEM -and $k -ne $SID_ADMINS) { $want2[$k] = $rules[$path][$k] } }
  foreach ($k in $want2.Keys) {
    $fsr = [Security.AccessControl.FileSystemRights]$RIGHTS[$want2[$k]]
    $rule = New-Object Security.AccessControl.FileSystemAccessRule((New-Object Security.Principal.SecurityIdentifier $k), $fsr, $inherit, [Security.AccessControl.PropagationFlags]::None, [Security.AccessControl.AccessControlType]::Allow)
    $sec.AddAccessRule($rule)
  }
  (Get-Item -LiteralPath $path -Force).SetAccessControl($sec)
  # The first time a folder is taken over, and whenever someone has granted Everyone,
  # Authenticated Users or Users on it again (an older setup did so file by file), what is
  # below may carry entries of its own: make it all inherit again. Folders with their own
  # rule further down lose theirs here and get it back on their turn: the list runs shortest
  # path first, and each is compared when its turn comes.
  $foreign = $cur.set -match '(^|,)(S-1-1-0|S-1-5-11|S-1-5-32-545):'
  if ($exists -and (-not $cur.protected -or $foreign)) {
    & icacls.exe (Join-Path $path '*') /reset /T /C /Q 2>&1 | Out-Null
  }
}

# Who still connects as dshshare, for smb-accounts.ps1 -Status / -Finish: client address and
# when, kept 30 days. Written every run (roster changes, sign-ins, nightly).
if (-not $ServerOnly -and (Test-Path -LiteralPath $Runtime)) {
  $seenFile = Join-Path $Runtime 'dshshare-seen.json'
  $seen = @{ since = (Get-Date).ToUniversalTime().ToString('s') + 'Z'; clients = @{} }
  if (Test-Path -LiteralPath $seenFile) {
    try {
      $j = Get-Content -LiteralPath $seenFile -Raw | ConvertFrom-Json
      $seen.since = [string]$j.since
      foreach ($p in @($j.clients.PSObject.Properties)) {
        if (((Get-Date).ToUniversalTime() - [DateTime]::Parse($p.Value).ToUniversalTime()).TotalDays -lt 30) { $seen.clients[$p.Name] = [string]$p.Value }
      }
    } catch { }
  }
  $who = $env:COMPUTERNAME + '\dshshare'
  foreach ($s in @(Get-SmbSession -ErrorAction SilentlyContinue | Where-Object { $_.ClientUserName -eq $who })) {
    $seen.clients[[string]$s.ClientComputerName] = (Get-Date).ToUniversalTime().ToString('s') + 'Z'
  }
  if ($Apply) { [IO.File]::WriteAllText($seenFile, ($seen | ConvertTo-Json -Depth 3), [Text.UTF8Encoding]::new($false)) }
}

if (-not $ServerOnly) {
  $share = Get-SmbShare -Name 'dsh-company' -ErrorAction SilentlyContinue
  if ($share -and $share.FolderEnumerationMode -ne 'AccessBased') {
    $changed++
    Write-Output 'CHANGE share dsh-company: hide folders a person cannot open (access-based enumeration)'
    if ($Apply) { Set-SmbShare -Name 'dsh-company' -FolderEnumerationMode AccessBased -Force }
  }
}
Write-Output ('CHANGES=' + $changed)
if ($Apply) { Write-Output 'SECURE_FOLDERS_OK=1' } else { Write-Output 'REPORT_ONLY=1 (pass -Apply to change)' }
