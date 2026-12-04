param([ValidateSet('install','remove','status','start')][string]$Action)
$ErrorActionPreference = 'Stop'
$name = 'Parallax Market Desk'
$task = Get-ScheduledTask -TaskName $name -TaskPath '\' -ErrorAction SilentlyContinue
$owner = [System.Security.Principal.WindowsIdentity]::GetCurrent()
if ($task) {
    $legacy = '"' + (Join-Path $env:PARALLAX_REPO 'tools\release.cjs') + '"'
    $entry = '"' + $env:PARALLAX_VBS + '"'
    $arguments = [string]$task.Actions[0].Arguments
    $owned = $task.Actions.Count -eq 1 -and ($arguments -eq $entry -or $arguments -eq $legacy -or $arguments.StartsWith($legacy + ' '))
    $principal = $task.Principal.UserId
    if (!$owned -or ($principal -ne $owner.User.Value -and $principal -ne $owner.Name -and $principal -ne $env:USERNAME)) {
        throw 'The scheduled task name is already used by a different task or user.'
    }
}
switch ($Action) {
    'install' {
        if ($task.State -eq 'Running') { throw 'Stop the existing scheduled launch before replacing its action.' }
        $taskAction = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\wscript.exe') -Argument ('"' + $env:PARALLAX_VBS + '"') -WorkingDirectory $env:PARALLAX_REPO
        $trigger = New-ScheduledTaskTrigger -AtLogOn -User $owner.Name
        $principal = New-ScheduledTaskPrincipal -UserId $owner.Name -LogonType Interactive -RunLevel Limited
        $settings = New-ScheduledTaskSettingsSet -Hidden -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
        Register-ScheduledTask -TaskName $name -TaskPath '\' -Action $taskAction -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
    }
    'remove' { if ($task) { Unregister-ScheduledTask -InputObject $task -Confirm:$false } }
    'status' { if ($task) { Write-Output ('Registered, ' + $task.State) } else { Write-Output 'Unregistered' } }
    'start' { if (!$task) { throw 'Install startup first.' }; Start-ScheduledTask -InputObject $task }
}
