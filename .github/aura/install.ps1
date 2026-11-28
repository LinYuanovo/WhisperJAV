param([string]$Python)
$ErrorActionPreference = 'Stop'

function Get-AuraPythonInFolder([string]$Folder) {
    if (-not $Folder) { return }
    $package = Join-Path $Folder 'Lib\site-packages\whisperjav\__init__.py'
    if (-not (Test-Path -LiteralPath $package -PathType Leaf)) { return }
    foreach ($relative in @('python.exe', 'Scripts\python.exe')) {
        $candidate = Join-Path $Folder $relative
        if (Test-Path -LiteralPath $candidate -PathType Leaf) { return (Resolve-Path -LiteralPath $candidate).Path }
    }
}

function Get-AuraCandidates {
    $folders = @()
    foreach ($base in @($env:LOCALAPPDATA, $env:ProgramData, $env:ProgramFiles)) {
        if ($base) { $folders += Join-Path $base 'WhisperJAV' }
    }
    if ($env:CONDA_PREFIX) { $folders += $env:CONDA_PREFIX }
    foreach ($root in @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
                        'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall',
                        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall')) {
        foreach ($key in Get-ChildItem -LiteralPath $root -ErrorAction SilentlyContinue) {
            $entry = Get-ItemProperty -LiteralPath $key.PSPath -ErrorAction SilentlyContinue
            if ($entry.DisplayName -match '^WhisperJAV(?:\s|$)' -or $key.PSChildName -eq 'WhisperJAV') {
                if ($entry.InstallLocation) { $folders += $entry.InstallLocation }
            }
        }
    }
    foreach ($command in @(Get-Command whisperjav-gui.exe -All -ErrorAction SilentlyContinue)) {
        $folders += Split-Path -Parent (Split-Path -Parent $command.Source)
    }
    @($folders | ForEach-Object { Get-AuraPythonInFolder $_ } | Sort-Object -Unique)
}

function Select-AuraPython([string[]]$Candidates) {
    if ($Candidates.Count -eq 1) { return $Candidates[0] }
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.Application]::EnableVisualStyles()
    if ($Candidates.Count -gt 1) {
        $dialog = New-Object System.Windows.Forms.Form
        $dialog.Text = '选择要安装浮光的 WhisperJAV'
        $dialog.ClientSize = New-Object System.Drawing.Size(660, 210)
        $dialog.StartPosition = 'CenterScreen'
        $dialog.FormBorderStyle = 'FixedDialog'
        $dialog.MaximizeBox = $false
        $list = New-Object System.Windows.Forms.ListBox
        $list.SetBounds(16, 16, 628, 130)
        $list.Items.AddRange([object[]]$Candidates)
        $list.SelectedIndex = 0
        $confirm = New-Object System.Windows.Forms.Button
        $confirm.Text = '使用此安装'
        $confirm.SetBounds(434, 162, 100, 32)
        $confirm.DialogResult = 'OK'
        $cancel = New-Object System.Windows.Forms.Button
        $cancel.Text = '取消'
        $cancel.SetBounds(544, 162, 100, 32)
        $cancel.DialogResult = 'Cancel'
        $dialog.Controls.AddRange(@($list, $confirm, $cancel))
        $dialog.AcceptButton = $confirm
        $dialog.CancelButton = $cancel
        try {
            if ($dialog.ShowDialog() -eq 'OK') { return [string]$list.SelectedItem }
            throw '安装已取消。'
        } finally { $dialog.Dispose() }
    }
    $picker = New-Object System.Windows.Forms.FolderBrowserDialog
    $picker.Description = '请选择已经安装好的 WhisperJAV 文件夹'
    $picker.ShowNewFolderButton = $false
    try {
        if ($picker.ShowDialog() -ne 'OK') { throw '安装已取消。' }
        $selected = Get-AuraPythonInFolder $picker.SelectedPath
        if (-not $selected) { throw '这个文件夹不是有效的 WhisperJAV 安装目录。请先安装上游程序。' }
        return $selected
    } finally { $picker.Dispose() }
}

function Get-AuraRuntime([string]$Executable) {
    $probe = "import importlib.metadata as m, importlib.util as u, json, sys; print(json.dumps({'version': m.version('whisperjav'), 'python': list(sys.version_info[:2]), 'prefix': sys.prefix, 'gui': u.find_spec('webview') is not None}))"
    $result = @(& $Executable -I -c $probe 2>&1)
    if ($LASTEXITCODE -ne 0) { throw '无法读取这个安装的版本信息，请确认上游程序已安装完整。' }
    return ($result -join "`n" | ConvertFrom-Json)
}

function Get-AuraHash([string]$Path) {
    $stream = [IO.File]::OpenRead($Path)
    $sha = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Dispose(); $sha.Dispose() }
}

function Get-AuraPackage([string]$Directory) {
    $metadata = Get-Content -LiteralPath (Join-Path $Directory 'build.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    $wheels = @(Get-ChildItem -LiteralPath $Directory -Filter '*.whl' -File)
    if ($wheels.Count -ne 2 -or -not $metadata.backend_version -or @($metadata.wheel_sha256.PSObject.Properties).Count -ne 2) {
        throw '更新包不完整，请重新下载并全部解压。'
    }
    foreach ($wheel in $wheels) {
        $expected = $metadata.wheel_sha256.PSObject.Properties[$wheel.Name]
        if (-not $expected -or (Get-AuraHash $wheel.FullName) -ne $expected.Value) {
            throw '更新包校验失败，请重新下载。'
        }
    }
    return @{ Metadata = $metadata; Wheels = @($wheels | Select-Object -ExpandProperty FullName) }
}

function Invoke-AuraPip([string]$Executable, [string[]]$Wheels) {
    & $Executable -I -m pip install --no-index --no-deps --force-reinstall --disable-pip-version-check @Wheels
    if ($LASTEXITCODE -ne 0) { throw '安装失败。请关闭正在运行的 WhisperJAV；若提示权限不足，请右键以管理员身份运行安装入口。' }
}

function Test-AuraProcess($Process, [string]$InstallRoot) {
    $launcher = '^whisperjav(?:-gui|-aura|-translate|-bench|-accuracy-gate)?\.exe$'
    if ($Process.Name -notmatch $launcher -and $Process.Name -notmatch '^pythonw?\.exe$') { return $false }
    if (-not $Process.ExecutablePath) { throw '无法确定运行中 Python 程序的位置，请右键以管理员身份运行安装入口。' }
    $root = [IO.Path]::GetFullPath($InstallRoot).TrimEnd('\')
    $directories = @($root, (Join-Path $root 'Scripts'))
    if ([IO.Path]::GetDirectoryName($Process.ExecutablePath) -notin $directories) { return $false }
    if ($Process.Name -match $launcher) { return $true }
    if (-not $Process.CommandLine) { throw '无法读取此安装的运行任务，请右键以管理员身份运行安装入口。' }
    # Stop parsing at the Python entry point: a path or -c argument containing the name is not an app.
    $words = @([regex]::Matches($Process.CommandLine, '"[^"]*"|\S+') | ForEach-Object { $_.Value.Trim('"') })
    for ($i = 1; $i -lt $words.Count; $i++) {
        $word = $words[$i]
        if ($word -cmatch '^-m(.+)?$') {
            $module = if ($Matches[1]) { $Matches[1] } elseif ($i + 1 -lt $words.Count) { $words[$i + 1] } else { '' }
            return ($module -cmatch '^(whisperjav|aura_gui)(\.[a-zA-Z_][a-zA-Z_0-9]*)*$')
        }
        if ($word -cmatch '^-(X|W)$') { $i++; continue }
        if ($word -cmatch '^-(I|u|E|s|S|B|O|OO|q|v|b|bb)$|^-[XW].+') { continue }
        # Windows console-script launchers run Python with the launcher EXE as its script.
        return ([IO.Path]::GetDirectoryName($word) -in $directories -and
                [IO.Path]::GetFileName($word) -match $launcher)
    }
    return $false
}

function Get-AuraProcesses([string]$InstallRoot, [object[]]$Known = @()) {
    $all = @(Get-CimInstance Win32_Process -ErrorAction Stop)
    $byId = @{}
    $selected = @{}
    foreach ($item in $all) {
        $byId[[int]$item.ProcessId] = $item
        if (Test-AuraProcess $item $InstallRoot) { $selected[[int]$item.ProcessId] = $item }
    }
    # Keep captured workers after their GUI exits; never follow a PID reused by another process.
    foreach ($item in $Known) {
        $current = $byId[[int]$item.ProcessId]
        if (-not $current -or $current.CreationDate -eq $item.CreationDate) { $selected[[int]$item.ProcessId] = $item }
    }
    do {
        $added = $false
        foreach ($item in $all) {
            $parent = $selected[[int]$item.ParentProcessId]
            if (-not $selected.ContainsKey([int]$item.ProcessId) -and $parent -and $item.CreationDate -ge $parent.CreationDate) {
                $selected[[int]$item.ProcessId] = $item
                $added = $true
            }
        }
    } while ($added)
    @($all | Where-Object { $selected.ContainsKey([int]$_.ProcessId) } | Sort-Object CreationDate, ProcessId)
}

function Confirm-AuraClose([string]$InstallRoot, [object[]]$Processes) {
    Add-Type -AssemblyName System.Windows.Forms
    $list = ($Processes | ForEach-Object { "$($_.Name) (PID $($_.ProcessId))" }) -join "`n"
    $message = "此安装的程序或任务正在运行：`n$InstallRoot`n`n$list`n`n是否帮你关闭并继续安装？`n正在处理的任务会中断；程序未及时退出时会强制结束，并清理其子任务。"
    return ([System.Windows.Forms.MessageBox]::Show($message, '关闭程序并安装浮光', 'YesNo', 'Warning', 'Button2') -eq 'Yes')
}

function Get-AuraLiveProcess($Snapshot) {
    try { $live = [Diagnostics.Process]::GetProcessById([int]$Snapshot.ProcessId) }
    catch [ArgumentException] { return }
    try {
        # Retain the OS handle before checking identity so Kill cannot act on a subsequently reused PID.
        $null = $live.Handle
        if ($live.HasExited -or [Math]::Abs(($live.StartTime.ToUniversalTime() - $Snapshot.CreationDate.ToUniversalTime()).TotalMilliseconds) -ge 1) {
            $live.Dispose()
            return
        }
        return $live
    } catch {
        $exited = $live.HasExited
        $live.Dispose()
        if (-not $exited) { throw }
    }
}

function Stop-AuraRunning([string]$InstallRoot) {
    $known = @(Get-AuraProcesses $InstallRoot)
    if (-not $known.Count) { return }
    if (-not (Confirm-AuraClose $InstallRoot $known)) { throw '安装已取消，未关闭程序或安装更新。' }
    Write-Host '正在关闭程序和处理任务……'
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $requested = @{}
    do {
        $running = @(Get-AuraProcesses $InstallRoot $known)
        if (-not $running.Count) { return }
        $known = @($known + $running | Sort-Object ProcessId, CreationDate -Unique)
        foreach ($item in $running) {
            $live = $null
            try {
                $live = Get-AuraLiveProcess $item
                if (-not $live) { continue }
                if ($timer.Elapsed.TotalSeconds -ge 5) { $live.Kill() }
                elseif (-not $requested.ContainsKey([int]$item.ProcessId)) {
                    $null = $live.CloseMainWindow()
                    $requested[[int]$item.ProcessId] = $true
                }
            } catch {
                if (-not $live -or -not $live.HasExited) {
                    throw "无法关闭 $($item.Name) (PID $($item.ProcessId))。请右键以管理员身份运行安装入口，或手动关闭后重试。"
                }
            } finally { if ($live) { $live.Dispose() } }
        }
        Start-Sleep -Milliseconds 200
    } while ($timer.Elapsed.TotalSeconds -lt 12)
    if (@(Get-AuraProcesses $InstallRoot $known).Count) { throw '仍有程序或处理任务未退出，安装尚未开始。请手动关闭后重试。' }
}

function Test-AuraInstalled([string]$Executable) {
    & $Executable -I -m aura_gui.compatibility
    if ($LASTEXITCODE -ne 0) { throw '兼容检查没有通过。请保留窗口中的错误信息。' }
}

function New-AuraShortcut([string]$Executable, [string]$InstallRoot, [string]$Desktop = [Environment]::GetFolderPath('DesktopDirectory')) {
    $pythonw = Join-Path (Split-Path -Parent $Executable) 'pythonw.exe'
    $target = if (Test-Path -LiteralPath $pythonw -PathType Leaf) { $pythonw } else { $Executable }
    if (-not $Desktop) { throw '浮光已安装，但没有找到桌面目录。请使用安装目录中的 Scripts\whisperjav-aura.exe 启动。' }
    $shell = New-Object -ComObject WScript.Shell
    $shortcut = $shell.CreateShortcut((Join-Path $Desktop 'WhisperJAV 浮光.lnk'))
    $shortcut.TargetPath = $target
    $shortcut.Arguments = '-I -m aura_gui'
    $shortcut.WorkingDirectory = $InstallRoot
    $shortcut.Description = 'WhisperJAV 浮光'
    $icon = Join-Path $InstallRoot 'whisperjav_icon.ico'
    if (Test-Path -LiteralPath $icon) { $shortcut.IconLocation = $icon }
    $shortcut.Save()
}

function Install-Aura([string]$Directory, [string]$Executable) {
    $package = Get-AuraPackage $Directory
    if (-not $Executable) { $Executable = Select-AuraPython @(Get-AuraCandidates) }
    $Executable = (Resolve-Path -LiteralPath $Executable).Path
    $runtime = Get-AuraRuntime $Executable
    if (($runtime.python -join '.') -ne '3.13' -or -not $runtime.gui) {
        throw '需要已安装完整的 WhisperJAV Python 3.13 环境。'
    }
    if ($runtime.version -ne $package.Metadata.backend_version) {
        throw "此更新包对应 WhisperJAV $($package.Metadata.backend_version)，当前安装是 $($runtime.version)。请先将上游程序更新到对应版本。"
    }
    Write-Host "安装位置：$($runtime.prefix)"
    Stop-AuraRunning $runtime.prefix
    Write-Host '正在安装浮光……'
    Invoke-AuraPip $Executable $package.Wheels
    Test-AuraInstalled $Executable
    New-AuraShortcut $Executable $runtime.prefix
    Write-Host ''
    Write-Host '安装完成。以后双击桌面的「WhisperJAV 浮光」即可。' -ForegroundColor Green
}

if ($MyInvocation.InvocationName -ne '.') {
    try { Install-Aura $PSScriptRoot $Python }
    catch { Write-Host "`n$($_.Exception.Message)" -ForegroundColor Red; exit 1 }
}
