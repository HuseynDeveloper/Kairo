$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$ReleaseDir = Join-Path $RootDir "release"
$StoreOutDir = Join-Path $ReleaseDir "microsoft-store"
$StagingDir = "D:\mintu-connect-target\msix_staging_120"

$SdkBinDir = "D:\.nuget\packages\microsoft.windows.sdk.buildtools\10.0.26100.1742\bin\10.0.26100.0\x64"
$MakeAppx = Join-Path $SdkBinDir "makeappx.exe"
$MakePri = Join-Path $SdkBinDir "makepri.exe"

$ExePath = Join-Path $ReleaseDir "Kairo.exe"
$ZipPath = Join-Path $ReleaseDir "Kairo-Windows-x64.zip"
$LogoSrc = Join-Path $RootDir "assets\kairo-logo.png"
$NodeSrc = (Get-Command node -ErrorAction SilentlyContinue).Source

$MsixName = "722PixelGroup.Kairo-PhonePCBridge_1.2.0.0_x64__844g808zq86em.msix"
$MsixOut = Join-Path $StoreOutDir $MsixName
$MsixReleaseCopy = Join-Path $ReleaseDir $MsixName

foreach ($req in @($MakeAppx, $MakePri, $ExePath, $LogoSrc)) {
    if (-not (Test-Path $req)) {
        throw "Required file missing: $req"
    }
}

New-Item -ItemType Directory -Force -Path $StoreOutDir | Out-Null
if (Test-Path $StagingDir) {
    Remove-Item -Recurse -Force $StagingDir
}
$AssetsDir = Join-Path $StagingDir "assets"
New-Item -ItemType Directory -Force -Path $AssetsDir | Out-Null

Add-Type -AssemblyName System.Drawing

function New-IconPng {
    param(
        [string]$SourcePath,
        [string]$DestPath,
        [int]$Width,
        [int]$Height,
        [double]$PaddingRatio = 0.08
    )
    $src = [System.Drawing.Image]::FromFile($SourcePath)
    $bmp = New-Object System.Drawing.Bitmap($Width, $Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    try {
        $g.Clear([System.Drawing.Color]::Transparent)
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality

        $minDim = [Math]::Min($Width, $Height)
        $drawSize = [int][Math]::Round($minDim * (1.0 - 2.0 * $PaddingRatio))
        if ($drawSize -lt 1) { $drawSize = $minDim }
        $x = [int][Math]::Floor(($Width - $drawSize) / 2.0)
        $y = [int][Math]::Floor(($Height - $drawSize) / 2.0)

        $g.DrawImage($src, (New-Object System.Drawing.Rectangle($x, $y, $drawSize, $drawSize)))
        $bmp.Save($DestPath, [System.Drawing.Imaging.ImageFormat]::Png)
    } finally {
        $g.Dispose()
        $bmp.Dispose()
        $src.Dispose()
    }
}

Write-Host "1. Generating MSIX Store tile assets..."
Copy-Item -Path $LogoSrc -Destination (Join-Path $AssetsDir "kairo-logo.png") -Force

$scaleSpecs = @(
    @{ Base = "StoreLogo";        W = 50;  H = 50;  Pad = 0.06 },
    @{ Base = "Square44x44Logo";  W = 44;  H = 44;  Pad = 0.05 },
    @{ Base = "Square71x71Logo";  W = 71;  H = 71;  Pad = 0.14 },
    @{ Base = "Square150x150Logo";W = 150; H = 150; Pad = 0.18 },
    @{ Base = "Square310x310Logo";W = 310; H = 310; Pad = 0.22 },
    @{ Base = "Wide310x150Logo";  W = 310; H = 150; Pad = 0.16 }
)

$scales = @(100, 125, 150, 200, 400)
foreach ($spec in $scaleSpecs) {
    foreach ($sc in $scales) {
        $w = [int][Math]::Round($spec.W * ($sc / 100.0))
        $h = [int][Math]::Round($spec.H * ($sc / 100.0))
        $outFile = Join-Path $AssetsDir "$($spec.Base).scale-$sc.png"
        New-IconPng -SourcePath $LogoSrc -DestPath $outFile -Width $w -Height $h -PaddingRatio $spec.Pad
    }
}

$targetSizes = @(16, 24, 32, 48, 256)
foreach ($ts in $targetSizes) {
    $f1 = Join-Path $AssetsDir "Square44x44Logo.targetsize-$ts.png"
    $f2 = Join-Path $AssetsDir "Square44x44Logo.targetsize-${ts}_altform-unplated.png"
    New-IconPng -SourcePath $LogoSrc -DestPath $f1 -Width $ts -Height $ts -PaddingRatio 0.04
    Copy-Item -Path $f1 -Destination $f2 -Force
}

# Also generate Partner Center Store listing assets (300x300 logo & 720x1080 poster)
$StoreLogo300 = Join-Path $StoreOutDir "Kairo-Store-Logo-300x300.png"
New-IconPng -SourcePath $LogoSrc -DestPath $StoreLogo300 -Width 300 -Height 300 -PaddingRatio 0.04

Write-Host "2. Generating 720x1080 Microsoft Store Poster Art..."
$PosterPath = Join-Path $StoreOutDir "Kairo-Store-Poster-720x1080.png"
$posterBmp = New-Object System.Drawing.Bitmap(720, 1080, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$pg = [System.Drawing.Graphics]::FromImage($posterBmp)
try {
    $pg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $pg.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $pg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic

    # Clean matte charcoal background with subtle top-to-bottom depth
    $bgRect = New-Object System.Drawing.Rectangle(0, 0, 720, 1080)
    $bgBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        $bgRect,
        [System.Drawing.Color]::FromArgb(255, 18, 20, 24),
        [System.Drawing.Color]::FromArgb(255, 11, 13, 17),
        90.0
    )
    $pg.FillRectangle($bgBrush, $bgRect)
    $bgBrush.Dispose()

    # Subtle blue brand radial glow behind logo
    $glowPath = New-Object System.Drawing.Drawing2D.GraphicsPath
    $glowPath.AddEllipse(110, 60, 500, 500)
    $glowBrush = New-Object System.Drawing.Drawing2D.PathGradientBrush($glowPath)
    $glowBrush.CenterColor = [System.Drawing.Color]::FromArgb(46, 10, 102, 255)
    $glowBrush.SurroundColors = @([System.Drawing.Color]::FromArgb(0, 10, 102, 255))
    $pg.FillPath($glowBrush, $glowPath)
    $glowBrush.Dispose()
    $glowPath.Dispose()

    # Centered crisp Kairo logo
    $logoImg = [System.Drawing.Image]::FromFile($LogoSrc)
    $pg.DrawImage($logoImg, (New-Object System.Drawing.Rectangle(250, 145, 220, 220)))
    $logoImg.Dispose()

    # Typography
    $sfCenter = New-Object System.Drawing.StringFormat
    $sfCenter.Alignment = [System.Drawing.StringAlignment]::Center

    $titleFont = New-Object System.Drawing.Font("Segoe UI Semibold", 56, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $subFont   = New-Object System.Drawing.Font("Segoe UI", 24, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $pillFont  = New-Object System.Drawing.Font("Segoe UI Semibold", 18, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
    $footFont  = New-Object System.Drawing.Font("Segoe UI", 16, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)

    $whiteBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 245, 245, 247))
    $mutedBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 161, 161, 170))
    $accentBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 96, 165, 250))

    $pg.DrawString("Kairo", $titleFont, $whiteBrush, (New-Object System.Drawing.RectangleF(40, 405, 640, 74)), $sfCenter)
    $pg.DrawString("Phone & PC Continuity Bridge", $subFont, $mutedBrush, (New-Object System.Drawing.RectangleF(40, 486, 640, 40)), $sfCenter)

    # Feature pills
    $features = @(
        "Remote Desktop & Live Audio",
        "Zero-Lag Webcam & File Sync",
        "Clipboard, SMS & Touchpad",
        "100% Local-First & Private"
    )
    $cardBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 28, 31, 38))
    $borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 48, 53, 64), 1.5)

    $y = 570
    foreach ($feat in $features) {
        $rect = New-Object System.Drawing.Rectangle(110, $y, 500, 62)
        $path = New-Object System.Drawing.Drawing2D.GraphicsPath
        $r = 12
        $path.AddArc($rect.X, $rect.Y, $r * 2, $r * 2, 180, 90)
        $path.AddArc($rect.Right - $r * 2, $rect.Y, $r * 2, $r * 2, 270, 90)
        $path.AddArc($rect.Right - $r * 2, $rect.Bottom - $r * 2, $r * 2, $r * 2, 0, 90)
        $path.AddArc($rect.X, $rect.Bottom - $r * 2, $r * 2, $r * 2, 90, 90)
        $path.CloseFigure()
        $pg.FillPath($cardBrush, $path)
        $pg.DrawPath($borderPen, $path)
        $path.Dispose()

        $ty = $y + 18
        $pg.DrawString($feat, $pillFont, $whiteBrush, (New-Object System.Drawing.RectangleF(110, $ty, 500, 32)), $sfCenter)
        $y += 78
    }

    $pg.DrawString("Open Source  |  25 Languages  |  Windows & Android", $footFont, $accentBrush, (New-Object System.Drawing.RectangleF(40, 945, 640, 30)), $sfCenter)
    $pg.DrawString("by PixelGroup", $footFont, $mutedBrush, (New-Object System.Drawing.RectangleF(40, 985, 640, 28)), $sfCenter)

    $posterBmp.Save($PosterPath, [System.Drawing.Imaging.ImageFormat]::Png)

    $titleFont.Dispose(); $subFont.Dispose(); $pillFont.Dispose(); $footFont.Dispose()
    $whiteBrush.Dispose(); $mutedBrush.Dispose(); $accentBrush.Dispose()
    $cardBrush.Dispose(); $borderPen.Dispose(); $sfCenter.Dispose()
} finally {
    $pg.Dispose()
    $posterBmp.Dispose()
}

Write-Host "3. Writing AppxManifest.xml..."
$manifestXml = @'
<?xml version="1.0" encoding="utf-8"?>
<Package
  xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
  xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
  xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
  IgnorableNamespaces="uap rescap">
  <Identity
    Name="722PixelGroup.Kairo-PhonePCBridge"
    Publisher="CN=653C0763-EC5C-4282-96A3-5ABAB83C3A6D"
    Version="1.2.0.0"
    ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName>Kairo - Phone &amp; PC Bridge</DisplayName>
    <PublisherDisplayName>PixelGroup</PublisherDisplayName>
    <Logo>assets\StoreLogo.png</Logo>
  </Properties>
  <Resources>
    <Resource Language="en-us" />
  </Resources>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.17763.0" MaxVersionTested="10.0.26100.0" />
  </Dependencies>
  <Applications>
    <Application
      Id="KairoApp"
      Executable="Kairo.exe"
      EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements
        DisplayName="Kairo - Phone &amp; PC Bridge"
        Description="Local-first Phone and PC continuity bridge with remote desktop, live audio, file transfer, SMS, and webcam."
        BackgroundColor="transparent"
        Square150x150Logo="assets\Square150x150Logo.png"
        Square44x44Logo="assets\Square44x44Logo.png">
        <uap:DefaultTile
          ShortName="Kairo"
          Wide310x150Logo="assets\Wide310x150Logo.png"
          Square310x310Logo="assets\Square310x310Logo.png"
          Square71x71Logo="assets\Square71x71Logo.png">
          <uap:ShowNameOnTiles>
            <uap:ShowOn Tile="square150x150Logo" />
            <uap:ShowOn Tile="wide310x150Logo" />
            <uap:ShowOn Tile="square310x310Logo" />
          </uap:ShowNameOnTiles>
        </uap:DefaultTile>
      </uap:VisualElements>
    </Application>
  </Applications>
  <Capabilities>
    <rescap:Capability Name="runFullTrust" />
  </Capabilities>
</Package>
'@
$manifestPath = Join-Path $StagingDir "AppxManifest.xml"
[System.IO.File]::WriteAllText($manifestPath, $manifestXml, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "4. Generating single unified resources.pri for Store scale/targetsize icons..."
$priConfig = "D:\mintu-connect-target\priconfig_kairo.xml"
& $MakePri createconfig /cf $priConfig /dq en-US /pv 10.0.0 /o
if ($LASTEXITCODE -ne 0) { throw "makepri createconfig failed with exit code $LASTEXITCODE" }

# Remove autoResourcePackage split rules so a single unified resources.pri is built for single-MSIX Store upload
$priXml = Get-Content -Path $priConfig -Raw
$priXml = [regex]::Replace($priXml, '(?s)<packaging>.*?</packaging>', '')
[System.IO.File]::WriteAllText($priConfig, $priXml, (New-Object System.Text.UTF8Encoding($false)))

& $MakePri new /pr $StagingDir /cf $priConfig /mn $manifestPath /of (Join-Path $StagingDir "resources.pri") /o
if ($LASTEXITCODE -ne 0) { throw "makepri new failed with exit code $LASTEXITCODE" }

Write-Host "5. Copying Kairo.exe, bundled Node runtime, and pc-host..."
Copy-Item -Path $ExePath -Destination (Join-Path $StagingDir "Kairo.exe") -Force

$RuntimeDir = Join-Path $StagingDir "runtime"
New-Item -ItemType Directory -Force -Path $RuntimeDir | Out-Null
if ($NodeSrc -and (Test-Path $NodeSrc)) {
    Copy-Item -Path $NodeSrc -Destination (Join-Path $RuntimeDir "node.exe") -Force
} else {
    throw "node.exe not found on PATH"
}

$PcHostDest = Join-Path $StagingDir "pc-host"
New-Item -ItemType Directory -Force -Path $PcHostDest | Out-Null
$pcHostFiles = @(
    "companion_pwa.mjs",
    "dashboard.mjs",
    "e2e_crypto.mjs",
    "i18n.mjs",
    "package.json",
    "package-lock.json",
    "server.mjs",
    "win_bridge.mjs"
)
foreach ($f in $pcHostFiles) {
    Copy-Item -Path (Join-Path $RootDir "pc-host\$f") -Destination (Join-Path $PcHostDest $f) -Force
}

# Copy only required production node_modules (qrcode + @fontsource/inter + their runtime deps)
$nmSrc = Join-Path $RootDir "pc-host\node_modules"
$nmDest = Join-Path $PcHostDest "node_modules"
New-Item -ItemType Directory -Force -Path $nmDest | Out-Null
Get-ChildItem -Path $nmSrc | Where-Object { $_.Name -ne ".bin" } | ForEach-Object {
    if ($_.Name -eq "@fontsource") {
        $fsDest = Join-Path $nmDest "@fontsource\inter"
        New-Item -ItemType Directory -Force -Path (Split-Path $fsDest) | Out-Null
        Copy-Item -Path (Join-Path $_.FullName "inter") -Destination $fsDest -Recurse -Force
    } elseif ($_.Name -ne ".package-lock.json") {
        Copy-Item -Path $_.FullName -Destination (Join-Path $nmDest $_.Name) -Recurse -Force
    }
}

Write-Host "6. Verifying staged Node.js runtime + pc-host syntax..."
& (Join-Path $RuntimeDir "node.exe") --check (Join-Path $PcHostDest "server.mjs")
if ($LASTEXITCODE -ne 0) { throw "Bundled node.exe syntax check failed" }

Write-Host "7. Packing MSIX with makeappx.exe..."
& $MakeAppx pack /d $StagingDir /p $MsixOut /o
if ($LASTEXITCODE -ne 0) { throw "makeappx pack failed with exit code $LASTEXITCODE" }

Copy-Item -Path $MsixOut -Destination $MsixReleaseCopy -Force

Write-Host "8. Auditing packed MSIX archive..."
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($MsixOut)
try {
    $names = @($zip.Entries | ForEach-Object { $_.FullName })
    $priFiles = @($names | Where-Object { $_ -like "*.pri" })
    $badFiles = @($names | Where-Object { $_ -match '\.mintu-config|test_protocol|resources\.scale-' })
    if ($priFiles.Count -ne 1 -or $priFiles[0] -ne "resources.pri") {
        throw "Unexpected PRI files in MSIX: $($priFiles -join ', ')"
    }
    if ($badFiles.Count -gt 0) {
        throw "Unexpected files in MSIX: $($badFiles -join ', ')"
    }
    $mustHave = @("AppxManifest.xml", "AppxBlockMap.xml", "resources.pri", "Kairo.exe", "runtime/node.exe", "pc-host/server.mjs", "assets/kairo-logo.png")
    foreach ($reqEntry in $mustHave) {
        if (-not ($names -contains $reqEntry)) {
            throw "Missing required MSIX entry: $reqEntry"
        }
    }
    Write-Host "  Audit PASSED: $($names.Count) entries, unified resources.pri verified, 0 forbidden files."
} finally {
    $zip.Dispose()
}

Remove-Item -Recurse -Force $StagingDir
Remove-Item -Force $priConfig -ErrorAction SilentlyContinue

$sha = (Get-FileHash -Path $MsixOut -Algorithm SHA256).Hash
$sizeMB = [Math]::Round((Get-Item $MsixOut).Length / 1MB, 2)

Write-Host ""
Write-Host "MSIX BUILD SUCCEEDED"
Write-Host "  Store Copy:   $MsixOut"
Write-Host "  Release Copy: $MsixReleaseCopy"
Write-Host "  Size:         $sizeMB MB"
Write-Host "  SHA256:       $sha"
Write-Host "  Logo 300x300: $StoreLogo300"
Write-Host "  Poster:       $PosterPath"
