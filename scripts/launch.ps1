param([string]$Mode)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Split-Path $PSScriptRoot -Parent)
$cache = Join-Path $PWD 'build\bootstrap'
$deps = "$cache\deps"
$gdal = "$deps\Library"
$sdk = "$cache\fast-gdb-1.0.1-unified-Windows-AMD64"
$exe = "$PWD\build\launch\Release\fast-gdb-explorer.exe"
function Get-VerifiedFile($Uri,$Path,$Hash) {
    if (!(Test-Path -LiteralPath $Path) -or (Get-FileHash -LiteralPath $Path).Hash -ne $Hash) {
        curl.exe --retry 3 -fL $Uri -o $Path
        if ($LASTEXITCODE -or (Get-FileHash -LiteralPath $Path).Hash -ne $Hash) { throw "Download or checksum failed: $Uri" }
    }
}
if ($Mode -ne '--run-only') {
    Get-Command git.exe,tar.exe,curl.exe | Out-Null
    $vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
    if (!(Test-Path $vswhere) -or !(& $vswhere -products '*' -version '[17,18)' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath)) {
        throw 'Install Visual Studio 2022 C++ Desktop tools or use the portable package.'
    }
    New-Item -ItemType Directory -Force -Path $cache | Out-Null
    if (!(Test-Path "$deps\.ready")) {
        Get-VerifiedFile 'https://micro.mamba.pm/api/micromamba/win-64/2.3.3' "$cache\mamba.tar.bz2" 'df531329cb3dd59d93f569bb597c715cc8ac239144718b5c530ca325d5d2e42d'
        tar.exe -xjf "$cache\mamba.tar.bz2" -C $cache Library/bin/micromamba.exe
        if ($LASTEXITCODE) { throw 'micromamba extraction failed' }
        $env:MAMBA_ROOT_PREFIX = "$cache\mamba"
        & "$cache\Library\bin\micromamba.exe" create -y --no-rc -p $deps -c conda-forge 'libgdal-core=3.13.*' 'cmake=3.31.*'
        if ($LASTEXITCODE) { throw 'GDAL setup failed' }
        New-Item -ItemType File -Path "$deps\.ready" | Out-Null
    }
    if (!(Test-Path "$sdk\.ready")) {
        Get-VerifiedFile 'https://github.com/EdgarLQS/fast-gdb/releases/download/v1.0.1/fast-gdb-1.0.1-windows-x64-unified.zip' "$cache\sdk.zip" '06001ebebc11ef83ac77b6d866493cf4cca7e331c8b1281136592db998f7fa40'
        Expand-Archive -LiteralPath "$cache\sdk.zip" -DestinationPath $cache -Force
        New-Item -ItemType File -Path "$sdk\.ready" | Out-Null
    }
    & "$gdal\bin\cmake.exe" --preset windows-sdk -B build/launch "-DCMAKE_PREFIX_PATH=$sdk;$gdal" -DBUILD_TESTING=OFF -DFETCHCONTENT_UPDATES_DISCONNECTED=ON
    if ($LASTEXITCODE) { throw 'CMake configuration failed' }
    & "$gdal\bin\cmake.exe" --build build/launch --config Release --parallel 3
    if ($LASTEXITCODE) { throw 'Build failed' }
}
$env:PATH="$sdk\bin;$gdal\bin;$env:PATH"
if ($Mode -ne '--build-only') { Start-Process -FilePath $exe }
