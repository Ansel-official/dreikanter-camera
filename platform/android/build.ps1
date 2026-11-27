# =============================================================================
# Dreikanter Camera — dependency-free Android APK build
# Requires: JDK 17, Android SDK build-tools 34.0.0 + platforms/android-34.
# Usage:
#   powershell -ExecutionPolicy Bypass -File .\platform\android\build.ps1
#   ... -JavaHome D:\jdk -Sdk D:\android-sdk
# =============================================================================
param(
    [string]$JavaHome = 'E:\toolchain\jdk-17',
    [string]$Sdk = 'E:\toolchain\android-sdk',
    [string]$BuildTools = '34.0.0',
    [string]$Platform = 'android-34',
    [string]$Version = '1.0.0'
)

$ErrorActionPreference = 'Continue'
$here = $PSScriptRoot
$root = Split-Path -Parent (Split-Path -Parent $here)
$work = Join-Path $here 'build'
$assets = Join-Path $here 'assets'
$outDir = Join-Path $root 'dist\android'
$bt = Join-Path $Sdk "build-tools\$BuildTools"
$androidJar = Join-Path $Sdk "platforms\$Platform\android.jar"
$javac = Join-Path $JavaHome 'bin\javac.exe'
$keytool = Join-Path $JavaHome 'bin\keytool.exe'
$jar = Join-Path $JavaHome 'bin\jar.exe'

foreach ($p in @($bt, $androidJar, $javac, $keytool, $jar)) {
    if (-not (Test-Path $p)) { throw "缺少构建依赖：$p" }
}
$env:JAVA_HOME = $JavaHome
$env:PATH = "$JavaHome\bin;$env:PATH"

if (Test-Path $work) { Remove-Item $work -Recurse -Force }
New-Item -ItemType Directory -Force $work, "$work\gen", "$work\classes", "$work\dex", "$work\payload" | Out-Null

# --- 1. web assets -----------------------------------------------------------
if (Test-Path $assets) { Remove-Item $assets -Recurse -Force }
New-Item -ItemType Directory -Force $assets | Out-Null
foreach ($item in @('index.html', 'manifest.webmanifest', 'sw.js', 'styles', 'js', 'icons', 'demo', 'luts', 'plugins', 'LICENSE', 'docs')) {
    $src = Join-Path $root $item
    if (Test-Path $src) { Copy-Item $src $assets -Recurse -Force }
}
Write-Host '[1/8] assets 同步完成' -ForegroundColor Cyan

# --- 2. icon -----------------------------------------------------------------
$mip = Join-Path $here 'res\mipmap-xhdpi'
New-Item -ItemType Directory -Force $mip | Out-Null
$iconSrc = Join-Path $root 'icons\icon-192.png'
if (-not (Test-Path $iconSrc)) { throw "缺少图标：$iconSrc" }
Copy-Item $iconSrc (Join-Path $mip 'ic_launcher.png') -Force

# --- 3. resources ------------------------------------------------------------
& "$bt\aapt2.exe" compile --dir (Join-Path $here 'res') -o "$work\res.zip" 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile failed' }
Write-Host '[2/8] aapt2 compile' -ForegroundColor Cyan

$versionCode = 100
if ($Version -match '^(\d+)\.(\d+)') { $versionCode = [int]$Matches[1] * 100 + [int]$Matches[2] }
& "$bt\aapt2.exe" link -o "$work\base.apk" -I $androidJar `
    --version-code $versionCode --version-name $Version `
    --manifest (Join-Path $here 'AndroidManifest.xml') `
    -A $assets --java "$work\gen" "$work\res.zip" 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link failed' }
Write-Host '[3/8] aapt2 link' -ForegroundColor Cyan

# --- 4. javac ----------------------------------------------------------------
$javaFiles = @()
$javaFiles += Get-ChildItem (Join-Path $here 'src') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
$javaFiles += Get-ChildItem "$work\gen" -Recurse -Filter *.java | ForEach-Object { $_.FullName }
& $javac -source 8 -target 8 -bootclasspath $androidJar -encoding UTF-8 -nowarn -Xlint:none -d "$work\classes" $javaFiles 2>&1 | Out-Null
$classCount = (Get-ChildItem "$work\classes" -Recurse -Filter *.class -ErrorAction SilentlyContinue | Measure-Object).Count
if ($classCount -lt 1) { throw "javac produced no classes ($classCount)" }
Write-Host "[4/8] javac ($classCount classes)" -ForegroundColor Cyan

# --- 5. d8 -------------------------------------------------------------------
$classFiles = Get-ChildItem "$work\classes" -Recurse -Filter *.class | ForEach-Object { $_.FullName }
& "$bt\d8.bat" --lib $androidJar --min-api 24 --output "$work\dex" $classFiles 2>&1 | Out-Null
if (-not (Test-Path "$work\dex\classes.dex")) { throw 'd8 produced no classes.dex' }
Write-Host '[5/8] d8' -ForegroundColor Cyan

# --- 6. repack with stored resources (required by Android 11+) ----------------
& tar -xf "$work\base.apk" -C "$work\payload"
if ($LASTEXITCODE -ne 0) { throw 'unpack base.apk failed' }
Copy-Item "$work\dex\classes.dex" "$work\payload" -Force
& $jar cf0M "$work\unsigned.apk" -C "$work\payload" .
if ($LASTEXITCODE -ne 0 -or -not (Test-Path "$work\unsigned.apk")) { throw 'jar repack failed' }
Write-Host '[6/8] repack' -ForegroundColor Cyan

# --- 7. align & sign ---------------------------------------------------------
& "$bt\zipalign.exe" -f -p 4 "$work\unsigned.apk" "$work\aligned.apk" 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }

$ks = Join-Path $here 'debug.keystore'
if (-not (Test-Path $ks)) {
    & $keytool -genkeypair -keystore $ks -alias dreikanter -storepass dreikanter -keypass dreikanter `
        -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Dreikanter Camera,O=Dreikanter,C=CN' 2>&1 | Out-Null
    Write-Host '      generated debug.keystore' -ForegroundColor DarkGray
}
& "$bt\apksigner.bat" sign --ks $ks --ks-pass pass:dreikanter --key-pass pass:dreikanter `
    --min-sdk-version 24 --out "$work\app.apk" "$work\aligned.apk" 2>&1 | Out-Null
if (-not (Test-Path "$work\app.apk")) { throw 'apksigner failed' }

New-Item -ItemType Directory -Force $outDir | Out-Null
$final = Join-Path $outDir "Dreikanter-Camera-$Version-android.apk"
Copy-Item "$work\app.apk" $final -Force
Write-Host '[7/8] zipalign + sign' -ForegroundColor Cyan

# --- 8. verify ---------------------------------------------------------------
& "$bt\apksigner.bat" verify --verbose $final 2>&1 | Select-String 'Verified|v1 scheme|v2 scheme|v3 scheme' | ForEach-Object { Write-Host "      $_" -ForegroundColor DarkGray }
$size = [math]::Round((Get-Item $final).Length / 1MB, 2)
Write-Host "[8/8] APK: $final ($size MB)" -ForegroundColor Green
