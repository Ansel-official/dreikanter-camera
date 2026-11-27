import { launch, waitFor, evaluate, shot, sleep } from './cdp.mjs';

const b = await launch({
  port: 9342,
  width: 1400,
  height: 900,
  url: 'about:blank',
  extraArgs: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
try {
  await b.page.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false });
  await b.page.send('Browser.grantPermissions', { permissions: ['videoCapture'] }).catch(() => {});
  await b.page.send('Page.navigate', { url: 'http://127.0.0.1:5188/' });
  await waitFor(b.page, 'window.__DC_READY === true', { timeout: 30000 });
  await evaluate(b.page, 'window.DK.app.startCamera(); return true;');
  await sleep(2200);
  const info = await evaluate(b.page, `
    const app = window.DK.app;
    const cam = app._camera;
    return {
      hidden: app.el.cameraView.hidden,
      video: [app.el.cameraVideo.videoWidth, app.el.cameraVideo.videoHeight],
      canvas: [app.el.cameraCanvas.width, app.el.cameraCanvas.height],
      running: cam?.running,
      devices: cam?.devices?.length,
      note: app.el.cameraNote.textContent,
      error: document.querySelector('.toast')?.textContent || '',
    };
  `);
  console.log('CAMERA', JSON.stringify(info, null, 2));
  const probe = await evaluate(b.page, `
    const app = window.DK.app;
    const cam = app._camera;
    const sample = () => {
      const c = document.createElement('canvas'); c.width = 48; c.height = 48;
      const x = c.getContext('2d'); x.drawImage(cam.canvas, 0, 0, 48, 48);
      const d = x.getImageData(0, 0, 48, 48).data;
      let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i+1] + d[i+2];
      return s / (48 * 48 * 3);
    };
    const before = sample();
    let err = 0;
    try {
      cam.renderer.setSource(cam.video);
      cam.renderer.render(app.edit, { original:false, clipping:false, seed:1 });
      err = cam.renderer.gl.getError();
    } catch (e) { return { manualError: String(e), before }; }
    const after = sample();
    return { before, after, err, ready: cam.video.readyState, vw: cam.video.videoWidth, vh: cam.video.videoHeight, raf: cam.raf, running: cam.running };
  `);
  console.log('PROBE', JSON.stringify(probe, null, 2));
  await sleep(800);
  await shot(b.page, 'shots/camera-01-live.png');
  const before = await evaluate(b.page, 'return window.DK.app.docs.length;');
  await evaluate(b.page, 'await window.DK.app._camera.capture(); return true;');
  await sleep(2200);
  const after = await evaluate(b.page, `return {docs: window.DK.app.docs.length, doc: window.DK.app.doc?.name, viewer: !window.DK.app.el.viewer.hidden, cameraHidden: window.DK.app.el.cameraView.hidden};`);
  console.log('CAPTURE', JSON.stringify({ before, ...after }, null, 2));
  await shot(b.page, 'shots/camera-02-captured.png');
  console.log('LOGS', JSON.stringify(b.logs, null, 2));
} finally {
  await b.close();
}
