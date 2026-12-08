# CI only: click through the installer, then open the installed app, saving a screenshot of each screen.
param([string]$Setup, [string]$Out = "shots")
$ErrorActionPreference = 'Continue'
New-Item -ItemType Directory -Force $Out | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$ws = New-Object -ComObject WScript.Shell

function Shot($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $bmp.Save((Join-Path $Out "$name.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
  Write-Host "shot $name"
}
function Wizard {  # the wizard window belongs to Setup's helper process (*.tmp), not to the setup exe
  for ($i = 0; $i -lt 120; $i++) {
    $w = Get-Process | Where-Object { $_.Name -like 'PodStudio-Setup*.tmp' -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
    if ($w) { return $w }
    Start-Sleep 1
  }
  throw "installer window did not appear"
}
function Page($name, [switch]$Enter) {
  $w = Wizard
  $null = $ws.AppActivate($w.Id)
  Start-Sleep -Seconds 2
  Shot $name
  if ($Enter) { $null = $ws.AppActivate($w.Id); Start-Sleep -Milliseconds 300; $ws.SendKeys('{ENTER}'); Start-Sleep -Seconds 2 }
}

$app = "$env:LOCALAPPDATA\Programs\PodStudio"
Start-Process $Setup | Out-Null
Page '1-welcome' -Enter
Page '2-folder' -Enter
Page '3-tasks' -Enter
Page '4-ready' -Enter
Start-Sleep -Seconds 4; Page '5-installing'
$desk = [Environment]::GetFolderPath('Desktop')
for ($i = 0; $i -lt 300; $i++) { if (Test-Path (Join-Path $desk 'PodStudio.lnk')) { break }; Start-Sleep 1 }
Start-Sleep -Seconds 5
Page '6-finish' -Enter   # finish, with "open PodStudio" ticked
for ($i = 0; $i -lt 60; $i++) {
  try { $v = Invoke-RestMethod http://127.0.0.1:8765/api/version -TimeoutSec 2; if ($v.version) { break } } catch {}
  Start-Sleep 2
}
Write-Host "app answered: $($v.version)"
Start-Sleep -Seconds 15
Shot '7-app'
$desk = [Environment]::GetFolderPath('Desktop')
Write-Host "desktop shortcut: $(Test-Path (Join-Path $desk 'PodStudio.lnk'))"
Write-Host "installed: $(Test-Path "$env:LOCALAPPDATA\Programs\PodStudio\PodStudio.exe")"
Get-ChildItem "$env:LOCALAPPDATA\PodStudio\logs" -ErrorAction SilentlyContinue | ForEach-Object { Get-Content $_.FullName -Tail 40 }
Get-Process | Where-Object { $_.Name -match 'PodStudio|msedge|Setup' } | Format-Table Name, Id, MainWindowTitle -AutoSize | Out-String | Write-Host
# the screenshots, small, in the log (artifacts are not always reachable for review)
foreach ($f in Get-ChildItem $Out -Filter *.png) {
  $img = [System.Drawing.Image]::FromFile($f.FullName)
  $w = [Math]::Min(1280, $img.Width); $h = [int]($img.Height * $w / $img.Width)
  $bmp = New-Object System.Drawing.Bitmap $img, $w, $h
  $jpg = Join-Path $Out ($f.BaseName + '.jpg')
  $enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
  $ps = New-Object System.Drawing.Imaging.EncoderParameters 1
  $ps.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 85L
  $bmp.Save($jpg, $enc, $ps); $bmp.Dispose(); $img.Dispose()
  $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($jpg))
  for ($i = 0; $i -lt $b64.Length; $i += 4000) { Write-Host "SHOT:$($f.BaseName):$($b64.Substring($i, [Math]::Min(4000, $b64.Length - $i)))" }
}
