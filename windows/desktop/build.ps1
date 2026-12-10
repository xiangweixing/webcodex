$ErrorActionPreference = 'Stop'
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
if (!(Test-Path -LiteralPath $compiler)) {
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework/v4.0.30319/csc.exe'
}
if (!(Test-Path -LiteralPath $compiler)) {
    throw '.NET Framework C# compiler (csc.exe) was not found.'
}

$wpf = Join-Path (Split-Path -Parent $compiler) 'WPF'
$dataCs = Join-Path $PSScriptRoot 'WebCodexData.cs'
$winCs = Join-Path $PSScriptRoot 'WebCodexWindow.cs'
$icon = Join-Path $PSScriptRoot 'app.ico'
$manifest = Join-Path $PSScriptRoot 'app.manifest'
$windowsDir = Split-Path -Parent $PSScriptRoot
$repoRoot = Split-Path -Parent $windowsDir
$exe = Join-Path $windowsDir 'web-codex.exe'
$staging = Join-Path $PSScriptRoot ('web-codex.build-' + [guid]::NewGuid().ToString('N') + '.exe')

try {
    & $compiler /nologo /target:winexe /main:WebCodexDesktop.Program /platform:anycpu /optimize+ /codepage:65001 /win32icon:$icon /win32manifest:$manifest `
        /reference:System.Windows.Forms.dll `
        /reference:System.Drawing.dll `
        /reference:System.Web.Extensions.dll `
        /reference:System.Security.dll `
        /reference:System.Xaml.dll `
        /reference:$(Join-Path $wpf 'WindowsBase.dll') `
        /reference:$(Join-Path $wpf 'PresentationCore.dll') `
        /reference:$(Join-Path $wpf 'PresentationFramework.dll') `
        /out:$staging $dataCs $winCs

    if ($LASTEXITCODE -ne 0) {
        throw 'web-codex.exe compilation failed.'
    }

    try {
        Copy-Item -LiteralPath $staging -Destination $exe -Force -ErrorAction Stop
        Write-Host ('Built: ' + $exe) -ForegroundColor Green
    } catch {
        $pending = Join-Path $windowsDir ('web-codex.new-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.exe')
        Copy-Item -LiteralPath $staging -Destination $pending -ErrorAction Stop
        Write-Host ('Built pending binary (web-codex.exe is running): ' + $pending) -ForegroundColor Yellow
    }
} finally {
    if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Force }
}

# Auto-sync docs/ARCHITECTURE.md if Node.js is available
$archScript = Join-Path $repoRoot 'scripts/update-architecture.mjs'
if (Test-Path -LiteralPath $archScript) {
    $nodeCandidates = @(
        (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source),
        (Join-Path $env:LOCALAPPDATA 'Author Software\nvm\.nodejs\node.exe'),
        (Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe')
    ) | Where-Object { $_ -and (Test-Path -LiteralPath $_) }
    foreach ($n in $nodeCandidates) {
        try {
            & $n $archScript | Out-Null
            if ($LASTEXITCODE -eq 0) { break }
        } catch {}
    }
}
