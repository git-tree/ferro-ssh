param(
    [switch]$Dev,
    [switch]$NoInstall
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

# On this development machine the Rust MSVC toolchain and portable MSVC/SDK
# live under .tools (ignored by git). On a normal machine with the standard
# Rust + Visual Studio Build Tools prerequisites installed this file is absent
# and the system toolchains are used unchanged.
$localEnv = Join-Path $root '.tools\env.ps1'
if (Test-Path $localEnv) {
    . $localEnv
}

$pnpmCommand = Get-Command pnpm.cmd -ErrorAction SilentlyContinue
if (-not $pnpmCommand) {
    $pnpmCommand = Get-Command pnpm -ErrorAction SilentlyContinue
}
if (-not $pnpmCommand) {
    throw 'pnpm was not found. Install Node.js 20+ and run "corepack enable".'
}

if (-not $NoInstall) {
    & $pnpmCommand.Source install
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

if ($Dev) {
    & $pnpmCommand.Source tauri dev
} else {
    $signingKey = Join-Path $root '.tools\ferro-ssh-updater.key'
    if (-not $env:TAURI_SIGNING_PRIVATE_KEY) {
        if (-not (Test-Path $signingKey)) {
            throw "Updater signing key was not found. Set TAURI_SIGNING_PRIVATE_KEY or place the private key at $signingKey"
        }
        $env:TAURI_SIGNING_PRIVATE_KEY = $signingKey
    }
    if (-not $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD) {
        $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ''
    }
    & $pnpmCommand.Source tauri build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    $nsisDir = Join-Path $root 'src-tauri\target\release\bundle\nsis'
    $liteSetup = Get-ChildItem $nsisDir -Filter '*setup.exe' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $liteSetup) { throw 'Lightweight NSIS installer was not found' }
    $liteCopy = Join-Path $nsisDir 'Ferro-SSH-Setup-x64.exe'
    Copy-Item $liteSetup.FullName $liteCopy -Force
    if (Test-Path "$($liteSetup.FullName).sig") {
        Copy-Item "$($liteSetup.FullName).sig" "$liteCopy.sig" -Force
    }
    & $pnpmCommand.Source tauri build --bundles nsis --config 'src-tauri/tauri.offline.conf.json'
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    $fullSetup = Get-ChildItem $nsisDir -Filter '*setup.exe' |
        Where-Object { $_.Name -ne 'Ferro-SSH-Setup-x64.exe' } |
        Sort-Object LastWriteTime -Descending |
        Select-Object -First 1
    if (-not $fullSetup) { throw 'Full NSIS installer was not found' }
    $fullCopy = Join-Path $nsisDir 'Ferro-SSH-Full-Setup-x64.exe'
    Copy-Item $fullSetup.FullName $fullCopy -Force
    if (Test-Path "$($fullSetup.FullName).sig") {
        Copy-Item "$($fullSetup.FullName).sig" "$fullCopy.sig" -Force
    }
    & (Join-Path $PSScriptRoot 'write-update-manifest.ps1') -SetupPath $liteCopy
}
exit $LASTEXITCODE
