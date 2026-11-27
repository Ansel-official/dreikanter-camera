import { Renderer } from './gl.js';
import { canvasToBlob } from './geometry.js';

/**
 * Live camera preview, rendered through the same develop shader.
 * The photograph itself is captured from the raw video frame; the look is
 * reapplied later in the darkroom, so nothing is burned in.
 */
export class CameraSession {
  constructor(app) {
    this.app = app;
    this.video = app.el.cameraVideo;
    this.canvas = app.el.cameraCanvas;
    this.renderer = null;
    this.stream = null;
    this.track = null;
    this.running = false;
    this.raf = 0;
    this.capabilities = {};
    this.mirror = false;
    this.grid = false;
    this.torch = false;
    this.timer = 0;
    this.counting = false;
    this.devices = [];
    this.facing = 'environment';
    this.lastFrame = 0;
  }

  async start() {
    if (this.running) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      this.app.showToast('这台设备没有可用的相机接口', 'warn');
      return;
    }
    this.app.ui.sidebarView = 'camera';
    this.app.ui.mobilePanel = false;
    this.app.applyUi();
    this.app.updateRail();
    this.app.el.empty.hidden = true;
    this.app.el.viewer.hidden = true;
    this.app.el.cameraView.hidden = false;
    this.app.closeModal();
    try {
      await this.openStream();
      this.running = true;
      this.app.el.cameraGrid.hidden = !this.grid;
      this.app.el.cameraTimer.value = String(this.timer);
      this.app.el.cameraName.textContent = 'CAMERA / LIVE';
      this.app.el.cameraNote.textContent = '实时显影使用当前外观；拍照保留原片，之后再冲洗。';
      this.app.renderInspector();
      this.app.updateTop();
      this.app.showToast('相机就绪 · 画面已套用当前外观');
      this.loop();
    } catch (err) {
      console.warn(err);
      const msg = err?.name === 'NotAllowedError'
        ? '相机权限被拒绝。可在系统设置中允许相机后重试。'
        : err?.name === 'NotFoundError'
          ? '没有找到相机。仍可导入照片进行显影。'
          : `无法打开相机：${err.message}`;
      this.app.showToast(msg, 'error', 4200);
      this.closeView();
    }
  }

  async openStream(deviceId = '') {
    const constraints = {
      audio: false,
      video: deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 2560 }, height: { ideal: 1440 } }
        : {
          facingMode: { ideal: this.facing },
          width: { ideal: 2560 },
          height: { ideal: 1440 },
        },
    };
    this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.track = this.stream.getVideoTracks()[0] || null;
    this.video.srcObject = this.stream;
    await this.video.play();
    if (!this.renderer) {
      this.renderer = new Renderer(this.canvas, { plugins: this.app.plugins.effects });
    }
    const vw = this.video.videoWidth || 1280;
    const vh = this.video.videoHeight || 720;
    const k = Math.min(1, 1440 / Math.max(vw, vh));
    this.renderer.setSize(vw * k, vh * k);
    this.readCapabilities();
    await this.listDevices();
    this.applyMirror();
    this.app.updateCameraSpec?.(this.track);
  }

  readCapabilities() {
    try {
      this.capabilities = this.track?.getCapabilities?.() || {};
    } catch {
      this.capabilities = {};
    }
    const el = this.app.el.cameraExposure;
    const cap = this.capabilities.exposureCompensation;
    if (cap && typeof cap.min === 'number' && typeof cap.max === 'number') {
      el.disabled = false;
      el.min = String(Math.max(cap.min, -3));
      el.max = String(Math.min(cap.max, 3));
      el.step = String(cap.step || 0.1);
      const settings = this.track.getSettings?.() || {};
      el.value = String(settings.exposureCompensation ?? 0);
      this.app.el.cameraExposureValue.textContent =
        `${(Number(el.value) || 0).toFixed(1)} EV`;
    } else {
      el.disabled = true;
      this.app.el.cameraExposureValue.textContent = '—';
    }
    this.app.el.cameraSpec.textContent = this.capabilities.torch ? 'MANUAL · TORCH' : 'AUTO EXPOSURE';
  }

  async listDevices() {
    try {
      this.devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    } catch {
      this.devices = [];
    }
    const select = this.app.el.cameraDevice;
    select.innerHTML = this.devices.map((d, i) => `<option value="${d.deviceId}">${d.label || `Camera ${i + 1}`}</option>`).join('');
    const current = this.track?.getSettings?.().deviceId;
    if (current) select.value = current;
  }

  updateSpec(track = this.track) {
    if (!track) {
      this.app.el.cameraSpec.textContent = '—';
      return;
    }
    const s = track.getSettings?.() || {};
    const w = s.width || this.video.videoWidth || 0;
    const h = s.height || this.video.videoHeight || 0;
    const fps = s.frameRate ? `${Math.round(s.frameRate)} FPS` : 'LIVE';
    this.app.el.cameraSpec.textContent = `${w} × ${h} · ${fps}${this.capabilities.torch ? ' · TORCH' : ''}`;
  }

  loop = () => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    if (!this.renderer || this.video.readyState < 2) return;
    if (!this.video.videoWidth) return;
    try {
      this.renderer.setSource(this.video);
      this.renderer.render(this.app.edit, {
        original: false,
        clipping: this.app.ui.showClipping,
        seed: (performance.now() / 1000) % 40,
      });
    } catch (err) {
      console.warn('camera render', err);
    }
  };

  applyMirror() {
    this.canvas.style.transform = this.mirror ? 'scaleX(-1)' : '';
  }

  toggleMirror() {
    this.mirror = !this.mirror;
    this.applyMirror();
    this.app.showToast(this.mirror ? '镜像预览已开' : '镜像预览已关');
  }

  toggleGrid() {
    this.grid = !this.grid;
    this.app.el.cameraGrid.hidden = !this.grid;
  }

  async setExposure(value) {
    const cap = this.capabilities.exposureCompensation;
    if (!this.track || !cap) return;
    try {
      await this.track.applyConstraints({
        advanced: [{ exposureCompensation: Math.max(cap.min, Math.min(cap.max, value)) }],
      });
      this.app.el.cameraExposureValue.textContent = `${Number(value).toFixed(1)} EV`;
    } catch (err) {
      this.app.showToast(`曝光调整不可用：${err.message}`, 'warn');
    }
  }

  async toggleTorch() {
    if (!this.track || !this.capabilities.torch) {
      this.app.showToast('这台相机没有补光控制', 'warn');
      return;
    }
    this.torch = !this.torch;
    try {
      await this.track.applyConstraints({ advanced: [{ torch: this.torch }] });
      this.app.showToast(this.torch ? '补光已开' : '补光已关');
    } catch (err) {
      this.torch = false;
      this.app.showToast(`补光不可用：${err.message}`, 'warn');
    }
  }

  async switchDevice(deviceId) {
    if (!deviceId) return;
    const wasRunning = this.running;
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    try {
      await this.openStream(deviceId);
      this.running = wasRunning;
      this.loop();
    } catch (err) {
      this.app.showToast(`无法切换镜头：${err.message}`, 'error');
      this.closeView();
    }
  }

  setTimer(seconds) {
    this.timer = Number(seconds) || 0;
  }

  async capture() {
    if (!this.running || this.counting) return;
    if (this.timer > 0) {
      this.counting = true;
      const el = this.app.el.countdown;
      el.hidden = false;
      for (let i = this.timer; i > 0; i--) {
        el.textContent = String(i);
        await new Promise((r) => setTimeout(r, 1000));
      }
      el.hidden = true;
      this.counting = false;
    }
    const vw = this.video.videoWidth;
    const vh = this.video.videoHeight;
    if (!vw || !vh) return;
    const c = document.createElement('canvas');
    c.width = vw;
    c.height = vh;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    if (this.mirror) {
      ctx.translate(vw, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(this.video, 0, 0, vw, vh);
    const blob = await canvasToBlob(c, 'image/jpeg', 0.94);
    this.flash();
    await this.app.addCapturedPhoto(blob);
  }

  flash() {
    const el = this.app.el.cameraView;
    const div = document.createElement('div');
    div.style.cssText = 'position:absolute;inset:0;background:#fff;opacity:.8;pointer-events:none;z-index:20;transition:opacity .25s';
    el.appendChild(div);
    requestAnimationFrame(() => { div.style.opacity = '0'; });
    setTimeout(() => div.remove(), 300);
  }

  closeView() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.track = null;
    this.video.srcObject = null;
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
    this.app.el.cameraView.hidden = true;
    this.app.el.countdown.hidden = true;
    this.app.ui.sidebarView = this.app.doc ? 'develop' : 'develop';
    this.app.applyUi();
    this.app.updateRail();
    this.app.el.viewer.hidden = !this.app.doc;
    this.app.el.empty.hidden = !!this.app.doc;
    this.app.renderInspector();
    this.app.updateTop();
    this.app.scheduleRender();
  }

  stop() {
    this.closeView();
  }
}
