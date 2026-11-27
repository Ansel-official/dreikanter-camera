/**
 * A screen-space halftone overlay. Kept intentionally subtle at low amounts;
 * at 100 it becomes a printable dot proof.
 */
export default function (api) {
  api.effect({
    id: 'halftone',
    name: '半调网点',
    description: '把高光交给纸，把暗部交给墨。',
    author: 'Dreikanter',
    version: '1.0.0',
    enabledByDefault: false,
    controls: [
      { key: 'amount', label: '强度', min: 0, max: 1, step: 0.01, default: 0.22 },
      { key: 'cell', label: '网点', min: 2.5, max: 9, step: 0.1, default: 5.0 },
    ],
    fragment: `
vec3 dk_halftone(vec3 c, vec2 uv) {
  float cell = max(2.0, u_p_halftone_cell);
  vec2 p = gl_FragCoord.xy / cell;
  float a = 0.5235988;
  vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
  vec2 f = fract(q) - 0.5;
  float d = length(f);
  float l = luma(c);
  float radius = sqrt(clamp(1.0 - l, 0.0, 1.0)) * 0.54;
  float dotMask = 1.0 - smoothstep(radius - 0.055, radius + 0.055, d);
  vec3 paper = vec3(0.905, 0.892, 0.845);
  vec3 ink = vec3(0.055, 0.058, 0.052);
  vec3 print = mix(paper, ink, dotMask);
  vec3 coloured = mix(c, print, 0.68);
  return mix(c, coloured, u_p_halftone_amount);
}
`,
  });
  api.command({
    id: 'halftone.toggle',
    name: '切换半调网点',
    hint: '插件 / 半调',
    run: (app) => app.togglePluginEffect('halftone'),
  });
}
