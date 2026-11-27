/**
 * Dust, small hairs and the occasional emulsion scratch.
 */
export default function (api) {
  api.effect({
    id: 'dust',
    name: '灰尘与划痕',
    description: '不是故障，是时间。',
    author: 'Dreikanter',
    version: '1.0.0',
    enabledByDefault: false,
    controls: [
      { key: 'amount', label: '数量', min: 0, max: 1, step: 0.01, default: 0.22 },
      { key: 'scratch', label: '划痕', min: 0, max: 1, step: 0.01, default: 0.1 },
    ],
    fragment: `
float dkDustCell(vec2 p, float seed) {
  return step(0.9972, hash21(p + seed));
}
vec3 dk_dust(vec3 c, vec2 uv) {
  vec2 p = gl_FragCoord.xy;
  float spec = dkDustCell(floor(p / 2.0), 4.7) + dkDustCell(floor(p / 5.0), 19.1) * 0.7;
  float scratches = step(0.9994, hash21(vec2(floor(uv.x * 1400.0), 3.0))) *
                    smoothstep(0.1, 0.9, sin(uv.y * 18.0 + uv.x * 6.0) * 0.5 + 0.5);
  float amount = u_p_dust_amount;
  float scratch = u_p_dust_scratch;
  vec3 warmDust = vec3(0.84, 0.80, 0.69);
  c = mix(c, warmDust, clamp(spec, 0.0, 1.0) * amount * 0.6);
  c = mix(c, vec3(0.08), clamp(scratches, 0.0, 1.0) * scratch * 0.65);
  return c;
}
`,
  });
  api.command({
    id: 'dust.toggle',
    name: '切换灰尘与划痕',
    hint: '插件 / 灰尘',
    run: (app) => app.togglePluginEffect('dust'),
  });
}
