export const VERSION = '1.0.0';

export const HSL_BANDS = [
  { key: 'red', label: '红', hue: 0 },
  { key: 'orange', label: '橙', hue: 28 },
  { key: 'yellow', label: '黄', hue: 58 },
  { key: 'green', label: '绿', hue: 120 },
  { key: 'aqua', label: '青', hue: 180 },
  { key: 'blue', label: '蓝', hue: 232 },
  { key: 'purple', label: '紫', hue: 278 },
  { key: 'magenta', label: '品', hue: 320 },
];

export const CAMERAS = {
  'D-01': {
    name: 'D-01',
    sub: 'Feld',
    note: '土色高光 / 安静中调',
    facets: {
      a: { hue: 32, sat: 20 },
      b: { hue: 86, sat: 10 },
      c: { hue: 44, sat: 22 },
    },
  },
  'D-02': {
    name: 'D-02',
    sub: 'See',
    note: '冷影 / 克制青绿',
    facets: {
      a: { hue: 218, sat: 22 },
      b: { hue: 178, sat: 10 },
      c: { hue: 52, sat: 8 },
    },
  },
  'D-03': {
    name: 'D-03',
    sub: 'Nacht',
    note: '蓝黑 / 琥珀窗光',
    facets: {
      a: { hue: 235, sat: 34 },
      b: { hue: 286, sat: 14 },
      c: { hue: 30, sat: 30 },
    },
  },
};

export const LUT_BUILTINS = [
  { id: 'dc-01-feld', name: 'D-01 Feld', tag: 'WARM / FILM', file: 'luts/dc-01-feld.cube' },
  { id: 'dc-02-lake', name: 'D-02 See', tag: 'COOL / CLEAN', file: 'luts/dc-02-lake.cube' },
  { id: 'dc-03-night', name: 'D-03 Nacht', tag: 'DEEP / AMBER', file: 'luts/dc-03-night.cube' },
  { id: 'dc-04-paper', name: 'D-04 Papier', tag: 'MATTE / PRINT', file: 'luts/dc-04-paper.cube' },
  { id: 'dc-05-mono', name: 'D-05 Graphit', tag: 'MONO / LONG', file: 'luts/dc-05-mono.cube' },
];

export const DEMOS = [
  {
    id: 'demo-tetons',
    name: 'The Tetons & the Snake River',
    file: 'demo/tetons.jpg',
    thumb: 'demo/tetons-thumb.jpg',
    credit: 'Ansel Adams, 1941–42 · U.S. National Archives · Public domain',
    look: 'graphit',
  },
  {
    id: 'demo-saguaro',
    name: 'Saguaro at sunset',
    file: 'demo/saguaro.jpg',
    thumb: 'demo/saguaro-thumb.jpg',
    credit: 'National Park Service · Public domain',
    look: 'feld',
  },
  {
    id: 'demo-earth',
    name: 'The Blue Marble',
    file: 'demo/earth.jpg',
    thumb: 'demo/earth-thumb.jpg',
    credit: 'NASA / Apollo 17 · Public domain',
    look: 'see',
  },
];

export const DEFAULTS = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temp: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  hsl: HSL_BANDS.map(() => ({ hue: 0, sat: 0, lum: 0 })),
  clarity: 0,
  sharpness: 0,
  grain: 0,
  grainSize: 32,
  vignette: 0,
  halation: 0,
  lens: 0,
  lut: { id: '', intensity: 100 },
  dreikanter: {
    enabled: true,
    camera: 'D-01',
    facets: {
      a: { hue: 32, sat: 20 },
      b: { hue: 86, sat: 10 },
      c: { hue: 44, sat: 22 },
    },
    cut: 0,
    width: 50,
    edge: 18,
    prism: 0,
    fade: 0,
  },
  crop: {
    aspect: 'original',
    zoom: 1,
    x: 0,
    y: 0,
    rotate: 0,
    flipH: false,
    flipV: false,
  },
  plugins: {},
};

export const PRESETS = [
  {
    id: 'clean',
    name: 'Clean',
    code: 'CLEAN',
    note: '不做解释',
    accent: '#cfcabd',
    edit: {
      lut: { id: '', intensity: 100 },
      dreikanter: { enabled: false },
      contrast: 4,
      clarity: 6,
    },
  },
  {
    id: 'feld',
    name: 'Feld',
    code: 'D-01',
    note: '风化的土色与安静的绿',
    accent: '#b59b66',
    edit: {
      lut: { id: 'dc-01-feld', intensity: 78 },
      dreikanter: {
        enabled: true,
        camera: 'D-01',
        facets: {
          a: { hue: 32, sat: 20 },
          b: { hue: 86, sat: 10 },
          c: { hue: 44, sat: 22 },
        },
        cut: -2,
        width: 54,
        edge: 16,
        prism: 2,
        fade: 3,
      },
      contrast: 10,
      highlights: -14,
      shadows: 12,
      vibrance: -4,
      grain: 12,
      grainSize: 30,
      vignette: -10,
      halation: 6,
      clarity: 14,
    },
  },
  {
    id: 'see',
    name: 'See',
    code: 'D-02',
    note: '冷水，干净的空气',
    accent: '#7f9c9a',
    edit: {
      lut: { id: 'dc-02-lake', intensity: 85 },
      dreikanter: {
        enabled: true,
        camera: 'D-02',
        facets: {
          a: { hue: 218, sat: 22 },
          b: { hue: 178, sat: 10 },
          c: { hue: 52, sat: 8 },
        },
        cut: -6,
        width: 58,
        edge: 10,
        prism: 0,
        fade: 0,
      },
      contrast: 8,
      highlights: -10,
      shadows: 8,
      temp: -6,
      vibrance: 6,
      grain: 6,
      vignette: -6,
      clarity: 10,
    },
  },
  {
    id: 'nacht',
    name: 'Nacht',
    code: 'D-03',
    note: '蓝黑，留住最后一点窗光',
    accent: '#8b86a6',
    edit: {
      lut: { id: 'dc-03-night', intensity: 82 },
      dreikanter: {
        enabled: true,
        camera: 'D-03',
        facets: {
          a: { hue: 235, sat: 34 },
          b: { hue: 286, sat: 14 },
          c: { hue: 30, sat: 30 },
        },
        cut: 10,
        width: 46,
        edge: 26,
        prism: 3,
        fade: 9,
      },
      contrast: 18,
      highlights: -18,
      shadows: 4,
      blacks: 8,
      vibrance: -6,
      grain: 20,
      grainSize: 38,
      vignette: -22,
      halation: 14,
      clarity: 18,
    },
  },
  {
    id: 'papier',
    name: 'Papier',
    code: 'D-04',
    note: '像一张放久了的相纸',
    accent: '#c3af97',
    edit: {
      lut: { id: 'dc-04-paper', intensity: 92 },
      dreikanter: {
        enabled: true,
        camera: 'D-01',
        facets: {
          a: { hue: 38, sat: 14 },
          b: { hue: 44, sat: 8 },
          c: { hue: 30, sat: 12 },
        },
        cut: 0,
        width: 60,
        edge: 6,
        prism: 0,
        fade: 16,
      },
      exposure: 0.12,
      contrast: -8,
      highlights: -8,
      shadows: 14,
      vibrance: -10,
      grain: 16,
      grainSize: 45,
      vignette: 8,
      halation: 8,
      clarity: 4,
    },
  },
  {
    id: 'graphit',
    name: 'Graphit',
    code: 'D-05',
    note: '黑与纸，没有别的',
    accent: '#a6a6a0',
    edit: {
      lut: { id: 'dc-05-mono', intensity: 100 },
      dreikanter: { enabled: false },
      contrast: 16,
      highlights: -12,
      shadows: 6,
      vibrance: 0,
      saturation: -100,
      grain: 14,
      grainSize: 34,
      vignette: -14,
      clarity: 22,
    },
  },
  {
    id: 'licht',
    name: 'Licht',
    code: 'L-01',
    note: '高调，少一点重量',
    accent: '#d7d0b8',
    edit: {
      lut: { id: '', intensity: 100 },
      dreikanter: {
        enabled: true,
        camera: 'D-02',
        facets: {
          a: { hue: 200, sat: 8 },
          b: { hue: 48, sat: 6 },
          c: { hue: 42, sat: 10 },
        },
        cut: -10,
        width: 62,
        edge: 4,
        prism: 0,
        fade: 8,
      },
      exposure: 0.28,
      contrast: -6,
      highlights: 4,
      shadows: 20,
      fade: 8,
      grain: 6,
      clarity: -4,
      vignette: 6,
    },
  },
];

export function clone(value) {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

function mergeDeep(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return clone(patch);
  const out = Array.isArray(base) ? [] : { ...base };
  for (const key of Object.keys(patch)) {
    const value = patch[key];
    if (Array.isArray(value)) out[key] = clone(value);
    else if (value && typeof value === 'object') out[key] = mergeDeep(base[key] || {}, value);
    else out[key] = value;
  }
  return out;
}

export function makeEdit(patch = {}) {
  return mergeDeep(DEFAULTS, patch);
}

export function normalizeEdit(input) {
  return mergeDeep(DEFAULTS, input || {});
}

export function presetEdit(id) {
  const p = PRESETS.find((x) => x.id === id);
  return p ? makeEdit(p.edit) : makeEdit();
}

export function cameraEdit(cameraId, base) {
  const cam = CAMERAS[cameraId];
  if (!cam) return base;
  const next = clone(base);
  next.dreikanter.enabled = true;
  next.dreikanter.camera = cameraId;
  next.dreikanter.facets = clone(cam.facets);
  next.dreikanter.cut = cameraId === 'D-02' ? -6 : cameraId === 'D-03' ? 10 : -2;
  next.dreikanter.width = cameraId === 'D-03' ? 46 : 54;
  next.dreikanter.edge = cameraId === 'D-03' ? 26 : cameraId === 'D-02' ? 10 : 16;
  return next;
}

export function lutBuiltin(id) {
  return LUT_BUILTINS.find((l) => l.id === id) || null;
}

export function prettyNumber(value, digits = 0) {
  if (!Number.isFinite(value)) return '0';
  const fixed = Number(value).toFixed(digits);
  return fixed.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** exp).toFixed(exp === 0 ? 0 : 1)} ${units[exp]}`;
}

export function uid(prefix = 'dc') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export const ASPECTS = [
  { id: 'original', label: '原图', ratio: null },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
  { id: '3:2', label: '3:2', ratio: 3 / 2 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
];

export const DEFAULT_UI = {
  tab: 'light',
  theme: 'dark',
  accent: '#c95233',
  density: 'standard',
  inspectorWidth: 320,
  showHistogram: true,
  showClipping: false,
  grid: false,
  compare: false,
  zoom: 1,
  zoomMode: 'fit',
  sidebarView: 'develop',
};
