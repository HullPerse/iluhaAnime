[CmdletBinding()]
param(
    [string]$RepoRoot,
    [string]$ResourceRoot
)

if (-not $RepoRoot) {
    $RepoRoot = Split-Path -Parent $PSScriptRoot
}

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$script:Checks = 0
$script:Failures = New-Object System.Collections.Generic.List[string]

function Pass([string]$Message) {
    $script:Checks++
    Write-Host "PASS  $Message"
}

function Fail([string]$Message) {
    $script:Checks++
    $script:Failures.Add($Message)
    Write-Host "FAIL  $Message" -ForegroundColor Red
}

function Check([bool]$Condition, [string]$Message) {
    if ($Condition) { Pass $Message } else { Fail $Message }
}

function Get-Sha256([string]$Path) {
    $stream = [System.IO.File]::OpenRead($Path)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    try {
        return [System.BitConverter]::ToString($sha.ComputeHash($stream)).Replace('-', '').ToLowerInvariant()
    }
    finally {
        $sha.Dispose()
        $stream.Dispose()
    }
}

function Get-PeMachine([string]$Path) {
    $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
    try {
        if ($stream.Length -lt 64) { return $null }
        $reader = New-Object System.IO.BinaryReader($stream)
        if ($reader.ReadUInt16() -ne 0x5A4D) { return $null }
        $stream.Position = 0x3C
        $peOffset = $reader.ReadInt32()
        if ($peOffset -lt 0 -or ($peOffset + 6) -gt $stream.Length) { return $null }
        $stream.Position = $peOffset
        if ($reader.ReadUInt32() -ne 0x00004550) { return $null }
        return $reader.ReadUInt16()
    }
    finally {
        $stream.Dispose()
    }
}

function Get-MapValue($Object, [string]$Name) {
    if ($null -eq $Object) { return $null }
    $property = $Object.PSObject.Properties | Where-Object { $_.Name -eq $Name } | Select-Object -First 1
    if ($null -eq $property) { return $null }
    return [string]$property.Value
}

function Get-JsonValue($Object, [string]$Name) {
    if ($null -eq $Object) { return $null }
    $property = $Object.PSObject.Properties | Where-Object { $_.Name -eq $Name } | Select-Object -First 1
    if ($null -eq $property) { return $null }
    return $property.Value
}

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class PackagingPreflightLoader {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr LoadLibraryExW(string lpLibFileName, IntPtr hFile, uint dwFlags);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool FreeLibrary(IntPtr hModule);
    [DllImport("kernel32.dll", CharSet = CharSet.Ansi, SetLastError = true)]
    public static extern IntPtr GetProcAddress(IntPtr hModule, string lpProcName);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern uint GetModuleFileNameW(IntPtr hModule, StringBuilder lpFilename, uint nSize);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    public delegate uint ApiVersionFn();
}
"@

$nativeExports = @(
    'mpv_client_api_version', 'mpv_create', 'mpv_initialize', 'mpv_terminate_destroy',
    'mpv_set_option_string', 'mpv_set_option', 'mpv_get_property', 'mpv_get_property_string',
    'mpv_set_property_string', 'mpv_free', 'mpv_command', 'mpv_command_async', 'mpv_request_log_messages',
    'mpv_observe_property', 'mpv_hook_add', 'mpv_hook_continue', 'mpv_wait_event',
    'mpv_set_wakeup_callback', 'mpv_render_context_create', 'mpv_render_context_update',
    'mpv_render_context_set_update_callback', 'mpv_render_context_render',
    'mpv_render_context_report_swap', 'mpv_render_context_free'
)

$nativeManifestPath = Join-Path $RepoRoot 'scripts/native-libmpv.manifest.json'
$nativeManifestError = $null
$nativeMeta = $null
try {
    if (-not (Test-Path -LiteralPath $nativeManifestPath -PathType Leaf)) {
        throw 'scripts/native-libmpv.manifest.json is missing'
    }
    $manifest = (Get-Content -Raw -LiteralPath $nativeManifestPath) | ConvertFrom-Json
    $manifestDll = Get-JsonValue $manifest 'dll'
    if ($null -eq $manifestDll) { throw 'dll section is missing' }
    $manifestName = [string](Get-JsonValue $manifestDll 'name')
    $manifestVersion = [string](Get-JsonValue $manifestDll 'version')
    $manifestApi = [string](Get-JsonValue $manifestDll 'apiVersion')
    $manifestHash = ([string](Get-JsonValue $manifestDll 'sha256')).ToLowerInvariant()
    $manifestSize = Get-JsonValue $manifestDll 'sizeBytes'
    $manifestSource = [string](Get-JsonValue $manifestDll 'sourcePath')
    $manifestResource = [string](Get-JsonValue $manifestDll 'resourcePath')
    if ($manifestName -ne 'libmpv-native-2.dll') { throw "dll.name must be 'libmpv-native-2.dll'" }
    if (-not $manifestVersion) { throw 'dll.version is missing' }
    if ($manifestApi -notmatch '^(\d+)\.(\d+)$') { throw 'dll.apiVersion must have major.minor format' }
    $apiParts = $manifestApi -split '\.'
    if ($manifestHash -notmatch '^[0-9a-f]{64}$') { throw 'dll.sha256 must be 64 hexadecimal characters' }
    if ($null -eq $manifestSize) { throw 'dll.sizeBytes is missing' }
    try { $manifestSizeInt = [int64]$manifestSize } catch { throw 'dll.sizeBytes must be a positive integer' }
    if ($manifestSizeInt -le 0 -or ([double]$manifestSize -ne [double]$manifestSizeInt)) { throw 'dll.sizeBytes must be a positive integer' }
    if ($manifestSource -ne 'src-tauri/lib/native-player/libmpv-native-2.dll') { throw 'dll.sourcePath does not match the native runtime path' }
    if ($manifestResource -ne 'lib/native-player/libmpv-native-2.dll') { throw 'dll.resourcePath does not match the packaged resource path' }
    $nativeMeta = [pscustomobject]@{
        Name = $manifestName
        Version = $manifestVersion
        ApiVersion = $manifestApi
        MinApiMajor = [int]$apiParts[0]
        MinApiMinor = [int]$apiParts[1]
        Sha256 = $manifestHash
        SizeBytes = $manifestSizeInt
        SourcePath = $manifestSource
        ResourcePath = $manifestResource
    }
}
catch {
    $nativeManifestError = $_.Exception.Message
}

$nativeRelativePath = 'src-tauri/lib/native-player/libmpv-native-2.dll'
$nativeResourceRelative = 'lib/native-player/libmpv-native-2.dll'
$nativeExpectedSize = $null
$nativeSha256 = ''
$nativeLabel = 'native libmpv (manifest invalid)'
$nativeMinApiMajor = 0
$nativeMinApiMinor = 0
$nativeCheckApi = $false
if ($null -ne $nativeMeta) {
    $nativeRelativePath = $nativeMeta.SourcePath
    $nativeResourceRelative = $nativeMeta.ResourcePath
    $nativeExpectedSize = $nativeMeta.SizeBytes
    $nativeSha256 = $nativeMeta.Sha256
    $nativeLabel = "native libmpv $($nativeMeta.Version) (API $($nativeMeta.ApiVersion))"
    $nativeMinApiMajor = $nativeMeta.MinApiMajor
    $nativeMinApiMinor = $nativeMeta.MinApiMinor
    $nativeCheckApi = $true
}

$dllSpecs = @(
    @{
        RelativePath = 'src-tauri/lib/libmpv-2.dll'
        ExpectedSize = $null
        Sha256 = 'b3c760c9b19b8f7d8ee1cd9278f1b3460cd00ce4c0542079ba3b86e9f249862b'
        Label = 'legacy libmpv 2.5'
        Exports = @('mpv_client_api_version', 'mpv_create', 'mpv_initialize', 'mpv_terminate_destroy')
        CheckApi = $true
        MinApiMajor = 2
        MinApiMinor = 5
        ResourceRelative = 'lib/libmpv-2.dll'
        ManifestBacked = $false
    },
    @{
        RelativePath = 'src-tauri/lib/libmpv-wrapper.dll'
        ExpectedSize = $null
        Sha256 = '0d5adead5f175c55e0790a80924ec0a2636f72e3675c79a6d9d9568b2ed2384a'
        Label = 'legacy libmpv wrapper'
        Exports = @(
            'mpv_wrapper_create', 'mpv_wrapper_destroy', 'mpv_wrapper_command',
            'mpv_wrapper_set_property', 'mpv_wrapper_get_property', 'mpv_wrapper_free'
        )
        CheckApi = $false
        MinApiMajor = 0
        MinApiMinor = 0
        ResourceRelative = 'lib/libmpv-wrapper.dll'
        ManifestBacked = $false
    },
    @{
        RelativePath = $nativeRelativePath
        ExpectedSize = $nativeExpectedSize
        Sha256 = $nativeSha256
        Label = $nativeLabel
        Exports = $nativeExports
        CheckApi = $nativeCheckApi
        MinApiMajor = $nativeMinApiMajor
        MinApiMinor = $nativeMinApiMinor
        ResourceRelative = $nativeResourceRelative
        ManifestBacked = $true
    }
)

$noticeFiles = @(
    'src-tauri/lib/native-player/LICENSE.LGPL',
    'src-tauri/lib/native-player/COPYING.LGPLv3',
    'src-tauri/lib/native-player/third.party.notice.md',
    'src-tauri/lib/native-player/build-details.md'
)

Write-Host "Repository: $RepoRoot"
if ($null -ne $nativeMeta) {
    Pass "native libmpv manifest pins version $($nativeMeta.Version), size $($nativeMeta.SizeBytes) bytes, SHA-256 $($nativeMeta.Sha256)"
}
else {
    Fail "native libmpv manifest is invalid: $nativeManifestError"
}
$repoConfig = Join-Path $RepoRoot 'src-tauri/tauri.conf.json'
$config = $null
try {
    $configText = Get-Content -Raw -LiteralPath $repoConfig
    $config = $configText | ConvertFrom-Json
    Check (-not ($configText -match '(?<![A-Za-z])[A-Za-z]:[\\/]')) 'tauri.conf.json contains no absolute development paths'
}
catch {
    Fail "tauri.conf.json cannot be read as JSON: $($_.Exception.Message)"
}

if ($null -ne $config) {
    Check ([bool]$config.bundle.active) 'bundle.active is true'
    $targets = @($config.bundle.targets) | ForEach-Object { [string]$_ }
    Check (($targets -contains 'msi') -or ($targets -contains 'all')) 'bundle.targets includes msi'
    Check ([bool]$config.bundle.createUpdaterArtifacts) 'bundle.createUpdaterArtifacts is true'
    Check ((Get-MapValue $config.bundle.resources 'resources/shaders/*.glsl') -eq 'shaders/') 'shader resources map to shaders/'
    Check ((Get-MapValue $config.bundle.resources 'lib/*.dll') -eq 'lib/') 'legacy DLL resources map to lib/'
    Check ((Get-MapValue $config.bundle.resources 'lib/native-player/*') -eq 'lib/native-player/') 'native player resources map to lib/native-player/'

    $packageJson = Get-Content -Raw -LiteralPath (Join-Path $RepoRoot 'package.json') | ConvertFrom-Json
    $cargoText = Get-Content -Raw -LiteralPath (Join-Path $RepoRoot 'src-tauri/Cargo.toml')
    $cargoVersion = $null
    if ($cargoText -match '(?ms)^\[package\].*?^version\s*=\s*"([^"]+)"') { $cargoVersion = $Matches[1] }
    Check (($packageJson.version -eq $cargoVersion) -and ($cargoVersion -eq [string]$config.version)) 'package.json, Cargo.toml and tauri.conf.json versions match'
}

$nativeSource = Get-Content -Raw -LiteralPath (Join-Path $RepoRoot 'src-tauri/src/player/native.rs')
Check ($nativeSource.Contains('lib/native-player/libmpv-native-2.dll')) 'native runtime path uses libmpv-native-2.dll'
Check (-not $nativeSource.Contains('lib/native-player/libmpv-2.dll')) 'native runtime path does not use the legacy basename'

$buildScript = Get-Content -Raw -LiteralPath (Join-Path $RepoRoot 'src-tauri/build.rs')
Check (($buildScript -match 'is_dir\(\)') -and ($buildScript -match 'PROFILE')) 'build.rs recursively stages lib/ for the active profile'

$pluginLoader = Get-Content -Raw -LiteralPath (Join-Path $RepoRoot 'src-tauri/vendor/tauri-plugin-libmpv/src/desktop.rs')
Check (($pluginLoader -match 'path\.is_file\(\)') -and ($pluginLoader -notmatch 'unwrap_or_else\(\|\| lib_name\.to_string\(\)\)')) 'legacy wrapper loader rejects a missing packaged DLL instead of searching the system'

$shaderDir = Join-Path $RepoRoot 'src-tauri/resources/shaders'
$shaders = @(Get-ChildItem -LiteralPath $shaderDir -Filter '*.glsl' -File -ErrorAction SilentlyContinue)
Check (($shaders.Count -gt 0) -and (Test-Path -LiteralPath (Join-Path $shaderDir 'Anime4K_Clamp_Highlights.glsl') -PathType Leaf)) "bundled shaders are present ($($shaders.Count) files)"

foreach ($relative in $noticeFiles) {
    $path = Join-Path $RepoRoot $relative
    $present = Test-Path -LiteralPath $path -PathType Leaf
    $nonEmpty = $false
    if ($present) { $nonEmpty = (Get-Item -LiteralPath $path).Length -gt 100 }
    Check ($present -and $nonEmpty) "license/notice file present and non-empty: $relative"
}

$loadFlags = [uint32]0x00000900
$loaded = New-Object System.Collections.Generic.List[object]
try {
    foreach ($spec in $dllSpecs) {
        $relative = $spec.RelativePath
        $full = Join-Path $RepoRoot $relative
        if (-not (Test-Path -LiteralPath $full -PathType Leaf)) {
            $hint = ''
            if ($spec.ManifestBacked) {
                $hint = " Run 'bun run fetch:native-libs' or pass -SourcePath to scripts/fetch-native-libmpv.ps1."
            }
            Fail "missing required binary: $relative.$hint"
            continue
        }
        if (-not $spec.Sha256) {
            Fail "$relative SHA-256 cannot be verified: scripts/native-libmpv.manifest.json is invalid"
            continue
        }
        if ($null -ne $spec.ExpectedSize) {
            $actualSize = [int64](Get-Item -LiteralPath $full).Length
            $sizeMatches = $actualSize -eq [int64]$spec.ExpectedSize
            Check $sizeMatches "$relative size matches pinned $($spec.ExpectedSize) bytes ($($spec.Label)); found $actualSize bytes"
            if (-not $sizeMatches) { continue }
        }
        $hashMatches = (Get-Sha256 $full) -eq $spec.Sha256
        Check $hashMatches "$relative SHA-256 matches pinned $($spec.Label)"
        if (-not $hashMatches) { continue }
        $isX64 = (Get-PeMachine $full) -eq 0x8664
        Check $isX64 "$relative is an x64 PE image"
        if (-not $isX64) { continue }

        $fullPath = [System.IO.Path]::GetFullPath($full)
        $handle = [PackagingPreflightLoader]::LoadLibraryExW($fullPath, [IntPtr]::Zero, $loadFlags)
        if ($handle -eq [IntPtr]::Zero) {
            $errorCode = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
            Fail "$relative failed to load with safe search flags (Win32 error $errorCode)"
            continue
        }
        $loaded.Add(@{ Handle = $handle; Spec = $spec; Path = $fullPath })

        $modulePath = New-Object System.Text.StringBuilder 1024
        [void][PackagingPreflightLoader]::GetModuleFileNameW($handle, $modulePath, [uint32]$modulePath.Capacity)
        Check ($modulePath.ToString().ToLowerInvariant() -eq $fullPath.ToLowerInvariant()) "$relative loaded from its own absolute path"

        $missingExports = @()
        foreach ($exportName in $spec.Exports) {
            if ([PackagingPreflightLoader]::GetProcAddress($handle, $exportName) -eq [IntPtr]::Zero) {
                $missingExports += $exportName
            }
        }
        Check ($missingExports.Count -eq 0) "$relative exports required symbols (missing: $($missingExports -join ', '))"

        if ($spec.CheckApi) {
            $procedure = [PackagingPreflightLoader]::GetProcAddress($handle, 'mpv_client_api_version')
            if ($procedure -eq [IntPtr]::Zero) {
                Fail "$relative has no mpv_client_api_version export"
            }
            else {
                $fn = [Runtime.InteropServices.Marshal]::GetDelegateForFunctionPointer($procedure, [type][PackagingPreflightLoader+ApiVersionFn])
                [uint32]$version = $fn.Invoke()
                $major = $version -shr 16
                $minor = $version -band 0xffff
                Check (($major -eq $spec.MinApiMajor) -and ($minor -ge $spec.MinApiMinor)) "$relative API version $major.$minor meets $($spec.MinApiMajor).$($spec.MinApiMinor)+"
            }
        }
    }
}
finally {
    for ($index = $loaded.Count - 1; $index -ge 0; $index--) {
        [void][PackagingPreflightLoader]::FreeLibrary($loaded[$index].Handle)
    }
}

if ($ResourceRoot) {
    $resolvedRoot = $null
    try { $resolvedRoot = (Resolve-Path -LiteralPath $ResourceRoot).Path }
    catch { Fail "ResourceRoot does not exist: $ResourceRoot" }

    if ($null -ne $resolvedRoot) {
        foreach ($spec in $dllSpecs) {
            $builtPath = Join-Path $resolvedRoot $spec.ResourceRelative
            if (-not (Test-Path -LiteralPath $builtPath -PathType Leaf)) {
                Fail "built resource is missing: $($spec.ResourceRelative)"
                continue
            }
            Check ((Get-Sha256 $builtPath) -eq $spec.Sha256) "built resource matches pinned hash: $($spec.ResourceRelative)"
        }
        foreach ($relative in @(
            'lib/native-player/LICENSE.LGPL', 'lib/native-player/COPYING.LGPLv3',
            'lib/native-player/third.party.notice.md', 'lib/native-player/build-details.md',
            'shaders/Anime4K_Clamp_Highlights.glsl'
        )) {
            Check (Test-Path -LiteralPath (Join-Path $resolvedRoot $relative) -PathType Leaf) "built resource is present: $relative"
        }
    }
}

if ($script:Failures.Count -gt 0) {
    Write-Host ""
    Write-Host "Packaging preflight FAILED: $($script:Failures.Count) of $($script:Checks) checks failed." -ForegroundColor Red
    exit 1
}
Write-Host ""
Write-Host "Packaging preflight PASSED: $($script:Checks) checks." -ForegroundColor Green
exit 0
