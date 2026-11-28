param([string]$NodeCommand = 'npm.cmd')
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$frontend = Join-Path $repo 'prototypes\gui'
$destination = Join-Path $repo 'aura_gui\assets'
Push-Location $frontend
try {
    & $NodeCommand exec -- tsc --noEmit
    if ($LASTEXITCODE -ne 0) { throw 'TypeScript 检查失败' }
    & $NodeCommand exec -- vite build --mode desktop
    if ($LASTEXITCODE -ne 0) { throw '浮光前端构建失败' }
    New-Item -ItemType Directory -Path $destination -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $frontend 'dist-desktop\desktop.html') -Destination (Join-Path $destination 'index.html') -Force
    New-Item -ItemType Directory -Path (Join-Path $destination 'assets') -Force | Out-Null
    Get-ChildItem -LiteralPath (Join-Path $frontend 'dist-desktop\assets') -File | Copy-Item -Destination (Join-Path $destination 'assets') -Force
    $generatedNames = @(Get-ChildItem -LiteralPath (Join-Path $frontend 'dist-desktop\assets') -File | Select-Object -ExpandProperty Name)
    $assetsDirectory = [System.IO.Path]::GetFullPath((Join-Path $destination 'assets'))
    foreach ($obsolete in Get-ChildItem -LiteralPath $assetsDirectory -File) {
        if ($obsolete.Name -notin $generatedNames -and $obsolete.Extension -in '.js', '.css') {
            if ([System.IO.Path]::GetDirectoryName($obsolete.FullName) -ne $assetsDirectory) { throw '构建资源路径不匹配' }
            Remove-Item -LiteralPath $obsolete.FullName -Force
        }
    }
    Write-Output "浮光资源已生成：$destination"
} finally { Pop-Location }
