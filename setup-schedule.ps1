param(
    [switch]$SkipImport
)

$ErrorActionPreference = 'Stop'
$php = (Resolve-Path (Join-Path $PSScriptRoot 'backend/php/php.exe')).Path
$phpConfig = (Resolve-Path (Join-Path $PSScriptRoot 'backend/php/php.ini')).Path
$parser = (Resolve-Path (Join-Path $PSScriptRoot 'backend/parser.php')).Path
$taskName = 'GdeSeychasPara-Schedule'

if (-not $SkipImport) {
    & $php -c $phpConfig $parser --weeks=2
    if ($LASTEXITCODE -ne 0) {
        throw "Initial timetable import failed (exit code $LASTEXITCODE)."
    }
}

$arguments = '-c "{0}" "{1}" --weeks=2' -f $phpConfig, $parser
$action = New-ScheduledTaskAction -Execute $php -Argument $arguments -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -Daily -At ([datetime]::Today.AddHours(6))
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew `
    -ExecutionTimeLimit (New-TimeSpan -Hours 1) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal `
    -Settings $settings -Description 'Refresh the GrSU timetable for the current and next weeks.' -Force | Out-Null

$nextRun = (Get-ScheduledTaskInfo -TaskName $taskName).NextRunTime
Write-Output ("Next timetable refresh: {0:yyyy-MM-dd HH:mm} (Windows local time)" -f $nextRun)
