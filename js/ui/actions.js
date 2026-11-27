import {
  PRESETS, DEMOS, CAMERAS, HSL_BANDS, VERSION, DEFAULT_UI, DEFAULTS,
  clone, makeEdit, normalizeEdit, cameraEdit, uid, formatBytes,
} from '../core/state.js';
import {
  decodeImage, renderGeometry, outputDimensions, makeThumb, canvasToBlob,
  download, sanitizeFilename,
} from '../core/geometry.js';
import { bakeCube, evaluateColor } from '../core/color.js';
import { CameraSession } from '../core/camera.js';
import { Renderer } from '../core/gl.js';
import { icon } from './icons.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
const setPath = (obj, path, value) => {
  const parts = path.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (cur[parts[i]] == null || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
  return obj;
};
const fmt = (value, step = 0) => {
  const n = Number(value) || 0;
  if (step && step < 0.1) return n.toFixed(2);
  if (step && step < 1) return n.toFixed(1);
  return String(Math.round(n));
};
const isMobile = () => matchMedia('(max-width: 760px)').matches;
const deepMerge = (base, patch) => {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return clone(patch);
  const out = { ...base };
  for (const key of Object.keys(patch)) {
    if (Array.isArray(patch[key])) out[key] = clone(patch[key]);
    else if (patch[key] && typeof patch[key] === 'object') out[key] = deepMerge(base[key] || {}, patch[key]);
    else out[key] = patch[key];
  }
  return out;
};

export function installActions(App) {
  Object.assign(App.prototype, {
    /* ------------------------------------------------------------------ *
     *  events
     * ------------------------------------------------------------------ */

    onPointerDown(e) {
      const reset = e.target.closest('[data-reset-path]');
      if (reset && e.detail === 2) {
        this.resetPath(reset.dataset.resetPath);
        return;
      }
      if (e.target.matches('input[type=range][data-path], input[type=range][data-plugin-path]')) {
        this.beginGesture();
      }
    },

    onClick(e) {
      const actionEl = e.target.closest('[data-action]');
      if (!actionEl) return;
      if (actionEl.disabled) return;
      const action = actionEl.dataset.action;
      if (action === 'modal-backdrop') {
        if (e.target === actionEl) this.closeModal();
        return;
      }
      const d = actionEl.dataset;
      switch (action) {
        case 'import': this.el.fileInput.click(); break;
        case 'demo': this.loadDemos(); break;
        case 'load-demo': this.loadDemoOne(d.demo); break;
        case 'open-doc': this.openDoc(d.id); this.closeModal(); break;
        case 'undo': this.undo(); break;
        case 'redo': this.redo(); break;
        case 'export': this.openExport(); break;
        case 'compare': this.setCompare(!this._compareHeld); break;
        case 'fit': this.fitView(); break;
        case 'zoom-in': this.zoomBy(1.25); break;
        case 'zoom-out': this.zoomBy(0.8); break;
        case 'tab': this.setTab(d.tab); break;
        case 'hsl-band': this._activeBand = Number(d.index || 0); this.renderInspector(); break;
        case 'apply-preset': this.applyPresetById(d.preset); break;
        case 'preset-save': this.openPresetSave(); break;
        case 'preset-manage': this.openPresets(); break;
        case 'apply-camera': this.applyCamera(d.camera); break;
        case 'facet-reset': this.resetFacet(d.facet); break;
        case 'facet-reset-all': this.resetFacetAll(); break;
        case 'lut-select': this.selectLut(d.lut); break;
        case 'lut-import': this.el.lutInput.click(); break;
        case 'lut-bake': this.bakeLut(); break;
        case 'lut-clear': this.selectLut(''); break;
        case 'auto-wb': this.autoWhiteBalance(); break;
        case 'aspect': this.setAspect(d.aspect); break;
        case 'rotate-left': this.rotateCrop(-90); break;
        case 'rotate-right': this.rotateCrop(90); break;
        case 'flip-h': this.flipCrop('h'); break;
        case 'flip-v': this.flipCrop('v'); break;
        case 'reset-crop': this.resetCrop(); break;
        case 'toggle-grid': this.toggleGrid(); break;
        case 'toggle-clipping': this.toggleClipping(); break;
        case 'toggle-histogram': this.toggleHistogram(); break;
        case 'info': this.openInfo(); break;
        case 'help': this.openHelp(); break;
        case 'settings': this.openSettings(); break;
        case 'plugins': this.openPlugins(); break;
        case 'library': this.openLibrary(); break;
        case 'rail-adjust': this.goDevelop(); break;
        case 'rail-camera': this.startCamera(); break;
        case 'rail-library': this.openLibrary(); break;
        case 'rail-plugins': this.openPlugins(); break;
        case 'close-inspector': this.ui.mobilePanel = false; this.applyUi(); break;
        case 'close-modal': this.closeModal(); break;
        case 'confirm-ok':
          if (this._confirmCallback) {
            const cb = this._confirmCallback;
            this._confirmCallback = null;
            cb();
          } else this.closeModal();
          break;
        case 'theme-dark': this.setUiValue('theme', 'dark'); break;
        case 'theme-paper': this.setUiValue('theme', 'paper'); break;
        case 'density-standard': this.setUiValue('density', 'standard'); break;
        case 'density-compact': this.setUiValue('density', 'compact'); break;
        case 'accent': this.setUiValue('accent', d.accent); break;
        case 'panel-width': this.setUiValue('inspectorWidth', Number(d.width)); break;
        case 'reset-ui': this.resetUi(); break;
        case 'camera-grid': this._camera?.toggleGrid(); break;
        case 'camera-mirror': this._camera?.toggleMirror(); break;
        case 'camera-torch': this._camera?.toggleTorch(); break;
        case 'camera-close': this.stopCamera(); break;
        case 'shutter': this._camera?.capture(); break;
        case 'install-plugin': this.el.pluginInput.click(); break;
        case 'import-preset': this.el.presetInput.click(); break;
        case 'remove-plugin': this.removeUserPlugin(d.id); break;
        case 'library-delete': this.deleteDoc(d.id); break;
        case 'library-import': this.el.fileInput.click(); break;
        case 'export-confirm': this.runExport(); break;
        case 'save-preset': this.savePresetFromModal(); break;
        case 'export-preset': this.exportPresetFile(d.id); break;
        case 'delete-preset': this.deletePreset(d.id); break;
        case 'apply-preset-modal': this.applyPresetById(d.id); this.closeModal(); break;
        case 'palette-command': this.runCommand(d.command); break;
        case 'copy-edit': this.copyEdit(); break;
        case 'paste-edit': this.pasteEdit(); break;
        case 'reset-all': this.resetAll(); break;
        case 'preview-demo': this.loadDemoOne(d.demo); break;
        default:
          break;
      }
    },

    onInput(e) {
      const el = e.target;
      if (el.id === 'paletteInput') {
        this._paletteQuery = el.value;
        this._paletteIndex = 0;
        this.renderPaletteList();
        return;
      }
      if (el.matches('input[type=range][data-path]')) {
        if (!this._gesture) this.beginGesture();
        const path = el.dataset.path;
        const raw = Number(el.value);
        this.setEditValue(path, raw);
        el.style.setProperty('--p', `${((raw - el.min) / (el.max - el.min || 1)) * 100}%`);
        const num = $(`.ctl-val[data-num="${CSS.escape(path)}"]`, this.el.inspector);
        if (num) num.value = fmt(raw, Number(el.step));
        this.liveCropReadout();
        return;
      }
      if (el.matches('input[type=range][data-plugin-path]')) {
        if (!this._gesture) this.beginGesture();
        const id = el.dataset.pluginPath;
        const key = el.dataset.key;
        if (!this.edit.plugins[id]) this.edit.plugins[id] = { enabled: true, values: {} };
        if (!this.edit.plugins[id].values) this.edit.plugins[id].values = {};
        this.edit.plugins[id].values[key] = Number(el.value);
        el.style.setProperty('--p', `${((Number(el.value) - el.min) / (el.max - el.min || 1)) * 100}%`);
        const num = $(`.ctl-val[data-plugin-num="${CSS.escape(id)}"][data-key="${CSS.escape(key)}"]`, this.el.inspector);
        if (num) num.value = fmt(Number(el.value), Number(el.step));
        this.markDirty();
        this.scheduleRender();
        this.scheduleSave();
        return;
      }
      if (el.matches('input[type=checkbox][data-toggle]')) {
        const before = clone(this.edit);
        const path = el.dataset.toggle;
        setPath(this.edit, path, el.checked);
        this.recordFrom(before);
        this.scheduleRender();
        this.scheduleSave();
        this.markDirty();
        return;
      }
      if (el.matches('input[type=checkbox][data-plugin-toggle]')) {
        const before = clone(this.edit);
        const id = el.dataset.pluginToggle;
        if (!this.edit.plugins[id]) this.edit.plugins[id] = { enabled: false, values: {} };
        this.edit.plugins[id].enabled = el.checked;
        this.recordFrom(before);
        this.scheduleRender();
        this.scheduleSave();
        this.markDirty();
      }
    },

    onChange(e) {
      const el = e.target;
      if (el.matches('input[type=number][data-num]')) {
        const before = clone(this.edit);
        const path = el.dataset.num;
        const min = Number(el.min);
        const max = Number(el.max);
        let value = Number(el.value);
        if (!Number.isFinite(value)) value = Number(getPath(this.edit, path)) || 0;
        value = clamp(value, min, max);
        this.setEditValue(path, value);
        el.value = fmt(value, Number(el.step));
        const range = $(`input[type=range][data-path="${CSS.escape(path)}"]`, this.el.inspector);
        if (range) {
          range.value = String(value);
          range.style.setProperty('--p', `${((value - range.min) / (range.max - range.min || 1)) * 100}%`);
        }
        this.recordFrom(before);
        this.scheduleSave();
        this.liveCropReadout();
        return;
      }
      if (el.matches('input[type=number][data-plugin-num]')) {
        const before = clone(this.edit);
        const id = el.dataset.pluginNum;
        const key = el.dataset.key;
        if (!this.edit.plugins[id]) this.edit.plugins[id] = { enabled: true, values: {} };
        if (!this.edit.plugins[id].values) this.edit.plugins[id].values = {};
        let value = Number(el.value);
        if (!Number.isFinite(value)) value = 0;
        value = clamp(value, Number(el.min), Number(el.max));
        this.edit.plugins[id].values[key] = value;
        el.value = fmt(value, Number(el.step));
        const range = $(`input[type=range][data-plugin-path="${CSS.escape(id)}"][data-key="${CSS.escape(key)}"]`, this.el.inspector);
        if (range) {
          range.value = String(value);
          range.style.setProperty('--p', `${((value - range.min) / (range.max - range.min || 1)) * 100}%`);
        }
        this.recordFrom(before);
        this.scheduleRender();
        this.scheduleSave();
        return;
      }
      if (el.matches('input[type=range][data-path], input[type=range][data-plugin-path]')) {
        this.commitGesture();
        this.scheduleSave();
        return;
      }
      if (el.id === 'cameraTimer') { this._camera?.setTimer(Number(el.value)); return; }
      if (el.id === 'cameraDevice') { this._camera?.switchDevice(el.value); return; }
      if (el.id === 'cameraExposure') { this._camera?.setExposure(Number(el.value)); return; }
      if (el.id === 'exportFormat') { this.updateExportSummary(); return; }
      if (el.id === 'exportResize') { this.updateExportSummary(); return; }
      if (el.id === 'exportQuality') {
        const label = $('#exportQualityValue');
        if (label) label.textContent = `${el.value}%`;
        return;
      }
    },

    onKeyDown(e) {
      if (this._palette) {
        if (e.key === 'Escape') { e.preventDefault(); this.closeModal(); return; }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const items = $$('.palette-item', this.el.modalRoot);
          if (!items.length) return;
          this._paletteIndex = (this._paletteIndex + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items.forEach((it, i) => it.classList.toggle('is-active', i === this._paletteIndex));
          items[this._paletteIndex]?.scrollIntoView({ block: 'nearest' });
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const item = $$('.palette-item', this.el.modalRoot)[this._paletteIndex];
          if (item) this.runCommand(item.dataset.command);
          return;
        }
      }
      if (e.key === 'Escape') {
        if (this.el.modalRoot.innerHTML) { this.closeModal(); return; }
        if (!this.el.cameraView.hidden) { this.stopCamera(); return; }
        if (isMobile() && this.ui.mobilePanel) { this.ui.mobilePanel = false; this.applyUi(); return; }
        return;
      }
      const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.openPalette();
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.redo(); else this.undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.redo();
        return;
      }
      if (mod && e.key === '1') {
        e.preventDefault();
        this.setZoom(1);
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.saveNow().then(() => this.showToast('已保存到本机', 'good'));
        return;
      }
      if (inField) return;
      if (e.key === '\\') {
        if (!this._compareHeld) this.setCompare(true);
        e.preventDefault();
        return;
      }
      if (e.altKey || mod) return;
      switch (e.key) {
        case '?': this.openHelp(); break;
        case 'o': case 'O': this.el.fileInput.click(); break;
        case 'e': case 'E': this.openExport(); break;
        case 'c': case 'C': this.startCamera(); break;
        case 'g': case 'G': this.toggleGrid(); break;
        case 'f': case 'F': this.fitView(); break;
        case 'd': case 'D': this.loadDemos(); break;
        case '[': this.openDocByOffset(-1); break;
        case ']': this.openDocByOffset(1); break;
        case '1': this.setTab('light'); break;
        case '2': this.setTab('color'); break;
        case '3': this.setTab('dreikanter'); break;
        case '4': this.setTab('lut'); break;
        case '5': this.setTab('crop'); break;
        case '6': this.setTab('detail'); break;
        case ' ':
          if (!this.el.cameraView.hidden) { e.preventDefault(); this._camera?.capture(); }
          break;
        default: break;
      }
    },

    onKeyUp(e) {
      if (e.key === '\\') this.setCompare(false);
    },

    onWheel(e) {
      if (!this.doc || !this.el.cameraView.hidden) return;
      if (!this.el.viewer.contains(e.target)) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0014);
      this.setZoom(this._zoom * factor);
    },

    onViewerDown(e) {
      if (!this.doc || e.button !== 0) return;
      if (e.target !== this.el.canvas) return;
      if (this.ui.tab === 'crop') {
        this._drag = {
          mode: 'crop',
          startX: e.clientX,
          startY: e.clientY,
          cropX: this.edit.crop.x || 0,
          cropY: this.edit.crop.y || 0,
          width: this.el.canvas.getBoundingClientRect().width || 1,
          height: this.el.canvas.getBoundingClientRect().height || 1,
        };
        this.beginGesture();
        this.el.canvas.classList.add('is-dragging');
        return;
      }
      this._drag = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        panX: this._panX,
        panY: this._panY,
      };
      this.el.canvas.classList.add('is-dragging');
      e.preventDefault();
    },

    onViewerMove(e) {
      if (!this._drag) return;
      if (this._drag.mode === 'crop') {
        const dx = e.clientX - this._drag.startX;
        const dy = e.clientY - this._drag.startY;
        const nx = clamp(this._drag.cropX + (dx / this._drag.width) * 200, -100, 100);
        const ny = clamp(this._drag.cropY + (dy / this._drag.height) * 200, -100, 100);
        this.edit.crop.x = nx;
        this.edit.crop.y = ny;
        const xr = $(`input[data-path="crop.x"]`, this.el.inspector);
        const yr = $(`input[data-path="crop.y"]`, this.el.inspector);
        if (xr) { xr.value = String(nx); xr.style.setProperty('--p', `${((nx + 100) / 200) * 100}%`); }
        if (yr) { yr.value = String(ny); yr.style.setProperty('--p', `${((ny + 100) / 200) * 100}%`); }
        const xn = $(`input[data-num="crop.x"]`, this.el.inspector);
        const yn = $(`input[data-num="crop.y"]`, this.el.inspector);
        if (xn) xn.value = fmt(nx);
        if (yn) yn.value = fmt(ny);
        this.scheduleGeometry();
        this.markDirty();
        return;
      }
      this._panX = this._drag.panX + (e.clientX - this._drag.startX);
      this._panY = this._drag.panY + (e.clientY - this._drag.startY);
      this.applyTransform(true);
    },

    onViewerUp() {
      if (!this._drag) return;
      const mode = this._drag.mode;
      this._drag = null;
      this.el.canvas.classList.remove('is-dragging');
      if (mode === 'crop') {
        this.commitGesture();
        this.scheduleSave();
        this.renderInspector();
      }
    },

    onDragEnter(e) {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      this._dragDepth = (this._dragDepth || 0) + 1;
      this.el.dropVeil.hidden = false;
    },

    onDragOver(e) {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    },

    onDragLeave(e) {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      this._dragDepth = Math.max(0, (this._dragDepth || 1) - 1);
      if (!this._dragDepth) this.el.dropVeil.hidden = true;
    },

    async onDrop(e) {
      e.preventDefault();
      this._dragDepth = 0;
      this.el.dropVeil.hidden = true;
      const files = [...(e.dataTransfer?.files || [])];
      if (!files.length) return;
      const cubes = files.filter((f) => /\.cube$/i.test(f.name));
      const plugins = files.filter((f) => /\.js$/i.test(f.name));
      const presets = files.filter((f) => /\.json$/i.test(f.name));
      const images = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|avif)$/i.test(f.name));
      if (cubes.length) for (const f of cubes) await this.importLutFile(f);
      if (plugins.length) for (const f of plugins) await this.importPluginFile(f);
      if (presets.length) for (const f of presets) await this.importPresetFile(f);
      if (images.length) await this.importFiles(images);
    },

    onDoubleClick(e) {
      const pathEl = e.target.closest('[data-reset-path]');
      if (pathEl) this.resetPath(pathEl.dataset.resetPath);
    },

    /* ------------------------------------------------------------------ *
     *  UI helpers / actions
     * ------------------------------------------------------------------ */

    goDevelop() {
      if (!this.el.cameraView.hidden) this.stopCamera();
      this.ui.sidebarView = 'develop';
      if (isMobile()) this.ui.mobilePanel = !this.ui.mobilePanel;
      this.applyUi();
      this.updateRail();
      if (!this.doc) this.el.empty.hidden = false;
      if (this.ui.mobilePanel) setTimeout(() => this.updateHistogram(), 180);
    },

    setUiValue(key, value) {
      this.ui[key] = value;
      this.applyUi();
      this.saveUi();
      if (this._modal) {
        const action = this._modalAction;
        if (action) action();
      }
      // Re-open settings to keep the selected states honest.
      if (this.el.modalRoot.querySelector('.settings-grid')) this.openSettings();
    },

    resetUi() {
      this.ui = { ...DEFAULT_UI, tab: this.ui.tab, sidebarView: this.ui.sidebarView };
      this.applyUi();
      this.saveUi();
      this.closeModal();
      this.showToast('界面已恢复默认', 'good');
    },

    toggleTheme() {
      const theme = this.ui.theme === 'paper' ? 'dark' : 'paper';
      this.ui.theme = theme;
      this.applyUi();
      this.saveUi();
      this.showToast(theme === 'paper' ? '亮房' : '暗房');
    },

    toggleGrid() {
      this.ui.grid = !this.ui.grid;
      this.applyUi();
      this.saveUi();
    },

    toggleClipping() {
      this.ui.showClipping = !this.ui.showClipping;
      this.saveUi();
      this.scheduleRender();
      this.showToast(this.ui.showClipping ? '高光 / 阴影警告已开' : '警告已关');
    },

    toggleHistogram() {
      this.ui.showHistogram = !this.ui.showHistogram;
      this.saveUi();
      this.renderInspector();
    },

    updateRail() {
      if (!this.el.rail) return;
      const active = this.ui.sidebarView === 'camera' ? 'camera' :
        this.ui.sidebarView === 'library' ? 'library' :
        this.ui.sidebarView === 'plugins' ? 'plugins' : 'adjust';
      $$('.rail-btn', this.el.rail).forEach((b) => b.classList.toggle('is-active', b.dataset.rail === active));
    },

    liveCropReadout() {
      if (!this.doc) return;
      const box = $('.crop-dims', this.el.inspector);
      if (box) {
        const [w, h] = outputDimensions(this.doc.width, this.doc.height, this.edit.crop, 0);
        box.innerHTML = `<span>输出 <b>${Math.round(w)} × ${Math.round(h)} px</b></span><span>${this.edit.crop.rotate % 180 !== 0 ? '已旋转 90°' : '原始方向'}</span>`;
      }
    },

    recordFrom(before) {
      if (JSON.stringify(before) === JSON.stringify(this.edit)) return;
      this.recordHistory();
      this.updateUndo();
    },

    resetPath(path) {
      if (!path) return;
      const before = clone(this.edit);
      const defaults = makeEdit();
      setPath(this.edit, path, clone(getPath(defaults, path)));
      this._activeLook = null;
      this.recordFrom(before);
      if (path.startsWith('crop.')) this.scheduleGeometry();
      if (path === 'lut.id') this.applyLut();
      this.markDirty();
      this.scheduleRender();
      this.scheduleSave();
      this.renderInspector();
    },

    resetSection(section) {
      if (!section) return;
      const defaults = makeEdit();
      const map = {
        light: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'],
        wb: ['temp', 'tint'],
        color: ['saturation', 'vibrance'],
        detail: ['clarity', 'sharpness', 'grain', 'grainSize', 'halation', 'vignette', 'lens'],
        crop: ['crop'],
        lut: ['lut'],
        dreikanter: ['dreikanter'],
        hsl: ['hsl'],
      };
      const keys = map[section];
      if (!keys) return;
      const before = clone(this.edit);
      for (const key of keys) this.edit[key] = clone(defaults[key]);
      this._activeLook = null;
      this.recordFrom(before);
      this.markDirty();
      if (keys.includes('crop')) this.rebuildGeometry(true);
      if (keys.includes('lut')) this.applyLut();
      this.scheduleRender();
      this.scheduleSave();
      this.renderInspector();
    },

    resetFacet(facet) {
      const defaults = makeEdit();
      const before = clone(this.edit);
      this.edit.dreikanter.facets[facet] = clone(defaults.dreikanter.facets[facet]);
      this.recordFrom(before);
      this._activeLook = null;
      this.scheduleRender();
      this.scheduleSave();
      this.renderInspector();
    },

    resetFacetAll() {
      const before = clone(this.edit);
      this.edit.dreikanter = clone(makeEdit().dreikanter);
      this.recordFrom(before);
      this._activeLook = null;
      this.scheduleRender();
      this.scheduleSave();
      this.renderInspector();
    },

    applyCamera(id) {
      if (!CAMERAS[id]) return;
      const before = clone(this.edit);
      this.edit = cameraEdit(id, this.edit);
      this.recordFrom(before);
      this._activeLook = null;
      this.scheduleRender();
      this.scheduleSave();
      this.renderInspector();
      this.showToast(`${CAMERAS[id].name} ${CAMERAS[id].sub} · ${CAMERAS[id].note}`);
    },

    applyPresetById(id) {
      const preset = PRESETS.find((p) => p.id === id) || (this.customPresets || []).find((p) => p.id === id);
      if (!preset) return;
      this.applyPreset(preset);
    },

    applyPreset(preset, opts = {}) {
      if (!preset) return;
      const before = clone(this.edit);
      const patch = preset.edit || {};
      let next = normalizeEdit(deepMerge(this.edit, patch));
      next.crop = clone(this.edit.crop);
      next.plugins = this.plugins.hydrate(clone(this.edit.plugins));
      this.edit = next;
      this._activeLook = preset.id;
      this.recordFrom(before);
      this.applyLut();
      this.scheduleRender();
      this.scheduleSave();
      this.markDirty();
      this.renderInspector();
      if (!opts.silent) this.showToast(`外观 · ${preset.name}`, 'good');
    },

    openPresetSave() {
      if (!this.doc) { this.showToast('先打开一张照片', 'warn'); return; }
      this.openModal(`${this.modalHead('LOOK / SAVE', '保存当前外观')}
        <div class="modal-body">
          <div class="form-row"><label for="presetName">名称</label><input id="presetName" type="text" maxlength="28" placeholder="例如：雨后 / 01" value="我的外观 ${String((this.customPresets?.length || 0) + 1).padStart(2, '0')}"></div>
          <div class="form-row"><label>内容</label><span class="note">光线、色彩、三面、LUT、细节、颗粒与暗角。裁切和插件状态会保留为照片自己的，不写入外观。</span></div>
          <div class="form-row"><label>当前 LUT</label><span class="note">${esc(this.edit.lut?.id ? (this.luts.find(this.edit.lut.id)?.name || this.edit.lut.id) : '无')}</span></div>
        </div>
        <div class="modal-foot"><span class="hint">外观只保存在本机，可导出 JSON。</span><div class="modal-actions"><button class="small-btn" data-action="close-modal">取消</button><button class="small-btn accent" data-action="save-preset">保存</button></div></div>`);
    },

    async savePresetFromModal() {
      const input = $('#presetName');
      const name = (input?.value || '').trim() || `外观 ${Date.now()}`;
      const before = clone(this.edit);
      const preset = {
        id: `custom-${Date.now().toString(36)}`,
        name: name.slice(0, 40),
        note: '本机自定义外观',
        accent: this.ui.accent,
        edit: { ...clone(this.edit), crop: clone(makeEdit().crop) },
        custom: true,
        createdAt: Date.now(),
      };
      this.customPresets = [...(this.customPresets || []), preset];
      await this.store.putPreset(preset);
      this._activeLook = preset.id;
      this.recordFrom(before);
      this.closeModal();
      this.renderInspector();
      this.showToast(`外观「${preset.name}」已保存`, 'good');
    },

    async openPresets() {
      const custom = (this.customPresets || []).map((p) => `
        <div class="look-preset">
          <div class="lp-top"><b>${esc(p.name)}</b><span>CUSTOM</span></div>
          <em>${esc(p.note || '本机外观')}</em>
          <div class="preset-actions">
            <button class="small-btn" data-action="apply-preset-modal" data-id="${esc(p.id)}">应用</button>
            <button class="small-btn" data-action="export-preset" data-id="${esc(p.id)}">导出 JSON</button>
            <button class="small-btn" data-action="delete-preset" data-id="${esc(p.id)}">删除</button>
          </div>
        </div>`).join('');
      const builtins = PRESETS.map((p) => `
        <div class="look-preset">
          <div class="lp-top"><b>${esc(p.name)}</b><span>${esc(p.code)}</span></div>
          <em>${esc(p.note)}</em>
          <div class="preset-actions"><button class="small-btn" data-action="apply-preset-modal" data-id="${esc(p.id)}">应用</button><button class="small-btn" data-action="export-preset" data-id="${esc(p.id)}">导出 JSON</button></div>
        </div>`).join('');
      this.openModal(`${this.modalHead('LOOK / LIBRARY', '外观与预设')}
        <div class="modal-body">
          <div class="look-grid">${builtins}${custom || ''}</div>
          <div class="preset-actions" style="margin-top:14px"><button class="small-btn" data-action="import-preset">导入 JSON</button><button class="small-btn" data-action="preset-save">保存当前外观</button></div>
          <p class="note" style="margin-top:10px">外观是纯参数集合。不会包含照片、裁切、插件代码或任何 EXIF。</p>
        </div>
        <div class="modal-foot"><span class="hint">${PRESETS.length} 个内置 · ${(this.customPresets || []).length} 个自定义</span><div class="modal-actions"><button class="small-btn accent" data-action="close-modal">关闭</button></div></div>`, { wide: true });
    },

    deletePreset(id) {
      const preset = (this.customPresets || []).find((p) => p.id === id);
      if (!preset) return;
      this.openConfirm({
        title: '删除这个外观？',
        body: `「${esc(preset.name)}」会从本机删除，照片本身不会受影响。`,
        confirmText: '删除',
        onConfirm: async () => {
          await this.store.deletePreset(id);
          this.customPresets = this.customPresets.filter((p) => p.id !== id);
          this.closeModal();
          this.renderInspector();
          this.showToast('外观已删除', 'good');
        },
      });
    },

    async exportPresetFile(id) {
      const preset = PRESETS.find((p) => p.id === id) || (this.customPresets || []).find((p) => p.id === id);
      if (!preset) return;
      const data = JSON.stringify({
        app: 'Dreikanter Camera',
        version: VERSION,
        name: preset.name,
        note: preset.note || '',
        edit: preset.edit,
      }, null, 2);
      await this.deliverBlob(new Blob([data], { type: 'application/json' }), `${sanitizeFilename(`${preset.name}-look`)}.json`);
      this.showToast('外观 JSON 已导出', 'good');
    },

    copyEdit() {
      this._clipboard = clone(this.edit);
      this.showToast('调整参数已复制', 'good');
    },

    pasteEdit() {
      if (!this._clipboard) { this.showToast('剪贴板里没有调整', 'warn'); return; }
      const before = clone(this.edit);
      this.edit = normalizeEdit(clone(this._clipboard));
      this.edit.crop = clone(before.crop);
      this.edit.plugins = clone(before.plugins);
      this._activeLook = null;
      this.recordFrom(before);
      this.applyLut();
      this.scheduleRender();
      this.scheduleSave();
      this.renderInspector();
      this.showToast('已粘贴调整', 'good');
    },

    resetAll() {
      this.openConfirm({
        title: '重置全部调整？',
        body: '光线、色彩、三面、LUT、细节与裁切都会回到初始状态。照片本身与原文件不会被修改。',
        confirmText: '重置',
        onConfirm: () => {
          const before = clone(this.edit);
          this.edit = this.plugins.hydrate(makeEdit());
          this.edit.crop = clone(makeEdit().crop);
          this._activeLook = 'clean';
          this.recordFrom(before);
          this.applyLut();
          this.rebuildGeometry(true);
          this.renderNow();
          this.renderInspector();
          this.updateTop();
          this.scheduleSave();
          this.closeModal();
          this.showToast('已重置', 'good');
        },
      });
    },

    setAspect(aspect) {
      const before = clone(this.edit);
      this.edit.crop.aspect = aspect;
      this.edit.crop.zoom = 1;
      this.edit.crop.x = 0;
      this.edit.crop.y = 0;
      this.recordFrom(before);
      this.rebuildGeometry(false);
      this.scheduleSave();
      this.renderInspector();
    },

    rotateCrop(delta) {
      const before = clone(this.edit);
      this.edit.crop.rotate = ((this.edit.crop.rotate || 0) + delta + 360) % 360;
      this.edit.crop.x = 0;
      this.edit.crop.y = 0;
      this.recordFrom(before);
      this.rebuildGeometry(true);
      this.scheduleSave();
      this.renderInspector();
    },

    flipCrop(axis) {
      const before = clone(this.edit);
      if (axis === 'h') this.edit.crop.flipH = !this.edit.crop.flipH;
      else this.edit.crop.flipV = !this.edit.crop.flipV;
      this.recordFrom(before);
      this.rebuildGeometry(false);
      this.scheduleSave();
      this.renderInspector();
    },

    resetCrop() {
      const before = clone(this.edit);
      this.edit.crop = clone(makeEdit().crop);
      this.recordFrom(before);
      this.rebuildGeometry(true);
      this.scheduleSave();
      this.renderInspector();
    },

    selectLut(id) {
      const before = clone(this.edit);
      this.edit.lut.id = id || '';
      if (id) this.edit.lut.intensity = this.edit.lut.intensity || 100;
      this._activeLook = null;
      this.recordFrom(before);
      this.applyLut();
      this.scheduleRender();
      this.markDirty();
      this.scheduleSave();
      this.renderInspector();
    },

    /* ------------------------------------------------------------------ *
     *  import
     * ------------------------------------------------------------------ */

    importLutFromInput(input) {
      const file = input.files?.[0];
      input.value = '';
      if (file) this.importLutFile(file);
    },

    async importLutFile(file) {
      try {
        this.showToast('正在解析 .cube…');
        const { meta } = await this.luts.addCustom(file);
        await this.store.putLut(meta);
        const before = clone(this.edit);
        this.edit.lut.id = meta.id;
        this.edit.lut.intensity = 100;
        this._activeLook = null;
        if (this.doc) {
          this.recordFrom(before);
          this.applyLut();
          this.scheduleSave();
          this.renderInspector();
        }
        this.showToast(`LUT「${meta.name}」已导入`, 'good');
      } catch (err) {
        console.error(err);
        this.showToast(`LUT 读取失败：${err.message}`, 'error', 4200);
      }
    },

    importPluginFromInput(input) {
      const file = input.files?.[0];
      input.value = '';
      if (file) this.importPluginFile(file);
    },

    async importPluginFile(file) {
      try {
        const text = await file.text();
        const plugin = await this.plugins.installCode(text, file.name.replace(/\.js$/i, ''));
        await this.store.putPlugin(plugin);
        this.renderer.setPlugins(this.plugins.effects);
        this.edit = this.plugins.hydrate(this.edit);
        await this.refreshCommands();
        this.scheduleRender();
        this.scheduleSave();
        this.renderInspector();
        this.closeModal();
        this.showToast(`插件「${plugin.name}」已安装`, 'good');
      } catch (err) {
        console.error(err);
        this.showToast(`插件未安装：${err.message}`, 'error', 4600);
      }
    },

    importPresetFromInput(input) {
      const file = input.files?.[0];
      input.value = '';
      if (file) this.importPresetFile(file);
    },

    async importPresetFile(file) {
      try {
        const data = JSON.parse(await file.text());
        const edit = data.edit || data;
        if (!edit || typeof edit !== 'object') throw new Error('不是有效的外观 JSON');
        const preset = {
          id: `custom-${Date.now().toString(36)}`,
          name: (data.name || file.name.replace(/\.json$/i, '')).slice(0, 40),
          note: data.note || '导入外观',
          accent: data.accent || this.ui.accent,
          edit: normalizeEdit(edit),
          custom: true,
          createdAt: Date.now(),
        };
        this.customPresets = [...(this.customPresets || []), preset];
        await this.store.putPreset(preset);
        this.closeModal();
        this.renderInspector();
        this.showToast(`外观「${preset.name}」已导入`, 'good');
      } catch (err) {
        this.showToast(`外观读取失败：${err.message}`, 'error');
      }
    },

    /* ------------------------------------------------------------------ *
     *  auto white balance
     * ------------------------------------------------------------------ */

    autoWhiteBalance() {
      if (!this.previewSource) return;
      try {
        const c = document.createElement('canvas');
        c.width = 96;
        c.height = 96;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(this.previewSource.canvas, 0, 0, 96, 96);
        const data = ctx.getImageData(0, 0, 96, 96).data;
        let sr = 0; let sg = 0; let sb = 0; let n = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 8) continue;
          sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; n++;
        }
        if (!n) return;
        const ar = sr / n;
        const ag = sg / n;
        const ab = sb / n;
        let best = { temp: 0, tint: 0, score: Infinity };
        for (let t = -48; t <= 48; t += 4) {
          for (let ti = -36; ti <= 36; ti += 4) {
            const wbR = Math.max(0.4, 1 + (t / 100) * 0.13 + (ti / 100) * 0.035);
            const wbG = Math.max(0.4, 1 - (ti / 100) * 0.055);
            const wbB = Math.max(0.4, 1 - (t / 100) * 0.16 + (ti / 100) * 0.015);
            const R = ar * wbR;
            const G = ag * wbG;
            const B = ab * wbB;
            const avg = (R + G + B) / 3;
            const score = (R - avg) ** 2 + (G - avg) ** 2 + (B - avg) ** 2;
            if (score < best.score) best = { temp: t, tint: ti, score };
          }
        }
        const before = clone(this.edit);
        this.edit.temp = clamp(this.edit.temp + best.temp, -100, 100);
        this.edit.tint = clamp(this.edit.tint + best.tint, -100, 100);
        this._activeLook = null;
        this.recordFrom(before);
        this.scheduleRender();
        this.scheduleSave();
        this.renderInspector();
        this.showToast(`白平衡已中和 · 色温 ${best.temp > 0 ? '+' : ''}${best.temp} / 色调 ${best.tint > 0 ? '+' : ''}${best.tint}`, 'good');
      } catch (err) {
        this.showToast(`无法中和：${err.message}`, 'error');
      }
    },

    /* ------------------------------------------------------------------ *
     *  camera
     * ------------------------------------------------------------------ */

    startCamera() {
      if (!this._camera) this._camera = new CameraSession(this);
      this._camera.start();
    },

    stopCamera() {
      this._camera?.stop();
      this.ui.sidebarView = 'develop';
      this.applyUi();
      this.updateRail();
      if (this.doc) {
        this.el.viewer.hidden = false;
        this.el.empty.hidden = true;
        this.scheduleRender();
      } else {
        this.el.viewer.hidden = true;
        this.el.empty.hidden = false;
      }
      this.renderInspector();
    },

    updateCameraSpec(track) {
      this._camera?.updateSpec(track);
    },

    async addCapturedPhoto(blob) {
      try {
        const decoded = await decodeImage(blob, 'captured');
        const now = Date.now();
        const dt = new Date(now);
        const pad = (n) => String(n).padStart(2, '0');
        const stamp = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}-${pad(dt.getMinutes())}-${pad(dt.getSeconds())}`;
        const doc = {
          id: `doc-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          name: `Camera ${stamp}`,
          width: decoded.width, height: decoded.height, type: 'image/jpeg', size: blob.size,
          blob, thumbBlob: await canvasToBlob(makeThumb(decoded.bitmap, 360), 'image/jpeg', 0.8),
          exif: {}, edit: this.plugins.hydrate(clone(this.edit)), createdAt: now, updatedAt: now,
        };
        await this.store.putDoc(this.toRecord(doc));
        this.docs.unshift(doc);
        this.stopCamera();
        await this.openDoc(doc.id, { silent: true });
        this.renderFilmstrip();
        this.showToast('已拍下 · 原片保留在暗房', 'good');
      } catch (err) {
        this.showToast(`保存照片失败：${err.message}`, 'error');
      }
    },

    /* ------------------------------------------------------------------ *
     *  demo loading
     * ------------------------------------------------------------------ */

    async loadDemoOne(demoId) {
      const demo = DEMOS.find((d) => d.id === demoId);
      if (!demo) return;
      const existing = this.docs.find((d) => d.id === demo.id);
      if (existing) {
        await this.openDoc(existing.id);
        return;
      }
      try {
        this.showToast('正在取回示例底片…');
        const res = await fetch(demo.file);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const decoded = await decodeImage(blob, demo.name);
        let thumbBlob = null;
        try { const t = await fetch(demo.thumb); if (t.ok) thumbBlob = await t.blob(); } catch { /* noop */ }
        if (!thumbBlob) thumbBlob = await canvasToBlob(makeThumb(decoded.bitmap, 360), 'image/jpeg', 0.8);
        const now = Date.now();
        const doc = {
          id: demo.id, name: demo.name, width: decoded.width, height: decoded.height,
          type: 'image/jpeg', size: blob.size, blob, thumbBlob,
          exif: {}, edit: this.plugins.hydrate(makeEdit()), createdAt: now, updatedAt: now,
          demo: true, credit: demo.credit, sourceFile: demo.file,
        };
        await this.store.putDoc(this.toRecord(doc));
        this.docs.unshift(doc);
        await this.openDoc(doc.id, { silent: true });
        const preset = PRESETS.find((p) => p.id === demo.look);
        if (preset) this.applyPreset(preset, { silent: true });
        doc._demoStyled = true;
        this.showToast('示例底片 · 公有领域', 'good');
      } catch (err) {
        this.showToast(`示例读取失败：${err.message}`, 'error');
      }
    },

    /* ------------------------------------------------------------------ *
     *  modals: library / plugins / export / palette
     * ------------------------------------------------------------------ */

    openLibrary() {
      const docs = this.docs || [];
      const cards = docs.map((d) => {
        let url = d._thumbUrl;
        if (!url && d.thumbBlob) { url = URL.createObjectURL(d.thumbBlob); d._thumbUrl = url; }
        return `<div class="library-card ${this.doc?.id === d.id ? 'is-active' : ''}" data-action="open-doc" data-id="${esc(d.id)}" tabindex="0" role="button">
          <img class="lib-img" src="${url || ''}" alt="">
          <div class="lib-meta"><b>${esc(d.name)}</b><span>${d.width} × ${d.height} · ${timeAgoShort(d.updatedAt)}</span></div>
          <button class="lib-del" data-action="library-delete" data-id="${esc(d.id)}" title="从图库移除">×</button>
        </div>`;
      }).join('');
      this.openModal(`${this.modalHead('LIBRARY / LOCAL', '本机图库')}
        <div class="modal-body">${docs.length ? `<div class="library-grid">${cards}</div>` : '<div class="library-empty">还没有照片。导入一张，或者载入示例底片。</div>'}</div>
        <div class="modal-foot"><span class="hint">${docs.length} 张 · 原图与调整都只在本机</span><div class="modal-actions"><button class="small-btn" data-action="demo">载入示例</button><button class="small-btn accent" data-action="library-import">导入照片</button></div></div>`, { wide: true });
    },

    openPlugins() {
      const effects = this.plugins.effects || [];
      const rows = effects.map((e) => {
        const state = this.edit.plugins[e.id] || { enabled: false };
        return `<div class="plugin-card">
          <div class="plugin-head"><span class="plugin-name">${esc(e.name)}<small>${esc(e.author)} · v${esc(e.version)} · ${esc(e.source)}</small></span><label class="switch"><input type="checkbox" data-plugin-toggle="${esc(e.id)}" ${state.enabled ? 'checked' : ''}><i></i><span></span></label></div>
          <p class="note" style="margin:3px 0 0">${esc(e.description || '')}</p>
        </div>`;
      }).join('') || '<p class="note">没有已加载的插件效果。</p>';
      const userPlugins = (this.plugins.plugins || []).filter((p) => p.source === 'user');
      const userRows = userPlugins.map((p) => `<div class="plugin-head" style="padding:7px 0;border-top:1px solid var(--line-soft)"><span class="plugin-name">${esc(p.name)}<small>USER / JS</small></span><button class="small-btn" data-action="remove-plugin" data-id="${esc(p.id)}">移除</button></div>`).join('');
      const errors = this.plugins.errors.length ? `<p class="note" style="color:var(--warn)">${this.plugins.errors.length} 个插件未载入：${esc(this.plugins.errors[0].message)}</p>` : '';
      this.openModal(`${this.modalHead('EXTENSIONS / JS', '插件')}
        <div class="modal-body">
          <p class="note" style="margin-bottom:12px">插件是本地 ES 模块，可以注册新的着色器效果和命令。它们运行在这个页面里，拥有页面的权限；不要安装来路不明的 .js。</p>
          ${rows}
          ${userRows ? `<div class="divider"></div>${userRows}` : ''}
          ${errors}
          <p class="note" style="margin-top:12px">开发接口与示例见仓库 <span class="mono">docs/PLUGINS.md</span>。</p>
        </div>
        <div class="modal-foot"><span class="hint">${effects.length} 个效果 · 插件 API v1</span><div class="modal-actions"><button class="small-btn" data-action="install-plugin">安装 .js</button><button class="small-btn accent" data-action="close-modal">完成</button></div></div>`, { wide: true });
    },

    async removeUserPlugin(id) {
      const plugin = (this.plugins.plugins || []).find((p) => p.id === id && p.source === 'user');
      if (!plugin) return;
      const effectIds = plugin.effects || [];
      this.plugins.effects = this.plugins.effects.filter((e) => !effectIds.includes(e.id));
      this.plugins.plugins = this.plugins.plugins.filter((p) => p.id !== id);
      this.plugins.commands = this.plugins.commands.filter((c) => c.sourceName !== plugin.name);
      for (const eid of effectIds) delete this.edit.plugins[eid];
      await this.store.deletePlugin(id);
      try { this.renderer.setPlugins(this.plugins.effects); } catch (err) { this.showToast(`着色器重编译失败：${err.message}`, 'error'); }
      await this.refreshCommands();
      this.scheduleRender();
      this.scheduleSave();
      this.renderInspector();
      this.openPlugins();
      this.showToast('插件已移除', 'good');
    },

    openExport() {
      if (!this.doc) { this.showToast('先打开一张照片', 'warn'); return; }
      const [w, h] = outputDimensions(this.doc.width, this.doc.height, this.edit.crop, 0);
      this.openModal(`${this.modalHead('EXPORT / sRGB', '导出照片')}
        <div class="modal-body">
          <div class="export-preview"><span>原片 ${this.doc.width} × ${this.doc.height}</span><span>裁切后 <b>${w} × ${h}</b></span></div>
          <div class="form-row"><label for="exportName">文件名</label><input id="exportName" type="text" value="${esc(sanitizeFilename(this.doc.name))}"></div>
          <div class="form-row"><label for="exportFormat">格式</label><select id="exportFormat"><option value="image/jpeg">JPEG · 小、适合分享</option><option value="image/png">PNG · 无损、较大</option><option value="image/webp">WebP · 现代浏览器</option></select></div>
          <div class="form-row"><label for="exportResize">长边</label><select id="exportResize"><option value="0">原始像素 · ${Math.max(w, h)} px</option><option value="4096">4096 px</option><option value="2560">2560 px</option><option value="2048">2048 px</option><option value="1080">1080 px · 分享</option></select></div>
          <div class="form-row" id="qualityRow"><label for="exportQuality">JPEG 质量</label><div class="range-pair"><input id="exportQuality" type="range" min="55" max="100" value="92" style="flex:1"><span class="mini-val" id="exportQualityValue">92%</span></div></div>
          <p class="note">导出文件不带 EXIF。所有颜色处理由 GPU 在本地完成，不会上传。</p>
          <div class="export-progress" id="exportProgress" hidden><span></span></div>
        </div>
        <div class="modal-foot"><span class="hint" id="exportHint">sRGB · 8-bit · 无水印</span><div class="modal-actions"><button class="small-btn" data-action="close-modal">取消</button><button class="small-btn accent" data-action="export-confirm">导出</button></div></div>`);
      this.updateExportSummary();
    },

    updateExportSummary() {
      const format = $('#exportFormat')?.value;
      const qualityRow = $('#qualityRow');
      if (qualityRow) qualityRow.style.display = format === 'image/png' ? 'none' : '';
      const resize = Number($('#exportResize')?.value || 0);
      if (!this.doc) return;
      const [w0, h0] = outputDimensions(this.doc.width, this.doc.height, this.edit.crop, 0);
      let w = w0; let h = h0;
      if (resize && Math.max(w, h) > resize) {
        const k = resize / Math.max(w, h);
        w = Math.round(w * k); h = Math.round(h * k);
      }
      const hint = $('#exportHint');
      if (hint) hint.textContent = `${w} × ${h} · sRGB · 8-bit · 无水印`;
    },

    async runExport() {
      if (!this.doc) return;
      const format = $('#exportFormat')?.value || 'image/jpeg';
      const quality = Number($('#exportQuality')?.value || 92) / 100;
      const resize = Number($('#exportResize')?.value || 0);
      const name = sanitizeFilename($('#exportName')?.value || this.doc.name);
      const btn = $('[data-action="export-confirm"]');
      const progress = $('#exportProgress');
      if (btn) { btn.disabled = true; btn.textContent = '导出中…'; }
      if (progress) { progress.hidden = false; progress.querySelector('span').style.width = '35%'; }
      try {
        const blob = await this.renderExportBlob(format, quality, resize);
        const ext = format === 'image/png' ? 'png' : format === 'image/webp' ? 'webp' : 'jpg';
        const filename = `${name}.${ext}`;
        await this.deliverBlob(blob, filename);
        if (progress) progress.querySelector('span').style.width = '100%';
        this.closeModal();
        this.showToast(`已导出 ${formatBytes(blob.size)} · ${filename}`, 'good');
      } catch (err) {
        console.error(err);
        this.showToast(`导出失败：${err.message}`, 'error', 5000);
        if (btn) { btn.disabled = false; btn.textContent = '导出'; }
        if (progress) progress.hidden = true;
      }
    },

    async renderExportBlob(format = 'image/jpeg', quality = 0.92, longEdge = 0) {
      if (!this.bitmap) throw new Error('没有照片');
      const geo = renderGeometry(this.bitmap, this.edit.crop, longEdge > 0 ? longEdge : 0);
      const maxSide = 8192;
      const k = Math.min(1, maxSide / Math.max(geo.width, geo.height));
      const w = Math.max(1, Math.round(geo.width * k));
      const h = Math.max(1, Math.round(geo.height * k));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const renderer = new Renderer(canvas, { plugins: this.plugins.effects });
      try {
        renderer.setSource(geo.canvas);
        renderer.setSize(w, h);
        if (this.edit.lut?.id) {
          const lut = await this.luts.load(this.edit.lut.id);
          renderer.setLut(lut);
        } else {
          renderer.setLut(null);
        }
        renderer.render(this.edit, { original: false, clipping: false, seed: 7.21 });
        return await canvasToBlob(canvas, format, quality);
      } finally {
        renderer.dispose();
      }
    },

    async deliverBlob(blob, filename) {
      const bridge = window.DreikanterAndroid;
      if (bridge && (bridge.saveFile || bridge.saveImage)) {
        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
          const base64 = String(dataUrl).split(',')[1];
          if (bridge.saveFile) bridge.saveFile(base64, filename, blob.type || 'application/octet-stream');
          else bridge.saveImage(base64, filename, blob.type || 'image/jpeg');
          return;
        } catch (err) {
          console.warn('android save failed', err);
        }
      }
      download(filename, blob);
    },

    async bakeLut() {
      if (!this.doc) return;
      this.showToast('正在烘焙 33³ LUT…');
      try {
        const lut = this.edit.lut?.id ? await this.luts.load(this.edit.lut.id) : null;
        await new Promise((r) => setTimeout(r, 30));
        const cube = bakeCube(this.edit, lut, 33);
        const name = sanitizeFilename(`${this.doc.name}-${this.edit.lut?.id || 'clean'}-look`);
        await this.deliverBlob(new Blob([cube], { type: 'text/plain' }), `${name}.cube`);
        this.showToast('33³ .cube 已烘焙', 'good');
      } catch (err) {
        this.showToast(`烘焙失败：${err.message}`, 'error');
      }
    },

    openPalette() {
      this._palette = true;
      this._paletteIndex = 0;
      this._paletteQuery = '';
      this.openModal(`<div class="palette">
        <div class="palette-input"><span>⌘</span><input id="paletteInput" type="text" autocomplete="off" spellcheck="false" placeholder="输入命令，例如：导出、相机、预设"><span class="kbd">ESC</span></div>
        <div class="palette-list" id="paletteList"></div>
      </div>`, { onClose: () => { this._palette = false; } });
      this.renderPaletteList();
    },

    renderPaletteList() {
      const list = $('#paletteList');
      if (!list) return;
      const q = (this._paletteQuery || '').toLowerCase();
      const items = this._commands.filter((c) => !q || `${c.name} ${c.hint || ''}`.toLowerCase().includes(q));
      if (!items.length) {
        list.innerHTML = '<div class="palette-empty">没有匹配的命令</div>';
        this._paletteItems = [];
        return;
      }
      this._paletteIndex = clamp(this._paletteIndex || 0, 0, items.length - 1);
      this._paletteItems = items;
      list.innerHTML = items.map((c, i) => `<button class="palette-item ${i === this._paletteIndex ? 'is-active' : ''}" data-action="palette-command" data-command="${esc(c.id)}"><span>${esc(c.name)}</span><small>${esc(c.hint || '')}${c.keys ? ` · ${esc(c.keys)}` : ''}</small></button>`).join('');
    },

    runCommand(id) {
      const cmd = this._commands.find((c) => c.id === id);
      this.closeModal();
      if (!cmd) return;
      try { cmd.run(); } catch (err) { console.error(err); this.showToast(err.message, 'error'); }
    },

    /* ------------------------------------------------------------------ *
     *  misc
     * ------------------------------------------------------------------ */

    renderPluginPanelOnly() {
      // Slider movement should not rebuild the panel and steal focus.
    },
  });
}

function timeAgoShort(ts) {
  if (!ts) return '—';
  const d = Date.now() - ts;
  if (d < 60000) return '刚刚';
  if (d < 3600000) return `${Math.floor(d / 60000)} 分钟`;
  if (d < 86400000) return `${Math.floor(d / 3600000)} 小时`;
  return `${Math.floor(d / 86400000)} 天`;
}
