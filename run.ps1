param(
    [int]$Top = 10,
    [int]$Days = 30,
    [switch]$NoLlm,
    [switch]$NoOpen,
    [switch]$Help
)

$ErrorActionPreference = "Stop"

if ($Help) {
    Write-Host "Usage: .\run.ps1 [-Top 10] [-Days 30] [-NoLlm] [-NoOpen] [-Help]"
    exit 0
}

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Error "Node.js (>= 22) was not found in PATH. Please install Node.js first."
    exit 1
}

$cliPath = Join-Path $PSScriptRoot "src\cli.mjs"
$cliArgs = @($cliPath, "--top", $Top, "--days", $Days)
if ($NoLlm) {
    $cliArgs += "--no-llm"
}

& $nodeCmd.Source @cliArgs
if ($LASTEXITCODE -ne 0) {
    Write-Error "Collection failed with exit code $LASTEXITCODE."
    exit $LASTEXITCODE
}

$indexPath = Join-Path $PSScriptRoot "docs\index.html"
if (-not $NoOpen -and (Test-Path $indexPath)) {
    Start-Process $indexPath
}
