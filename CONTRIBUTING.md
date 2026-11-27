# Contributing

谢谢你把时间花在这里。

## 运行

```bash
node tools/serve.mjs 5177
# http://127.0.0.1:5177/
```

不需要安装依赖。项目是原生 ES Modules + WebGL2；不要引入框架或打包器，除非先讨论清楚必要性和体积代价。

## 代码地图

| 路径 | 职责 |
|---|---|
| `js/core/gl.js` | 管线与 GLSL；改颜色逻辑时优先在这里 |
| `js/core/color.js` | CPU 管线，用于烘焙 .cube；须与 GLSL 尽量同步 |
| `js/ui/app.js` | 工作台结构、面板、状态与持久化 |
| `js/ui/actions.js` | 事件、弹窗、导出、相机/插件动作 |
| `styles/app.css` | 设计系统；遵循现有变量与密度 |
| `plugins/` | 插件示例；API 见 docs/PLUGINS.md |
| `luts/` | 由 tools/make-assets.py 生成，不需要手改 |

## 提交前

```bash
node tools/e2e.mjs
```

- 新增视觉/交互时，请同时检查 1600×1000 与 390×844 两个视口。
- 颜色相关改动请对比「原图」与导出结果；不要只看预览。
- 不要添加外部字体、分析脚本、遥测或要求账号的服务。
- 不要用 AI 生成的大段装饰文案；界面文案应短、具体、可操作。

## 代码风格

- 2 空格缩进，原生 ES modules，分号保留。
- 命名直白：`renderLight`、`openExport`、`rebuildGeometry`。
- UI 文案中文优先，技术标签可保留英文大写小字。
- 不引入依赖；如果需要第三方代码，请在 PR 里说明许可证。
- 新的颜色参数必须同时进入：
  1. `js/core/state.js` 的 `DEFAULTS`
  2. `js/core/gl.js` 的 shader uniform 与管线
  3. `js/core/color.js`（如果支持 LUT 烘焙）
  4. 面板控件与 e2e 检查

## 插件与 LUT

- 插件 API 变更需要更新 `docs/PLUGINS.md` 和 `CHANGELOG.md`。
- 内置 LUT 不要使用第三方商用 LUT；用 `tools/make-assets.py` 里的程序化变换。
- 示例照片只用公有领域 / 明确授权的素材，并在 `docs/PLACES.md` 记录来源。

## Commit

小型、单一的 commit。示例：

```text
fix(camera): keep live preview after device switch
feat(lut): resample non-unit DOMAIN_MIN/MAX
docs(plugin): document shader helper functions
```

## 许可

提交即表示你同意以 MIT License 贡献代码。
