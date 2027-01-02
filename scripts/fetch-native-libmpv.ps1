[CmdletBinding()]
param(
    [string]$RepoRoot,
    [string]$ManifestPath,
    [string]$SourcePath,
    [string]$ReleaseTag,
    [switch]$Offline
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

if (-not $RepoRoot) {
    $RepoRoot = Split-Path -Parent $PSScriptRoot
}
$RepoRoot = [System.IO.Path]::GetFullPath($RepoRoot)
if (-not $ManifestPath) {
    $ManifestPath = Join-Path $RepoRoot 'scripts/native-libmpv.manifest.json'
}

function Write-Status([string]$Message) {
    Write-Host "FETCH  $Message"
}

function Get-JsonValue($Object, [string]$Name) {
    if ($null -eq $Object) { return $null }
    $property = $Object.PSObject.Properties | Where-Object { $_.Name -eq $Name } | Select-Object -First 1
    if ($null -eq $property) { return $null }
    return $property.Value
}

function Get-RequiredString($Object, [string]$Name, [string]$Context) {
    $value = Get-JsonValue $Object $Name
    if (-not ($value -is [string]) -or [string]::IsNullOrWhiteSpace($value)) {
        throw "$Context is missing required string field '$Name'."
    }
    return $value.Trim()
}

function Get-RequiredSize($Object, [string]$Name, [string]$Context) {
    $value = Get-JsonValue $Object $Name
    if ($null -eq $value) { throw "$Context is missing required field '$Name'." }
    try { $number = [int64]$value } catch { throw "$Context field '$Name' must be a positive integer." }
    if ($number -le 0 -or ([double]$value -ne [double]$number)) {
        throw "$Context field '$Name' must be a positive integer."
    }
    return $number
}

function Read-Manifest([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        throw "Native libmpv manifest not found: $Path"
    }
    try {
        $manifest = (Get-Content -Raw -LiteralPath $Path) | ConvertFrom-Json
    }
    catch {
        throw "Native libmpv manifest is not valid JSON ($Path): $($_.Exception.Message)"
    }
    if ($null -eq $manifest) { throw "Native libmpv manifest is empty: $Path" }

    $schema = Get-JsonValue $manifest 'schemaVersion'
    if ($null -eq $schema -or [int]$schema -ne 1) {
        throw "Native libmpv manifest schemaVersion must be 1."
    }

    $dll = Get-JsonValue $manifest 'dll'
    if ($null -eq $dll) { throw "Native libmpv manifest is missing the 'dll' section." }
    $name = Get-RequiredString $dll 'name' 'Native libmpv manifest dll'
    if ($name -ne 'libmpv-native-2.dll') {
        throw "Native libmpv manifest dll.name must be 'libmpv-native-2.dll'."
    }
    $version = Get-RequiredString $dll 'version' 'Native libmpv manifest dll'
    $apiVersion = Get-RequiredString $dll 'apiVersion' 'Native libmpv manifest dll'
    if ($apiVersion -notmatch '^\d+\.\d+$') {
        throw "Native libmpv manifest dll.apiVersion must have major.minor format."
    }
    $sizeBytes = Get-RequiredSize $dll 'sizeBytes' 'Native libmpv manifest dll'
    $sha256 = (Get-RequiredString $dll 'sha256' 'Native libmpv manifest dll').ToLowerInvariant()
    if ($sha256 -notmatch '^[0-9a-f]{64}$') {
        throw "Native libmpv manifest dll.sha256 must be 64 hexadecimal characters."
    }
    $sourcePath = Get-RequiredString $dll 'sourcePath' 'Native libmpv manifest dll'
    $resourcePath = Get-RequiredString $dll 'resourcePath' 'Native libmpv manifest dll'
    if ($sourcePath -ne 'src-tauri/lib/native-player/libmpv-native-2.dll') {
        throw "Native libmpv manifest dll.sourcePath must be 'src-tauri/lib/native-player/libmpv-native-2.dll'."
    }
    if ($resourcePath -ne 'lib/native-player/libmpv-native-2.dll') {
        throw "Native libmpv manifest dll.resourcePath must be 'lib/native-player/libmpv-native-2.dll'."
    }

    $release = Get-JsonValue $manifest 'githubRelease'
    if ($null -eq $release) { throw "Native libmpv manifest is missing the 'githubRelease' section." }
    $repository = Get-RequiredString $release 'repository' 'Native libmpv manifest githubRelease'
    if ($repository -notmatch '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$') {
        throw "Native libmpv manifest githubRelease.repository must be in 'owner/repo' format."
    }
    $asset = Get-RequiredString $release 'asset' 'Native libmpv manifest githubRelease'
    if ($asset -ne $name) {
        throw "Native libmpv manifest githubRelease.asset must be '$name'."
    }
    $tagValue = Get-JsonValue $release 'tag'
    $tag = $null
    if ($null -ne $tagValue) {
        if (-not ($tagValue -is [string]) -or [string]::IsNullOrWhiteSpace($tagValue)) {
            throw "Native libmpv manifest githubRelease.tag must be null or a non-empty string."
        }
        $tag = $tagValue.Trim()
        if ($tag -notmatch '^[A-Za-z0-9._-]+$') {
            throw "Native libmpv manifest githubRelease.tag contains unsupported characters."
        }
    }

    return [pscustomobject]@{
        Name = $name
        Version = $version
        ApiVersion = $apiVersion
        SizeBytes = $sizeBytes
        Sha256 = $sha256
        SourcePath = $sourcePath
        ResourcePath = $resourcePath
        Repository = $repository
        Asset = $asset
        Tag = $tag
    }
}

function Get-Sha256([string]$Path) {
    $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
    try {
        $sha = [System.Security.Cryptography.SHA256]::Create()
        try {
            $hash = $sha.ComputeHash($stream)
            return ([System.BitConverter]::ToString($hash) -replace '-', '').ToLowerInvariant()
        }
        finally {
            $sha.Dispose()
        }
    }
    finally {
        $stream.Dispose()
    }
}

function Get-PeMachine([string]$Path) {
    $stream = [System.IO.File]::Open($Path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::Read)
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

function Test-DllFile([string]$Path, $Manifest) {
    if (-not (Test-Path -LiteralPath $Path)) {
        return [pscustomobject]@{ Ok = $false; Reason = 'missing'; Message = 'file not found' }
    }
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        return [pscustomobject]@{ Ok = $false; Reason = 'not-file'; Message = 'path is not a regular file' }
    }
    $item = Get-Item -LiteralPath $Path -Force
    $length = [int64]$item.Length
    if ($length -ne [int64]$Manifest.SizeBytes) {
        return [pscustomobject]@{
            Ok = $false
            Reason = 'size'
            Message = "size is $length bytes, expected $($Manifest.SizeBytes) bytes"
        }
    }
    $actualHash = Get-Sha256 $Path
    if ($actualHash -ne $Manifest.Sha256) {
        return [pscustomobject]@{
            Ok = $false
            Reason = 'sha256'
            Message = "SHA-256 is $actualHash, expected $($Manifest.Sha256)"
        }
    }
    $machine = Get-PeMachine $Path
    if ($machine -ne 0x8664) {
        if ($null -eq $machine) { $actualMachine = 'not a PE image' }
        else { $actualMachine = ('0x{0:X4}' -f $machine) }
        return [pscustomobject]@{
            Ok = $false
            Reason = 'pe'
            Message = "not an x64 PE image (machine: $actualMachine)"
        }
    }
    return [pscustomobject]@{ Ok = $true; Reason = 'ok'; Message = 'verified' }
}

function Install-Atomic([string]$TempPath, [string]$DestinationPath) {
    $directory = Split-Path -Parent $DestinationPath
    [void][System.IO.Directory]::CreateDirectory($directory)
    try {
        if ([System.IO.File]::Exists($DestinationPath)) {
            [System.IO.File]::Replace($TempPath, $DestinationPath, [System.Management.Automation.Language.NullString]::Value)
        }
        else {
            [System.IO.File]::Move($TempPath, $DestinationPath)
        }
    }
    catch {
        throw "Could not atomically install ${DestinationPath}: $($_.Exception.Message)"
    }
}

function Copy-VerifiedLocal([string]$SourceFullPath, [string]$DestinationPath, $Manifest) {
    $directory = Split-Path -Parent $DestinationPath
    [void][System.IO.Directory]::CreateDirectory($directory)
    $tempPath = Join-Path $directory ('.' + $Manifest.Name + '.' + [Guid]::NewGuid().ToString('N') + '.tmp')
    try {
        [System.IO.File]::Copy($SourceFullPath, $tempPath, $false)
        $copyCheck = Test-DllFile $tempPath $Manifest
        if (-not $copyCheck.Ok) {
            throw "Copied local DLL failed verification: $($copyCheck.Message)"
        }
        Install-Atomic $tempPath $DestinationPath
    }
    finally {
        if (Test-Path -LiteralPath $tempPath) {
            Remove-Item -LiteralPath $tempPath -Force -ErrorAction SilentlyContinue
        }
    }
}

function New-HttpClient([string]$Token, [int]$TimeoutMinutes) {
    try { Add-Type -AssemblyName System.Net.Http -ErrorAction Stop } catch {}
    $handler = New-Object System.Net.Http.HttpClientHandler
    $handler.AllowAutoRedirect = $true
    $client = New-Object -TypeName System.Net.Http.HttpClient -ArgumentList $handler
    $client.Timeout = [TimeSpan]::FromMinutes($TimeoutMinutes)
    $client.DefaultRequestHeaders.UserAgent.ParseAdd('iluhaAnime-native-libmpv-fetch/1')
    if ($Token) {
        $client.DefaultRequestHeaders.Authorization = New-Object -TypeName System.Net.Http.Headers.AuthenticationHeaderValue -ArgumentList 'Bearer', $Token
    }
    return [pscustomobject]@{ Client = $client; Handler = $handler }
}

function Get-ReleaseDownloadUrl([string]$Repository, [string]$Tag, [string]$AssetName, [string]$Token, [string]$DirectUrl) {
    if (-not $Token) {
        return [pscustomobject]@{ Url = $DirectUrl; Accept = $null }
    }

    $apiUrl = "https://api.github.com/repos/$Repository/releases/tags/$Tag"
    $http = New-HttpClient $Token 2
    try {
        $request = New-Object -TypeName System.Net.Http.HttpRequestMessage -ArgumentList ([System.Net.Http.HttpMethod]::Get), $apiUrl
        $request.Headers.Accept.ParseAdd('application/vnd.github+json')
        $response = $null
        try {
            $response = $http.Client.SendAsync($request).GetAwaiter().GetResult()
        }
        catch {
            $reason = $_.Exception.Message
            if ($_.Exception.InnerException) { $reason = $_.Exception.InnerException.Message }
            throw "Could not resolve the GitHub Release asset (offline or network error: $reason). Provide a verified local DLL with -SourcePath <path> or retry with network access."
        }
        try {
            $status = [int]$response.StatusCode
            if ($status -eq 404) {
                throw "GitHub Release tag '$Tag' was not found in $Repository (HTTP 404: $apiUrl). Publish the release asset or use -SourcePath <verified-dll>."
            }
            if ($status -eq 401 -or $status -eq 403) {
                throw "GitHub Release lookup was rejected (HTTP $status): $apiUrl. Check repository access or GITHUB_TOKEN; credentials are not logged."
            }
            if (-not $response.IsSuccessStatusCode) {
                throw "GitHub Release lookup failed (HTTP $status $($response.ReasonPhrase)): $apiUrl"
            }
            $json = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
            $release = $json | ConvertFrom-Json
            $assets = @(Get-JsonValue $release 'assets')
            $asset = $assets | Where-Object { (Get-JsonValue $_ 'name') -eq $AssetName } | Select-Object -First 1
            if ($null -eq $asset) {
                throw "GitHub Release '$Tag' has no asset named '$AssetName' in $Repository."
            }
            $assetUrl = [string](Get-JsonValue $asset 'url')
            if (-not $assetUrl.StartsWith('https://api.github.com/', [System.StringComparison]::OrdinalIgnoreCase)) {
                throw "GitHub API returned an unexpected asset URL for $AssetName."
            }
            return [pscustomobject]@{ Url = $assetUrl; Accept = 'application/octet-stream' }
        }
        finally {
            if ($null -ne $response) { $response.Dispose() }
        }
    }
    finally {
        $http.Client.Dispose()
        $http.Handler.Dispose()
    }
}

function Save-ReleaseAsset($Download, [string]$Token, [string]$DestinationPath, [int64]$ExpectedSize) {
    $http = New-HttpClient $Token 20
    try {
        $request = New-Object -TypeName System.Net.Http.HttpRequestMessage -ArgumentList ([System.Net.Http.HttpMethod]::Get), $Download.Url
        if ($Download.Accept) {
            $request.Headers.Accept.ParseAdd($Download.Accept)
        }
        $response = $null
        try {
            $response = $http.Client.SendAsync($request, [System.Net.Http.HttpCompletionOption]::ResponseHeadersRead).GetAwaiter().GetResult()
        }
        catch {
            $reason = $_.Exception.Message
            if ($_.Exception.InnerException) { $reason = $_.Exception.InnerException.Message }
            throw "Could not download the native libmpv DLL (offline or network error: $reason). Provide a verified local DLL with -SourcePath <path> or retry with network access."
        }
        try {
            $status = [int]$response.StatusCode
            if (-not $response.IsSuccessStatusCode) {
                if ($status -eq 404) {
                    throw "GitHub Release asset was not found (HTTP 404): $($Download.Url). Publish the pinned asset for this tag or use -SourcePath <verified-dll>."
                }
                if ($status -eq 401 -or $status -eq 403) {
                    throw "GitHub Release asset download was rejected (HTTP $status): $($Download.Url). Check repository access or GITHUB_TOKEN; credentials are not logged."
                }
                throw "GitHub Release asset download failed (HTTP $status $($response.ReasonPhrase)): $($Download.Url)"
            }
            $contentLength = $response.Content.Headers.ContentLength
            if ($null -ne $contentLength -and [int64]$contentLength -ne $ExpectedSize) {
                throw "GitHub Release asset has Content-Length $contentLength bytes, expected $ExpectedSize bytes."
            }
            $stream = $response.Content.ReadAsStreamAsync().GetAwaiter().GetResult()
            $file = $null
            try {
                $file = [System.IO.File]::Open($DestinationPath, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
                $buffer = New-Object byte[] 1048576
                [int64]$total = 0
                while ($true) {
                    $read = $stream.Read($buffer, 0, $buffer.Length)
                    if ($read -le 0) { break }
                    $total += $read
                    if ($total -gt $ExpectedSize) {
                        throw "GitHub Release asset is larger than expected $ExpectedSize bytes."
                    }
                    $file.Write($buffer, 0, $read)
                }
                if ($total -ne $ExpectedSize) {
                    throw "Downloaded $total bytes, expected $ExpectedSize bytes."
                }
            }
            finally {
                if ($null -ne $file) { $file.Dispose() }
                if ($null -ne $stream) { $stream.Dispose() }
            }
        }
        finally {
            if ($null -ne $response) { $response.Dispose() }
        }
    }
    finally {
        $http.Client.Dispose()
        $http.Handler.Dispose()
    }
}

function Invoke-Delivery {
    $manifest = Read-Manifest $ManifestPath
    $destination = Join-Path $RepoRoot $manifest.SourcePath
    $destinationFull = [System.IO.Path]::GetFullPath($destination)
    $repoPrefix = $RepoRoot.TrimEnd([System.IO.Path]::DirectorySeparatorChar, [System.IO.Path]::AltDirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
    if (-not $destinationFull.StartsWith($repoPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Manifest dll.sourcePath resolves outside the repository: $destinationFull"
    }

    $existing = Test-DllFile $destinationFull $manifest
    if ($existing.Ok) {
        Write-Status "$($manifest.SourcePath) is already present and verified (version $($manifest.Version), size $($manifest.SizeBytes) bytes, SHA-256 $($manifest.Sha256)). Skipping download."
        return
    }
    if ($existing.Reason -eq 'missing') {
        Write-Status "Native libmpv DLL is missing at $($manifest.SourcePath)."
    }
    else {
        Write-Status "Existing native libmpv DLL at $($manifest.SourcePath) is invalid: $($existing.Message)."
    }

    $localSource = $SourcePath
    if (-not $localSource) { $localSource = $env:ILUHA_NATIVE_LIBMPV_SOURCE }
    if ($localSource -and -not [string]::IsNullOrWhiteSpace($localSource)) {
        $localSource = $localSource.Trim()
        $sourceFull = [System.IO.Path]::GetFullPath($localSource)
        if (-not (Test-Path -LiteralPath $sourceFull -PathType Leaf)) {
            throw "Local native libmpv DLL not found: $sourceFull. Provide a verified DLL with -SourcePath <path> or ILUHA_NATIVE_LIBMPV_SOURCE."
        }
        $sourceCheck = Test-DllFile $sourceFull $manifest
        if (-not $sourceCheck.Ok) {
            throw "Local native libmpv DLL failed verification: $sourceFull ($($sourceCheck.Message)). Expected size $($manifest.SizeBytes) bytes and SHA-256 $($manifest.Sha256)."
        }
        Write-Status "Copying verified local DLL from $sourceFull..."
        Copy-VerifiedLocal $sourceFull $destinationFull $manifest
        $installed = Test-DllFile $destinationFull $manifest
        if (-not $installed.Ok) {
            throw "Installed native libmpv DLL failed verification: $($installed.Message)"
        }
        Write-Status "Installed verified $($manifest.SourcePath) (version $($manifest.Version), size $($manifest.SizeBytes) bytes, SHA-256 $($manifest.Sha256))."
        return
    }

    if ($Offline) {
        if ($existing.Reason -eq 'missing') {
            throw "Missing native libmpv DLL at $destinationFull and offline mode is enabled. Provide a verified local DLL with -SourcePath <path> (or ILUHA_NATIVE_LIBMPV_SOURCE), then run the fetch script again."
        }
        throw "Native libmpv DLL at $destinationFull is invalid ($($existing.Message)) and offline mode is enabled. Provide a verified local DLL with -SourcePath <path> to repair it."
    }

    $manifestTag = $manifest.Tag
    $paramTag = $null
    if ($ReleaseTag) {
        $paramTag = $ReleaseTag.Trim()
        if (-not $paramTag) { $paramTag = $null }
    }
    $envTagRaw = $env:ILUHA_NATIVE_LIBMPV_RELEASE_TAG
    $envTag = $null
    if ($envTagRaw) {
        $envTag = $envTagRaw.Trim()
        if (-not $envTag) { $envTag = $null }
    }
    foreach ($candidate in @(
        @{ Name = '-ReleaseTag'; Value = $paramTag },
        @{ Name = 'ILUHA_NATIVE_LIBMPV_RELEASE_TAG'; Value = $envTag }
    )) {
        if ($candidate.Value) {
            if ($candidate.Value -notmatch '^[A-Za-z0-9._-]+$') {
                throw "Invalid release tag supplied by $($candidate.Name): '$($candidate.Value)'."
            }
            if ($manifestTag -and $candidate.Value -ne $manifestTag) {
                throw "Manifest pins GitHub Release tag '$manifestTag'; refusing to override it with $($candidate.Name) '$($candidate.Value)'."
            }
        }
    }
    if ($paramTag -and $envTag -and $paramTag -ne $envTag) {
        throw "Conflicting release tags: -ReleaseTag '$paramTag' and ILUHA_NATIVE_LIBMPV_RELEASE_TAG '$envTag'."
    }
    $tag = $manifestTag
    if (-not $tag) { $tag = $paramTag }
    if (-not $tag) { $tag = $envTag }
    if (-not $tag) {
        throw "GitHub Release tag is not configured for libmpv-native-2.dll. Manifest githubRelease.tag is null; publish the pinned asset, then either set the tag in scripts/native-libmpv.manifest.json or pass -ReleaseTag <tag> / ILUHA_NATIVE_LIBMPV_RELEASE_TAG. For local builds, pass -SourcePath <verified-dll> or ILUHA_NATIVE_LIBMPV_SOURCE."
    }

    $token = $env:GITHUB_TOKEN
    if (-not $token) { $token = $env:ILUHA_GITHUB_TOKEN }
    if ($token) {
        $token = $token.Trim()
        if (-not $token) { $token = $null }
    }
    $directUrl = "https://github.com/$($manifest.Repository)/releases/download/$tag/$($manifest.Asset)"
    Write-Status "Resolving GitHub Release asset $($manifest.Asset) (tag $tag, repository $($manifest.Repository))..."
    $download = Get-ReleaseDownloadUrl $manifest.Repository $tag $manifest.Asset $token $directUrl
    Write-Status "Downloading pinned native libmpv DLL..."
    $tempDir = Split-Path -Parent $destinationFull
    [void][System.IO.Directory]::CreateDirectory($tempDir)
    $tempPath = Join-Path $tempDir ('.' + $manifest.Name + '.' + [Guid]::NewGuid().ToString('N') + '.tmp')
    try {
        Save-ReleaseAsset $download $token $tempPath $manifest.SizeBytes
        $downloaded = Test-DllFile $tempPath $manifest
        if (-not $downloaded.Ok) {
            throw "Downloaded native libmpv DLL failed verification: $($downloaded.Message)"
        }
        Install-Atomic $tempPath $destinationFull
    }
    finally {
        if (Test-Path -LiteralPath $tempPath) {
            Remove-Item -LiteralPath $tempPath -Force -ErrorAction SilentlyContinue
        }
    }
    $installed = Test-DllFile $destinationFull $manifest
    if (-not $installed.Ok) {
        throw "Installed native libmpv DLL failed verification: $($installed.Message)"
    }
    Write-Status "Installed verified $($manifest.SourcePath) (version $($manifest.Version), size $($manifest.SizeBytes) bytes, SHA-256 $($manifest.Sha256))."
}

try {
    Invoke-Delivery
    exit 0
}
catch {
    Write-Host ""
    Write-Host "FETCH ERROR  $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
