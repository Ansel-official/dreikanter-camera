/**
 * End-to-end checks for Dreikanter Camera, driven through a private headless
 * Edge profile. Run the static server on 5188 first (npm start / node tools/serve.mjs).
 */
import { launch, waitFor, evaluate, shot, sleep } from './cdp.mjs';
import { writeFileSync } from 'node:fs';

const BASE = process.env.DC_URL || 'http://127.0.0.1:5188';
const results = [];
let browser;
let failed = 0;
let activeIdBeforeReload = null;

async function check(name, fn) {
  try {
    const value = await fn();
    results.push({ name, ok: true, detail: value === undefined ? '' : value });
    console.log(`  ok  ${name}${value !== undefined ? ` — ${value}` : ''}`);
  } catch (err) {
    failed++;
    results.push({ name, ok: false, detail: err.message });
    console.log(`FAIL  ${name} — ${err.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function click(page, selector) {
  const ok = await evaluate(page, `
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.click();
    return true;
  `);
  if (!ok) throw new Error(`找不到元素 ${selector}`);
  await sleep(120);
}

async function setRange(page, selector, value) {
  const ok = await evaluate(page, `
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, ${JSON.stringify(String(value))});
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  `);
  if (!ok) throw new Error(`找不到滑杆 ${selector}`);
  await sleep(160);
}

async function screenshotStats(page) {
  return evaluate(page, `
    const app = window.DK.app;
    const c = app.el.canvas;
    const t = document.createElement('canvas'); t.width = 96; t.height = 96;
    const x = t.getContext('2d'); x.drawImage(c, 0, 0, 96, 96);
    const d = x.getImageData(0, 0, 96, 96).data;
    let sum = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) { sum += (0.2126*d[i] + 0.7152*d[i+1] + 0.0722*d[i+2]) / 255; n++; }
    const hist = document.getElementById('histogram');
    return { avg: sum / n, w: c.width, h: c.height, lut: app.renderer.lutKey };
  `);
}

async function decodeBlobStats(page, format = 'image/png', quality = 0.9, longEdge = 800) {
  return evaluate(page, `
    const blob = await window.DK.exportBlob(${JSON.stringify(format)}, ${quality}, ${longEdge});
    const bmp = await createImageBitmap(blob);
    return { w: bmp.width, h: bmp.height, size: blob.size, type: blob.type };
  `);
}

try {
  browser = await launch({ port: 9341, width: 1600, height: 1000, url: 'about:blank' });
  const page = browser.page;
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await page.send('Page.navigate', { url: `${BASE}/?demo=1` });
  await waitFor(page, 'window.__DC_READY === true', { timeout: 30000 });
  await sleep(900);

  console.log('\n— load & demo —');
  let state = await evaluate(page, 'return window.DK.screenshotState();');
  await check('演示照片载入', () => {
    assert(state.doc && state.doc.id === 'demo-tetons', '当前不是 Tetons');
    assert(state.docs >= 3, `只有 ${state.docs} 张照片`);
    return `${state.docs} 张 · ${state.doc.width}×${state.doc.height}`;
  });
  await check('WebGL2 渲染有内容', async () => {
    const stats = await screenshotStats(page);
    assert(stats.avg > 0.04, `画面太暗：${stats.avg}`);
    return `avg ${stats.avg.toFixed(3)} · ${stats.w}×${stats.h}`;
  });
  await check('直方图已绘制', async () => {
    const sum = await evaluate(page, `
      const h = document.getElementById('histogram');
      if (!h) return 0;
      const d = h.getContext('2d').getImageData(0,0,h.width,h.height).data;
      let s = 0; for (let i=0;i<d.length;i+=4) s += d[i]; return s;
    `);
    assert(sum > 1000, `直方图像素和 ${sum}`);
    return `pixels ${sum}`;
  });

  await shot(page, 'shots/e2e-01-develop.png');

  console.log('\n— tabs —');
  const tabs = [
    ['light', 'EXPOSURE'], ['color', 'COLOR MIXER'], ['dreikanter', 'DREIKANTER'],
    ['lut', '3D LUT'], ['crop', 'CROP'], ['detail', 'DETAIL'],
  ];
  for (const [tab, needle] of tabs) {
    await check(`标签页 ${tab}`, async () => {
      await click(page, `.tab-btn[data-tab="${tab}"]`);
      const text = await evaluate(page, 'return document.getElementById("inspectorBody")?.innerText || "";');
      assert(text.includes(needle), `面板没有 ${needle}`);
      return needle;
    });
  }

  console.log('\n— look / LUT —');
  const before = await screenshotStats(page);
  await click(page, '[data-action="apply-preset"][data-preset="nacht"]');
  await sleep(700);
  const after = await screenshotStats(page);
  await check('应用 Nacht 外观', async () => {
    const edit = await evaluate(page, 'return {look: window.DK.app._activeLook, lut: window.DK.app.edit.lut.id, temp: window.DK.app.edit.temp};');
    assert(edit.look === 'nacht', '外观未激活');
    assert(edit.lut === 'dc-03-night', `LUT=${edit.lut}`);
    assert(Math.abs(after.avg - before.avg) > 0.005, `像素没有变化 ${before.avg}→${after.avg}`);
    return `avg ${before.avg.toFixed(3)}→${after.avg.toFixed(3)} · ${after.lut}`;
  });

  console.log('\n— slider / history —');
  await click(page, '.tab-btn[data-tab="light"]');
  const expBefore = await evaluate(page, 'return window.DK.app.edit.exposure;');
  await setRange(page, 'input[data-path="exposure"]', 0.55);
  await check('滑杆写入参数', async () => {
    const v = await evaluate(page, 'return window.DK.app.edit.exposure;');
    assert(Math.abs(v - 0.55) < 0.001, `exposure=${v}`);
    return `exposure ${v}`;
  });
  await check('撤销回到调整前', async () => {
    await click(page, '[data-action="undo"]');
    const v = await evaluate(page, 'return window.DK.app.edit.exposure;');
    assert(Math.abs(v - expBefore) < 0.001, `exposure=${v}`);
    return 'ok';
  });
  await check('重做恢复参数', async () => {
    await click(page, '[data-action="redo"]');
    const v = await evaluate(page, 'return window.DK.app.edit.exposure;');
    assert(Math.abs(v - 0.55) < 0.001, `exposure=${v}`);
    return 'ok';
  });

  console.log('\n— plugins —');
  await click(page, '[data-action="rail-plugins"]');
  await check('插件清单', async () => {
    const n = await evaluate(page, 'return document.querySelectorAll("[data-plugin-toggle]").length;');
    assert(n >= 3, `只有 ${n} 个插件`);
    return `${n} 个效果`;
  });
  await evaluate(page, `
    const el = document.querySelector('[data-plugin-toggle="halftone"]');
    el.checked = true;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  `);
  await click(page, '[data-action="close-modal"]');
  await sleep(300);
  await check('插件参数进入渲染管线', async () => {
    const data = await evaluate(page, 'return {enabled: window.DK.app.edit.plugins.halftone.enabled, shader: window.DK.app.renderer.plugins.map(p=>p.id)};');
    assert(data.enabled === true, 'halftone 未启用');
    assert(data.shader.includes('halftone'), 'shader 中没有 halftone');
    return 'halftone on';
  });
  await shot(page, 'shots/e2e-02-plugin.png');

  console.log('\n— crop / export —');
  await click(page, '.tab-btn[data-tab="crop"]');
  await click(page, '[data-action="aspect"][data-aspect="1:1"]');
  await sleep(500);
  await check('1:1 裁切预览是正方形', async () => {
    const dims = await evaluate(page, 'return {p:[window.DK.app.previewSource.width, window.DK.app.previewSource.height], aspect:window.DK.app.edit.crop.aspect};');
    assert(dims.aspect === '1:1', 'aspect 未设置');
    assert(Math.abs(dims.p[0] - dims.p[1]) <= 1, `预览 ${dims.p}`);
    return `${dims.p[0]}×${dims.p[1]}`;
  });
  await check('PNG 导出尺寸正确', async () => {
    const s = await decodeBlobStats(page, 'image/png', 0.9, 800);
    assert(s.w === 800 && s.h === 800, `获得 ${s.w}×${s.h}`);
    assert(s.size > 10000, `文件只有 ${s.size} bytes`);
    return `${s.w}×${s.h} · ${(s.size / 1024).toFixed(0)} KiB`;
  });
  await check('JPEG 导出尺寸正确', async () => {
    const s = await decodeBlobStats(page, 'image/jpeg', 0.86, 640);
    assert(s.w === 640 && s.h === 640, `获得 ${s.w}×${s.h}`);
    return `${s.w}×${s.h} · ${(s.size / 1024).toFixed(0)} KiB`;
  });

  console.log('\n— LUT export / parser —');
  await check('烘焙 33³ .cube', async () => {
    const data = await evaluate(page, `
      const mod = await import('/js/core/color.js');
      const lut = await window.DK.app.luts.load('dc-03-night');
      const cube = mod.bakeCube(window.DK.app.edit, lut, 9);
      const lines = cube.trim().split('\\n');
      return { count: lines.length, header: lines[1], first: lines[4] };
    `);
    assert(data.header === 'LUT_3D_SIZE 9', `header=${data.header}`);
    assert(data.count === 4 + 9 ** 3, `行数 ${data.count}`);
    return `9³ · ${data.count} 行`;
  });

  console.log('\n— extras: auto WB / presets / LUT / plugin / import —');
  await click(page, '.tab-btn[data-tab="light"]');
  await check('自动白平衡可执行', async () => {
    await click(page, '[data-action="auto-wb"]');
    const v = await evaluate(page, 'return {t:window.DK.app.edit.temp, tint:window.DK.app.edit.tint};');
    assert(Number.isFinite(v.t) && Number.isFinite(v.tint), '色温值异常');
    return `temp ${v.t} · tint ${v.tint}`;
  });
  await check('保存自定义外观', async () => {
    await evaluate(page, 'window.DK.app.openPresetSave(); return true;');
    await sleep(150);
    await evaluate(page, `const el=document.querySelector('#presetName'); el.value='E2E Look'; return true;`);
    await click(page, '[data-action="save-preset"]');
    await sleep(250);
    const data = await evaluate(page, 'return {count:window.DK.app.customPresets.length, active:window.DK.app._activeLook};');
    assert(data.count >= 1, '外观未写入');
    assert(String(data.active).startsWith('custom-'), '未激活新外观');
    return `${data.count} 个自定义`;
  });
  await check('导入 .cube LUT', async () => {
    const data = await evaluate(page, `
      const rows = [];
      for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) {
        rows.push([r, g, b].map((v) => (v ? '1.0' : '0.0')).join(' '));
      }
      const txt = ['TITLE "E2E LUT"', 'LUT_3D_SIZE 2', 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1', ...rows].join('\\n');
      await window.DK.app.importLutFile(new File([txt], 'e2e.cube', { type: 'text/plain' }));
      return {custom: window.DK.app.luts.custom.length, active: window.DK.app.edit.lut.id};
    `);
    assert(data.custom >= 1, 'LUT 未进入库');
    assert(String(data.active).startsWith('user-'), `当前 LUT=${data.active}`);
    await sleep(400);
    return `${data.custom} 个自定义 LUT`;
  });
  await check('安装 / 移除 JS 插件', async () => {
    const data = await evaluate(page, `
      const code = 'export default function(api){ api.effect({ id:"e2e-tint", name:"E2E Tint", controls:[{ key:"amount", label:"Amount", min:0, max:1, step:0.01, default:0.2 }], fragment:"vec3 dk_e2e_tint(vec3 c, vec2 uv){ return mix(c, vec3(c.r, c.g * 0.94, c.b), u_p_e2e_tint_amount); }" }); }';
      await window.DK.app.importPluginFile(new File([code], 'e2e-tint.js', { type: 'text/javascript' }));
      const plugin = window.DK.app.plugins.plugins.find((p) => p.source === 'user');
      return { found: !!window.DK.app.plugins.effects.find((e) => e.id === 'e2e-tint'), pluginId: plugin?.id, shutter: window.DK.app.renderer.plugins.some((e) => e.id === 'e2e-tint') };
    `);
    assert(data.found && data.shutter, '插件效果未进入 shader');
    await evaluate(page, `window.DK.app.closeModal(); await window.DK.app.removeUserPlugin('${data.pluginId}'); return true;`);
    await sleep(250);
    const still = await evaluate(page, 'return window.DK.app.plugins.effects.some(e=>e.id==="e2e-tint");');
    assert(!still, '插件未移除');
    await evaluate(page, 'window.DK.app.closeModal(); return true;');
    return 'install → shader → remove';
  });
  await check('文件导入照片', async () => {
    const n = await evaluate(page, `
      const blob = await (await fetch('demo/saguaro-thumb.jpg')).blob();
      const before = window.DK.app.docs.length;
      await window.DK.app.importFiles([new File([blob], 'import-test.jpg', { type: 'image/jpeg' })]);
      return { before, after: window.DK.app.docs.length, active: window.DK.app.doc?.name };
    `);
    assert(n.after === n.before + 1, `照片数 ${n.before}→${n.after}`);
    await sleep(300);
    return `${n.before}→${n.after}`;
  });

  console.log('\n— palette / settings —');
  await check('命令面板', async () => {
    await evaluate(page, 'window.DK.app.openPalette(); return true;');
    await sleep(200);
    const n = await evaluate(page, 'return document.querySelectorAll(".palette-item").length;');
    assert(n > 5, `只有 ${n} 个命令`);
    await evaluate(page, 'window.DK.app.closeModal(); return true;');
    return `${n} 项`;
  });
  await check('界面设置可以切换主题', async () => {
    await evaluate(page, 'window.DK.app.ui.theme="paper"; window.DK.app.applyUi(); return document.querySelector("#app").classList.contains("theme-paper");');
    const isPaper = await evaluate(page, 'return document.querySelector("#app").classList.contains("theme-paper");');
    assert(isPaper, '亮房 class 未应用');
    await evaluate(page, 'window.DK.app.ui.theme="dark"; window.DK.app.applyUi(); return true;');
    return 'dark → paper → dark';
  });

  console.log('\n— persistence —');
  activeIdBeforeReload = await evaluate(page, 'return window.DK.app.doc?.id || null;');
  await evaluate(page, 'window.DK.app.edit.exposure = 0.33; window.DK.app.scheduleSave(); return true;');
  await sleep(1600);
  await page.send('Page.navigate', { url: `${BASE}/` });
  await waitFor(page, 'window.__DC_READY === true', { timeout: 30000 });
  await sleep(800);
  await check('刷新后恢复照片与调整', async () => {
    const data = await evaluate(page, 'return {id:window.DK.app.doc?.id, exposure:window.DK.app.edit.exposure};');
    assert(data.id === activeIdBeforeReload, `doc=${data.id}（期望 ${activeIdBeforeReload}）`);
    assert(Math.abs(data.exposure - 0.33) < 0.001, `exposure=${data.exposure}`);
    return `${data.id} · EV ${data.exposure}`;
  });
  await check('刷新后没有 JS 异常', async () => {
    const errors = browser.logs.filter((l) => l.type === 'exception' || l.type === 'log-error');
    assert(errors.length === 0, errors.map((e) => e.text).join(' | '));
    return `${browser.logs.length} console messages`;
  });

  await evaluate(page, 'window.DK.app.ui.theme="dark"; window.DK.app.applyUi(); window.DK.app.fitView(); return true;');
  await sleep(400);
  await shot(page, 'shots/e2e-03-final.png');

  console.log('\n— responsive smoke —');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await sleep(300);
  await check('窄屏无横向溢出', async () => {
    const m = await evaluate(page, 'return [document.documentElement.scrollWidth, document.documentElement.clientWidth];');
    assert(m[0] <= m[1], `${m[0]} > ${m[1]}`);
    return `${m[0]}px`;
  });
  await shot(page, 'shots/e2e-04-mobile.png');

  const errors = browser.logs.filter((l) => l.type === 'exception' || l.type === 'log-error');
  if (errors.length) {
    failed++;
    console.log('FAIL  console errors');
    console.log(JSON.stringify(errors, null, 2));
  }

  writeFileSync('shots/e2e-report.json', JSON.stringify({ results, failed, logs: browser.logs }, null, 2));
  console.log(`\n${failed ? 'FAILED' : 'PASS'} · ${results.length - failed}/${results.length} checks · ${browser.logs.length} console messages`);
  if (failed) process.exitCode = 1;
} catch (err) {
  console.error('E2E crashed:', err);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
}
