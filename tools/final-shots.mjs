import { launch, waitFor, evaluate, shot, sleep } from './cdp.mjs';

const port = Number(process.argv[2] || 9350);
const b = await launch({ port, width: 1600, height: 1000, url: 'about:blank' });
try {
  await b.page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await b.page.send('Page.navigate', { url: 'http://127.0.0.1:5188/?demo=1' });
  await waitFor(b.page, 'window.__DC_READY === true', { timeout: 30000 });
  await sleep(4200);
  await shot(b.page, 'shots/desktop-develop.png');
  await evaluate(b.page, `document.querySelector('.tab-btn[data-tab="dreikanter"]').click(); return true;`);
  await sleep(500);
  await shot(b.page, 'shots/desktop-dreikanter.png');
  await evaluate(b.page, `document.querySelector('.tab-btn[data-tab="lut"]').click(); return true;`);
  await sleep(500);
  await shot(b.page, 'shots/desktop-lut.png');
  await evaluate(b.page, `document.querySelector('.tab-btn[data-tab="color"]').click(); return true;`);
  await sleep(350);
  await shot(b.page, 'shots/desktop-color.png');

  await b.page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(500);
  await evaluate(b.page, `const el=document.querySelector('[data-action="rail-adjust"]'); if(el && !document.querySelector('#app').classList.contains('mobile-panel')) el.click(); return true;`);
  await sleep(500);
  await shot(b.page, 'shots/mobile-develop.png');
  console.log('LOGS', JSON.stringify(b.logs, null, 2));
} finally { await b.close(); }
