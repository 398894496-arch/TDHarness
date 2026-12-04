# Compile the LAN Setup.exe for the site.yml sitting on this machine.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()

$Repo = Split-Path -Parent $PSScriptRoot
if ($env:TDH_REPO) { $Repo = $env:TDH_REPO }
$Server = Join-Path $Repo 'server'
# The publish works in a staging folder (company-publish-staged-v1) and names it in TDH_DIST.
$Dist = if ($env:TDH_DIST) { $env:TDH_DIST } else { 'D:\dsh\client-dist' }
$SiteYml = if ($env:TDH_SITE) { $env:TDH_SITE } else { 'D:\dsh\site.yml' }
$StubCs = Join-Path $Server 'SetupStub.cs'
$TailnetCs = Join-Path $Server 'TailnetJoin.cs'
$PrereqCs = Join-Path $Server 'DeskPrereq.cs'
$Ico = Join-Path $Server 'tdharness.ico'
$SitePy = Join-Path $Server 'site-cs.py'
$Out = Join-Path $Dist 'TDHarness-Setup.exe'
$Csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path -LiteralPath $Csc)) { $Csc = 'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path -LiteralPath $Csc)) { throw 'csc-missing' }
if (-not (Test-Path -LiteralPath $StubCs)) { throw 'stub-cs-missing' }
if (-not (Test-Path -LiteralPath $TailnetCs)) { throw 'tailnetjoin-cs-missing' }
if (-not (Test-Path -LiteralPath $Ico)) { throw 'ico-missing' }
if (-not (Test-Path -LiteralPath $SiteYml)) { throw 'site-yml-missing' }

$py = $null
# Skip the Microsoft Store stub (WindowsApps\python3.exe): it only prints "Python was not found".
foreach ($n in 'python3', 'python', 'py') {
  $c = Get-Command $n -ErrorAction SilentlyContinue
  if ($c -and $c.Source -and ($c.Source -notmatch 'WindowsApps')) { $py = $c.Source; break }
}
if (-not $py) { throw 'python-missing' }

New-Item -ItemType Directory -Force -Path $Dist | Out-Null
$SiteCs = Join-Path $env:TEMP 'Site.generated.cs'
& $py $SitePy --site $SiteYml emit-cs --out $SiteCs
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $SiteCs)) { throw 'site-emit-cs-failed' }
$csText = Get-Content -LiteralPath $SiteCs -Raw
if ($csText -match '192\.168\.1\.15') { throw 'generated-site-has-office-ip' }

$fw = Split-Path -Parent $Csc
$winforms = Join-Path $fw 'System.Windows.Forms.dll'
$drawing = Join-Path $fw 'System.Drawing.dll'
$zipDll = Join-Path $fw 'System.IO.Compression.dll'
$stubExe = Join-Path $env:TEMP 'tdh-setup-stub.exe'
$ErrorActionPreference = 'Continue'
& $Csc /nologo /target:winexe /out:$stubExe /win32icon:$Ico /r:$winforms /r:$drawing /r:$zipDll $StubCs $TailnetCs $PrereqCs $SiteCs
$rc = $LASTEXITCODE
$ErrorActionPreference = 'Stop'
if ($rc -ne 0 -or -not (Test-Path -LiteralPath $stubExe)) { throw 'csc-failed' }
Copy-Item -Force -LiteralPath $stubExe -Destination $Out
Write-Output ('SETUP_BYTES=' + (Get-Item -LiteralPath $Out).Length)

# company-entry-only-v1 (the user, 2026-12-04: 「以后再也不要Tailscale了 也别提」): no remote Setup carrying Tailscale any
# more. Away from the office the installed desk signs in through the company's cloud entry; an old one is taken away.
$RemoteOut = Join-Path $Dist 'TDHarness-Setup-remote.exe'
if (Test-Path -LiteralPath $RemoteOut) { Remove-Item -Force -LiteralPath $RemoteOut }
Write-Output 'PACK_SETUP_OK=1'
