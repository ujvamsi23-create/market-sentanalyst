[CmdletBinding()]
param(
    [string]$InstallDirectory,
    [switch]$DataOnly
)

$ErrorActionPreference = 'Stop'
if ([Environment]::OSVersion.Platform -ne [PlatformID]::Win32NT) { throw 'This installer requires Windows.' }

$repository = 'https://github.com/ujvamsi23-create/market-sentanalyst.git'
$deskTaskName = 'Parallax Market Desk'
$modelTaskName = 'Parallax Local AI setup'
$deskTask = Get-ScheduledTask -TaskName $deskTaskName -TaskPath '\' -ErrorAction SilentlyContinue
$existingDirectory = if ($deskTask) { $deskTask.Actions[0].WorkingDirectory }
if (!$InstallDirectory) {
    $InstallDirectory = if ($existingDirectory -and (Test-Path -LiteralPath (Join-Path $existingDirectory '.git'))) {
        $existingDirectory
    } elseif (Test-Path -LiteralPath (Join-Path $PSScriptRoot '..\.git')) {
        Split-Path -Parent $PSScriptRoot
    } else {
        Join-Path ([Environment]::GetFolderPath('UserProfile')) 'market-sentanalyst'
    }
}
$destination = [IO.Path]::GetFullPath($InstallDirectory)
if ($deskTask -and $existingDirectory -and [IO.Path]::GetFullPath($existingDirectory) -ne $destination) {
    throw 'A Parallax login launcher already uses a different checkout. Run this installer without a destination to use that checkout.'
}

function Find-Executable([string]$Name, [string[]]$Candidates) {
    foreach ($candidate in $Candidates) {
        if ($candidate -and [IO.File]::Exists($candidate)) { return $candidate }
    }
    (Get-Command $Name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1).Source
}

function Install-Package([string]$Id) {
    $winget = Get-Command winget.exe -CommandType Application -ErrorAction SilentlyContinue
    if (!$winget) { throw 'Install or update Microsoft App Installer to obtain WinGet, then rerun the installer.' }
    & $winget.Source install --id $Id --exact --source winget --accept-source-agreements --accept-package-agreements
    if ($LASTEXITCODE -ne 0) { Write-Warning "WinGet reported exit code $LASTEXITCODE for $Id. Checking whether the executable is available." }
    $systemPath = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = @($env:Path, $systemPath, $userPath) -join ';'
}

function Find-Python {
    $launcher = Find-Executable 'py.exe' @("$env:LOCALAPPDATA\Programs\Python\Launcher\py.exe", "$env:SystemRoot\py.exe")
    if ($launcher) {
        try {
            $command = & $launcher -3.13 -c 'import sys; print(sys.executable)' 2>$null
            if ($LASTEXITCODE -eq 0 -and $command -and [IO.File]::Exists($command)) { return $command }
        } catch {}
    }
    Find-Executable 'python3.13.exe' @(
        "$env:LOCALAPPDATA\Programs\Python\Python313\python.exe",
        "$env:ProgramFiles\Python313\python.exe"
    )
}

function Test-Node([string]$Node) {
    if (!$Node) { return $false }
    $version = [string](& $Node --version)
    $version -match '^v\d+\.\d+\.\d+$' -and [version]$version.Substring(1) -ge [version]'22.13.0'
}

$gitPaths = @("$env:ProgramFiles\Git\cmd\git.exe", "$env:LOCALAPPDATA\Programs\Git\cmd\git.exe")
$nodePaths = @("$env:ProgramFiles\nodejs\node.exe", "$env:LOCALAPPDATA\Programs\nodejs\node.exe")
$git = Find-Executable 'git.exe' $gitPaths
if (!$git) { Install-Package 'Git.Git'; $git = Find-Executable 'git.exe' $gitPaths }
$node = Find-Executable 'node.exe' $nodePaths
if (!(Test-Node $node)) { Install-Package 'OpenJS.NodeJS.22'; $node = Find-Executable 'node.exe' $nodePaths }
$python = Find-Python
if (!$python) { Install-Package 'Python.Python.3.13'; $python = Find-Python }
if (!$git -or !(Test-Node $node) -or !$python) {
    throw 'Git, Node.js 22.13 or newer, and Python 3.13 are required. Review the installer output and rerun after Windows completes those installs.'
}
$env:Path = @((Split-Path -Parent $node), (Split-Path -Parent $git), $env:Path) -join ';'
$env:DESK_PYTHON = $python
$env:GIT_TERMINAL_PROMPT = '0'
$env:NODE_NO_WARNINGS = '1'

if (Test-Path -LiteralPath (Join-Path $destination '.git')) {
    $origin = & $git -C $destination remote get-url origin
    if ($LASTEXITCODE -ne 0 -or $origin -notin @($repository, $repository.Substring(0, $repository.Length - 4), 'git@github.com:ujvamsi23-create/market-sentanalyst.git')) {
        throw 'The destination has a Git origin other than the published Parallax repository.'
    }
    $branch = & $git -C $destination branch --show-current
    $edits = & $git -C $destination status --porcelain --untracked-files=no
    if ($branch -eq 'main' -and !$edits) {
        & $git -C $destination pull --ff-only origin main
        if ($LASTEXITCODE -ne 0) { Write-Warning 'Could not fast-forward the source checkout. Using the existing Parallax files.' }
    }
} elseif (Test-Path -LiteralPath $destination) {
    throw 'The destination exists and is not a Parallax checkout.'
} else {
    [IO.Directory]::CreateDirectory((Split-Path -Parent $destination)) | Out-Null
    & $git clone --branch main $repository $destination
    if ($LASTEXITCODE -ne 0) { throw 'Parallax could not be cloned.' }
}

function Run-Startup([string]$Action) {
    $output = & $node (Join-Path $destination 'tools\startup.cjs') $Action
    if ($LASTEXITCODE -ne 0) { throw "Parallax startup action $Action did not finish." }
    $output
}

# Registration can be updated while stopped. Leave a running desk and its current launcher alone.
if (!$deskTask -or $deskTask.State -ne 'Running') {
    Run-Startup 'install'
    Run-Startup 'start'
} else {
    Write-Output 'Parallax is already supervised by the existing Windows login task.'
}
$url = Run-Startup 'url'
Write-Output "Open $url when the gateway is ready and create a local account."

if (!$DataOnly) {
    $setup = Join-Path $destination 'tools\setup-model.ps1'
    $ready = $false
    try {
        $models = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2
        $ready = 'parallax-research:latest' -in $models.models.name
    } catch {}
    $modelDisk = [IO.Path]::GetPathRoot([IO.Path]::GetFullPath(
        $(if ($env:OLLAMA_MODELS) { $env:OLLAMA_MODELS } else { [Environment]::GetFolderPath('UserProfile') })))
    $installDisk = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($env:LOCALAPPDATA))
    if (!$ready -and ([IO.DriveInfo]::new($modelDisk).AvailableFreeSpace -lt 8GB -or $installDisk.AvailableFreeSpace -lt 8GB)) {
        Write-Warning 'Parallax is starting in data mode. Local AI setup needs 8 GiB of free space.'
    } else {
        $existingModel = Get-ScheduledTask -TaskName $modelTaskName -TaskPath '\' -ErrorAction SilentlyContinue
        if ($existingModel -and ($existingModel.Actions.Count -ne 1 -or
            $existingModel.Actions[0].WorkingDirectory -ne $destination -or
            !$existingModel.Actions[0].Arguments.Contains('"' + $setup + '"'))) {
            throw 'A different setup task already uses the Parallax Local AI setup name.'
        }
        if (!$existingModel) {
            $owner = [Security.Principal.WindowsIdentity]::GetCurrent().Name
            $arguments = '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "' + $setup + '" -IfNeeded'
            $action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -Argument $arguments -WorkingDirectory $destination
            $trigger = New-ScheduledTaskTrigger -AtLogOn -User $owner
            $principal = New-ScheduledTaskPrincipal -UserId $owner -LogonType Interactive -RunLevel Limited
            $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -RestartCount 6 -RestartInterval (New-TimeSpan -Minutes 10) -ExecutionTimeLimit (New-TimeSpan -Hours 4)
            Register-ScheduledTask -TaskName $modelTaskName -TaskPath '\' -Action $action -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
        }
        if (!$ready -and (!$existingModel -or $existingModel.State -ne 'Running')) {
            Start-ScheduledTask -TaskName $modelTaskName -TaskPath '\'
            Write-Output 'Local AI setup has started. The login task can retry an interrupted installation.'
        } elseif ($ready) {
            Write-Output 'The Local AI model is installed and its login task is registered.'
        }
    }
}
