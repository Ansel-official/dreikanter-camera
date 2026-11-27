import {
  VERSION, HSL_BANDS, CAMERAS, LUT_BUILTINS, DEMOS, PRESETS, DEFAULTS,
  clone, makeEdit, normalizeEdit, presetEdit, cameraEdit, lutBuiltin, formatBytes,
  ASPECTS, DEFAULT_UI,
} from '../core/state.js';
import { Renderer, ShaderError } from '../core/gl.js';
import { LutLibrary } from '../core/lut.js';
import { Store } from '../core/db.js';
import { PluginHost } from '../core/plugins.js';
import { parseExif, formatExif } from '../core/exif.js';
import {
  decodeImage, renderGeometry, outputDimensions, makeThumb, canvasToBlob,
  download, sanitizeFilename, aspectRatio,
} from '../core/geometry.js';
import { bakeCube, evaluateColor, rgbToHsv, hsvToRgb, rgbToHex } from '../core/color.js';
import { icon, triangleMark, railItems } from './icons.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

function setPath(obj, path, value) {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i];
    if (cur[key] == null || typeof cur[key] !== 'object') cur[key] = {};
    cur = cur[key];
  }
  cur[parts[parts.length - 1]] = value;
  return obj;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function fmt(value, step = 0) {
  const n = Number(value) || 0;
  if (step && step < 0.1) return n.toFixed(2);
  if (step && step < 1) return n.toFixed(1);
  return String(Math.round(n));
}

function displayDims(w, h) {
  return `${Math.round(w)} × ${Math.round(h)}`;
}

function hsvColor(h, s, v = 1) {
  return rgbToHex(hsvToRgb(h, s, v));
}

function timeAgo(ts) {
  const d = Date.now() - ts;
  if (d < 60000) return '刚刚';
  if (d < 3600000) return `${Math.floor(d / 60000)} 分钟前`;
  if (d < 86400000) return `${Math.floor(d / 3600000)} 小时前`;
  return `${Math.floor(d / 86400000)} 天前`;
}

export class App {
  constructor() {
    this.el = {
      app: $('#app'), boot: $('#boot'), bootStatus: $('#bootStatus'),
      docName: $('#docName'), docSub: $('#docSub'), saveDot: $('#saveDot'),
      rail: $('#rail'), stage: $('#stage'), viewer: $('#viewer'), canvas: $('#glCanvas'),
      empty: $('#emptyState'), demoRow: $('#demoRow'), inspector: $('#inspector'),
      filmstrip: $('#filmstrip'), statusbar: $('#statusbar'),
      grid: $('#gridOverlay'), zoomReadout: $('#zoomReadout'),
      cameraView: $('#cameraView'), cameraVideo: $('#cameraVideo'), cameraCanvas: $('#cameraCanvas'),
      cameraDevice: $('#cameraDevice'), cameraTimer: $('#cameraTimer'), cameraExposure: $('#cameraExposure'),
      cameraExposureValue: $('#cameraExposureValue'), cameraGrid: $('#cameraGrid'),
      cameraName: $('#cameraName'), cameraSpec: $('#cameraSpec'), countdown: $('#countdown'),
      cameraNote: $('#cameraNote'), dropVeil: $('#dropVeil'),
      modalRoot: $('#modalRoot'), toastRoot: $('#toastRoot'),
      fileInput: $('#fileInput'), lutInput: $('#lutInput'), pluginInput: $('#pluginInput'), presetInput: $('#presetInput'),
      undoBtn: $('#undoBtn'), redoBtn: $('#redoBtn'),
    };
    this.store = new Store();
    this.luts = new LutLibrary();
    this.plugins = new PluginHost();
    this.renderer = null;
    this.docs = [];
    this.doc = null;
    this.bitmap = null;
    this.previewSource = null;
    this.edit = makeEdit();
    this.ui = { ...DEFAULT_UI };
    this.history = [];
    this.historyIndex = -1;
    this._gesture = null;
    this._renderQueued = false;
    this._geometryTimer = 0;
    this._lutRequest = 0;
    this._saveTimer = 0;
    this._savePromise = null;
    this._dirty = false;
    this._activeLook = 'clean';
    this._activeBand = 3;
    this._modal = null;
    this._camera = null;
    this._zoom = 1;
    this._panX = 0;
    this._panY = 0;
    this._drag = null;
    this._compareHeld = false;
    this._lastHistogram = 0;
    this._thumbUrlCache = new Map();
    this._toastId = 0;
    this._commands = [];
    this._palette = null;
    this._bound = false;
  }

  async init() {
    this.el.boot.classList.add('is-loading');
    await this.store.open();
    this.loadUi();
    await this.loadCustomLuts();
    await this.loadCustomPresets();
    await this.plugins.loadBuiltins();
    await this.loadStoredPlugins();
    this.initRenderer();
    this.buildRail();
    this.bindEvents();
    this.buildCommands();
    this.applyUi();
    this.renderDemoRow();
    this.updateTop();
    this.renderFilmstrip();
    this.renderStatus();
    this.el.app.classList.add('is-ready');
    this.el.app.setAttribute('aria-hidden', 'false');
    this.el.boot.classList.add('is-ready');
    this.el.bootStatus.textContent = 'READY / LOCAL ONLY';
    setTimeout(() => this.el.boot.classList.add('is-gone'), 380);

    const params = new URLSearchParams(location.search);
    const docs = await this.store.listDocs();
    this.docs = docs.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (params.get('demo') === '1' || params.get('demo') === '') {
      await this.loadDemos(params.get('look') || 'feld');
    } else {
      const lastId = await this.store.getMeta('lastDoc', null);
      if (lastId && this.docs.some((d) => d.id === lastId)) {
        await this.openDoc(lastId, { silent: true });
      } else if (this.docs.length) {
        await this.openDoc(this.docs[0].id, { silent: true });
      }
    }
    if (params.get('camera') === '1') this.startCamera();
    if (this.ui.sidebarView === 'camera') this.startCamera();
    this.scheduleRender();
    this.renderInspector();
    this.updateTop();
    this.renderFilmstrip();
    this.renderStatus();
    window.__DC_READY = true;
  }

  initRenderer() {
    try {
      this.renderer = new Renderer(this.el.canvas, {
        plugins: this.plugins.effects,
      });
      this.renderer.setSize(1080, 720);
    } catch (err) {
      console.error(err);
      this.el.empty.innerHTML = `<div class="empty-main"><p class="eyebrow">WEBGL2 REQUIRED</p><h1>这间暗房需要 WebGL2。</h1><p class="empty-lede">请使用较新的 Edge、Chrome、Safari 或 Android WebView 打开。错误：${esc(err.message)}</p></div>`;
      this.el.empty.hidden = false;
      this.el.viewer.hidden = true;
      throw err;
    }
  }

  buildRail() {
    const active = this.ui.sidebarView === 'camera' ? 'camera' :
      this.ui.sidebarView === 'library' ? 'library' :
      this.ui.sidebarView === 'plugins' ? 'plugins' : 'adjust';
    const html = railItems.map((item) => `
      <button class="rail-btn ${item.id === active ? 'is-active' : ''}" data-action="rail-${item.id}" data-rail="${item.id}" title="${item.label}">
        ${icon(item.icon)}<span>${item.label}</span>
      </button>`).join('') + `
      <div class="rail-spacer"></div>
      <button class="rail-btn" data-action="help" data-rail="help" title="快捷键与说明">${icon('help')}<span>帮助</span></button>
      <button class="rail-btn" data-action="settings" data-rail="settings" title="界面设置">${icon('settings')}<span>设置</span></button>`;
    this.el.rail.innerHTML = html;
  }

  bindEvents() {
    if (this._bound) return;
    this._bound = true;
    document.addEventListener('click', (e) => this.onClick(e));
    document.addEventListener('input', (e) => this.onInput(e));
    document.addEventListener('change', (e) => this.onChange(e));
    document.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    document.addEventListener('keydown', (e) => this.onKeyDown(e));
    document.addEventListener('keyup', (e) => this.onKeyUp(e));
    this.el.fileInput.addEventListener('change', () => this.importFromInput(this.el.fileInput));
    this.el.lutInput.addEventListener('change', () => this.importLutFromInput(this.el.lutInput));
    this.el.pluginInput.addEventListener('change', () => this.importPluginFromInput(this.el.pluginInput));
    this.el.presetInput.addEventListener('change', () => this.importPresetFromInput(this.el.presetInput));
    this.el.viewer.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    this.el.viewer.addEventListener('pointerdown', (e) => this.onViewerDown(e));
    window.addEventListener('pointermove', (e) => this.onViewerMove(e));
    window.addEventListener('pointerup', () => this.onViewerUp());
    window.addEventListener('resize', () => this.renderStatus());
    document.addEventListener('dragenter', (e) => this.onDragEnter(e));
    document.addEventListener('dragover', (e) => this.onDragOver(e));
    document.addEventListener('dragleave', (e) => this.onDragLeave(e));
    document.addEventListener('drop', (e) => this.onDrop(e));
    this.el.cameraVideo.addEventListener('loadedmetadata', () => this.updateCameraSpec());
    document.addEventListener('dblclick', (e) => this.onDoubleClick(e));
  }

  loadUi() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem('dc.ui') || 'null'); } catch { /* noop */ }
    this.ui = { ...DEFAULT_UI, ...(saved || {}) };
    if (!['light', 'color', 'dreikanter', 'lut', 'crop', 'detail'].includes(this.ui.tab)) this.ui.tab = 'light';
  }

  saveUi() {
    try { localStorage.setItem('dc.ui', JSON.stringify(this.ui)); } catch { /* noop */ }
  }

  applyUi() {
    const app = this.el.app;
    app.classList.toggle('theme-paper', this.ui.theme === 'paper');
    app.classList.toggle('density-compact', this.ui.density === 'compact');
    app.classList.toggle('mobile-panel', !!this.ui.mobilePanel);
    app.style.setProperty('--accent', this.ui.accent);
    app.style.setProperty('--inspector', `${this.ui.inspectorWidth}px`);
    this.el.grid.classList.toggle('is-on', !!this.ui.grid);
  }

  async loadCustomLuts() {
    const rows = await this.store.listLuts();
    for (const row of rows) this.luts.addStored(row);
  }

  async loadCustomPresets() {
    this.customPresets = await this.store.listPresets();
  }

  async loadStoredPlugins() {
    const rows = await this.store.listPlugins();
    for (const row of rows) await this.plugins.loadStoredCode(row);
    if (this.plugins.effects.length && this.renderer) {
      try { this.renderer.setPlugins(this.plugins.effects); } catch (err) { this.showToast(`插件着色器未编译：${err.message}`, 'error'); }
    }
  }

  buildCommands() {
    this._commands = [
      { id: 'import', name: '导入照片', hint: '文件', keys: 'O', run: () => this.el.fileInput.click() },
      { id: 'camera', name: '打开相机', hint: '导航', keys: 'C', run: () => this.startCamera() },
      { id: 'library', name: '打开图库', hint: '导航', run: () => this.openLibrary() },
      { id: 'export', name: '导出照片', hint: '文件', keys: 'E', run: () => this.openExport() },
      { id: 'preset-save', name: '保存当前外观', hint: '外观', keys: 'S', run: () => this.openPresetSave() },
      { id: 'preset-manage', name: '管理外观与预设', hint: '外观', run: () => this.openPresets() },
      { id: 'copy-edit', name: '复制当前调整', hint: '编辑', run: () => this.copyEdit() },
      { id: 'paste-edit', name: '粘贴调整', hint: '编辑', run: () => this.pasteEdit() },
      { id: 'reset-edit', name: '重置全部调整', hint: '编辑', run: () => this.resetAll() },
      { id: 'fit', name: '适合窗口', hint: '视图', keys: 'F', run: () => this.fitView() },
      { id: 'zoom-100', name: '100% 查看', hint: '视图', keys: 'Ctrl 1', run: () => this.setZoom(1) },
      { id: 'compare', name: '切换原图对比', hint: '视图', keys: '\\', run: () => this.setCompare(!this._compareHeld) },
      { id: 'theme', name: '切换暗房 / 亮房', hint: '界面', run: () => this.toggleTheme() },
      { id: 'grid', name: '切换三分构图网格', hint: '视图', keys: 'G', run: () => this.toggleGrid() },
      { id: 'clipping', name: '切换高光 / 阴影警告', hint: '视图', keys: 'Shift C', run: () => this.toggleClipping() },
      { id: 'plugins', name: '管理插件', hint: '扩展', run: () => this.openPlugins() },
      { id: 'help', name: '快捷键与关于', hint: '帮助', keys: '?', run: () => this.openHelp() },
      { id: 'settings', name: '界面设置', hint: '帮助', run: () => this.openSettings() },
    ];
    for (const cmd of this.plugins.commands) {
      this._commands.push({
        id: cmd.id,
        name: cmd.name,
        hint: cmd.hint || '插件',
        run: () => {
          try { cmd.run(this); } catch (err) { this.showToast(err.message, 'error'); }
        },
      });
    }
  }

  async refreshCommands() {
    this.buildCommands();
  }

  /* ------------------------------------------------------------------ *
   *  document lifecycle
   * ------------------------------------------------------------------ */

  async importFromInput(input) {
    const files = [...(input.files || [])];
    input.value = '';
    if (!files.length) return;
    await this.importFiles(files);
  }

  async importFiles(files) {
    const images = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|avif)$/i.test(f.name));
    if (!images.length) {
      this.showToast('没有可读取的图片', 'warn');
      return;
    }
    this.showToast(images.length > 1 ? `正在读取 ${images.length} 张照片…` : '正在读取照片…');
    let first = null;
    for (const file of images) {
      try {
        const decoded = await decodeImage(file, file.name.replace(/\.[^.]+$/, ''));
        const exif = await parseExif(file);
        const thumbSource = makeThumb(decoded.bitmap, 360);
        const thumbBlob = await canvasToBlob(thumbSource, 'image/jpeg', 0.8);
        const now = Date.now();
        const doc = {
          id: `doc-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: decoded.name || '未命名',
          width: decoded.width,
          height: decoded.height,
          type: file.type || 'image/jpeg',
          size: file.size,
          blob: file,
          thumbBlob,
          exif,
          edit: this.plugins.hydrate(makeEdit()),
          createdAt: now,
          updatedAt: now,
        };
        await this.store.putDoc(this.toRecord(doc));
        this.docs.unshift(doc);
        if (!first) first = doc;
      } catch (err) {
        console.error(err);
        this.showToast(`无法读取 ${file.name}：${err.message}`, 'error');
      }
    }
    if (first) {
      await this.openDoc(first.id, { silent: true });
      this.showToast(images.length > 1 ? `已放入 ${images.length} 张照片` : '照片已放入暗房', 'good');
    }
    this.renderFilmstrip();
    this.renderInspector();
    this.updateTop();
  }

  toRecord(doc) {
    return {
      id: doc.id, name: doc.name, width: doc.width, height: doc.height,
      type: doc.type, size: doc.size, blob: doc.blob, thumbBlob: doc.thumbBlob,
      exif: doc.exif || {}, edit: doc.edit || makeEdit(),
      createdAt: doc.createdAt || Date.now(), updatedAt: doc.updatedAt || Date.now(),
      demo: !!doc.demo, credit: doc.credit || '', sourceFile: doc.sourceFile || '',
    };
  }

  async openDoc(id, opts = {}) {
    if (!id) return;
    if (this.doc && this.doc.id === id && this.bitmap) {
      this.ui.sidebarView = 'develop';
      this.updateRail();
      return;
    }
    if (this.doc) await this.saveNow();
    let row = this.docs.find((d) => d.id === id);
    if (!row) row = await this.store.getDoc(id);
    if (!row) {
      this.showToast('照片不在本地库中', 'error');
      return;
    }
    try {
      const decoded = row.blob ? await decodeImage(row.blob, row.name) : null;
      if (!decoded) throw new Error('照片数据缺失');
      this.doc = row;
      this.bitmap = decoded.bitmap;
      this.edit = this.plugins.hydrate(normalizeEdit(row.edit));
      this._activeLook = this.inferLook();
      this.history = [clone(this.edit)];
      this.historyIndex = 0;
      this._zoom = 1;
      this._panX = 0;
      this._panY = 0;
      this.ui.sidebarView = 'develop';
      this.ui.mobilePanel = false;
      this.el.empty.hidden = true;
      this.el.viewer.hidden = false;
      this.el.cameraView.hidden = true;
      await this.rebuildGeometry(true);
      await this.applyLut();
      this.renderNow();
      this.updateTop();
      this.renderInspector();
      this.renderFilmstrip();
      this.renderStatus();
      this.applyUi();
      this.updateRail();
      await this.store.setMeta('lastDoc', id);
      if (!opts.silent) this.showToast('已打开', 'good');
    } catch (err) {
      console.error(err);
      this.showToast(`无法打开：${err.message}`, 'error');
    }
  }

  async loadDemos(lookId = 'feld') {
    this.el.bootStatus.textContent = 'LOADING SAMPLE NEGATIVES';
    const beforeIds = new Set(this.docs.map((d) => d.id));
    for (const demo of DEMOS) {
      if (this.docs.some((d) => d.id === demo.id)) continue;
      try {
        const res = await fetch(demo.file);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const decoded = await decodeImage(blob, demo.name);
        let thumbBlob = null;
        try {
          const tr = await fetch(demo.thumb);
          if (tr.ok) thumbBlob = await tr.blob();
        } catch { /* noop */ }
        if (!thumbBlob) thumbBlob = await canvasToBlob(makeThumb(decoded.bitmap, 360), 'image/jpeg', 0.8);
        const now = Date.now();
        const doc = {
          id: demo.id, name: demo.name, width: decoded.width, height: decoded.height,
          type: 'image/jpeg', size: blob.size, blob, thumbBlob, exif: {},
          edit: this.plugins.hydrate(makeEdit()), createdAt: now, updatedAt: now,
          demo: true, credit: demo.credit, sourceFile: demo.file,
        };
        await this.store.putDoc(this.toRecord(doc));
        this.docs.push(doc);
      } catch (err) {
        console.warn('demo failed', demo.id, err);
      }
    }
    this.docs.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    const first = DEMOS[0];
    const firstWasNew = !beforeIds.has(first.id);
    if (this.docs.some((d) => d.id === first.id)) {
      await this.openDoc(first.id, { silent: true });
      if (firstWasNew) {
        const p = PRESETS.find((x) => x.id === lookId) || PRESETS[1];
        this.applyPreset(p, { silent: true });
      }
      this.showToast('示例照片已就位 · 公有领域', 'good');
    } else {
      this.showToast('示例照片读取失败', 'error');
    }
    this.renderFilmstrip();
  }

  async openDocByOffset(offset) {
    if (!this.docs.length) return;
    const idx = this.docs.findIndex((d) => d.id === this.doc?.id);
    const next = this.docs[(idx + offset + this.docs.length) % this.docs.length];
    await this.openDoc(next.id);
  }

  async deleteDoc(id) {
    const doc = this.docs.find((d) => d.id === id);
    if (!doc) return;
    await this.openConfirm({
      title: '从暗房移除这张照片？',
      body: `「${esc(doc.name)}」会从本机图库和未导出的调整记录中移除。原始文件不会被删除。`,
      confirmText: '移除',
      onConfirm: async () => {
        await this.store.deleteDoc(id);
        this.docs = this.docs.filter((d) => d.id !== id);
        if (this.doc?.id === id) {
          this.doc = null;
          this.bitmap = null;
          this.previewSource = null;
          this.edit = makeEdit();
          this.el.viewer.hidden = true;
          this.el.empty.hidden = false;
          this.el.cameraView.hidden = true;
          this.renderInspector();
          this.updateTop();
          this.renderStatus();
          await this.store.setMeta('lastDoc', this.docs[0]?.id || null);
          if (this.docs[0]) await this.openDoc(this.docs[0].id, { silent: true });
        }
        this.renderFilmstrip();
        this.closeModal();
        this.showToast('已从图库移除', 'good');
      },
    });
  }

  async rebuildGeometry(resetZoom = false) {
    if (!this.bitmap) return;
    const mobile = matchMedia('(max-width: 760px)').matches;
    this.previewSource = renderGeometry(this.bitmap, this.edit.crop, mobile ? 1500 : 2200);
    if (!this.renderer) return;
    this.renderer.setSource(this.previewSource.canvas);
    const max = mobile ? 1500 : 1800;
    const k = Math.min(1, max / Math.max(this.previewSource.width, this.previewSource.height));
    this.renderer.setSize(this.previewSource.width * k, this.previewSource.height * k);
    if (resetZoom) {
      this._zoom = 1;
      this._panX = 0;
      this._panY = 0;
      this.applyTransform(true);
    }
    this.scheduleRender();
  }

  scheduleGeometry() {
    clearTimeout(this._geometryTimer);
    this._geometryTimer = setTimeout(async () => {
      await this.rebuildGeometry(false);
      this.renderInspector();
    }, 80);
  }

  async applyLut() {
    const req = ++this._lutRequest;
    const id = this.edit.lut?.id;
    if (!id) {
      this.renderer.setLut(null);
      this.scheduleRender();
      return;
    }
    try {
      const lut = await this.luts.load(id);
      if (req !== this._lutRequest) return;
      this.renderer.setLut(lut);
      this.scheduleRender();
    } catch (err) {
      console.warn(err);
      if (req !== this._lutRequest) return;
      this.showToast(`LUT 未载入：${err.message}`, 'error');
      this.renderer.setLut(null);
      this.scheduleRender();
    }
  }

  /* ------------------------------------------------------------------ *
   *  editing + history
   * ------------------------------------------------------------------ */

  setEditValue(path, value, opts = {}) {
    setPath(this.edit, path, value);
    this._dirty = true;
    if (!opts.keepLook) this._activeLook = null;
    this.markDirty();
    if (path.startsWith('crop.')) this.scheduleGeometry();
    this.scheduleRender();
    this.scheduleSave();
    if (path === 'lut.id') this.applyLut();
    if (path.startsWith('plugins.')) this.renderPluginPanelOnly();
  }

  beginGesture() {
    if (!this._gesture) this._gesture = clone(this.edit);
  }

  commitGesture() {
    if (!this._gesture) return;
    const before = this._gesture;
    this._gesture = null;
    if (JSON.stringify(before) !== JSON.stringify(this.edit)) this.recordHistory();
  }

  recordHistory() {
    if (this.historyIndex < 0) {
      this.history = [clone(this.edit)];
      this.historyIndex = 0;
    }
    this.history = this.history.slice(0, this.historyIndex + 1);
    this.history.push(clone(this.edit));
    if (this.history.length > 45) this.history.shift();
    this.historyIndex = this.history.length - 1;
    this.updateUndo();
  }

  undo() {
    if (this.historyIndex <= 0) return;
    this.historyIndex--;
    this.edit = clone(this.history[this.historyIndex]);
    this.plugins.hydrate(this.edit);
    this._activeLook = null;
    this.updateUndo();
    this.afterHistoryJump();
  }

  redo() {
    if (this.historyIndex >= this.history.length - 1) return;
    this.historyIndex++;
    this.edit = clone(this.history[this.historyIndex]);
    this.plugins.hydrate(this.edit);
    this._activeLook = null;
    this.updateUndo();
    this.afterHistoryJump();
  }

  afterHistoryJump() {
    this.applyLut();
    this.rebuildGeometry(false);
    this.renderNow();
    this.renderInspector();
    this.updateTop();
    this.scheduleSave();
    this.markDirty();
  }

  updateUndo() {
    if (this.el.undoBtn) this.el.undoBtn.disabled = this.historyIndex <= 0;
    if (this.el.redoBtn) this.el.redoBtn.disabled = this.historyIndex >= this.history.length - 1;
  }

  markDirty() {
    this._dirty = true;
    this.el.saveDot.classList.remove('is-saved');
    this.el.saveDot.classList.add('is-dirty');
    this.el.saveDot.title = '正在保存';
  }

  scheduleSave() {
    this.markDirty();
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.saveNow(), 700);
  }

  async saveNow() {
    if (!this.doc) return;
    clearTimeout(this._saveTimer);
    const revision = (this._saveRevision = (this._saveRevision || 0) + 1);
    const doc = this.doc;
    const record = this.toRecord({
      ...doc,
      edit: clone(this.edit),
      updatedAt: Date.now(),
    });
    this.doc.updatedAt = record.updatedAt;
    this.doc.edit = record.edit;
    const inList = this.docs.find((d) => d.id === doc.id);
    if (inList) {
      inList.updatedAt = record.updatedAt;
      inList.edit = record.edit;
    }
    try {
      const thumbBlob = await this.makeCanvasThumb();
      if (thumbBlob) {
        record.thumbBlob = thumbBlob;
        for (const target of [doc, inList]) {
          if (!target) continue;
          if (target._thumbUrl) {
            URL.revokeObjectURL(target._thumbUrl);
            target._thumbUrl = null;
          }
          target.thumbBlob = thumbBlob;
        }
      }
      // A newer slider movement may have started another save while the
      // thumbnail was encoding. Do not let an older snapshot win.
      if (revision !== this._saveRevision) return;
      await this.store.putDoc(record);
      this._dirty = false;
      this.el.saveDot.classList.remove('is-dirty');
      this.el.saveDot.classList.add('is-saved');
      this.el.saveDot.title = '已保存于本机';
      this.renderFilmstrip();
    } catch (err) {
      console.warn(err);
      this.showToast('本地保存失败', 'error');
    }
  }

  async makeCanvasThumb() {
    if (!this.renderer || !this.previewSource || !this.doc) return null;
    try {
      const src = this.el.canvas;
      const max = 240;
      const k = Math.min(1, max / Math.max(src.width, src.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(src.width * k));
      c.height = Math.max(1, Math.round(src.height * k));
      const ctx = c.getContext('2d');
      ctx.drawImage(src, 0, 0, c.width, c.height);
      return await canvasToBlob(c, 'image/jpeg', 0.76);
    } catch {
      return null;
    }
  }

  /* ------------------------------------------------------------------ *
   *  rendering
   * ------------------------------------------------------------------ */

  scheduleRender() {
    if (this._renderQueued) return;
    this._renderQueued = true;
    requestAnimationFrame(() => {
      this._renderQueued = false;
      this.renderNow();
    });
  }

  renderNow() {
    if (!this.renderer) return;
    try {
      this.renderer.render(this.edit, {
        original: this._compareHeld || this.ui.compare,
        clipping: this.ui.showClipping,
        seed: 1.618,
      });
      this.updateHistogram();
      this.updateZoomReadout();
    } catch (err) {
      console.error(err);
      this.showToast(`显影失败：${err.message}`, 'error');
    }
  }

  updateHistogram() {
    if (!this.doc) return;
    const now = performance.now();
    if (now - this._lastHistogram < 90) return;
    this._lastHistogram = now;
    const canvas = document.getElementById('histogram');
    if (!canvas) return;
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d');
    const glc = this.el.canvas;
    if (!glc.width || !glc.height) return;
    const tmp = document.createElement('canvas');
    tmp.width = 160;
    tmp.height = 90;
    const tctx = tmp.getContext('2d', { willReadFrequently: true });
    tctx.drawImage(glc, 0, 0, tmp.width, tmp.height);
    let data;
    try { data = tctx.getImageData(0, 0, tmp.width, tmp.height).data; } catch { return; }
    const bins = new Array(64).fill(0);
    const rb = new Array(64).fill(0);
    const gb = new Array(64).fill(0);
    const bb = new Array(64).fill(0);
    let shadowClip = 0;
    let highClip = 0;
    const total = tmp.width * tmp.height;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] / 255;
      const g = data[i + 1] / 255;
      const b = data[i + 2] / 255;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      bins[Math.min(63, Math.floor(l * 64))]++;
      rb[Math.min(63, Math.floor(r * 64))]++;
      gb[Math.min(63, Math.floor(g * 64))]++;
      bb[Math.min(63, Math.floor(b * 64))]++;
      if (l < 0.02) shadowClip++;
      if (l > 0.98) highClip++;
    }
    const max = Math.max(...bins, 1);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#070807';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(205,200,185,.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const x = (w / 4) * i;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      const y = (h / 4) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    const drawChannel = (arr, color) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      const cmax = Math.max(...arr, 1);
      for (let i = 0; i < 64; i++) {
        const x = (i / 63) * w;
        const y = h - (arr[i] / cmax) * (h - 3);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };
    drawChannel(rb, 'rgba(201,82,51,.48)');
    drawChannel(gb, 'rgba(140,155,119,.42)');
    drawChannel(bb, 'rgba(113,137,160,.46)');
    drawChannel(bins, 'rgba(225,220,207,.52)');
    const sc = document.getElementById('clipShadow');
    const hc = document.getElementById('clipHigh');
    if (sc) sc.textContent = `${((shadowClip / total) * 100).toFixed(1)}%`;
    if (hc) hc.textContent = `${((highClip / total) * 100).toFixed(1)}%`;
    const clipBadge = document.getElementById('clipBadge');
    if (clipBadge) clipBadge.textContent = this.ui.showClipping ? 'WARN ON' : 'WARN OFF';
  }

  applyTransform(noAnimation = false) {
    const c = this.el.canvas;
    if (!c) return;
    if (noAnimation) c.classList.add('is-dragging');
    c.style.transform = `translate(${this._panX}px, ${this._panY}px) scale(${this._zoom})`;
    if (noAnimation) requestAnimationFrame(() => c.classList.remove('is-dragging'));
    this.updateZoomReadout();
  }

  setZoom(z) {
    this._zoom = clamp(Number(z) || 1, 0.25, 8);
    if (this._zoom === 1) {
      this._panX = 0;
      this._panY = 0;
    }
    this.applyTransform();
  }

  fitView() {
    this._zoom = 1;
    this._panX = 0;
    this._panY = 0;
    this.applyTransform();
  }

  zoomBy(factor) {
    this.setZoom(this._zoom * factor);
  }

  updateZoomReadout() {
    if (!this.el.zoomReadout) return;
    this.el.zoomReadout.textContent = Math.abs(this._zoom - 1) < 0.001 ? 'FIT' : `${Math.round(this._zoom * 100)}%`;
  }

  setCompare(on) {
    this._compareHeld = !!on;
    document.querySelector('[data-action="compare"]')?.classList.toggle('is-on', !!on);
    this.scheduleRender();
  }

  setTab(tab) {
    this.ui.tab = tab;
    this.saveUi();
    this.renderInspector();
  }

  /* ------------------------------------------------------------------ *
   *  panels
   * ------------------------------------------------------------------ */

  renderInspector() {
    if (!this.el.inspector) return;
    if (!this.doc) {
      this.el.inspector.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-top"><span class="eyebrow">DEVELOP / —</span></div>
          <div class="tabs">${['light','color','dreikanter','lut','crop','detail'].map((t, i) => `<button class="tab-btn ${t === this.ui.tab ? 'is-active' : ''}" data-action="tab" data-tab="${t}">${['光线','色彩','三面','LUT','裁剪','细节'][i]}</button>`).join('')}</div>
        </div>
        <div class="inspector-body"><div class="panel-pad"><p class="note">打开一张照片，或载入示例。面板会在这里等你。</p></div></div>`;
      return;
    }
    const lookHtml = this.renderLookChips();
    const histHtml = this.ui.tab === 'crop' ? '' : this.renderHistogramBlock();
    const close = `<button class="inspector-close" data-action="close-inspector" aria-label="关闭调整面板">×</button>`;
    this.el.inspector.innerHTML = `
      <div class="inspector-head">
        <div class="inspector-top">
          <span class="eyebrow">DEVELOP / ${esc(String(this.doc.name || '').toUpperCase().slice(0, 26))}</span>
          <div style="display:flex;align-items:center;gap:6px">
            <button class="text-btn" data-action="info" title="文件信息" style="padding:2px 4px">INFO</button>
            ${close}
          </div>
        </div>
        ${lookHtml}
        ${histHtml}
        <div class="tabs">${[['light','光线'],['color','色彩'],['dreikanter','三面'],['lut','LUT'],['crop','裁剪'],['detail','细节']].map(([t, label]) => `<button class="tab-btn ${t === this.ui.tab ? 'is-active' : ''}" data-action="tab" data-tab="${t}">${label}</button>`).join('')}</div>
      </div>
      <div class="inspector-body" id="inspectorBody">${this.renderTab(this.ui.tab)}</div>`;
    requestAnimationFrame(() => this.updateHistogram());
  }

  inferLook() {
    const colorKeys = [
      'exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks',
      'temp', 'tint', 'saturation', 'vibrance', 'clarity', 'sharpness',
      'grain', 'grainSize', 'vignette', 'halation', 'lens', 'hsl', 'lut', 'dreikanter',
    ];
    const fingerprint = (edit) => JSON.stringify(colorKeys.map((k) => edit[k]));
    const here = fingerprint(this.edit);
    for (const preset of [...PRESETS, ...(this.customPresets || [])]) {
      const candidate = preset.custom ? normalizeEdit(preset.edit) : makeEdit(preset.edit);
      if (fingerprint(candidate) === here) return preset.id;
    }
    return null;
  }

  renderLookChips() {
    const all = [
      ...PRESETS.map((p) => ({ ...p, custom: false })),
      ...(this.customPresets || []).map((p) => ({ ...p, custom: true })),
    ];
    const active = all.find((p) => p.id === this._activeLook);
    const chips = all.map((p) => `
      <button class="look-swatch ${this._activeLook === p.id ? 'is-active' : ''}" data-action="apply-preset" data-preset="${esc(p.id)}" title="${esc(p.name)} · ${esc(p.note || '')}" aria-label="${esc(p.name)}">
        <i style="--swatch:${esc(p.accent || '#9a9d90')}"></i>
      </button>`).join('');
    return `<div class="look-strip">
      <span class="look-label">LOOK</span>
      <div class="look-swatches">${chips}</div>
      <span class="look-current">${esc(active?.name || '自定义')}</span>
      <button class="look-add" data-action="preset-save" title="保存当前外观">＋</button>
      <button class="look-add" data-action="preset-manage" title="管理外观与预设">⋯</button>
    </div>`;
  }

  renderHistogramBlock() {
    if (!this.ui.showHistogram) {
      return `<div class="hist-wrap" style="padding-top:7px;padding-bottom:7px"><div class="hist-head"><span>HISTOGRAM</span><button data-action="toggle-histogram">SHOW</button></div></div>`;
    }
    return `<div class="hist-wrap">
      <div class="hist-head"><span>HISTOGRAM · sRGB</span><button data-action="toggle-histogram">HIDE</button></div>
      <canvas class="hist-canvas" id="histogram" width="512" height="124"></canvas>
      <div class="hist-meta"><span>SHADOW <b id="clipShadow">—</b></span><span id="clipBadge" style="color:var(--dim)">WARN OFF</span><span>HIGHLIGHT <b id="clipHigh">—</b></span></div>
    </div>`;
  }

  renderTab(tab) {
    switch (tab) {
      case 'light': return this.renderLight();
      case 'color': return this.renderColor();
      case 'dreikanter': return this.renderDreikanter();
      case 'lut': return this.renderLut();
      case 'crop': return this.renderCrop();
      case 'detail': return this.renderDetail();
      default: return '';
    }
  }

  ctl(label, path, opts = {}) {
    const raw = getPath(this.edit, path) ?? 0;
    const min = opts.min ?? -100;
    const max = opts.max ?? 100;
    const step = opts.step ?? 1;
    const p = ((raw - min) / (max - min)) * 100;
    const unit = opts.unit || '';
    const hint = opts.hint ? `<span class="ctl-hint">${esc(opts.hint)}</span>` : '';
    const cls = opts.cls || '';
    return `<div class="ctl" data-ctl="${path}">
      <div class="ctl-head"><span class="ctl-label" data-reset-path="${path}" title="双击复位">${esc(label)}${hint}</span><span style="display:flex;align-items:center;gap:5px"><input class="ctl-val" type="number" data-num="${path}" value="${esc(fmt(raw, step))}" min="${min}" max="${max}" step="${step}">${unit ? `<span class="ctl-hint" style="margin:0">${esc(unit)}</span>` : ''}</span></div>
      <div class="ctl-track"><input class="slider ${cls}" type="range" data-path="${path}" min="${min}" max="${max}" step="${step}" value="${raw}" style="--p:${p}%"></div>
      ${opts.scale ? `<div class="ctl-scale"><span>${esc(opts.scale[0])}</span><span>${esc(opts.scale[1])}</span></div>` : ''}
    </div>`;
  }

  secHead(title, resetKey = '') {
    return `<div class="sec-head"><h3>${esc(title)}</h3><span class="rule"></span>${resetKey ? `<button class="reset" data-reset-section="${resetKey}">复位</button>` : ''}</div>`;
  }

  switchRow(label, path, hint = '') {
    return `<div class="ctl" style="display:flex;justify-content:space-between;align-items:center;padding:6px 0">
      <span class="ctl-label">${esc(label)}${hint ? `<span class="ctl-hint">${esc(hint)}</span>` : ''}</span>
      <label class="switch"><input type="checkbox" data-toggle="${path}" ${getPath(this.edit, path) ? 'checked' : ''}><i></i><span></span></label>
    </div>`;
  }

  renderLight() {
    return `<div class="panel-pad">
      <div class="sec">
        ${this.secHead('EXPOSURE / 光线', 'light')}
        ${this.ctl('曝光', 'exposure', { min: -3, max: 3, step: 0.05, unit: 'EV' })}
        ${this.ctl('对比', 'contrast', { min: -100, max: 100, hint: '＋ 更硬' })}
        ${this.ctl('高光', 'highlights', { min: -100, max: 100, hint: '− 收回' })}
        ${this.ctl('阴影', 'shadows', { min: -100, max: 100, hint: '＋ 打开' })}
        ${this.ctl('白点', 'whites')}
        ${this.ctl('黑点', 'blacks')}
      </div>
      <div class="sec">
        ${this.secHead('WHITE BALANCE / 白平衡', 'wb')}
        ${this.ctl('色温', 'temp', { min: -100, max: 100, cls: 'warm', hint: '− 冷 / ＋ 暖', scale: ['冷', '暖'] })}
        ${this.ctl('色调', 'tint', { min: -100, max: 100, cls: 'tint', scale: ['绿', '品红'] })}
        <div class="btn-row"><button class="small-btn" data-action="auto-wb">中和白平衡</button><span class="note" style="padding-top:5px">按画面平均值求解，不做猜测。</span></div>
      </div>
      <div class="sec">
        ${this.secHead('FILE / 文件')}
        <div class="dual-read"><span>${esc(this.doc.name)}</span><b>${displayDims(this.doc.width, this.doc.height)}</b></div>
        <div class="dual-read"><span>${esc((this.doc.type || 'image').replace('image/', '').toUpperCase())} · ${formatBytes(this.doc.size)}</span><b>sRGB</b></div>
        <div class="btn-row"><button class="small-btn" data-action="info">EXIF / 信息</button><button class="small-btn" data-action="export">导出…</button></div>
      </div>
    </div>`;
  }

  renderColor() {
    const band = HSL_BANDS[this._activeBand] || HSL_BANDS[0];
    const bandValues = this.edit.hsl[this._activeBand] || { hue: 0, sat: 0, lum: 0 };
    const swatch = hsvColor(band.hue + (bandValues.hue || 0), Math.max(0.12, 0.45 + bandValues.sat / 220, 0.92));
    return `<div class="panel-pad">
      <div class="sec">
        ${this.secHead('COLOR / 色彩', 'color')}
        ${this.ctl('饱和度', 'saturation')}
        ${this.ctl('自然饱和度', 'vibrance', { hint: '护住肤色' })}
      </div>
      <div class="sec">
        ${this.secHead('COLOR MIXER / 分区色彩', 'hsl')}
        <div class="hsl-bands">${HSL_BANDS.map((b, i) => `<button class="hsl-band ${i === this._activeBand ? 'is-active' : ''}" data-action="hsl-band" data-index="${i}" style="--band:${hsvColor(b.hue, .62, .86)}"><i></i>${b.label}</button>`).join('')}</div>
        <div class="hsl-preview"><span>${esc(band.label.toUpperCase())} / ${String(band.hue).padStart(3, '0')}°</span><b style="--swatch:${swatch}"></b></div>
        ${this.ctl('色相', `hsl.${this._activeBand}.hue`, { min: -100, max: 100, cls: 'hue' })}
        ${this.ctl('饱和度', `hsl.${this._activeBand}.sat`, { min: -100, max: 100 })}
        ${this.ctl('明度', `hsl.${this._activeBand}.lum`, { min: -100, max: 100 })}
      </div>
      <div class="sec">
        ${this.secHead('TONE / 过渡')}
        <p class="note">色彩只在有颜色的地方发生。灰色不会因为滑块而动。</p>
      </div>
    </div>`;
  }

  renderDreikanter() {
    const d = this.edit.dreikanter;
    const activeCam = Object.keys(CAMERAS).find((id) => {
      const f = CAMERAS[id].facets;
      return d.facets?.a?.hue === f.a.hue && d.facets?.b?.hue === f.b.hue && d.facets?.c?.hue === f.c.hue;
    });
    const facetLabel = (key, label, desc) => {
      const f = d.facets[key];
      return `<div class="facet-row">
        <div class="facet-title"><span><i style="--facet:${hsvColor(f.hue, .6, .9)}"></i>${label}<small style="color:var(--dim);font-family:var(--mono);font-size:7px">${desc}</small></span><button data-action="facet-reset" data-facet="${key}">RESET</button></div>
        ${this.ctl('色相', `dreikanter.facets.${key}.hue`, { min: 0, max: 360, cls: 'hue', unit: '°' })}
        ${this.ctl('饱和', `dreikanter.facets.${key}.sat`, { min: 0, max: 100 })}
      </div>`;
    };
    return `<div class="panel-pad">
      <div class="sec">
        <div class="sec-head"><h3>DREIKANTER / 三面相机</h3><span class="rule"></span><label class="switch"><input type="checkbox" data-toggle="dreikanter.enabled" ${d.enabled ? 'checked' : ''}><i></i><span></span></label></div>
        <div class="camera-cards">${Object.entries(CAMERAS).map(([id, c]) => `
          <button class="camera-card ${activeCam === id ? 'is-active' : ''}" data-action="apply-camera" data-camera="${id}">
            <span class="cc-top">${triangleMark(hsvColor(c.facets.c.hue, .6, .9))}<span class="tag">${id}</span></span>
            <b>${esc(c.sub)}</b><em>${esc(c.name)}</em><small>${esc(c.note)}</small>
          </button>`).join('')}</div>
        <div class="facet-vis">
          <svg viewBox="0 0 120 104" aria-hidden="true">
            <polygon points="60,5 116,99 4,99" fill="none" stroke="var(--line-strong)" stroke-width="1"/>
            <polygon points="60,5 60,68 4,99" fill="${hsvColor(d.facets.a.hue, .55, .9)}" opacity=".55"/>
            <polygon points="60,5 116,99 60,68" fill="${hsvColor(d.facets.b.hue, .5, .8)}" opacity=".48"/>
            <polygon points="4,99 60,68 116,99" fill="${hsvColor(d.facets.c.hue, .6, .9)}" opacity=".52"/>
            <path d="M60 5v63M60 68 4 99M60 68l56 31" fill="none" stroke="var(--bg-deep)" stroke-width="1.5"/>
            <circle cx="60" cy="68" r="2.4" fill="var(--accent)"/>
          </svg>
          <span class="triangle-label tl1">A / SHADOW</span><span class="triangle-label tl2">C / HIGHLIGHT</span>
        </div>
        <div class="facet-row">${facetLabel('a', '阴影面', 'A')}${facetLabel('b', '中调面', 'B')}${facetLabel('c', '高光面', 'C')}</div>
      </div>
      <div class="sec">
        ${this.secHead('CUT / 三面结构')}
        ${this.ctl('切分', 'dreikanter.cut', { hint: '移动三面重心' })}
        ${this.ctl('扩散', 'dreikanter.width', { min: 0, max: 100 })}
        ${this.ctl('边棱', 'dreikanter.edge', { min: 0, max: 100 })}
        ${this.ctl('折射', 'dreikanter.prism', { min: 0, max: 100 })}
        ${this.ctl('褪色', 'dreikanter.fade', { min: 0, max: 100 })}
      </div>
      <div class="sec">
        ${this.secHead('CAMERA / 相机')}
        <p class="note">${activeCam ? `${CAMERAS[activeCam].name} · ${CAMERAS[activeCam].note}` : '自定义三面。调好后可以连同其他参数一起存成外观。'}</p>
        <div class="btn-row"><button class="small-btn" data-action="preset-save">存为外观</button><button class="small-btn" data-action="facet-reset-all">全部复位</button></div>
      </div>
    </div>`;
  }

  renderLut() {
    const active = this.edit.lut?.id || '';
    const meta = this.luts.find(active);
    const cards = [{ id: '', name: '无 LUT', tag: 'NEUTRAL', builtin: true }, ...LUT_BUILTINS].map((l) => {
      const swatch = this.lutSwatch(l.id);
      return `<button class="lut-card ${active === l.id ? 'is-active' : ''}" data-action="lut-select" data-lut="${l.id}">
        <span class="lut-swatch" style="--swatch:${swatch}"></span><b>${esc(l.name)}</b><span>${esc(l.tag)}</span>
      </button>`;
    }).join('');
    const custom = (this.luts.custom || []).map((l) => `
      <button class="lut-card ${active === l.id ? 'is-active' : ''}" data-action="lut-select" data-lut="${esc(l.id)}" data-custom="1">
        <span class="lut-swatch" style="--swatch:${this.lutSwatch(l.id)}"></span><b>${esc(l.name)}</b><span>${esc(l.tag)} · ${l.size || '?'}³</span>
      </button>`).join('');
    return `<div class="panel-pad">
      <div class="sec">
        ${this.secHead('3D LUT / 查找表', 'lut')}
        ${this.ctl('强度', 'lut.intensity', { min: 0, max: 100, hint: meta ? meta.name : '无' })}
        <div class="note" style="margin:4px 0 10px">.cube · 3D · sRGB。LUT 只改变颜色，不改变几何。</div>
        <div class="lut-grid">${cards}${custom}</div>
      </div>
      <div class="sec">
        ${this.secHead('MANAGE / 管理')}
        <div class="btn-row">
          <button class="small-btn accent" data-action="lut-import">导入 .cube</button>
          <button class="small-btn" data-action="lut-bake" ${!meta ? 'disabled style="opacity:.4"' : ''}>烘焙当前外观</button>
          <button class="small-btn" data-action="lut-clear" ${!active ? 'disabled style="opacity:.4"' : ''}>移除</button>
        </div>
        <p class="note" style="margin-top:9px">“烘焙”会把当前颜色管线写成一个 33³ 的 .cube，方便带到其他软件。颗粒、暗角与裁切属于空间效果，不会被烘焙。</p>
      </div>
    </div>`;
  }

  lutSwatch(id) {
    if (!id) return 'linear-gradient(90deg,#3b3e36,#7d8073,#c6c1b2,#efeadc)';
    const lut = this.luts.cache.get(id);
    if (lut) {
      const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => {
        const c = evaluateColor([t, t, t], { ...this.edit, lut: { id: '', intensity: 0 } }, lut);
        return rgbToHex(c);
      });
      return `linear-gradient(90deg, ${pts.join(',')})`;
    }
    return 'linear-gradient(90deg,#5a4838,#8f856c,#c8bc9a,#e7dfc8)';
  }

  renderCrop() {
    const crop = this.edit.crop;
    const rotated = crop.rotate % 180 !== 0;
    const ratio = aspectRatio(crop, this.doc.width, this.doc.height);
    const [ow, oh] = outputDimensions(this.doc.width, this.doc.height, crop, 0);
    return `<div class="panel-pad">
      <div class="sec">
        ${this.secHead('CROP / 裁切', 'crop')}
        <div class="aspects">${ASPECTS.map((a) => `<button class="aspect-btn ${crop.aspect === a.id ? 'is-active' : ''}" data-action="aspect" data-aspect="${a.id}">${a.label}</button>`).join('')}</div>
        <div class="crop-dims"><span>输出 <b>${displayDims(ow, oh)} px</b></span><span>${rotated ? '已旋转 90°' : '原始方向'} · ${ratio.toFixed(2)}:1</span></div>
        ${this.ctl('缩放', 'crop.zoom', { min: 1, max: 3, step: 0.01, hint: '只放大不补边' })}
        ${this.ctl('水平位置', 'crop.x')}
        ${this.ctl('垂直位置', 'crop.y')}
      </div>
      <div class="sec">
        ${this.secHead('ORIENTATION / 方向')}
        <div class="rotate-grid">
          <button class="small-btn" data-action="rotate-left">↺ 逆时针 90°</button>
          <button class="small-btn" data-action="rotate-right">↻ 顺时针 90°</button>
          <button class="small-btn" data-action="flip-h">↔ 水平翻转</button>
          <button class="small-btn" data-action="flip-v">↕ 垂直翻转</button>
        </div>
        <div class="btn-row"><button class="small-btn" data-action="reset-crop">复位裁切</button><button class="small-btn" data-action="toggle-grid">构图网格</button></div>
        <p class="note" style="margin-top:9px">拖动画面可以移动裁切位置。滚轮缩放也只是看，真正的像素在导出时按原始数据重新计算。</p>
      </div>
    </div>`;
  }

  renderDetail() {
    const effects = this.plugins.effects || [];
    const pluginHtml = effects.map((e) => {
      const state = this.edit.plugins[e.id] || { enabled: false, values: {} };
      return `<div class="plugin-card">
        <div class="plugin-head"><span class="plugin-name">${esc(e.name)}<small>${esc(e.author)} · v${esc(e.version)}</small></span><label class="switch"><input type="checkbox" data-plugin-toggle="${esc(e.id)}" ${state.enabled ? 'checked' : ''}><i></i><span></span></label></div>
        <div class="plugin-body">${(e.controls || []).map((c) => {
          const path = `plugins.${e.id}.values.${c.key}`;
          return `<div class="ctl" data-plugin-control="${esc(e.id)}">
            <div class="ctl-head"><span class="ctl-label">${esc(c.label || c.key)}</span><input class="ctl-val" type="number" data-plugin-num="${esc(e.id)}" data-key="${esc(c.key)}" value="${esc(fmt(state.values?.[c.key] ?? c.default ?? 0, c.step))}" min="${c.min ?? 0}" max="${c.max ?? 1}" step="${c.step ?? 0.01}"></div>
            <div class="ctl-track"><input class="slider" type="range" data-plugin-path="${esc(e.id)}" data-key="${esc(c.key)}" min="${c.min ?? 0}" max="${c.max ?? 1}" step="${c.step ?? 0.01}" value="${state.values?.[c.key] ?? c.default ?? 0}" style="--p:${(((state.values?.[c.key] ?? c.default ?? 0) - (c.min ?? 0)) / ((c.max ?? 1) - (c.min ?? 0) || 1)) * 100}%"></div>
          </div>`;
        }).join('')}</div>
      </div>`;
    }).join('') || '<p class="note">还没有加载插件效果。<button class="small-btn" data-action="plugins" style="margin-left:6px">安装插件</button></p>';
    return `<div class="panel-pad">
      <div class="sec">
        ${this.secHead('DETAIL / 细节', 'detail')}
        ${this.ctl('清晰度', 'clarity')}
        ${this.ctl('锐化', 'sharpness')}
        ${this.ctl('颗粒', 'grain', { min: 0, max: 100 })}
        ${this.ctl('颗粒尺寸', 'grainSize', { min: 0, max: 100 })}
        ${this.ctl('光晕', 'halation', { min: 0, max: 100, hint: '高光溢出' })}
        ${this.ctl('暗角', 'vignette', { min: -100, max: 100 })}
        ${this.ctl('镜头畸变', 'lens', { min: -100, max: 100 })}
      </div>
      <div class="sec">
        ${this.secHead('VIEW / 视图')}
        <div class="btn-row"><button class="small-btn ${this.ui.showClipping ? 'is-active' : ''}" data-action="toggle-clipping">高光 / 阴影警告</button><button class="small-btn ${this.ui.grid ? 'is-active' : ''}" data-action="toggle-grid">三分网格</button><button class="small-btn ${this.ui.showHistogram ? 'is-active' : ''}" data-action="toggle-histogram">直方图</button></div>
      </div>
      <div class="sec">
        ${this.secHead('PLUGINS / 插件')}
        ${pluginHtml}
        <div class="btn-row" style="margin-top:9px"><button class="small-btn" data-action="plugins">管理插件</button><span class="note" style="padding-top:5px">插件在本地运行。只安装你信任的文件。</span></div>
      </div>
    </div>`;
  }

  /* ------------------------------------------------------------------ *
   *  top, filmstrip, status
   * ------------------------------------------------------------------ */

  updateTop() {
    this.el.undoBtn.innerHTML = icon('undo');
    this.el.redoBtn.innerHTML = icon('redo');
    const compare = document.querySelector('[data-action="compare"]');
    const exportBtn = document.querySelector('[data-action="export"]');
    if (!this.doc) {
      this.el.docName.textContent = '未打开照片';
      this.el.docSub.textContent = 'LOCAL DARKROOM';
      this.el.saveDot.className = 'save-dot';
      this.el.undoBtn.disabled = true;
      this.el.redoBtn.disabled = true;
      if (compare) compare.disabled = true;
      if (exportBtn) exportBtn.disabled = true;
      return;
    }
    this.el.docName.textContent = this.doc.name;
    this.el.docName.title = `${this.doc.name} · ${displayDims(this.doc.width, this.doc.height)}`;
    this.el.docSub.textContent = `${displayDims(this.doc.width, this.doc.height)} · ${(this.doc.type || 'JPEG').replace('image/', '').toUpperCase()}`;
    if (compare) compare.disabled = false;
    if (exportBtn) exportBtn.disabled = false;
    this.updateUndo();
  }

  updateRail() {
    const active = this.ui.sidebarView === 'camera' ? 'camera' :
      this.ui.sidebarView === 'library' ? 'library' :
      this.ui.sidebarView === 'plugins' ? 'plugins' : 'adjust';
    $$('.rail-btn', this.el.rail).forEach((b) => b.classList.toggle('is-active', b.dataset.rail === active));
  }

  renderFilmstrip() {
    if (!this.el.filmstrip) return;
    const docs = this.docs.slice(0, 24);
    const thumbs = docs.map((d, i) => {
      let url = d._thumbUrl;
      if (!url && d.thumbBlob) {
        url = URL.createObjectURL(d.thumbBlob);
        d._thumbUrl = url;
      }
      return `<button class="film-item ${this.doc?.id === d.id ? 'is-active' : ''}" data-action="open-doc" data-id="${esc(d.id)}" title="${esc(d.name)}">
        <img src="${url || ''}" alt="" loading="lazy"><span class="film-index">${String(i + 1).padStart(2, '0')}</span><span class="film-name">${esc(d.name)}</span>
      </button>`;
    }).join('');
    this.el.filmstrip.innerHTML = `<div class="film-meta"><span class="eyebrow">FILM</span><b>${String(this.docs.length).padStart(2, '0')} FRAMES</b></div>
      <div class="film-track">${thumbs}<button class="film-add" data-action="import" title="导入照片">＋</button></div>
      <div class="film-actions"><button class="film-action" data-action="library">图库 / 管理</button><button class="film-action" data-action="demo">示例</button></div>`;
  }

  renderStatus() {
    if (!this.el.statusbar) return;
    const dims = this.doc ? `${this.doc.width} × ${this.doc.height}` : 'NO FRAME';
    const pluginCount = this.plugins.effects.length;
    this.el.statusbar.innerHTML = `<div class="sb-left"><span><b>sRGB</b> · 8-BIT</span><span>${dims}</span><span>${pluginCount} PLUGIN${pluginCount === 1 ? '' : 'S'}</span></div>
      <div class="sb-right"><span class="sb-dot"></span><span>WEBGL2 · LOCAL ONLY</span><span>DC ${VERSION.toUpperCase()}</span></div>`;
  }

  renderDemoRow() {
    if (!this.el.demoRow) return;
    this.el.demoRow.innerHTML = DEMOS.map((d) => `<button class="demo-card" data-action="load-demo" data-demo="${d.id}"><img src="${d.thumb}" alt=""><b>${esc(d.name)}</b><span>PUBLIC DOMAIN</span></button>`).join('');
  }

  /* ------------------------------------------------------------------ *
   *  other UI: modals, toasts, commands
   * ------------------------------------------------------------------ */

  showToast(message, kind = '', ttl = 2600) {
    const div = document.createElement('div');
    div.className = `toast ${kind}`;
    div.textContent = message;
    div.dataset.id = String(++this._toastId);
    this.el.toastRoot.appendChild(div);
    setTimeout(() => {
      div.classList.add('is-out');
      setTimeout(() => div.remove(), 240);
    }, ttl);
  }

  openModal(inner, { wide = false, onClose = null } = {}) {
    this.closeModal();
    this._modal = { onClose };
    this.el.modalRoot.innerHTML = `<div class="modal-backdrop" data-action="modal-backdrop"><div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${inner}</div></div>`;
    this.el.modalRoot.style.pointerEvents = 'auto';
    const focus = this.el.modalRoot.querySelector('input, button, select');
    if (focus) setTimeout(() => focus.focus(), 30);
  }

  closeModal() {
    const onClose = this._modal?.onClose;
    this._modal = null;
    this.el.modalRoot.innerHTML = '';
    this.el.modalRoot.style.pointerEvents = 'none';
    if (onClose) onClose();
  }

  modalHead(kicker, title, close = true) {
    return `<div class="modal-head"><div><p class="eyebrow">${esc(kicker)}</p><h2>${esc(title)}</h2></div>${close ? '<button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>' : ''}</div>`;
  }

  openConfirm({ title, body, confirmText = '确定', onConfirm }) {
    this.openModal(`${this.modalHead('CONFIRM', title)}<div class="modal-body"><p class="note" style="font-size:11px;line-height:1.8">${body}</p></div><div class="modal-foot"><span class="hint">这个操作只影响本机暗房。</span><div class="modal-actions"><button class="small-btn" data-action="close-modal">取消</button><button class="small-btn accent" data-action="confirm-ok">${esc(confirmText)}</button></div></div>`);
    this._confirmCallback = onConfirm;
  }

  openInfo() {
    if (!this.doc) return;
    const rows = formatExif(this.doc.exif);
    const exif = rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('') || '<tr><td>EXIF</td><td>无 / 已被移除</td></tr>';
    this.openModal(`${this.modalHead('FILE / 01', '文件与曝光信息')}
      <div class="modal-body">
        <div class="dual-read"><span>${esc(this.doc.name)}</span><b>${displayDims(this.doc.width, this.doc.height)} px</b></div>
        <div class="dual-read"><span>${esc((this.doc.type || 'image').replace('image/', '').toUpperCase())} · ${formatBytes(this.doc.size)}</span><b>sRGB · 8-bit</b></div>
        <div class="divider"></div>
        <table class="info-table">${exif}</table>
        <div class="credits">${this.doc.credit ? `${esc(this.doc.credit)}<br>` : ''}本地优先 · 不放广告 · 不上传原图。插件运行在你的设备上。</div>
      </div>
      <div class="modal-foot"><span class="hint">双击滑杆标签可复位单项。</span><div class="modal-actions"><button class="small-btn" data-action="copy-edit">复制调整</button><button class="small-btn accent" data-action="export">导出</button></div></div>`);
  }

  openHelp() {
    const rows = [
      ['打开照片', 'O'], ['导出', 'E'], ['相机', 'C'], ['命令面板', 'Ctrl K'],
      ['撤销 / 重做', 'Ctrl Z / Ctrl ⇧ Z'], ['查看原图', '按住 \\'], ['适合窗口', 'F'],
      ['三分网格', 'G'], ['裁剪面板', '5'], ['切换标签', '1 — 6'],
      ['缩放', '滚轮'], ['关闭 / 退出', 'Esc'], ['100% 查看', 'Ctrl 1'],
    ];
    this.openModal(`${this.modalHead('REFERENCE / 1.0', '快捷键与关于')}
      <div class="modal-body">
        <div class="help-list">${rows.map(([k, v]) => `<div class="help-row"><span>${esc(k)}</span><kbd>${esc(v)}</kbd></div>`).join('')}</div>
        <p class="help-note">Dreikanter Camera 是一个本地优先的显影台：照片、LUT、插件与调整都留在浏览器 / 应用的本地存储里。没有账号，没有上传，没有模型。</p>
        <div class="credits">
          <b>示例照片</b><br>Ansel Adams《The Tetons & the Snake River》· 美国国家档案馆 · 公有领域<br>
          NASA / Apollo 17《Blue Marble》· 公有领域 · National Park Service《Saguaro at sunset》· 公有领域<br><br>
          <b>软件</b> MIT License · V${VERSION} · Dreikanter Camera contributors · 没有第三方网络字体或分析脚本。
        </div>
      </div>
      <div class="modal-foot"><span class="hint">插件 API 见仓库 docs/PLUGINS.md</span><div class="modal-actions"><button class="small-btn" data-action="plugins">插件</button><button class="small-btn accent" data-action="close-modal">好</button></div></div>`, { wide: true });
  }

  openSettings() {
    const accents = ['#c95233', '#7f9469', '#b88a3d', '#6e8fa0', '#9a758e'];
    this.openModal(`${this.modalHead('SETTINGS', '界面设置')}
      <div class="modal-body">
        <div class="settings-grid">
          <div class="set-block"><h4>THEME</h4><div class="seg"><button data-action="theme-dark" class="${this.ui.theme === 'dark' ? 'is-active' : ''}">暗房</button><button data-action="theme-paper" class="${this.ui.theme === 'paper' ? 'is-active' : ''}">亮房</button></div></div>
          <div class="set-block"><h4>DENSITY</h4><div class="seg"><button data-action="density-standard" class="${this.ui.density === 'standard' ? 'is-active' : ''}">标准</button><button data-action="density-compact" class="${this.ui.density === 'compact' ? 'is-active' : ''}">紧凑</button></div></div>
          <div class="set-block"><h4>ACCENT</h4><div class="swatches">${accents.map((c) => `<button class="swatch-btn ${this.ui.accent === c ? 'is-active' : ''}" data-action="accent" data-accent="${c}" style="--sw:${c}" aria-label="${c}"></button>`).join('')}</div></div>
          <div class="set-block"><h4>PANEL WIDTH</h4><div class="seg"><button data-action="panel-width" data-width="292" class="${this.ui.inspectorWidth === 292 ? 'is-active' : ''}">窄</button><button data-action="panel-width" data-width="324" class="${this.ui.inspectorWidth === 324 ? 'is-active' : ''}">中</button><button data-action="panel-width" data-width="368" class="${this.ui.inspectorWidth === 368 ? 'is-active' : ''}">宽</button></div></div>
        </div>
        <div class="divider"></div>
        <div class="dual-read"><span>键盘优先</span><b>Ctrl K 打开命令面板</b></div>
        <div class="dual-read"><span>存储</span><b>${this.store.available ? 'IndexedDB · 本机' : '本次会话（存储不可用）'}</b></div>
        <p class="note" style="margin-top:8px">界面设置保存在这台设备上，不随照片同步。</p>
      </div>
      <div class="modal-foot"><span class="hint">DC ${VERSION} · MIT</span><div class="modal-actions"><button class="small-btn" data-action="reset-ui">恢复默认界面</button><button class="small-btn accent" data-action="close-modal">完成</button></div></div>`);
  }
}
