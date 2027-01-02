param(
  [ValidateSet('inspect','pause','play','toggle','next','previous','seek','absent','windows','close')]
  [string]$Action = 'inspect',
  [double]$Seconds = 0,
  [int]$ProcessId = 0,
  [string]$Title = ''
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = [Console]::OutputEncoding
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$managerType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType=WindowsRuntime]
$mediaType = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
} | Select-Object -First 1

function Await-Result($Operation, $ResultType) {
  $task = $asTask.MakeGenericMethod($ResultType).Invoke($null, @($Operation))
  if (!$task.Wait(10000)) { throw 'SMTC operation timed out' }
  $task.Result
}

function Get-IsolatedSessions {
  $manager = Await-Result ($managerType::RequestAsync()) $managerType
  @($manager.GetSessions() | Where-Object { $_.SourceAppUserModelId -match 'iluha|e2e' })
}

function Read-Session($Session) {
  $info = $Session.GetPlaybackInfo()
  $controls = $info.Controls
  $timeline = $Session.GetTimelineProperties()
  $media = Await-Result ($Session.TryGetMediaPropertiesAsync()) $mediaType
  [pscustomobject]@{
    aumid = [string]$Session.SourceAppUserModelId
    status = [string]$info.PlaybackStatus
    title = if ($null -eq $media.Title) { '' } else { [string]$media.Title }
    subtitle = if ($null -eq $media.Subtitle) { '' } else { [string]$media.Subtitle }
    timeline = @{
      start = [double]$timeline.StartTime.TotalSeconds
      end = [double]$timeline.EndTime.TotalSeconds
      minSeek = [double]$timeline.MinSeekTime.TotalSeconds
      maxSeek = [double]$timeline.MaxSeekTime.TotalSeconds
      position = [double]$timeline.Position.TotalSeconds
    }
    controls = @{
      play = [bool]$controls.IsPlayEnabled
      pause = [bool]$controls.IsPauseEnabled
      next = [bool]$controls.IsNextEnabled
      previous = [bool]$controls.IsPreviousEnabled
      fastForward = [bool]$controls.IsFastForwardEnabled
      rewind = [bool]$controls.IsRewindEnabled
      position = [bool]$controls.IsPlaybackPositionEnabled
    }
  }
}

function Add-GpuiWindowType {
  if ('GpuiWindows' -as [type]) { return }
  Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class GpuiWindows {
  [DllImport("user32.dll", CharSet=CharSet.Unicode)]
  static extern IntPtr FindWindowExW(IntPtr parent, IntPtr after, string cls, string title);
  [DllImport("user32.dll")]
  static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")]
  static extern bool PostMessageW(IntPtr hwnd, uint msg, IntPtr wParam, IntPtr lParam);
  public static long[] ForProcess(int pid) {
    var list = new List<long>();
    IntPtr current = IntPtr.Zero;
    while ((current = FindWindowExW(IntPtr.Zero, current, "Zed::Window", null)) != IntPtr.Zero) {
      uint owner;
      GetWindowThreadProcessId(current, out owner);
      if (owner == (uint)pid) list.Add(current.ToInt64());
    }
    return list.ToArray();
  }
  public static void Close(long hwnd) {
    PostMessageW(new IntPtr(hwnd), 0x10, IntPtr.Zero, IntPtr.Zero);
  }
}
'@
}

if ($Action -eq 'windows') {
  Add-GpuiWindowType
  $handles = @([GpuiWindows]::ForProcess($ProcessId))
  [pscustomobject]@{ count = $handles.Count; handles = $handles } | ConvertTo-Json -Compress
  exit 0
}
if ($Action -eq 'close') {
  Add-GpuiWindowType
  $handles = @([GpuiWindows]::ForProcess($ProcessId))
  if ($handles.Count -eq 0) { throw 'No GPUI player window found to close' }
  foreach ($handle in $handles) { [GpuiWindows]::Close([long]$handle) }
  Write-Output 'ok'
  exit 0
}

$sessions = Get-IsolatedSessions
if ($Title) {
  $sessions = @($sessions | Where-Object { (Read-Session $_).title -ceq $Title })
}
if ($Action -eq 'absent') {
  if ($sessions.Count -ne 0) { throw "Stale player SMTC session: found $($sessions.Count)" }
  exit 0
}
if ($Action -eq 'inspect') {
  $items = @($sessions | ForEach-Object { Read-Session $_ })
  [pscustomobject]@{ count = $items.Count; sessions = $items } | ConvertTo-Json -Depth 6 -Compress
  exit 0
}
if ($sessions.Count -ne 1) { throw "Expected one isolated iluhaAnime SMTC session, found $($sessions.Count)" }
$session = $sessions[0]
switch ($Action) {
  'pause' { $ok = Await-Result ($session.TryPauseAsync()) ([bool]) }
  'play' { $ok = Await-Result ($session.TryPlayAsync()) ([bool]) }
  'toggle' { $ok = Await-Result ($session.TryTogglePlayPauseAsync()) ([bool]) }
  'next' { $ok = Await-Result ($session.TrySkipNextAsync()) ([bool]) }
  'previous' { $ok = Await-Result ($session.TrySkipPreviousAsync()) ([bool]) }
  'seek' {
    $ticks = [long][Math]::Round($Seconds * 10000000)
    $ok = Await-Result ($session.TryChangePlaybackPositionAsync($ticks)) ([bool])
  }
}
if (!$ok) { throw "SMTC action '$Action' rejected" }
Write-Output 'ok'
