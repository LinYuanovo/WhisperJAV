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

function Test-RunningClosure([string]$InstallRoot, [string]$PackageRoot, [string]$Python) {
    function New-FixtureProcess([int]$Id, [int]$ParentId, [string]$Name, [string]$Executable, [string]$CommandLine, [string]$Mode = 'force') {
        [pscustomobject]@{ ProcessId=$Id; ParentProcessId=$ParentId; Name=$Name; ExecutablePath=$Executable;
            CommandLine=$CommandLine; CreationDate=[datetime]'2026-01-01T00:00:00Z'; Mode=$Mode }
    }
    function Get-CimInstance { param($ClassName, $ErrorAction) return $script:processes }
    $gui = New-FixtureProcess 100 1 'pythonw.exe' (Join-Path $InstallRoot 'pythonw.exe') 'pythonw.exe -I -m aura_gui'
    $task = New-FixtureProcess 101 100 'python.exe' $Python 'python.exe -X utf8 -m whisperjav.main'
    $worker = New-FixtureProcess 102 101 'python.exe' $Python 'python.exe -c "from multiprocessing.spawn import spawn_main; spawn_main()"'
    $ffmpeg = New-FixtureProcess 103 102 'ffmpeg.exe' 'C:\tools\ffmpeg.exe' 'ffmpeg.exe'
    $webview = New-FixtureProcess 104 100 'msedgewebview2.exe' 'C:\tools\msedgewebview2.exe' 'msedgewebview2.exe'
    $translate = New-FixtureProcess 105 1 'python.exe' $Python 'python.exe -u -m whisperjav.translate.cli'
    $launcher = Join-Path $InstallRoot 'Scripts\whisperjav-gui.exe'
    $entry = New-FixtureProcess 106 1 'python.exe' $Python ('"' + $Python + '" "' + $launcher + '"')
    $console = New-FixtureProcess 107 1 'whisperjav-translate.exe' (Join-Path $InstallRoot 'Scripts\whisperjav-translate.exe') 'whisperjav-translate.exe'
    $unrelated = New-FixtureProcess 200 1 'python.exe' $Python ('"' + $Python + '" -c "print(''whisperjav'')"')
    $otherInstall = New-FixtureProcess 201 1 'python.exe' ($InstallRoot + '-other\python.exe') 'python.exe -m aura_gui'
    $scriptTask = New-FixtureProcess 202 1 'python.exe' $Python 'python.exe other.py -m aura_gui'
    $unrelatedFFmpeg = New-FixtureProcess 203 1 'ffmpeg.exe' 'C:\tools\ffmpeg.exe' 'ffmpeg.exe'
    $similarModule = New-FixtureProcess 204 1 'python.exe' $Python 'python.exe -m aura_gui_other'
    $nestedInstall = New-FixtureProcess 205 1 'python.exe' (Join-Path $InstallRoot 'envs\other\python.exe') 'python.exe -m aura_gui'
    $nestedLauncher = New-FixtureProcess 206 1 'whisperjav-gui.exe' (Join-Path $InstallRoot 'envs\other\Scripts\whisperjav-gui.exe') 'whisperjav-gui.exe'
    $nestedEntry = New-FixtureProcess 207 1 'python.exe' $Python ('"' + $Python + '" "' + $nestedLauncher.ExecutablePath + '"')
    $script:processes = @($worker, $ffmpeg, $webview, $task, $gui, $translate, $entry, $console, $unrelated, $otherInstall, $scriptTask, $unrelatedFFmpeg, $similarModule, $nestedInstall, $nestedLauncher, $nestedEntry)
    $found = @(Get-AuraProcesses $InstallRoot)
    Assert-True (($found.ProcessId -join ',') -eq '100,101,102,103,104,105,106,107') 'Only target entry points and all descendants, including external tools'
    Assert-True (Test-AuraProcess (New-FixtureProcess 108 1 'python.exe' $Python 'python.exe -mwhisperjav.main') $InstallRoot) 'Attached module switch'
    $script:processes = @($worker, $ffmpeg, $webview, $unrelated)
    Assert-True ((@(Get-AuraProcesses $InstallRoot $found).ProcessId -join ',') -eq '102,103,104') 'Retain workers after GUI and task have exited'
    $reused = New-FixtureProcess 100 1 'python.exe' $Python 'python.exe unrelated.py'
    $reused.CreationDate = $gui.CreationDate.AddSeconds(1)
    $script:processes = @($reused, $unrelated)
    Assert-True (@(Get-AuraProcesses $InstallRoot @($gui)).Count -eq 0) 'Do not select reused PID'
    $oldChild = New-FixtureProcess 300 100 'unrelated.exe' 'C:\tools\unrelated.exe' 'unrelated.exe'
    $oldChild.CreationDate = $gui.CreationDate.AddSeconds(-1)
    $script:processes = @($gui, $oldChild)
    Assert-True (@(Get-AuraProcesses $InstallRoot).Count -eq 1) 'Do not follow parent IDs older than the app'
    $script:processes = @(New-FixtureProcess 301 1 'python.exe' '' '')
    Assert-Throws { Get-AuraProcesses $InstallRoot } 'Refuse unreadable process identity'

    # Read-only OS handle/identity check on this test host process. No termination boundary is called.
    $self = Get-Process -Id $PID
    $snapshot = [pscustomobject]@{ ProcessId=$PID; CreationDate=$self.StartTime }
    $live = Get-AuraLiveProcess $snapshot
    Assert-True ($live.Id -eq $PID) 'Resolve same live process'
    $live.Dispose()
    $snapshot.CreationDate = $snapshot.CreationDate.AddSeconds(-1)
    Assert-True (-not (Get-AuraLiveProcess $snapshot)) 'Refuse different creation time'
    Assert-True (-not (Get-AuraLiveProcess ([pscustomobject]@{ ProcessId=2147483647; CreationDate=$self.StartTime }))) 'Already exited process is harmless'
    $self.Dispose()

    # Every close/kill/dialog boundary below is mocked. Tests never stop a real process.
    function Confirm-AuraClose([string]$InstallRoot, [object[]]$Processes) {
        $script:events.Add('confirm')
        return $script:acceptClose
    }
    function Get-AuraLiveProcess($Snapshot) {
        $fake = [pscustomobject]@{ Id=$Snapshot.ProcessId; Mode=$Snapshot.Mode; HasExited=$false }
        $fake | Add-Member ScriptMethod CloseMainWindow {
            $script:events.Add("close:$($this.Id)")
            if ($this.Mode -eq 'graceful') { $script:processes = @($script:processes | Where-Object { $_.ProcessId -ne $this.Id }) }
            if ($this.Mode -eq 'spawn') {
                $late = New-FixtureProcess 400 $this.Id 'ffmpeg.exe' 'C:\tools\ffmpeg.exe' 'ffmpeg.exe'
                $script:processes += $late
                $script:processes = @($script:processes | Where-Object { $_.ProcessId -ne $this.Id })
            }
            return $true
        }
        $fake | Add-Member ScriptMethod Kill {
            $script:events.Add("kill:$($this.Id)")
            if ($this.Mode -eq 'denied') { throw 'Access denied fixture' }
            if ($this.Mode -ne 'resistant') { $script:processes = @($script:processes | Where-Object { $_.ProcessId -ne $this.Id }) }
        }
        $fake | Add-Member ScriptMethod Dispose { }
        return $fake
    }
    $script:processes = @($unrelated, $otherInstall)
    $script:events.Clear()
    Stop-AuraRunning $InstallRoot
    Assert-True ($script:events.Count -eq 0) 'No app: no dialog or close calls'
    $script:processes = @($gui, $worker)
    $script:acceptClose = $false
    Assert-Throws { Install-Aura $PackageRoot $Python } 'Cancel stops installation'
    Assert-True (($script:events -join ',') -eq 'confirm') 'Cancel neither closes nor installs'

    $script:acceptClose = $true
    $script:events.Clear()
    $gui.Mode = 'graceful'
    $script:processes = @($gui, $unrelated, $otherInstall)
    Install-Aura $PackageRoot $Python
    Assert-True (($script:events -join ',') -eq 'confirm,close:100,install,verify,shortcut') 'Graceful exit then installation'
    Assert-True (($script:processes.ProcessId -join ',') -eq '200,201') 'Other programs remain untouched'

    $script:events.Clear()
    $gui.Mode = 'spawn'
    $script:processes = @($gui, $unrelated, $otherInstall)
    Install-Aura $PackageRoot $Python
    Assert-True ($script:events.Contains('kill:400')) 'Clean up worker spawned during GUI shutdown'
    Assert-True (($script:events | Select-Object -Last 3) -join ',' -eq 'install,verify,shortcut') 'Install only after worker cleanup'
    Assert-True (($script:processes.ProcessId -join ',') -eq '200,201') 'Force cleanup stays scoped'

    foreach ($mode in @('denied', 'resistant')) {
        $script:events.Clear()
        $gui.Mode = $mode
        $script:processes = @($gui)
        Assert-Throws { Install-Aura $PackageRoot $Python } 'Failed close stops before installation'
        Assert-True ($script:events.Contains('kill:100') -and -not $script:events.Contains('install')) 'Do not install while task remains'
    }
    $script:events.Clear()
    function Get-CimInstance { throw 'Process query failed fixture' }
    Assert-Throws { Install-Aura $PackageRoot $Python } 'Process query errors stop installation'
    Assert-True ($script:events.Count -eq 0) 'Query failure neither closes nor installs'
    Write-Output 'PASS: scoped process discovery, cancel, graceful close, worker cleanup, PID identity and blocked installation'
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
    $stopFunction = ${function:Stop-AuraRunning}
    function Stop-AuraRunning([string]$InstallRoot) { $script:events.Add('stopped') }
    function Invoke-AuraPip([string]$Executable, [string[]]$Wheels) {
        Assert-True ($Executable -eq $python -and $Wheels.Count -eq 2) 'Use the chosen interpreter and both wheels'
        $script:events.Add('install')
    }
    function Test-AuraInstalled([string]$Executable) { $script:events.Add('verify') }
    $shortcutFunction = ${function:New-AuraShortcut}
    function New-AuraShortcut([string]$Executable, [string]$InstallRoot) { $script:events.Add('shortcut') }
    Install-Aura $packageRoot ''
    Assert-True (($script:events -join ',') -eq 'stopped,install,verify,shortcut') 'Discovery/install/verify/shortcut sequence'
    ${function:Stop-AuraRunning} = $stopFunction
    Test-RunningClosure $installRoot $packageRoot $python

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
