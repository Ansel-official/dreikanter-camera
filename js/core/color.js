import { sampleCube } from './lut.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const mix = (a, b, t) => a + (b - a) * t;
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function srgb2lin(c) {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function lin2srgb(c) {
  c = Math.max(0, c);
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
}

function rgb2hsv(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d > 1e-8) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max > 0 ? d / max : 0, max];
}

function hsv2rgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [r + m, g + m, b + m];
}

const BAND_HUES = [0, 28, 58, 120, 180, 232, 278, 320];
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a || 1e-8));
  return t * t * (3 - 2 * t);
};

function hslAdjust(rgb, edit) {
  if (!edit.hsl || edit.hsl.every((b) => !b.hue && !b.sat && !b.lum)) return rgb;
  let [h, s, v] = rgb2hsv(...rgb);
  let total = 0;
  let sh = 0;
  let ss = 0;
  let sl = 0;
  for (let i = 0; i < 8; i++) {
    let d = Math.abs(h - BAND_HUES[i]);
    d = Math.min(d, 360 - d);
    const w = 1 - smoothstep(0, 48, d);
    total += w;
    const band = edit.hsl[i] || { hue: 0, sat: 0, lum: 0 };
    sh += (band.hue / 100) * w;
    ss += (band.sat / 100) * w;
    sl += (band.lum / 100) * w;
  }
  if (total > 1e-4) {
    sh /= total;
    ss /= total;
    sl /= total;
  }
  const chroma = smoothstep(0.02, 0.22, s);
  h = (h + sh * chroma * 30 + 360) % 360;
  s = Math.max(0, Math.min(1, s * (1 + ss * chroma)));
  v = Math.max(0, Math.min(1, v * (1 + sl * chroma)));
  return hsv2rgb(h, s, v);
}

function matte(rgb, amount) {
  return rgb.map((v) => mix(v, v * 0.88 + 0.085, amount));
}

function dreikanter(rgb, d) {
  if (!d || !d.enabled) return rgb;
  const l = luma(...rgb);
  const cut = (d.cut || 0) / 100;
  const spread = mix(0.12, 0.46, (d.width ?? 50) / 100);
  const ca = Math.max(0.015, Math.min(0.44, 0.15 - cut * 0.11));
  const cc = Math.max(0.56, Math.min(0.985, 0.85 + cut * 0.11));
  const cb = 0.5 + cut * 0.02;
  const weight = (center, width) => Math.exp(-(((l - center) / width) ** 2));
  let wa = weight(ca, spread);
  let wb = weight(cb, spread * 1.18);
  let wc = weight(cc, spread);
  const total = wa + wb + wc + 1e-4;
  wa /= total;
  wb /= total;
  wc /= total;

  const applyFacet = (facet, weight) => {
    if (!facet || !facet.sat) return rgb;
    let tint = hsv2rgb(facet.hue, 0.55, 1);
    const tl = luma(...tint) || 1e-4;
    tint = tint.map((v) => v / tl);
    const s = (facet.sat / 100) * 0.62;
    rgb = rgb.map((v, i) => mix(v, v * tint[i], weight * s));
  };
  applyFacet(d.facets?.a, wa);
  applyFacet(d.facets?.b, wb);
  applyFacet(d.facets?.c, wc);
  return matte(rgb, ((d.fade || 0) / 100) * 0.55);
}

export function evaluateColor(rgb, edit, lut = null) {
  let [r, g, b] = rgb.map(clamp01);
  const temp = (edit.temp || 0) / 100;
  const tint = (edit.tint || 0) / 100;
  const wb = [
    Math.max(0.4, 1 + temp * 0.13 + tint * 0.035),
    Math.max(0.4, 1 - tint * 0.055),
    Math.max(0.4, 1 - temp * 0.16 + tint * 0.015),
  ];
  const ev = 2 ** (edit.exposure || 0);
  let lin = [srgb2lin(r) * wb[0] * ev, srgb2lin(g) * wb[1] * ev, srgb2lin(b) * wb[2] * ev];
  r = lin2srgb(lin[0]);
  g = lin2srgb(lin[1]);
  b = lin2srgb(lin[2]);

  let l = luma(r, g, b);
  const shadows = (edit.shadows || 0) / 100;
  const highlights = (edit.highlights || 0) / 100;
  r += shadows * (1 - l) ** 2 * 0.2 + highlights * l ** 2 * 0.22;
  g += shadows * (1 - l) ** 2 * 0.2 + highlights * l ** 2 * 0.22;
  b += shadows * (1 - l) ** 2 * 0.2 + highlights * l ** 2 * 0.22;
  l = luma(r, g, b);
  const whites = (edit.whites || 0) / 100;
  const blacks = (edit.blacks || 0) / 100;
  const addW = whites * smoothstep(0.52, 1, l) * 0.25;
  const addB = blacks * (1 - smoothstep(0, 0.48, l)) * 0.25;
  r += addW + addB;
  g += addW + addB;
  b += addW + addB;

  const contrast = 1 + ((edit.contrast || 0) / 100) * 1.35;
  r = (r - 0.5) * contrast + 0.5;
  g = (g - 0.5) * contrast + 0.5;
  b = (b - 0.5) * contrast + 0.5;
  [r, g, b] = matte([r, g, b], ((edit.dreikanter?.fade || 0) / 100) * 0.55);

  l = luma(r, g, b);
  const currentSat = Math.max(r, g, b);
  const satScale = 1 + (edit.saturation || 0) / 100 + ((edit.vibrance || 0) / 100) * (1 - smoothstep(0.02, 0.92, currentSat));
  r = mix(l, r, satScale);
  g = mix(l, g, satScale);
  b = mix(l, b, satScale);
  [r, g, b] = hslAdjust([r, g, b], edit);
  [r, g, b] = dreikanter([r, g, b], edit.dreikanter);

  if (lut && edit.lut?.id) {
    const graded = sampleCube(lut, clamp01(r), clamp01(g), clamp01(b));
    const amount = (edit.lut.intensity ?? 100) / 100;
    r = mix(r, graded[0], amount);
    g = mix(g, graded[1], amount);
    b = mix(b, graded[2], amount);
  }
  return [clamp01(r), clamp01(g), clamp01(b)];
}

export function bakeCube(edit, lut, size = 33) {
  const lines = [
    'TITLE "Dreikanter Camera — baked look"',
    `LUT_3D_SIZE ${size}`,
    'DOMAIN_MIN 0.0 0.0 0.0',
    'DOMAIN_MAX 1.0 1.0 1.0',
  ];
  for (let bi = 0; bi < size; bi++) {
    const b = bi / (size - 1);
    for (let gi = 0; gi < size; gi++) {
      const g = gi / (size - 1);
      for (let ri = 0; ri < size; ri++) {
        const r = ri / (size - 1);
        const [rr, gg, bb] = evaluateColor([r, g, b], edit, lut);
        lines.push(`${rr.toFixed(6)} ${gg.toFixed(6)} ${bb.toFixed(6)}`);
      }
    }
  }
  return `${lines.join('\n')}\n`;
}

export function rgbToHsv(rgb) {
  return rgb2hsv(rgb[0], rgb[1], rgb[2]);
}

export function hsvToRgb(h, s, v) {
  return hsv2rgb(h, s, v);
}

export function rgbToHex(rgb) {
  return `#${rgb.map((v) => Math.round(clamp01(v) * 255).toString(16).padStart(2, '0')).join('')}`;
}

export function hexToRgb(hex) {
  const clean = String(hex).replace('#', '').trim();
  if (!/^[0-9a-f]{6}$/i.test(clean)) return [0, 0, 0];
  return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
}
