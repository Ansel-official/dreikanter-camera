/**
 * Dreikanter Camera — WebGL2 develop engine.
 * One quad, one fragment shader, no dependency. All colour decisions stay
 * inside the shader so a slider never costs a re-decode.
 */

const VERTEX = `#version 300 es
precision highp float;
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const COMMON = `
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float luma(vec3 c) { return dot(c, LUMA); }

vec3 srgb2lin(vec3 c) {
  vec3 lo = c / 12.92;
  vec3 hi = pow((c + 0.055) / 1.055, vec3(2.4));
  return mix(lo, hi, step(vec3(0.04045), c));
}

vec3 lin2srgb(vec3 c) {
  c = max(c, 0.0);
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  float e = 1.0e-8;
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}

vec3 hsv2rgb(vec3 c) {
  vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
  vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
  return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float grainNoise(vec2 p) {
  return hash21(p) + hash21(p + 13.71) - 1.0;
}

vec3 matte(vec3 c, float amount) {
  return mix(c, c * 0.88 + 0.085, amount);
}
`;

function safeId(id) {
  return String(id).toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || 'plugin';
}

function pluginUniformName(id, key) {
  return `u_p_${safeId(id)}_${safeId(key)}`;
}

export class ShaderError extends Error {
  constructor(message, log = '') {
    super(message);
    this.name = 'ShaderError';
    this.log = log;
  }
}

export class Renderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.opts = options;
    this.gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
      desynchronized: false,
    });
    if (!this.gl) throw new Error('WebGL2 unavailable');
    this.gl.pixelStorei(this.gl.UNPACK_FLIP_Y_WEBGL, true);
    this.gl.pixelStorei(this.gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, this.gl.NONE);
    this.sourceSize = [1, 1];
    this.uniforms = new Map();
    this.plugins = [];
    this.lutKey = '';
    this.lutSize = 0;
    this.sourceTexture = this._makeTexture();
    this.lutTexture = this._makePlaceholderLut();
    this.lutIsPlaceholder = true;
    this.program = null;
    this.vao = this.gl.createVertexArray();
    this.buffer = this.gl.createBuffer();
    this.gl.bindVertexArray(this.vao);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
    this.gl.bufferData(
      this.gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      this.gl.STATIC_DRAW,
    );
    const loc = 0;
    this.gl.enableVertexAttribArray(loc);
    this.gl.vertexAttribPointer(loc, 2, this.gl.FLOAT, false, 0, 0);
    this.gl.bindVertexArray(null);
    this.setPlugins(options.plugins || []);
  }

  _makeTexture() {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([12, 13, 12, 255]),
    );
    return tex;
  }

  _makePlaceholderLut() {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, tex);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255]));
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.getError();
    return tex;
  }

  _compile(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || '';
      gl.deleteShader(sh);
      throw new ShaderError('Shader compile failed', log);
    }
    return sh;
  }

  _buildSource(plugins) {
    const defs = [];
    const calls = [];
    for (const p of plugins) {
      const id = safeId(p.id);
      const uniforms = (p.controls || [])
        .map((control) => `uniform float ${pluginUniformName(p.id, control.key)};`)
        .join('\n');
      const fn = p.fragment || '';
      defs.push(`// plugin: ${p.id}\nuniform float u_p_${id}_enabled;\n${uniforms}\n${fn}`);
      calls.push(
        `if (u_p_${id}_enabled > 0.5) { c = dk_${id}(c, uv); }`,
      );
    }
    return `
${defs.join('\n')}
`;
  }

  _buildFragment(plugins) {
    const pluginSrc = this._buildSource(plugins);
    const primary = plugins.map((p) => {
      const id = safeId(p.id);
      return `if (u_p_${id}_enabled > 0.5) { c = dk_${id}(c, uv); }`;
    }).join('\n');

    return `#version 300 es
precision highp float;
precision highp sampler3D;

in vec2 v_uv;
out vec4 fragColor;

uniform sampler2D u_image;
uniform sampler3D u_lut;
uniform float u_has_lut;
uniform float u_lut_intensity;
uniform vec2 u_source;
uniform vec2 u_output;
uniform float u_seed;

uniform vec3 u_wb;
uniform float u_exposure;
uniform float u_contrast;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_whites;
uniform float u_blacks;
uniform float u_saturation;
uniform float u_vibrance;
uniform vec3 u_hsl[8];
uniform float u_clarity;
uniform float u_sharpness;
uniform float u_grain;
uniform float u_grain_size;
uniform float u_vignette;
uniform float u_halation;
uniform float u_lens;
uniform float u_d_enabled;
uniform float u_d_cut;
uniform float u_d_width;
uniform float u_d_edge;
uniform float u_d_prism;
uniform float u_d_fade;
uniform float u_d_hue_a;
uniform float u_d_sat_a;
uniform float u_d_hue_b;
uniform float u_d_sat_b;
uniform float u_d_hue_c;
uniform float u_d_sat_c;
uniform float u_clipping;
uniform float u_original;

${COMMON}
${pluginSrc}

vec3 applyHSL(vec3 c) {
  if (u_hsl[0].x == 0.0 && u_hsl[0].y == 0.0 && u_hsl[0].z == 0.0 &&
      u_hsl[1].x == 0.0 && u_hsl[1].y == 0.0 && u_hsl[1].z == 0.0 &&
      u_hsl[2].x == 0.0 && u_hsl[2].y == 0.0 && u_hsl[2].z == 0.0 &&
      u_hsl[3].x == 0.0 && u_hsl[3].y == 0.0 && u_hsl[3].z == 0.0 &&
      u_hsl[4].x == 0.0 && u_hsl[4].y == 0.0 && u_hsl[4].z == 0.0 &&
      u_hsl[5].x == 0.0 && u_hsl[5].y == 0.0 && u_hsl[5].z == 0.0 &&
      u_hsl[6].x == 0.0 && u_hsl[6].y == 0.0 && u_hsl[6].z == 0.0 &&
      u_hsl[7].x == 0.0 && u_hsl[7].y == 0.0 && u_hsl[7].z == 0.0) return c;

  vec3 hsv = rgb2hsv(c);
  float hue = hsv.x * 360.0;
  float bandCenters[8] = float[8](0.0, 28.0, 58.0, 120.0, 180.0, 232.0, 278.0, 320.0);
  float total = 0.0;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float d = abs(hue - bandCenters[i]);
    d = min(d, 360.0 - d);
    float w = 1.0 - smoothstep(0.0, 48.0, d);
    total += w;
    sum += u_hsl[i] * w;
  }
  if (total > 0.0001) sum /= total;
  float chroma = smoothstep(0.02, 0.22, hsv.y);
  hsv.x = mod(hsv.x + sum.x * chroma * (30.0 / 360.0), 1.0);
  hsv.y = clamp(hsv.y * (1.0 + sum.y * chroma), 0.0, 1.0);
  hsv.z = clamp(hsv.z * (1.0 + sum.z * chroma), 0.0, 1.0);
  return hsv2rgb(hsv);
}

vec3 dreikanter(vec3 c, float enabled) {
  if (enabled < 0.5) return c;
  float l = luma(c);
  float cut = u_d_cut;
  float spread = mix(0.12, 0.46, u_d_width);
  float ca = clamp(0.15 - cut * 0.11, 0.015, 0.44);
  float cc = clamp(0.85 + cut * 0.11, 0.56, 0.985);
  float cb = 0.50 + cut * 0.02;
  float wa = exp(-pow((l - ca) / spread, 2.0));
  float wb = exp(-pow((l - cb) / (spread * 1.18), 2.0));
  float wc = exp(-pow((l - cc) / spread, 2.0));
  float total = wa + wb + wc + 0.0001;
  wa /= total; wb /= total; wc /= total;

  vec3 ta = hsv2rgb(vec3(u_d_hue_a, 0.55, 1.0));
  vec3 tb = hsv2rgb(vec3(u_d_hue_b, 0.55, 1.0));
  vec3 tc = hsv2rgb(vec3(u_d_hue_c, 0.55, 1.0));
  ta /= max(luma(ta), 0.0001);
  tb /= max(luma(tb), 0.0001);
  tc /= max(luma(tc), 0.0001);

  float sa = u_d_sat_a * 0.62;
  float sb = u_d_sat_b * 0.62;
  float sc = u_d_sat_c * 0.62;
  c = mix(c, c * ta, wa * sa);
  c = mix(c, c * tb, wb * sb);
  c = mix(c, c * tc, wc * sc);
  c += ta * wa * sa * 0.016 * (1.0 - l);
  c -= tb * wb * sb * 0.008 * (1.0 - l);

  float edgeMask = 1.0 - abs(l * 2.0 - 1.0);
  c = (c - 0.5) * (1.0 + u_d_edge * 0.38 * edgeMask) + 0.5;
  c = matte(c, u_d_fade);
  return c;
}

void main() {
  vec2 uv = v_uv;
  vec2 d = uv - 0.5;
  float r2 = dot(d, d);
  vec2 lensUv = 0.5 + d * (1.0 + u_lens * 0.22 * r2);
  vec2 caOff = d * u_d_prism * 0.0045;

  vec3 base;
  base.r = texture(u_image, lensUv + caOff).r;
  base.g = texture(u_image, lensUv).g;
  base.b = texture(u_image, lensUv - caOff).b;

  if (u_original > 0.5) {
    fragColor = vec4(base, 1.0);
    return;
  }

  vec3 c = base;

  // Linear-light exposure and white balance.
  c = lin2srgb(srgb2lin(c) * u_wb * exp2(u_exposure));

  // Halation, sampled from the ungraded image and screened over the result.
  if (u_halation > 0.001) {
    vec2 px = 1.0 / u_source;
    vec3 bloom = vec3(0.0);
    float weight = 0.0;
    for (int i = 0; i < 10; i++) {
      float a = float(i) * 2.39996323;
      float r = 7.0 + float(i % 3) * 5.0;
      vec2 off = vec2(cos(a), sin(a)) * px * r;
      vec3 s = texture(u_image, lensUv + off).rgb;
      float w = smoothstep(0.62, 1.0, luma(s));
      bloom += s * w;
      weight += w;
    }
    bloom /= max(weight, 0.0001);
    vec3 hal = bloom * vec3(1.0, 0.44, 0.23) * u_halation * 0.42;
    c = 1.0 - (1.0 - clamp(c, 0.0, 1.0)) * (1.0 - clamp(hal, 0.0, 1.0));
  }

  float l = luma(c);
  c += u_shadows * pow(1.0 - l, 2.0) * 0.20;
  c += u_highlights * pow(l, 2.0) * 0.22;
  c += u_whites * smoothstep(0.52, 1.0, l) * 0.25;
  c += u_blacks * (1.0 - smoothstep(0.0, 0.48, l)) * 0.25;

  c = (c - 0.5) * (1.0 + u_contrast * 1.35) + 0.5;

  float lum2 = luma(c);
  float currentSat = luma(vec3(max(c.r, max(c.g, c.b))));
  float satScale = 1.0 + u_saturation + u_vibrance * (1.0 - smoothstep(0.02, 0.92, currentSat));
  c = mix(vec3(lum2), c, satScale);
  c = applyHSL(c);
  c = dreikanter(c, u_d_enabled);

  // Local contrast from the ungraded luminance, added to the graded colour.
  if (u_clarity > 0.001 || u_sharpness > 0.001) {
    vec2 px = 1.0 / u_source;
    float c0 = luma(texture(u_image, lensUv).rgb);
    float small = (
      luma(texture(u_image, lensUv + vec2(px.x, 0.0)).rgb) +
      luma(texture(u_image, lensUv - vec2(px.x, 0.0)).rgb) +
      luma(texture(u_image, lensUv + vec2(0.0, px.y)).rgb) +
      luma(texture(u_image, lensUv - vec2(0.0, px.y)).rgb)
    ) * 0.25;
    float large = (
      luma(texture(u_image, lensUv + px * 5.0).rgb) +
      luma(texture(u_image, lensUv - px * 5.0).rgb) +
      luma(texture(u_image, lensUv + vec2(px.x, -px.y) * 4.0).rgb) +
      luma(texture(u_image, lensUv + vec2(-px.x, px.y) * 4.0).rgb)
    ) * 0.25;
    float sharp = (c0 - small) * u_sharpness * 0.85;
    float clarity = (c0 - large) * u_clarity * 0.75;
    c += (sharp + clarity) * (0.55 + 0.45 * (1.0 - smoothstep(0.0, 0.9, l)));
  }

  if (u_has_lut > 0.5) {
    vec3 graded = texture(u_lut, clamp(c, 0.0, 1.0)).rgb;
    c = mix(c, graded, u_lut_intensity);
  }

  // A little print grain, stronger in the mid-tones and shadows.
  if (u_grain > 0.001) {
    vec2 grainUv = gl_FragCoord.xy / max(1.0, u_grain_size * 3.6);
    float n = grainNoise(grainUv + u_seed);
    float response = 0.62 + 0.38 * (1.0 - smoothstep(0.0, 0.92, l));
    c += n * u_grain * 0.115 * response;
  }

  if (abs(u_vignette) > 0.001) {
    vec2 q = (v_uv - 0.5) * vec2(u_output.x / max(u_output.y, 1.0), 1.0);
    float v = smoothstep(0.26, 0.80, length(q));
    c *= 1.0 - v * u_vignette;
  }

${primary}

  if (u_clipping > 0.5) {
    float ll = luma(c);
    if (ll < 0.012) c = mix(c, vec3(0.08, 0.20, 0.58), 0.72);
    else if (ll > 0.985) c = mix(c, vec3(0.72, 0.12, 0.06), 0.72);
  }

  c += (hash21(gl_FragCoord.xy + u_seed) - 0.5) / 255.0;
  fragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
  }

  _buildProgram(plugins) {
    const gl = this.gl;
    const fs = this._buildFragment(plugins);
    const vs = this._compile(gl.VERTEX_SHADER, VERTEX);
    const fsh = this._compile(gl.FRAGMENT_SHADER, fs);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fsh);
    gl.bindAttribLocation(prog, 0, 'a_pos');
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fsh);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || '';
      gl.deleteProgram(prog);
      throw new ShaderError('Shader link failed', log);
    }
    return prog;
  }

  _collectUniforms(program) {
    const gl = this.gl;
    const map = new Map();
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(program, i);
      if (!info) continue;
      const name = info.name.replace(/\[0\]$/, '');
      map.set(name, gl.getUniformLocation(program, info.name));
    }
    this.uniforms = map;
  }

  setPlugins(plugins) {
    const next = (plugins || []).filter((p) => p && p.id && p.fragment);
    if (this.program && next.length === this.plugins.length &&
        next.every((p, i) => p.id === this.plugins[i].id && p.fragment === this.plugins[i].fragment)) {
      this.plugins = next;
      return;
    }
    let program;
    try {
      program = this._buildProgram(next);
    } catch (err) {
      if (next.length && this.program) {
        // A broken third-party shader must never take the darkroom down.
        this.plugins = [];
        this.setPlugins([]);
        throw err;
      }
      throw err;
    }
    if (this.program) this.gl.deleteProgram(this.program);
    this.program = program;
    this.plugins = next;
    this._collectUniforms(program);
  }

  setSize(width, height) {
    const w = Math.max(1, Math.round(width));
    const h = Math.max(1, Math.round(height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  setSource(source) {
    const gl = this.gl;
    const w = source.videoWidth || source.naturalWidth || source.width || 1;
    const h = source.videoHeight || source.naturalHeight || source.height || 1;
    this.sourceSize = [w, h];
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  setLut(lut) {
    if (!lut) {
      if (!this.lutIsPlaceholder) {
        this.gl.deleteTexture(this.lutTexture);
        this.lutTexture = this._makePlaceholderLut();
        this.lutIsPlaceholder = true;
      }
      this.lutKey = '';
      this.lutSize = 0;
      return;
    }
    if (lut.key === this.lutKey) return;
    const gl = this.gl;
    if (this.lutTexture) gl.deleteTexture(this.lutTexture);
    this.lutTexture = gl.createTexture();
    this.lutIsPlaceholder = false;
    gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);

    const size = lut.size;
    const data = lut.data;
    // 8-bit RGBA is deliberate: 3D LUTs are display-referred, 17–65 samples
    // per axis, and RGBA8 is universally filterable in WebGL2. It also keeps
    // the mobile path predictable.
    const rgba = new Uint8Array(size * size * size * 4);
    for (let i = 0, j = 0; i < size * size * size; i++, j += 3) {
      rgba[i * 4] = Math.round(Math.max(0, Math.min(1, data[j] ?? 0)) * 255);
      rgba[i * 4 + 1] = Math.round(Math.max(0, Math.min(1, data[j + 1] ?? 0)) * 255);
      rgba[i * 4 + 2] = Math.round(Math.max(0, Math.min(1, data[j + 2] ?? 0)) * 255);
      rgba[i * 4 + 3] = 255;
    }
    gl.getError();
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    // WebGL rejects UNPACK_FLIP_Y for TEXTURE_3D. The image sampler needs the
    // flip, the LUT does not.
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage3D(
      gl.TEXTURE_3D,
      0,
      gl.RGBA8,
      size,
      size,
      size,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      rgba,
    );
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    const err = gl.getError();
    if (err !== gl.NO_ERROR) {
      console.warn('LUT texture upload failed', err);
    }
    this.lutKey = lut.key;
    this.lutSize = size;
  }

  _f(name, value) {
    const loc = this.uniforms.get(name);
    if (loc !== undefined && loc !== null) this.gl.uniform1f(loc, value);
  }

  _v3(name, value) {
    const loc = this.uniforms.get(name);
    if (loc !== undefined && loc !== null) this.gl.uniform3fv(loc, value);
  }

  _v2(name, value) {
    const loc = this.uniforms.get(name);
    if (loc !== undefined && loc !== null) this.gl.uniform2f(loc, value[0], value[1]);
  }

  render(edit, options = {}) {
    const gl = this.gl;
    if (!this.program) return;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sourceTexture);
    const imgLoc = this.uniforms.get('u_image');
    if (imgLoc) gl.uniform1i(imgLoc, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, this.lutTexture);
    const lutLoc = this.uniforms.get('u_lut');
    if (lutLoc) gl.uniform1i(lutLoc, 1);
    this._f('u_has_lut', this.lutKey ? 1 : 0);
    this._f('u_lut_intensity', (edit.lut?.intensity ?? 100) / 100);
    this._v2('u_source', [this.sourceSize[0], this.sourceSize[1]]);
    this._v2('u_output', [this.canvas.width, this.canvas.height]);
    this._f('u_seed', options.seed ?? 1.618);

    const temp = (edit.temp || 0) / 100;
    const tint = (edit.tint || 0) / 100;
    this._v3('u_wb', [
      Math.max(0.4, 1 + temp * 0.13 + tint * 0.035),
      Math.max(0.4, 1 - tint * 0.055),
      Math.max(0.4, 1 - temp * 0.16 + tint * 0.015),
    ]);
    this._f('u_exposure', edit.exposure || 0);
    this._f('u_contrast', (edit.contrast || 0) / 100);
    this._f('u_highlights', (edit.highlights || 0) / 100);
    this._f('u_shadows', (edit.shadows || 0) / 100);
    this._f('u_whites', (edit.whites || 0) / 100);
    this._f('u_blacks', (edit.blacks || 0) / 100);
    this._f('u_saturation', (edit.saturation || 0) / 100);
    this._f('u_vibrance', (edit.vibrance || 0) / 100);
    const hsl = new Float32Array(24);
    for (let i = 0; i < 8; i++) {
      const b = edit.hsl?.[i] || { hue: 0, sat: 0, lum: 0 };
      hsl[i * 3] = (b.hue || 0) / 100;
      hsl[i * 3 + 1] = (b.sat || 0) / 100;
      hsl[i * 3 + 2] = (b.lum || 0) / 100;
    }
    const hslLoc = this.uniforms.get('u_hsl');
    if (hslLoc) gl.uniform3fv(hslLoc, hsl);
    this._f('u_clarity', (edit.clarity || 0) / 100);
    this._f('u_sharpness', (edit.sharpness || 0) / 100);
    this._f('u_grain', (edit.grain || 0) / 100);
    this._f('u_grain_size', Math.max(0.2, (edit.grainSize ?? 32) / 20));
    this._f('u_vignette', (edit.vignette || 0) / 100);
    this._f('u_halation', (edit.halation || 0) / 100);
    this._f('u_lens', (edit.lens || 0) / 100);

    const d = edit.dreikanter || {};
    this._f('u_d_enabled', d.enabled ? 1 : 0);
    this._f('u_d_cut', (d.cut || 0) / 100);
    this._f('u_d_width', (d.width ?? 50) / 100);
    this._f('u_d_edge', (d.edge || 0) / 100);
    this._f('u_d_prism', (d.prism || 0) / 100);
    this._f('u_d_fade', (d.fade || 0) / 100);
    this._f('u_d_hue_a', (d.facets?.a?.hue || 0) / 360);
    this._f('u_d_sat_a', (d.facets?.a?.sat || 0) / 100);
    this._f('u_d_hue_b', (d.facets?.b?.hue || 0) / 360);
    this._f('u_d_sat_b', (d.facets?.b?.sat || 0) / 100);
    this._f('u_d_hue_c', (d.facets?.c?.hue || 0) / 360);
    this._f('u_d_sat_c', (d.facets?.c?.sat || 0) / 100);
    this._f('u_clipping', options.clipping || edit.__clipping ? 1 : 0);
    this._f('u_original', options.original ? 1 : 0);

    for (const p of this.plugins) {
      const id = safeId(p.id);
      const state = edit.plugins?.[p.id];
      this._f(`u_p_${id}_enabled`, state?.enabled ? 1 : 0);
      for (const control of p.controls || []) {
        const value = state?.values?.[control.key] ?? control.default ?? 0;
        this._f(pluginUniformName(p.id, control.key), value);
      }
    }

    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  dispose() {
    const gl = this.gl;
    if (!gl) return;
    if (this.program) gl.deleteProgram(this.program);
    if (this.sourceTexture) gl.deleteTexture(this.sourceTexture);
    if (this.lutTexture) gl.deleteTexture(this.lutTexture);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.buffer) gl.deleteBuffer(this.buffer);
  }
}

export { pluginUniformName, safeId };
