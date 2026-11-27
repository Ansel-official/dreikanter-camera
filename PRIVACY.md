# 隐私

Dreikanter Camera 是一个本地应用。

- 没有账号、登录、云同步或遥测。
- 没有生成式 AI、模型下载或远程推理。
- 照片、缩略图、编辑状态、LUT、外观和插件源码只保存在当前设备的本地存储中：
  - 浏览器 / PWA：IndexedDB + localStorage
  - Windows 便携版：程序目录 `data\webview2\`（若不可写则使用 `%LOCALAPPDATA%\Dreikanter Camera\`）
  - Android：应用私有存储 / WebView 的 IndexedDB
- 导出的照片由你选择保存位置；Windows 会弹保存对话框，Android 会保存到相册/下载。
- 应用不会主动发起网络请求；内置示例照片、LUT、插件都随包提供。
- 用户安装的第三方插件在页面权限内运行，可能自行联网；请只安装可信来源。
- 相机画面只在本地处理；拍摄的原片保存在本机图库。
- 示例照片是公有领域素材，详见 `docs/PLACES.md`。

如果你 fork 并加入云服务，请在这里说明清楚，并更新应用内文案。
