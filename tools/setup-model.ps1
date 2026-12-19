[CmdletBinding()]
param(
    [ValidateSet('qwen3.5:0.8b','qwen3.5:2b','qwen3.5:4b','qwen3.5:9b')][string]$Model = 'qwen3.5:4b',
    [switch]$IfNeeded
)

$ErrorActionPreference = 'Stop'
$env:OLLAMA_NO_CLOUD = '1'
$env:OLLAMA_HOST = '127.0.0.1:11434'
[Environment]::SetEnvironmentVariable('OLLAMA_NO_CLOUD', '1', 'User')

$configDirectory = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.ollama'
$configFile = Join-Path $configDirectory 'server.json'
[IO.Directory]::CreateDirectory($configDirectory) | Out-Null
$settings = [pscustomobject]@{}
if (Test-Path -LiteralPath $configFile) {
    $settings = Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json
    if ($settings -isnot [pscustomobject]) { throw 'The existing Ollama server.json must be a JSON object.' }
}
$configChanged = $settings.disable_ollama_cloud -isnot [bool] -or !$settings.disable_ollama_cloud
if ($configChanged) {
    $settings | Add-Member -NotePropertyName 'disable_ollama_cloud' -NotePropertyValue $true -Force
    $temporary = Join-Path $configDirectory ('server.' + [Guid]::NewGuid().ToString('N') + '.tmp')
    try {
        [IO.File]::WriteAllText($temporary, ($settings | ConvertTo-Json -Depth 64), [Text.UTF8Encoding]::new($false))
        if ([IO.File]::Exists($configFile)) { [IO.File]::Replace($temporary, $configFile, $null) }
        else { [IO.File]::Move($temporary, $configFile) }
    } finally {
        if ([IO.File]::Exists($temporary)) { [IO.File]::Delete($temporary) }
    }
}

function Test-OllamaServer {
    try {
        $version = Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/version' -TimeoutSec 2
        return $version.version -match '^\d+\.\d+'
    } catch { return $false }
}

function Find-Ollama {
    $binary = Get-Command 'ollama.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($binary) { return $binary.Source }
    $standard = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'
    if ([IO.File]::Exists($standard)) { return $standard }
}

$existingServer = Test-OllamaServer
$ollama = Find-Ollama
if (!$ollama) {
    $winget = Get-Command 'winget.exe' -CommandType Application -ErrorAction SilentlyContinue
    if (!$winget) { throw 'Install or update Microsoft App Installer to enable winget, then rerun this script.' }
    & $winget.Source install --id Ollama.Ollama --exact --scope user --source winget --silent --accept-package-agreements --accept-source-agreements --disable-interactivity
    $ollama = Find-Ollama
    if (!$ollama) { throw 'Winget did not make Ollama available. Check the installer result and rerun this script.' }
}

if (!(Test-OllamaServer)) { Start-Process -FilePath $ollama -ArgumentList 'serve' -WindowStyle Hidden }
for ($attempt = 0; $attempt -lt 30; $attempt++) {
    if (Test-OllamaServer) { break }
    Start-Sleep -Seconds 1
}
if (!(Test-OllamaServer)) { throw 'Ollama did not start on 127.0.0.1:11434.' }
if ($existingServer -and $configChanged) {
    Write-Warning 'Quit and reopen the running Ollama application to apply its new local-only setting.'
}

$target = if ($Model -eq 'qwen3.5:4b') { 'parallax-research' } else { $Model }
$installed = (Invoke-RestMethod -Uri 'http://127.0.0.1:11434/api/tags' -TimeoutSec 5).models.name
if ($IfNeeded -and ($target -in $installed -or "${target}:latest" -in $installed)) {
    Write-Output "$target is available at http://127.0.0.1:11434."
    return
}
if ($Model -notin $installed) {
    & $ollama pull $Model
    if ($LASTEXITCODE -ne 0) { throw "The download was interrupted. Rerun this script to install $Model." }
}
& $ollama show $Model
if ($LASTEXITCODE -ne 0) { throw "Ollama did not confirm that $Model is installed." }
if ($model -eq 'qwen3.5:4b') {
    & $ollama create parallax-research -f (Join-Path $PSScriptRoot 'Parallax.Modelfile')
    if ($LASTEXITCODE -ne 0) { throw 'Ollama did not create the parallax-research preset.' }
    & $ollama show parallax-research
    if ($LASTEXITCODE -ne 0) { throw 'Ollama did not confirm the parallax-research preset.' }
}
$node = Get-Command 'node.exe' -CommandType Application -ErrorAction SilentlyContinue
$nodePath = if ($node) { $node.Source } else { Join-Path $env:ProgramFiles 'nodejs\node.exe' }
if (![IO.File]::Exists($nodePath)) { throw 'Node.js 22 or newer is required to verify the native Ollama runner.' }
& $nodePath (Join-Path $PSScriptRoot 'model-smoke.cjs') $target
if ($LASTEXITCODE -ne 0) { throw 'The files are installed, but the native runner did not pass inference.' }
Write-Output "$target passed local inference at http://127.0.0.1:11434."
