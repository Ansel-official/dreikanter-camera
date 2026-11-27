/**
 * A quiet print border, drawn inside the image.
 */
export default function (api) {
  api.effect({
    id: 'print-frame',
    name: '相纸边框',
    description: '给照片留一点呼吸的边。',
    author: 'Dreikanter',
    version: '1.0.0',
    enabledByDefault: false,
    controls: [
      { key: 'width', label: '边宽', min: 0.005, max: 0.12, step: 0.001, default: 0.035 },
      { key: 'tone', label: '纸色', min: 0, max: 1, step: 0.01, default: 0.08 },
    ],
    fragment: `
vec3 dk_print_frame(vec3 c, vec2 uv) {
  float w = max(0.002, u_p_print_frame_width);
  float edge = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float border = 1.0 - smoothstep(w, w + 0.0012, edge);
  vec3 paper = mix(vec3(0.94, 0.925, 0.88), vec3(0.07, 0.075, 0.07), u_p_print_frame_tone);
  return mix(c, paper, border);
}
`,
  });
  api.command({
    id: 'frame.toggle',
    name: '切换相纸边框',
    hint: '插件 / 相纸',
    run: (app) => app.togglePluginEffect('print-frame'),
  });
}
