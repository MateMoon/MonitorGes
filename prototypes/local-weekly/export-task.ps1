param([string]$OutputDirectory = (Join-Path $PSScriptRoot '.state'))
$ErrorActionPreference = 'Stop'
$allowedRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '.state'))
$outputRoot = [IO.Path]::GetFullPath($OutputDirectory)
if ($outputRoot -ne $allowedRoot -and -not $outputRoot.StartsWith($allowedRoot + '\',[StringComparison]::OrdinalIgnoreCase)) { throw 'La definición debe quedar en el estado aislado del prototipo.' }
New-Item -ItemType Directory -Path $outputRoot -Force | Out-Null
$arguments = '-NoProfile -ExecutionPolicy Bypass -File "{0}" -Weekly' -f (Join-Path $PSScriptRoot 'run.ps1')
$action = New-ScheduledTaskAction -Execute (Join-Path $PSHOME 'powershell.exe') -Argument $arguments -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At '08:00'
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -RestartCount 4 -RestartInterval (New-TimeSpan -Minutes 5)
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType S4U -RunLevel Limited
$task = New-ScheduledTask -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description 'Prototipo Monitor GES: solo simulación local, sin SMTP ni datos reales.'
$xml = Export-ScheduledTask -InputObject $task
$path = Join-Path $outputRoot 'weekly-simulation-task.xml'
[IO.File]::WriteAllText($path,$xml,[Text.UnicodeEncoding]::new($false,$true))
[xml]$parsed = Get-Content -LiteralPath $path -Raw
if ($parsed.Task.Settings.StartWhenAvailable -ne 'true' -or $parsed.Task.Settings.WakeToRun -ne 'true' -or $parsed.Task.Principals.Principal.LogonType -ne 'S4U' -or $parsed.Task.Settings.RestartOnFailure.Count -ne '4') { throw 'Definición de tarea inesperada.' }
Write-Output 'DEFINICIÓN SEMANAL EXPORTADA Y VERIFICADA; NO SE REGISTRÓ NINGUNA TAREA.'
