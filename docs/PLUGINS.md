# 插件 API v1

Dreikanter Camera 的插件是**普通 ES Module**，打开应用时或安装时在页面内运行。它可以注册着色器效果和命令；效果会自动出现在「细节 / PLUGINS」中，参数会自动生成滑杆。

> **信任模型**：插件没有独立沙箱，拥有页面权限，可以发起网络请求、读取 DOM 或操作本地数据。只安装你信任的 `.js`。内置插件源码在 `plugins/`，可以直接审阅。

---

## 1. 最小插件

保存为 `plugins/my-plugin.js`（或从 UI「插件 → 安装 .js」导入）：

```js
export default function (api) {
  api.effect({
    id: 'warm-edge',
    name: '暖边',
    description: '把画面边缘往琥珀色推一点。',
    author: 'you',
    version: '1.0.0',
    enabledByDefault: false,
    controls: [
      { key: 'amount', label: '强度', min: 0, max: 1, step: 0.01, default: 0.2 },
    ],
    fragment: `
vec3 dk_warm_edge(vec3 c, vec2 uv) {
  float edge = smoothstep(0.35, 0.75, distance(uv, vec2(0.5)));
  vec3 warm = c * vec3(1.04, 1.0, 0.93);
  return mix(c, warm, edge * u_p_warm_edge_amount);
}
`,
  });
}
```

安装后，效果会与内置管线在同一 fragment shader 中编译；启用后，每帧调用。

---

## 2. `api.effect(definition)`

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `id` | string | 是 | 唯一 ID，小写字母/数字/连字符。会转为 GLSL 安全名。 |
| `name` | string | 是 | 显示名。同一插件默认用第一个效果名作为插件名。 |
| `description` | string | 否 | 显示在插件管理面板。 |
| `author` / `version` | string | 否 | 元信息。 |
| `enabledByDefault` | boolean | 否 | 新照片默认是否启用。 |
| `controls` | array | 否 | 滑杆参数，见下。 |
| `fragment` | string | 是 | GLSL ES 3.00 函数定义，必须包含 `vec3 dk_<safeId>(vec3 c, vec2 uv)`。 |

### `controls`

只支持 `float` 参数：

```js
{ key: 'amount', label: '强度', min: 0, max: 1, step: 0.01, default: 0.2 }
```

- `key` 必须是合法的 GLSL 标识符片段（`[a-z0-9_]`）。
- 每个参数在 shader 中自动以 `uniform float u_p_<safeId>_<key>;` 暴露。
- 效果本身有一个自动生成的 `u_p_<safeId>_enabled`，请勿自己声明。
- 参数值保存在每张照片的 `edit.plugins.<id>.values` 中；默认值来自 `default`。

### `fragment` 约束

- 语言是 **GLSL ES 3.00**（WebGL2）。
- 函数名必须是 `dk_<safeId>`，其中 `<safeId>` 是把 `id` 转小写、非字母数字替换为 `_` 的结果。例如 `print-frame` → `dk_print_frame`。
- 可直接使用主着色器的工具函数：
  - `float luma(vec3 c)`
  - `vec3 rgb2hsv(vec3 c)` / `vec3 hsv2rgb(vec3 c)`
  - `vec3 srgb2lin(vec3 c)` / `vec3 lin2srgb(vec3 c)`
  - `float hash21(vec2 p)` / `float grainNoise(vec2 p)`
  - `vec3 matte(vec3 c, float amount)`
- 可以使用 `uv`（0–1，左下角原点）和 `gl_FragCoord`。
- 可以使用 `u_source` / `u_output`（来源与输出像素尺寸）。
- 不要重新定义上面的辅助函数名；自己定义的 helper 请加插件前缀，避免冲突。
- 请不要在函数里采样 `u_image`（管线已经为当前像素采样过；如需邻域采样，应新增 uniform 或用纹理坐标，但当前 API 不暴露额外 sampler）。
- 函数应返回处理后的颜色；返回值会被 clamp 到 0–1。

### 效果执行顺序

- 注册顺序即渲染顺序。
- 每个效果在 LUT 与颗粒之后、溢出警告之前执行。
- 效果从 `edit.plugins[id].enabled` 读取开关；用户关掉后不会调用。

---

## 3. `api.command(definition)`

把命令注册到 `Ctrl K` 命令面板：

```js
api.command({
  id: 'warm-edge.toggle',
  name: '切换暖边',
  hint: '插件 / 暖边',
  run(app) {
    app.togglePluginEffect('warm-edge');
  },
});
```

- `run` 会以应用实例作为参数调用；`app` 上有 `edit`、`setEditValue`、`renderInspector`、`showToast` 等内部方法，但请只依赖稳定接口。
- 推荐只做 `togglePluginEffect`、`applyPreset`、`showToast` 这类简单操作。

---

## 4. 安装、加载、存储

- **内置插件**：`plugins/*.js` 由 `js/core/plugins.js` 在启动时通过 `import()` 加载；文件列表在 `loadBuiltins` 中。
- **用户插件**：从 UI 安装或拖入 `.js` 后：
  - 源码写入 IndexedDB 的 `plugins` store；
  - 通过 Blob URL 导入；
  - 注册的效果进入当前渲染器；关闭应用再打开会重新载入。
- 删除用户插件：插件面板中「移除」。移除会从 shader 中移除效果、删除对应 `edit.plugins` 设置和本地源码。

当前没有插件清单、依赖解析或版本更新机制。v1 有意保持简单。

---

## 5. 调试

- 浏览器 DevTools 中检查 `window.DK.app.plugins.effects` 和 `window.DK.app.renderer.plugins`。
- 如果 shader 编译失败，应用会显示错误并回退到无插件渲染器。
- 可以单独运行：

```js
const host = new (await import('/js/core/plugins.js')).PluginHost();
```

或在页面中：

```js
window.DK.app.plugins.effects.map(e => e.id)
```

---

## 6. 内置插件示例

| 文件 | 效果 | 说明 |
|---|---|---|
| `plugins/halftone.js` | 半调网点 | 屏幕空间旋转网点，模拟印刷/纸张。 |
| `plugins/dust.js` | 灰尘与划痕 | 散粒 + 微弱竖向划痕，时间感而非故障感。 |
| `plugins/frame.js` | 相纸边框 | 在画面内侧画 1–12% 的相纸边。 |

可以复制任意一个作为起点；它们只使用 API v1。

---

## 7. 版本

- 当前 API：**v1**（v1.0.0 起）。
- 不向后兼容的变更会提高 API 版本并在 CHANGELOG 中说明。
- 插件源码与公开接口保持普通 JS，不依赖构建工具。
