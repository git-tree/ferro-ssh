param(
    [string]$Notes = "修复问题并改进体验。",
    [string]$DownloadUrl = "",
    [string]$SetupPath = ""
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$tauriConf = Get-Content (Join-Path $root 'src-tauri\tauri.conf.json') -Raw | ConvertFrom-Json
$version = [string]$tauriConf.version
$nsisDir = Join-Path $root 'src-tauri\target\release\bundle\nsis'
if ($SetupPath) {
    $setup = Get-Item $SetupPath
} else {
    $stableLite = Join-Path $nsisDir 'Ferro-SSH-Setup-x64.exe'
    if (Test-Path $stableLite) {
        $setup = Get-Item $stableLite
    } else {
        $setup = Get-ChildItem $nsisDir -Filter '*setup.exe' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    }
}
if (-not $setup) {
    throw "NSIS installer was not found in $nsisDir"
}
$sigPath = "$($setup.FullName).sig"
if (-not (Test-Path $sigPath)) {
    throw "Updater signature was not found: $sigPath"
}

if (-not $DownloadUrl) {
    $DownloadUrl = "https://github.com/git-tree/ferro-ssh/releases/download/v$version/Ferro-SSH-Setup-x64.exe"
}

$signature = (Get-Content $sigPath -Raw).Trim()
$manifest = [ordered]@{
    version = $version
    notes = $Notes
    pub_date = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    platforms = [ordered]@{
        'windows-x86_64' = [ordered]@{
            signature = $signature
            url = $DownloadUrl
        }
    }
}

$json = ($manifest | ConvertTo-Json -Depth 6) + [Environment]::NewLine
$releaseDir = Join-Path $root 'release'
New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
$releaseManifest = Join-Path $releaseDir 'latest.json'
[System.IO.File]::WriteAllText($releaseManifest, $json)
Write-Output "Wrote $releaseManifest for version $version"

$stableSetup = Join-Path $releaseDir 'Ferro-SSH-Setup-x64.exe'
Copy-Item $setup.FullName $stableSetup -Force
Copy-Item $sigPath "$stableSetup.sig" -Force
Write-Output "Copied stable installer to $stableSetup"

$websiteDir = Join-Path $root 'website'
if (Test-Path $websiteDir) {
    $updateDir = Join-Path $websiteDir 'update'
    New-Item -ItemType Directory -Force -Path $updateDir | Out-Null
    $manifestPath = Join-Path $updateDir 'latest.json'
    [System.IO.File]::WriteAllText($manifestPath, $json)
    Write-Output "Wrote $manifestPath for version $version"

    $downloadDir = Join-Path $websiteDir 'download'
    New-Item -ItemType Directory -Force -Path $downloadDir | Out-Null
    Copy-Item $setup.FullName (Join-Path $downloadDir 'Ferro-SSH-Setup-x64.exe') -Force
    $fullSetup = Join-Path $nsisDir 'Ferro-SSH-Full-Setup-x64.exe'
    if (Test-Path $fullSetup) {
        Copy-Item $fullSetup (Join-Path $downloadDir 'Ferro-SSH-Full-Setup-x64.exe') -Force
    }
}
