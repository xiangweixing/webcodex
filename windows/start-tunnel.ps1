param([string]$TunnelId)
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent $PSScriptRoot
$tunnelDir = Join-Path $repoRoot 'tunnel'
Set-Location -LiteralPath $repoRoot
$client = Join-Path $PSScriptRoot 'bin/tunnel-client.exe'
if (!(Test-Path -LiteralPath $client)) { throw 'tunnel-client.exe is missing in windows/bin.' }

$nodeExe = $null
$nodeCandidates = @()
if ($env:WEBCODEX_NODE_BIN) { $nodeCandidates += $env:WEBCODEX_NODE_BIN }
$nodeCandidates += @(Get-Command node.exe -All -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source)
$nodeCandidates += (Join-Path $env:LOCALAPPDATA 'Author Software\nvm\.nodejs\node.exe')
$nodeCandidates += (Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe')
foreach ($candidate in ($nodeCandidates | Select-Object -Unique)) {
    if (-not $candidate -or -not (Test-Path -LiteralPath $candidate)) { continue }
    try { $ver = (& $candidate --version 2>$null).Trim() } catch { continue }
    if ($LASTEXITCODE -eq 0 -and $ver -match '^v(\d+)' -and [int]$Matches[1] -ge 20) { $nodeExe = $candidate; break }
}
if (!$nodeExe) { throw 'Node.js 20+ is required.' }
if (!$TunnelId) { $TunnelId = Read-Host 'Tunnel ID (from OpenAI Platform Tunnels)' }
if ($TunnelId -notmatch '^tunnel_[a-zA-Z0-9_-]+$') { throw 'Invalid tunnel ID.' }
Invoke-RestMethod 'http://127.0.0.1:4317/api/health' | Out-Null

$profileDir = Join-Path $tunnelDir 'profiles'
$mcpCommand = '"' + $nodeExe.Replace('\', '/') + '" "' + (Join-Path $tunnelDir 'mcp-server.mjs').Replace('\', '/') + '"'
New-Item -ItemType Directory -Force -Path $profileDir | Out-Null
& $client init --sample sample_mcp_stdio_local --profile web-codex --profile-dir $profileDir --tunnel-id $TunnelId --mcp-command $mcpCommand --control-plane-api-key-ref env:CONTROL_PLANE_API_KEY --health-listen-addr '127.0.0.1:4318' --force
if ($LASTEXITCODE -ne 0) { throw 'Profile initialization failed.' }

$existingKey = $env:CONTROL_PLANE_API_KEY
$keySecure = $null
$keyPtr = [IntPtr]::Zero
try {
    if (!$env:CONTROL_PLANE_API_KEY) {
        $keySecure = Read-Host 'Runtime API key (hidden input)' -AsSecureString
        $keyPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($keySecure)
        $env:CONTROL_PLANE_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPtr)
    }
    if (!$env:CONTROL_PLANE_API_KEY) { throw 'Runtime API key is required.' }
    & $client doctor --profile web-codex --profile-dir $profileDir --explain
    if ($LASTEXITCODE -ne 0) { throw 'Tunnel doctor failed.' }
    Write-Host 'Starting Secure MCP Tunnel. Local status: http://127.0.0.1:4318/ui'
    & $client run --profile web-codex --profile-dir $profileDir
} finally {
    $env:CONTROL_PLANE_API_KEY = $existingKey
    if ($keyPtr -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPtr) }
    if ($keySecure) { $keySecure.Dispose() }
}
