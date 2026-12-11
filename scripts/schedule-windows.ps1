# Registers a Windows scheduled task that makes the daily PetFriend video.
#   - runs every day at the time you choose (default 09:00)
#   - if the PC was off at that time, it runs as soon as you log on (StartWhenAvailable + a log-on trigger)
#   - the bot itself makes the day's video only once, so the extra runs do nothing
# Run it once by double-clicking schedule-daily.bat (or: powershell -ExecutionPolicy Bypass -File scripts\schedule-windows.ps1 -Time 09:00)
# Remove it with:  powershell -ExecutionPolicy Bypass -File scripts\schedule-windows.ps1 -Remove
param(
  [string]$Time = "09:00",
  [switch]$Remove
)
$ErrorActionPreference = "Stop"
$TaskName = "PetFriend daily video"

if ($Remove) {
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host "Removed the task '$TaskName'."
  exit 0
}

$Repo = Split-Path -Parent $PSScriptRoot
$Npm = (Get-Command npm.cmd -ErrorAction Stop).Source
New-Item -ItemType Directory -Force -Path (Join-Path $Repo "out") | Out-Null
$Log = Join-Path $Repo "out\task.log"

# cmd /c so the output is appended to out\task.log
$Action = New-ScheduledTaskAction -Execute "cmd.exe" `
  -Argument "/c `"`"$Npm`" start >> `"$Log`" 2>&1`"" `
  -WorkingDirectory $Repo

$Daily = New-ScheduledTaskTrigger -Daily -At $Time
$Logon = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$Logon.Delay = "PT3M"   # give Google Drive and the network 3 minutes after log-on

$Settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -RunOnlyIfNetworkAvailable `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 1) `
  -MultipleInstances IgnoreNew

$Principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger @($Daily, $Logon) `
  -Settings $Settings -Principal $Principal -Force | Out-Null

Write-Host ""
Write-Host "Done. '$TaskName' runs every day at $Time, or when you log on if the PC was off."
Write-Host "Output goes to: $Log"
Write-Host "To test now:   schtasks /run /tn `"$TaskName`""
