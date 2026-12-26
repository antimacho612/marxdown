<#
.SYNOPSIS
  Marxdown のメモリ使用量を測る。

.DESCRIPTION
  Tauri アプリは複数プロセス（メイン + WebView2 のブローカ/レンダラ）に分かれるため、プロセスツリー全体の合計で測る必要がある。

  単一インスタンス常駐を前提とするため、重視するのは瞬間値ではなく「開いて閉じた後」に戻るかどうかである（N-PERF-06）。

.EXAMPLE
  pwsh scripts/measure-memory.ps1

.EXAMPLE
  pwsh scripts/measure-memory.ps1 -Label before
  pwsh scripts/measure-memory.ps1 -Label after

.EXAMPLE
  pwsh scripts/measure-memory.ps1 -Label after-gc -Json
param(
  [string]$Label = '',
  [switch]$Watch,
  [switch]$Json,
  [int]$IntervalSeconds = 5
)

function Get-MarxdownMemory {
  $main = Get-Process -Name marxdown -ErrorAction SilentlyContinue
  if (-not $main) {
    return $null
  }

  $webviewIds = @(
    Get-CimInstance Win32_Process -Filter "Name = 'msedgewebview2.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -match 'marxdown' } |
      ForEach-Object { $_.ProcessId }
  )

  # NOTE: WorkingSet64 は WebView2 の共有 DLL をプロセスごとに重複計上するため使わない。
  $ids = @($main.Id) + $webviewIds
  $mainMB = 0.0
  $webviewMB = 0.0

  $byType = @{}
  foreach ($id in $ids) {
    $counter = Get-CimInstance Win32_PerfRawData_PerfProc_Process -Filter "IDProcess = $id" -ErrorAction SilentlyContinue
    if (-not $counter) { continue }
    $mb = $counter.WorkingSetPrivate / 1MB
    if ($id -eq $main.Id) {
      $mainMB += $mb
      $type = 'marxdown'
    } else {
      $webviewMB += $mb
      $commandLine = (Get-CimInstance Win32_Process -Filter "ProcessId = $id" -ErrorAction SilentlyContinue).CommandLine
      $matched = [regex]::Match([string]$commandLine, '--type=([\w-]+)')
      $type = if ($matched.Success) { $matched.Groups[1].Value } else { 'browser' }
    }
    $byType[$type] = [math]::Round(($byType[$type] + $mb), 1)
  }

  [pscustomobject]@{
    Timestamp    = Get-Date -Format 'o'
    Label        = $Label
    ProcessCount = $ids.Count
    MainMB       = [math]::Round($mainMB, 1)
    WebViewMB    = [math]::Round($webviewMB, 1)
    TotalMB      = [math]::Round($mainMB + $webviewMB, 1)
    ByType       = $byType
  }
}

if ($Watch) {
  Write-Host 'Ctrl+C で終了'
  while ($true) {
    $m = Get-MarxdownMemory
    if ($m) {
      Write-Host ("{0}  プロセス {1}  合計 {2} MB  (main {3} / webview {4})" -f `
        (Get-Date -Format 'HH:mm:ss'), $m.ProcessCount, $m.TotalMB, $m.MainMB, $m.WebViewMB)
    } else {
      Write-Host ("{0}  marxdown が起動していない" -f (Get-Date -Format 'HH:mm:ss'))
    }
    Start-Sleep -Seconds $IntervalSeconds
  }
}

$measurement = Get-MarxdownMemory
if (-not $measurement) {
  Write-Error 'marxdown が起動していない。先にアプリを起動する。'
  exit 1
}

if ($Json) {
  $measurement | ConvertTo-Json -Compress
  exit 0
}

$measurement | Format-List

Write-Host ''
Write-Host '目標:'
Write-Host '  起動直後 / readme.md 1 タブ            <= 120MB（許容上限 180MB）'
Write-Host '  タブ 10 枚を開いて全部閉じた後          <= 150MB（許容上限 200MB）'
Write-Host '  8 時間アイドル後                        起動直後 +10MB 以内'
