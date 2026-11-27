import { App } from './ui/app.js';
import { installActions } from './ui/actions.js';
import { VERSION } from './core/state.js';

installActions(App);

const app = new App();

const ready = app.init().catch((err) => {
  console.error('[Dreikanter Camera] init failed', err);
  const boot = document.getElementById('boot');
  const status = document.getElementById('bootStatus');
  if (status) status.textContent = `BOOT FAILED — ${err.message}`;
  if (boot) {
    boot.classList.remove('is-loading');
    boot.classList.add('is-ready');
  }
  throw err;
});

window.DK = {
  version: VERSION,
  app,
  ready,
  openDemo: (look = 'feld') => app.loadDemos(look),
  openDemoOne: (id) => app.loadDemoOne(id),
  applyPreset: (id) => app.applyPresetById(id),
  setTab: (tab) => app.setTab(tab),
  getEdit: () => app.edit,
  getDoc: () => app.doc,
  getCanvas: () => app.el.canvas,
  exportBlob: (format = 'image/jpeg', quality = 0.92, longEdge = 0) => app.renderExportBlob(format, quality, longEdge),
  screenshotState: () => ({
    ready: !!window.__DC_READY,
    doc: app.doc ? { id: app.doc.id, name: app.doc.name, width: app.doc.width, height: app.doc.height } : null,
    look: app._activeLook,
    tab: app.ui.tab,
    docs: app.docs.length,
    plugins: app.plugins.effects.map((e) => e.id),
    history: { index: app.historyIndex, length: app.history.length },
  }),
};

if (location.protocol !== 'file:' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => { /* offline is a bonus */ });
  });
}
