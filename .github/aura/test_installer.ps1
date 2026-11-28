param([Parameter(Mandatory=$true)][string]$Template)
$ErrorActionPreference = 'Stop'
. $Template

function Assert-True($Condition, [string]$Message) {
    if (-not $Condition) { throw $Message }
}
function Assert-Throws([scriptblock]$Action, [string]$Message) {
    $thrown = $false
    try { & $Action } catch { $thrown = $true }
    Assert-True $thrown $Message
}

$fixture = Join-Path ([IO.Path]::GetTempPath()) ('aura-installer-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $fixture | Out-Null
try {
    $installRoot = Join-Path $fixture 'environment with spaces & punctuation'
    $module = Join-Path $installRoot 'Lib\site-packages\whisperjav'
    New-Item -ItemType Directory -Path $module -Force | Out-Null
    Set-Content -LiteralPath (Join-Path $module '__init__.py') -Value '# fixture'
    $python = Join-Path $installRoot 'python.exe'
    Set-Content -LiteralPath $python -Value 'fixture'
    Assert-True ((Get-AuraPythonInFolder $installRoot) -eq $python) 'Find a valid installation with special path characters'
    Assert-True (-not (Get-AuraPythonInFolder $fixture)) 'Do not select an unrelated folder'
    Assert-True ((Select-AuraPython @($python)) -eq $python) 'Select the only valid installation automatically'

    $packageRoot = Join-Path $fixture 'update'
    New-Item -ItemType Directory -Path $packageRoot | Out-Null
    $hashes = @{}
    foreach ($name in @('whisperjav.whl', 'whisperjav_aura_ui.whl')) {
        $wheel = Join-Path $packageRoot $name
        Set-Content -LiteralPath $wheel -Value 'fixture wheel'
        $hashes[$name] = Get-AuraHash $wheel
    }
    @{ backend_version = '1.10.3'; wheel_sha256 = $hashes } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $packageRoot 'build.json') -Encoding UTF8
    Assert-True ((Get-AuraPackage $packageRoot).Wheels.Count -eq 2) 'Verify both package hashes'

    # Every mutating boundary is mocked; no real installation or desktop shortcut is touched.
    $script:runtime = @{ version = '1.10.3'; python = @(3,13); gui = $true; prefix = $installRoot }
    $script:events = [Collections.Generic.List[string]]::new()
    function Get-AuraCandidates { @($python) }
    function Get-AuraRuntime([string]$Executable) { $script:runtime }
    function Test-AuraStopped([string]$InstallRoot) { $script:events.Add('stopped') }
    function Invoke-AuraPip([string]$Executable, [string[]]$Wheels) {
        Assert-True ($Executable -eq $python -and $Wheels.Count -eq 2) 'Use the chosen interpreter and both wheels'
        $script:events.Add('install')
    }
    function Test-AuraInstalled([string]$Executable) { $script:events.Add('verify') }
    $shortcutFunction = ${function:New-AuraShortcut}
    function New-AuraShortcut([string]$Executable, [string]$InstallRoot) { $script:events.Add('shortcut') }
    Install-Aura $packageRoot ''
    Assert-True (($script:events -join ',') -eq 'stopped,install,verify,shortcut') 'Discovery/install/verify/shortcut sequence'

    $script:events.Clear()
    $script:runtime.version = '1.10.2'
    Assert-Throws { Install-Aura $packageRoot $python } 'Refuse mismatched upstream before install'
    Assert-True ($script:events.Count -eq 0) 'Mismatch must not modify environment'
    $script:runtime.version = '1.10.3'
    $script:runtime.python = @(3,12)
    Assert-Throws { Install-Aura $packageRoot $python } 'Refuse wrong Python'
    $script:runtime.python = @(3,13)
    Add-Content -LiteralPath (Join-Path $packageRoot 'whisperjav.whl') -Value 'corrupt'
    Assert-Throws { Install-Aura $packageRoot $python } 'Refuse corrupted wheel before install'
    Assert-True ($script:events.Count -eq 0) 'Corruption must not modify environment'

    ${function:New-AuraShortcut} = $shortcutFunction
    Set-Content -LiteralPath (Join-Path $installRoot 'pythonw.exe') -Value 'fixture'
    $script:shortcut = [pscustomobject]@{ TargetPath=''; Arguments=''; WorkingDirectory=''; Description=''; IconLocation=''; Saved=$false }
    $script:shortcut | Add-Member ScriptMethod Save { $this.Saved = $true }
    $script:shell = [pscustomobject]@{}
    $script:shell | Add-Member ScriptMethod CreateShortcut { param($path) $script:shortcutPath = $path; return $script:shortcut }
    function New-Object { param([string]$ComObject) Assert-True ($ComObject -eq 'WScript.Shell') 'Only create the shortcut COM object'; return $script:shell }
    New-AuraShortcut $python $installRoot $fixture
    Assert-True ($script:shortcut.Saved) 'Save shortcut'
    Assert-True ($script:shortcut.TargetPath -eq (Join-Path $installRoot 'pythonw.exe')) 'Use console-free Python when available'
    Assert-True ($script:shortcut.Arguments -eq '-I -m aura_gui') 'Shortcut starts installed Aura'
    Assert-True ($script:shortcut.WorkingDirectory -eq $installRoot) 'Shortcut does not depend on extracted update folder'
    Write-Output 'PASS: installer discovery, validation, no-write failures and shortcut behavior'
} finally {
    $resolved = [IO.Path]::GetFullPath($fixture)
    $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\') + '\'
    if (-not $resolved.StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase) -or -not ([IO.Path]::GetFileName($resolved).StartsWith('aura-installer-'))) { throw 'Invalid test cleanup path' }
    Remove-Item -LiteralPath $resolved -Recurse -Force
}
