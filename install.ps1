# PodStudio installer for Windows
$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot
Set-Location $root
$log = Join-Path $root 'install_log.txt'
"PodStudio install log $(Get-Date)" | Out-File $log -Encoding utf8

function Say($m, $c = 'Gray') { Write-Host "  $m" -ForegroundColor $c; $m | Out-File $log -Append -Encoding utf8 }
function Run($exe, [string[]]$a) {
  ">> $exe $($a -join ' ')" | Out-File $log -Append -Encoding utf8
  & $exe @a 2>&1 | ForEach-Object { "$_" } | Tee-Object -FilePath $log -Append | Out-Host
  return $LASTEXITCODE
}

Write-Host ""
Write-Host "  ===== PodStudio : installation =====" -ForegroundColor Cyan
Write-Host ""

# --- refuse to run from inside a zip / temp folder ---
if ($root -match '\\Temp\\' -or $root -match '\.zip') {
  Say "It looks like you are running from inside the ZIP file." 'Yellow'
  Say "Right-click PodStudio.zip -> Extract All, to e.g. C:\PodStudio, then run install.bat from there." 'Yellow'
  exit 1
}

# --- find a REAL python 3.10-3.13 (skip the Microsoft Store stub) ---
function Get-PyVersion($exe, $pre) {
  try {
    $out = & $exe @pre -c "import sys,venv;print('%d.%d' % sys.version_info[:2]);print(sys.executable)" 2>$null
    if ($LASTEXITCODE -eq 0 -and $out) {
      $lines = @($out)
      $v = [version]$lines[0]
      if ($v -ge [version]'3.10' -and $v -lt [version]'3.14') { return $lines[1] }
    }
  } catch {}
  return $null
}
function Find-Python {
  $c = @()
  if (Get-Command py -ErrorAction SilentlyContinue) { foreach ($v in '3.12','3.11','3.13','3.10') { $c += ,@('py', @("-$v")) } }
  foreach ($v in '312','311','313','310') {
    foreach ($b in "$env:LOCALAPPDATA\Programs\Python\Python$v", "$env:ProgramFiles\Python$v", "C:\Python$v") {
      $p = Join-Path $b 'python.exe'; if (Test-Path $p) { $c += ,@($p, @()) }
    }
  }
  Get-Command python -All -ErrorAction SilentlyContinue | Where-Object { $_.Source -notmatch 'WindowsApps' } | ForEach-Object { $c += ,@($_.Source, @()) }
  foreach ($x in $c) { $exe = Get-PyVersion $x[0] $x[1]; if ($exe) { return $exe } }
  return $null
}

$py = Find-Python
if (-not $py) {
  Say "No usable Python found - installing Python 3.12 ..." 'Yellow'
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Run 'winget' @('install','-e','--id','Python.Python.3.12','--scope','user','--silent','--accept-package-agreements','--accept-source-agreements') | Out-Null
    $py = Find-Python
  }
  if (-not $py) {
    Say "Downloading Python from python.org ..."
    $inst = Join-Path $env:TEMP 'python-3.12.8-amd64.exe'
    try {
      [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
      Invoke-WebRequest 'https://www.python.org/ftp/python/3.12.8/python-3.12.8-amd64.exe' -OutFile $inst -UseBasicParsing
      Start-Process $inst -ArgumentList '/quiet','InstallAllUsers=0','PrependPath=1','Include_launcher=1','Include_test=0' -Wait
    } catch { Say "Download failed: $_" 'Red' }
    $py = Find-Python
  }
}
if (-not $py) {
  Say "Could not install Python automatically." 'Red'
  Say "Install Python 3.12 from https://www.python.org/downloads/ (tick 'Add python.exe to PATH'), then run install.bat again." 'Red'
  exit 1
}
Say "Python: $py" 'Green'

# --- ffmpeg ---
$hasFF = (Get-Command ffmpeg -ErrorAction SilentlyContinue) -or (Test-Path "$env:LOCALAPPDATA\Microsoft\WinGet\Links\ffmpeg.exe")
if (-not $hasFF -and (Get-Command winget -ErrorAction SilentlyContinue)) {
  Say "Installing FFmpeg ..."
  Run 'winget' @('install','-e','--id','Gyan.FFmpeg','--silent','--accept-package-agreements','--accept-source-agreements') | Out-Null
}

# --- environment (venv, with fallbacks) ---
$vpy = Join-Path $root '.venv\Scripts\python.exe'
if (-not (Test-Path $vpy)) {
  Say "Creating environment ..."
  if (Test-Path '.venv') { Remove-Item '.venv' -Recurse -Force -ErrorAction SilentlyContinue }
  $rc = Run $py @('-m','venv','.venv')
  if ($rc -ne 0 -or -not (Test-Path $vpy)) {
    Say "venv failed, trying without pip ..." 'Yellow'
    Remove-Item '.venv' -Recurse -Force -ErrorAction SilentlyContinue
    $rc = Run $py @('-m','venv','--without-pip','.venv')
    if ($rc -eq 0 -and (Test-Path $vpy)) { Run $vpy @('-m','ensurepip','--upgrade') | Out-Null }
  }
}
if (Test-Path $vpy) {
  $target = $vpy; $userFlag = @()
  if (Test-Path '.python_path') { Remove-Item '.python_path' -Force }
} else {
  Say "Using Python directly (no separate environment)." 'Yellow'
  $target = $py; $userFlag = @('--user')
  $py | Out-File '.python_path' -Encoding ascii -NoNewline
}

Say "Installing packages (a few minutes) ..."
Run $target @('-m','pip','install','--upgrade','pip','-q') | Out-Null
$rc = Run $target (@('-m','pip','install') + $userFlag + @('-r','requirements.txt'))
if ($rc -ne 0) {
  Say "Package installation failed. Check the internet connection and run install.bat again." 'Red'
  Say "If it fails again, send the file install_log.txt." 'Red'
  exit 1
}
Run $target @('-c','from server import media; print(media.ffbin())') | Out-Null

# --- .pod file association (current user only) + desktop shortcut ---
try {
  $bat = Join-Path $root 'PodStudio.bat'
  $cls = 'HKCU:\Software\Classes'
  New-Item -Path "$cls\.pod" -Force | Out-Null
  Set-ItemProperty -Path "$cls\.pod" -Name '(default)' -Value 'PodStudio.Project'
  New-Item -Path "$cls\PodStudio.Project\shell\open\command" -Force | Out-Null
  Set-ItemProperty -Path "$cls\PodStudio.Project" -Name '(default)' -Value 'PodStudio Project'
  Set-ItemProperty -Path "$cls\PodStudio.Project\shell\open\command" -Name '(default)' -Value "`"$bat`" `"%1`""
  $ico = Join-Path $root 'web\podstudio.ico'
  if (Test-Path $ico) {
    New-Item -Path "$cls\PodStudio.Project\DefaultIcon" -Force | Out-Null
    Set-ItemProperty -Path "$cls\PodStudio.Project\DefaultIcon" -Name '(default)' -Value $ico
  }
  $ws = New-Object -ComObject WScript.Shell
  $lnk = $ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'PodStudio.lnk'))
  $lnk.TargetPath = $bat; $lnk.WorkingDirectory = $root
  if (Test-Path $ico) { $lnk.IconLocation = $ico }
  $lnk.Save()
  Say "Registered .pod files and created a desktop shortcut." 'Green'
} catch { Say "Could not register .pod files: $_" 'Yellow' }

Write-Host ""
Say "Done! Double-click PodStudio.bat to start." 'Green'
exit 0
