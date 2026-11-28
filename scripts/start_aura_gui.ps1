param([string]$Python = 'python')
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $repo 'aura_gui\assets\index.html'))) {
    throw '请先执行 scripts\build_aura_gui.ps1 生成前端资源。'
}
Push-Location $repo
try {
    & $Python -m aura_gui
    if ($LASTEXITCODE -ne 0) { throw "浮光启动失败：$LASTEXITCODE" }
} finally {
    Pop-Location
}
