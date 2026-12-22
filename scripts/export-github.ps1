param(
    [string]$Destination = ""
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Destination) {
    $Destination = Join-Path $env:TEMP 'ferro-ssh-github'
}

if (Test-Path $Destination) {
    Remove-Item $Destination -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $Destination | Out-Null

$excludeDirs = @(
    '.git',
    '.tools',
    'website',
    'node_modules',
    'dist',
    'release',
    'src-tauri\target',
    'src-tauri\gen'
)

function Copy-FilteredTree {
    param(
        [string]$Source,
        [string]$Target
    )
    New-Item -ItemType Directory -Force -Path $Target | Out-Null
    Get-ChildItem $Source -Force | ForEach-Object {
        $relative = $_.FullName.Substring($root.Length).TrimStart('\')
        if ($excludeDirs -contains $_.Name -or $excludeDirs -contains $relative) { return }
        if ($relative -eq 'docs\screenshots\feature-server-status.png') { return }
        $destinationPath = Join-Path $Target $_.Name
        if ($_.PSIsContainer) {
            Copy-FilteredTree -Source $_.FullName -Target $destinationPath
        } else {
            Copy-Item $_.FullName $destinationPath -Force
        }
    }
}

Copy-FilteredTree -Source $root -Target $Destination

$publicReadme = Join-Path $root 'packaging\github\README.md'
if (-not (Test-Path $publicReadme)) {
    throw "Public GitHub README was not found: $publicReadme"
}
Copy-Item $publicReadme (Join-Path $Destination 'README.md') -Force

$sensitive = Select-String -Path (Join-Path $Destination 'README.md') -Pattern 'cuishusen\.top|8\.134\.196\.197|Syzwan|FERRO_DEPLOY_PASSWORD' -SimpleMatch:$false
if ($sensitive) {
    throw "Public README still contains website or server details"
}

Write-Output $Destination
