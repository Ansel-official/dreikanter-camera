# Dreikanter Camera - portable Windows build (WebView2, no Electron)
# Usage: powershell -ExecutionPolicy Bypass -File .\platform\desktop\build.ps1
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$root = Split-Path -Parent (Split-Path -Parent $here)
$out = Join-Path $root 'dist\win\Dreikanter Camera'
$zip = Join-Path $root 'dist\Dreikanter-Camera-1.0.0-win-x64.zip'
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
$lib = Join-Path $here 'lib'

if (-not (Test-Path $csc)) { throw "找不到 csc.exe：$csc" }
foreach ($dll in @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')) {
    if (-not (Test-Path (Join-Path $lib $dll))) { throw "缺少 WebView2 SDK 文件：$dll" }
}

if (Test-Path $out) { Remove-Item $out -Recurse -Force }
New-Item -ItemType Directory -Force $out, (Join-Path $out 'app'), (Join-Path $out 'data\webview2') | Out-Null
Set-Content (Join-Path $out 'data\webview2\.keep') 'Dreikanter Camera keeps its local WebView2 profile here so the app is portable.' -Encoding UTF8

Write-Host '[1/4] 编译 WebView2 外壳' -ForegroundColor Cyan
& $csc /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 `
    "/out:$out\Dreikanter Camera.exe" `
    "/win32icon:$root\icons\app.ico" `
    /r:System.Windows.Forms.dll /r:System.Drawing.dll `
    "/r:$lib\Microsoft.Web.WebView2.Core.dll" `
    "/r:$lib\Microsoft.Web.WebView2.WinForms.dll" `
    (Join-Path $here 'Program.cs')
if ($LASTEXITCODE -ne 0) { throw 'C# 编译失败' }

Write-Host '[2/4] 复制 WebView2 运行时' -ForegroundColor Cyan
foreach ($dll in @('Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll')) {
    Copy-Item (Join-Path $lib $dll) $out -Force
}

Write-Host '[3/4] 同步网页资源' -ForegroundColor Cyan
$app = Join-Path $out 'app'
foreach ($item in @('index.html', 'manifest.webmanifest', 'sw.js', 'styles', 'js', 'icons', 'demo', 'luts', 'plugins', 'LICENSE', 'README.md', 'docs')) {
    $src = Join-Path $root $item
    if (Test-Path $src) { Copy-Item $src $app -Recurse -Force }
}
$readme = @'
DREIKANTER CAMERA 1.0
=====================

绿色便携版：解压后双击 "Dreikanter Camera.exe"。
界面资源在 app\ 目录中，WebView2 运行时由 Windows 提供。
照片、LUT、插件与调整记录只保存在本机。

右键或 Ctrl+Z 等快捷键在应用内可用。
开源协议：MIT。示例照片为公有领域，详见 app\docs\PLACES.md。
'@
$readme | Set-Content (Join-Path $out 'READ ME.txt') -Encoding UTF8

$files = Get-ChildItem $out -Recurse -File
$total = ($files | Measure-Object Length -Sum).Sum
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path $out -DestinationPath $zip -CompressionLevel Optimal
$zipMB = [math]::Round((Get-Item $zip).Length / 1MB, 2)
$rawMB = [math]::Round($total / 1MB, 2)
Write-Host ("[4/4] 打包：{0}（ZIP {1} MB / 解压 {2} MB）" -f $zip, $zipMB, $rawMB) -ForegroundColor Cyan
Write-Host "完成：$zip" -ForegroundColor Green
