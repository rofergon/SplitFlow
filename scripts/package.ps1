$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Add-Type -AssemblyName System.IO.Compression.FileSystem
function New-SplitFlowPackage($name, $folder, $files) {
    $path = Join-Path $root ("SplitFlow-" + $name + "-v3.zip")
    $temp = Join-Path ([System.IO.Path]::GetTempPath()) ([System.Guid]::NewGuid().ToString()+'.zip')
    $zip = [System.IO.Compression.ZipFile]::Open($temp, 'Create')
    try {
        foreach ($file in $files) {
            $source = Join-Path $root $file
            $destination = $folder + '/' + (Split-Path $file -Leaf)
            [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$source,$destination) | Out-Null
        }
    } finally { $zip.Dispose() }
    Move-Item -LiteralPath $temp -Destination $path -Force
    Write-Output $path
}
$wooFiles = @('woo/splitflow.php','woo/rules.php','woo/storefront.php','woo/horizon.php','woo/horizon.css')
if (Test-Path -LiteralPath (Join-Path $root 'woo/horizon.png') -PathType Leaf) {
    $wooFiles += 'woo/horizon.png'
}
New-SplitFlowPackage 'Woo' 'splitflow' $wooFiles
New-SplitFlowPackage 'TintaRaiz' 'splitflow-testnet' @('integrations/tintaraiz/splitflow-testnet.php','integrations/tintaraiz/checkout.js','woo/rules.php')
