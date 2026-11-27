# Dreikanter Camera 1.0

> 一台安静的相机，一间只属于你的暗房。
>
> 本地优先 · 无账号 · 无上传 · 无生成式模型 · MIT

![Dreikanter Camera — 显影工作台](shots/desktop-develop.png)

Dreikanter Camera 是一个**极小、极快、离线可用**的摄影显影台。它不替你“创作”，也不向云端发送任何像素：把照片拖进来，用光线、颜色、颗粒和一整套可调的显影工具把它做完。

v1.0 提供 **Windows EXE、Android APK 和浏览器/PWA 三种形态**。界面用系统字体与 1px 线构成，没有渐变堆叠、玻璃拟态、夸张圆角或模板化文案。

---

## 1.0 的能力

### 显影
- WebGL2 实时预览，所有调整非破坏性。
- 曝光、对比、高光、阴影、白点、黑点、色温、色调。
- 饱和度、自然饱和度、8 分区 HSL（色相 / 饱和 / 明度）。
- 清晰度、锐化、胶片颗粒、颗粒尺寸、高光光晕（halation）、暗角、镜头畸变。
- 实时直方图、高光 / 阴影溢出提示、按住 `\` 查看原图。
- 完整撤销 / 重做、复制 / 粘贴调整。
- 每张照片独立编辑状态；切换照片后自动保存。

### Dreikanter 三面相机
- `D-01 Feld`、`D-02 See`、`D-03 Nacht` 三个内置相机性格。
- 阴影面 / 中调面 / 高光面分别调整色相与饱和度；可调切分、扩散、边棱、折射、褪色。
- 三面结构图实时显示，也可以存成整体外观。
- 三面引擎 + 3D LUT + 颗粒/光晕，是本应用的“胶片”部分。

### 3D LUT 与外观
- 导入 `.cube` 3D LUT（含 `DOMAIN_MIN / DOMAIN_MAX` 重采样）。
- 5 个内置自制 LUT：Feld / See / Nacht / Papier / Graphit。
- LUT 强度可调；自定义 LUT 只在本机保存。
- **烘焙当前外观**为 33³ `.cube`（把当前颜色管线写成查找表）。
- 7 个内置外观 + 自定义外观的 JSON 导入 / 导出。

### 相机
- 浏览器 / Android WebView 相机：实时套用当前外观，拍摄原片。
- 定时拍摄（2 / 5 / 10 秒）、构图网格、镜像预览、补光 / 曝光补偿（仅当设备暴露能力时）。
- 拍摄后保存原片，再在显影台里继续冲。

### 插件
- 插件是普通 ES Module，可以注册 **新的 GLSL 后期效果**与命令。
- 随包内置三个可开关的示例效果：**半调网点**、**灰尘与划痕**、**相纸边框**。
- 支持安装本地 `.js` 插件，效果参数自动生成滑杆。
- 插件在页面权限内运行；只安装你信任的来源。详见 [docs/PLUGINS.md](docs/PLUGINS.md)。

### 工作流与界面
- 本机 IndexedDB 图库；拖放 / 多选导入；最近照片胶片条。
- 裁切：原图 / 1:1 / 4:5 / 3:2 / 16:9 / 9:16，旋转 90°、水平 / 垂直翻转、平移缩放。
- 导出 JPEG / PNG / WebP；长边可限制为 4096 / 2560 / 2048 / 1080 或保留原图；导出不带 EXIF。
- 键盘优先：命令面板 `Ctrl K`、单键工具、按住 `\` 看原图。
- 暗房 / 亮房主题、强调色、密度、面板宽度可调。
- PWA 可安装、离线打开；没有外部网络字体、分析脚本或追踪像素。

![Dreikanter 三面相机](shots/desktop-dreikanter.png)
![LUT 与查找表](shots/desktop-lut.png)
![移动端显影](shots/mobile-develop.png)

---

## 获取与打开

### Windows 10 / 11（EXE）
下载 [Dreikanter-Camera-1.0.0-win-x64.zip](https://github.com/Ansel-official/dreikanter-camera/releases/download/v1.0.0/Dreikanter-Camera-1.0.0-win-x64.zip)（2.2 MB）。

```text
Dreikanter Camera\
  ├─ Dreikanter Camera.exe
  ├─ app\
  ├─ data\webview2\
  └─ ...
```
解压后双击 `Dreikanter Camera.exe`。这是便携版，不需要安装 Node/Electron；使用系统 WebView2 运行时（Windows 10/11 一般自带）。数据默认保存在程序目录 `data\webview2\`，移动整个文件夹即可带走。已在本机 Windows 10 19045 上实际启动、载入示例并确认 WebGL2 渲染。

### Android（APK）
下载 [Dreikanter-Camera-1.0.0-android.apk](https://github.com/Ansel-official/dreikanter-camera/releases/download/v1.0.0/Dreikanter-Camera-1.0.0-android.apk)（2.56 MB）。

侧载安装，`minSdk 24 / targetSdk 34`。当前为调试签名构建，适合本地测试与自用；用于上架需要替换为你自己的签名。所有构建产物与 SHA256 见 [Releases](https://github.com/Ansel-official/dreikanter-camera/releases/tag/v1.0.0)。

> 当前构建环境没有连接 Android 真机/模拟器，APK 已完成 `aapt2` 打包、`zipalign` 和 `apksigner` 校验，但未做真机安装验证。相机、文件选择器与保存路径均为 Android WebView 标准实现。

### 浏览器 / PWA
```bash
node tools/serve.mjs 5177
# http://127.0.0.1:5177/
```
不需要 `npm install`。直接双击 `index.html` 也能看界面，但 `file://` 下 IndexedDB / Service Worker 受限，建议用本地服务器。

首次可以点「载入示例」；示例为三张公有领域照片（Tetons / Saguaro / Blue Marble）。

---

## 第一次使用

1. 拖入照片，或按 `O` 打开文件选择器。
2. 在右侧选择一个 LOOK，或从「光线」开始自己调。
3. 「三面」里挑一台 Dreikanter 相机；每个面都可以改颜色。
4. 「LUT」可以导入 `.cube`，或把当前颜色烘焙成 `.cube` 带走。
5. 按 `E` 导出；导出前自动用原始裁切区域重新渲染。

照片、调整、自定义 LUT、外观和插件都保存在本机。关闭应用/浏览器后再次打开会恢复上次的照片。

---

## 构建

### Windows EXE
要求：Windows + .NET Framework 4.x（`csc.exe`）+ WebView2 Runtime。
仓库已经包含编译所需的 WebView2 SDK 托管 DLL，不需要联网。
```powershell
powershell -ExecutionPolicy Bypass -File .\platform\desktop\build.ps1
# -> dist\win\Dreikanter Camera\Dreikanter Camera.exe
# -> dist\Dreikanter-Camera-1.0.0-win-x64.zip
```

外壳是 `platform/desktop/Program.cs`：约 250 行 C#，把本地 `app\` 映射为 `https://app.local`，因此 IndexedDB、Service Worker 和相机权限保持与网页一致；下载走保存对话框。

### Android APK
要求：JDK 17、Android SDK（`build-tools;34.0.0` + `platforms;android-34`）+ Windows PowerShell。不需要 Gradle。
```powershell
powershell -ExecutionPolicy Bypass -File .\platform\android\build.ps1 `
  -JavaHome E:\toolchain\jdk-17 `
  -Sdk E:\toolchain\android-sdk
# -> dist\android\Dreikanter-Camera-1.0.0-android.apk
```
外壳加载 `https://appassets.androidplatform.net/index.html`（本地拦截，等效安全上下文），并提供相机权限、文件选择器与“保存到相册/下载”的 JS 桥。相机能力取决于设备 WebView 与硬件。

### 测试
先运行静态服务器，再：
```bash
node tools/e2e.mjs
```
当前覆盖 29 项：载入、渲染、直方图、标签页、LUT、撤销/重做、插件、裁切与导出尺寸、`.cube` 烘焙、自动白平衡、外观保存、LUT 导入、插件安装/移除、文件导入、命令面板、主题、刷新持久化、窄屏无溢出，并检查控制台没有异常。

---

## 架构

```text
index.html             极简外壳
styles/app.css         设计系统（约 1,200 行）
js/main.js             启动 + 测试 API (window.DK)
js/ui/app.js           工作台、面板、状态、持久化
js/ui/actions.js       事件、弹窗、导出、插件/相机动作
js/core/gl.js          WebGL2 管线和插件着色器拼接
js/core/color.js       CPU 颜色管线 + 33³ LUT 烘焙
js/core/lut.js         .cube 解析、域重采样、3D 纹理数据
js/core/geometry.js    裁切/旋转/缩放/导出尺寸
js/core/db.js          IndexedDB
js/core/plugins.js     插件宿主
js/core/camera.js      实时相机
plugins/*.js           示例插件
luts/*.cube            自制内置 LUT
tools/make-assets.py   图标 + LUT 的确定性生成脚本
platform/desktop        WebView2 外壳
platform/android        WebView APK 外壳
```

没有构建步骤。浏览器直接加载原生 ES Modules；颜色处理在 GPU 上完成，`readPixels` 只用于直方图与导出。

---

## 设计原则

- **照片比界面重要**：没有全屏启动页、渐变卡片或装饰插画。
- **每个控件都有活干**：标签、数值、滑杆，双击复位。
- **本地优先**：没有云、没有登录、没有生成式模型、没有遥测。
- **可解释**：颜色管线是确定性的 GLSL；LUT 是标准 `.cube`；插件是普通 JS。
- **不把用户锁死**：外观 JSON、`.cube` 与原始 JPEG/PNG/WebP 都能带走。

---

## 已知边界

- 不支持 RAW / DNG 解码（浏览器原生只稳定支持 JPEG / PNG / WebP / AVIF）。
- 相机的手动曝光 / 补光由浏览器 `MediaTrackCapabilities` 决定；没有该能力的设备只显示可用项。
- 移动端为 WebView 外壳，成像质量受系统 WebView 与浏览器相机 API 限制；不是 Camera2 原生相机。
- APK 是调试签名，不上架应用商店。
- 没有云同步 / 账号 / 批量导出队列（后续版本方向）。
- 插件在页面权限内运行，没有独立沙箱；只安装可信 `.js`。

---

## 许可与致谢

软件以 **MIT License** 发布，见 [LICENSE](LICENSE)。

示例照片：
- Ansel Adams, *The Tetons and the Snake River* — U.S. National Archives，公有领域。
- NASA / Apollo 17, *The Blue Marble* — 公有领域。
- National Park Service, *Saguaro National Park at sunset* — 公有领域。

内置 LUT 由 `tools/make-assets.py` 确定性生成，不基于任何商用胶片扫描。
Windows WebView2 SDK DLL 归 Microsoft 所有，按 Microsoft 可再分发条款随外壳提供；详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

**Dreikanter Camera 1.0.0** · 2026 · 没有 AI 生成内容。
