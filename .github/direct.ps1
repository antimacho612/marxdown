$exe = (Resolve-Path src-tauri\target\release\marxdown.exe).Path
$dir = "$env:APPDATA\com.antimacho612.marxdown"
$work = "$(Get-Location)\e2e\.work"
New-Item -ItemType Directory -Force $dir, $work, shots | Out-Null
[IO.File]::WriteAllText("$work\restored-a.md", "# restored-a`n`n1`n")
[IO.File]::WriteAllText("$work\restored-b.md", "# restored-b`n`n2`n")
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
function Shot($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $bmp = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  [System.Drawing.Graphics]::FromImage($bmp).CopyFromScreen(0, 0, 0, 0, $bmp.Size)
  $bmp.Save("$(Get-Location)\shots\$name.png")
}
foreach ($mode in 'plain', 'cdp') {
  Write-Host "=== $mode"
  $a = "$work\restored-a.md"; $b = "$work\restored-b.md"
  @{ version = 1; recent = @(); zoom = 1; window = $null; session = @{ paths = @($a, $b); active = 1 } } | ConvertTo-Json -Depth 5 | Set-Content "$dir\state.json" -Encoding utf8NoBOM
  if ($mode -eq 'cdp') { $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9222' }
  $p = Start-Process $exe -PassThru -RedirectStandardError err.txt -RedirectStandardOutput out.txt
  Start-Sleep 12
  Write-Host "exited: $($p.HasExited) $($p.ExitCode)"
  Get-Content err.txt, out.txt
  Get-CimInstance Win32_Process -Filter "Name like '%webview2%' or Name='marxdown.exe'" | ForEach-Object { Write-Host $_.CommandLine.Substring(0, [Math]::Min(400, $_.CommandLine.Length)) }
  Write-Host '--- state after start'; Get-Content "$dir\state.json" -Raw
  Shot "$mode-1"
  if ($mode -eq 'cdp') { try { (Invoke-WebRequest http://127.0.0.1:9222/json -TimeoutSec 5).Content } catch { Write-Host "CDP: $_" } }
  (New-Object -ComObject WScript.Shell).AppActivate($p.Id) | Out-Null
  Start-Sleep 1
  [System.Windows.Forms.SendKeys]::SendWait('^1')
  Start-Sleep 3
  Write-Host '--- state after Ctrl+1'; Get-Content "$dir\state.json" -Raw
  Shot "$mode-2"
  taskkill /IM marxdown.exe /F
  Start-Sleep 3
}
exit 0
