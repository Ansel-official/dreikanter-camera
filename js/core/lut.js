import { LUT_BUILTINS } from './state.js';

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function resampleDomain(data, size, min, max) {
  if (Math.abs(min) < 1e-9 && Math.abs(max - 1) < 1e-9) return data;
  const span = max - min || 1;
  const out = new Float32Array(data.length);
  const pos = (v) => clamp01((v - min) / span) * (size - 1);
  for (let bi = 0; bi < size; bi++) {
    const bz = pos(bi / (size - 1));
    const b0 = Math.floor(bz);
    const b1 = Math.min(size - 1, b0 + 1);
    const tb = bz - b0;
    for (let gi = 0; gi < size; gi++) {
      const gy = pos(gi / (size - 1));
      const g0 = Math.floor(gy);
      const g1 = Math.min(size - 1, g0 + 1);
      const tg = gy - g0;
      for (let ri = 0; ri < size; ri++) {
        const rx = pos(ri / (size - 1));
        const r0 = Math.floor(rx);
        const r1 = Math.min(size - 1, r0 + 1);
        const tr = rx - r0;
        for (let ch = 0; ch < 3; ch++) {
          const p = (x, y, z) => data[(x + size * (y + size * z)) * 3 + ch];
          const c00 = lerp(p(r0, g0, b0), p(r1, g0, b0), tr);
          const c10 = lerp(p(r0, g1, b0), p(r1, g1, b0), tr);
          const c01 = lerp(p(r0, g0, b1), p(r1, g0, b1), tr);
          const c11 = lerp(p(r0, g1, b1), p(r1, g1, b1), tr);
          out[(ri + size * (gi + size * bi)) * 3 + ch] = lerp(
            lerp(c00, c10, tg),
            lerp(c01, c11, tg),
            tb,
          );
        }
      }
    }
  }
  return out;
}

export function parseCube(text, fallbackName = 'LUT') {
  if (typeof text !== 'string') throw new Error('LUT 内容为空');
  const lines = text.split(/\r?\n/);
  let size = 0;
  let size1d = 0;
  let title = fallbackName;
  let domainMin = [0, 0, 0];
  let domainMax = [1, 1, 1];
  const values = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const upper = line.toUpperCase();
    if (upper.startsWith('TITLE')) {
      const m = line.match(/^TITLE\s+(?:"(.*)"|(.*))$/i);
      if (m) title = (m[1] || m[2] || fallbackName).trim();
      continue;
    }
    if (upper.startsWith('LUT_3D_SIZE')) {
      size = parseInt(line.split(/\s+/)[1], 10);
      continue;
    }
    if (upper.startsWith('LUT_1D_SIZE')) {
      size1d = parseInt(line.split(/\s+/)[1], 10);
      continue;
    }
    if (upper.startsWith('DOMAIN_MIN')) {
      const v = line.split(/\s+/).slice(1, 4).map(Number);
      if (v.length === 3 && v.every(Number.isFinite)) domainMin = v;
      continue;
    }
    if (upper.startsWith('DOMAIN_MAX')) {
      const v = line.split(/\s+/).slice(1, 4).map(Number);
      if (v.length === 3 && v.every(Number.isFinite)) domainMax = v;
      continue;
    }
    if (/^[-+\d.]/.test(line) || /^[eE]/.test(line)) {
      const parts = line.split(/\s+/).map(Number);
      if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) {
        values.push(parts[0], parts[1], parts[2]);
      }
    }
  }

  if (size1d && !size) {
    const n = size1d;
    if (values.length < n * 3) throw new Error('LUT 数据不完整');
    size = Math.min(33, Math.max(2, n));
    const out = new Float32Array(size * size * size * 3);
    const sample1d = (arr, x) => {
      const pos = x * (n - 1);
      const i = Math.floor(pos);
      const j = Math.min(n - 1, i + 1);
      const t = pos - i;
      return lerp(arr[i], arr[j], t);
    };
    const channels = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) {
      channels[0][i] = values[i * 3];
      channels[1][i] = values[i * 3 + 1];
      channels[2][i] = values[i * 3 + 2];
    }
    for (let bi = 0; bi < size; bi++) {
      for (let gi = 0; gi < size; gi++) {
        for (let ri = 0; ri < size; ri++) {
          const o = (ri + size * (gi + size * bi)) * 3;
          out[o] = sample1d(channels[0], ri / (size - 1));
          out[o + 1] = sample1d(channels[1], gi / (size - 1));
          out[o + 2] = sample1d(channels[2], bi / (size - 1));
        }
      }
    }
    return { size, data: out, title, domainMin, domainMax, is1d: true };
  }

  if (!size || size < 2 || size > 129) throw new Error('LUT_3D_SIZE 缺失或超出范围（2–129）');
  const expected = size * size * size * 3;
  if (values.length < expected) {
    throw new Error(`LUT 数据不完整：需要 ${expected / 3} 行，实际 ${values.length / 3} 行`);
  }
  let data = new Float32Array(values.slice(0, expected));
  if (domainMin.some((v) => v !== 0) || domainMax.some((v) => v !== 1)) {
    data = resampleDomain(data, size, domainMin[0], domainMax[0]);
  }
  return { size, data, title, domainMin, domainMax };
}

export function sampleCube(lut, r, g, b) {
  if (!lut) return [r, g, b];
  const size = lut.size;
  const scale = size - 1;
  const x = clamp01(r) * scale;
  const y = clamp01(g) * scale;
  const z = clamp01(b) * scale;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const x1 = Math.min(scale, x0 + 1);
  const y1 = Math.min(scale, y0 + 1);
  const z1 = Math.min(scale, z0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const tz = z - z0;
  const data = lut.data;
  const p = (xx, yy, zz, ch) => data[(xx + size * (yy + size * zz)) * 3 + ch];
  const out = [0, 0, 0];
  for (let ch = 0; ch < 3; ch++) {
    const c00 = lerp(p(x0, y0, z0, ch), p(x1, y0, z0, ch), tx);
    const c10 = lerp(p(x0, y1, z0, ch), p(x1, y1, z0, ch), tx);
    const c01 = lerp(p(x0, y0, z1, ch), p(x1, y0, z1, ch), tx);
    const c11 = lerp(p(x0, y1, z1, ch), p(x1, y1, z1, ch), tx);
    out[ch] = lerp(lerp(c00, c10, ty), lerp(c01, c11, ty), tz);
  }
  return out;
}

export class LutLibrary {
  constructor() {
    this.builtins = LUT_BUILTINS;
    this.custom = [];
    this.cache = new Map();
  }

  all() {
    return [...this.builtins, ...this.custom];
  }

  find(id) {
    return this.all().find((l) => l.id === id) || null;
  }

  async load(id) {
    if (!id) return null;
    if (this.cache.has(id)) return this.cache.get(id);
    const meta = this.find(id);
    if (!meta) throw new Error(`未知 LUT：${id}`);
    let parsed;
    if (meta.text) {
      parsed = parseCube(meta.text, meta.name);
    } else if (meta.file) {
      const res = await fetch(meta.file);
      if (!res.ok) throw new Error(`无法读取 ${meta.file}（${res.status}）`);
      parsed = parseCube(await res.text(), meta.name);
    } else {
      throw new Error('LUT 缺少数据');
    }
    const lut = {
      ...parsed,
      key: meta.id,
      id: meta.id,
      name: meta.name,
      builtin: !!meta.builtin,
    };
    this.cache.set(id, lut);
    return lut;
  }

  async addCustom(file) {
    const text = await file.text();
    const parsed = parseCube(text, file.name.replace(/\.cube$/i, ''));
    const id = `user-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const meta = {
      id,
      name: parsed.title || file.name.replace(/\.cube$/i, '') || '未命名 LUT',
      tag: 'USER / CUBE',
      text,
      size: parsed.size,
      builtin: false,
    };
    this.custom.push(meta);
    this.cache.set(id, { ...parsed, key: id, id, name: meta.name, builtin: false });
    return { meta, parsed };
  }

  addStored(meta) {
    if (!meta || !meta.id || this.find(meta.id)) return;
    this.custom.push(meta);
  }

  removeCustom(id) {
    this.custom = this.custom.filter((l) => l.id !== id);
    this.cache.delete(id);
  }
}
