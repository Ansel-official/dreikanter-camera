import { ASPECTS } from './state.js';

export function aspectRatio(crop, width, height) {
  const rotated = crop.rotate % 180 !== 0;
  const rw = rotated ? height : width;
  const rh = rotated ? width : height;
  if (!crop.aspect || crop.aspect === 'original') return rw / rh;
  return ASPECTS.find((a) => a.id === crop.aspect)?.ratio || rw / rh;
}

export function rotatedSize(width, height, rotate) {
  return rotate % 180 === 0 ? [width, height] : [height, width];
}

export function cropBox(width, height, crop) {
  const [rw, rh] = rotatedSize(width, height, crop.rotate || 0);
  const ratio = aspectRatio(crop, width, height);
  let baseW = rw;
  let baseH = rw / ratio;
  if (baseH > rh) {
    baseH = rh;
    baseW = rh * ratio;
  }
  const zoom = Math.max(1, Math.min(4, crop.zoom || 1));
  const cw = Math.max(8, baseW / zoom);
  const ch = Math.max(8, baseH / zoom);
  const maxX = Math.max(0, (rw - cw) / 2);
  const maxY = Math.max(0, (rh - ch) / 2);
  const cx = rw / 2 + (Math.max(-100, Math.min(100, crop.x || 0)) / 100) * maxX;
  const cy = rh / 2 + (Math.max(-100, Math.min(100, crop.y || 0)) / 100) * maxY;
  return {
    x: Math.max(0, Math.min(rw - cw, cx - cw / 2)),
    y: Math.max(0, Math.min(rh - ch, cy - ch / 2)),
    w: cw,
    h: ch,
    rotatedW: rw,
    rotatedH: rh,
  };
}

/**
 * Rotate + crop + scale a decoded source into a plain 2D canvas.
 * maxEdge === 0 keeps native source pixels; otherwise the long edge is capped.
 */
export function renderGeometry(source, crop, maxEdge = 0) {
  const w = source.width;
  const h = source.height;
  const rotate = ((crop.rotate || 0) % 360 + 360) % 360;
  const box = cropBox(w, h, crop);

  // Scale relative to the crop, not the full frame: a 1:1 crop from a 24 MP
  // photo should still be able to export 2000 px on its long edge.
  const srcScale = maxEdge > 0
    ? Math.min(1, maxEdge / Math.max(1, Math.max(box.w, box.h)))
    : 1;
  const sw = Math.max(1, Math.round(w * srcScale));
  const sh = Math.max(1, Math.round(h * srcScale));
  const rwScaled = rotate % 180 === 0 ? sw : sh;
  const rhScaled = rotate % 180 === 0 ? sh : sw;

  const rotated = document.createElement('canvas');
  rotated.width = rwScaled;
  rotated.height = rhScaled;
  const rc = rotated.getContext('2d', { willReadFrequently: false });
  rc.imageSmoothingEnabled = true;
  rc.imageSmoothingQuality = 'high';
  rc.fillStyle = '#000';
  rc.fillRect(0, 0, rotated.width, rotated.height);
  rc.save();
  rc.translate(rotated.width / 2, rotated.height / 2);
  rc.rotate((rotate * Math.PI) / 180);
  rc.scale(crop.flipH ? -1 : 1, crop.flipV ? -1 : 1);
  rc.drawImage(source, -sw / 2, -sh / 2, sw, sh);
  rc.restore();

  const sx = box.x * srcScale;
  const sy = box.y * srcScale;
  const sCropW = Math.max(1, box.w * srcScale);
  const sCropH = Math.max(1, box.h * srcScale);

  const outW = Math.max(8, Math.round(sCropW));
  const outH = Math.max(8, Math.round(sCropH));

  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const oc = out.getContext('2d', { willReadFrequently: false });
  oc.imageSmoothingEnabled = true;
  oc.imageSmoothingQuality = 'high';
  oc.drawImage(rotated, sx, sy, sCropW, sCropH, 0, 0, outW, outH);
  return { canvas: out, width: outW, height: outH, crop: box };
}

export function outputDimensions(width, height, crop, longEdge = 0) {
  const box = cropBox(width, height, crop);
  let w = box.w;
  let h = box.h;
  if (longEdge > 0 && Math.max(w, h) > longEdge) {
    const k = longEdge / Math.max(w, h);
    w *= k;
    h *= k;
  }
  return [Math.max(1, Math.round(w)), Math.max(1, Math.round(h))];
}

export function makeThumb(source, max = 360) {
  const w = source.width;
  const h = source.height;
  const ratio = w / h;
  const tw = ratio >= 1 ? max : Math.round(max * ratio);
  const th = ratio >= 1 ? Math.round(max / ratio) : max;
  const c = document.createElement('canvas');
  c.width = tw;
  c.height = th;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, tw, th);
  return c;
}

export async function decodeImage(blob, name = 'photograph') {
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('无法解码这张图片'));
      };
      img.src = url;
    });
  }
  const width = bitmap.width || bitmap.naturalWidth;
  const height = bitmap.height || bitmap.naturalHeight;
  if (!width || !height) throw new Error('图片尺寸无效');
  return {
    bitmap,
    width,
    height,
    name,
    blob,
    size: blob.size,
    type: blob.type || 'image/jpeg',
  };
}

export function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('导出编码失败'))), type, quality);
  });
}

export async function readImageFile(file) {
  if (!file || !/^image\//.test(file.type || '')) throw new Error('请选择图片文件');
  const decoded = await decodeImage(file, file.name.replace(/\.[^.]+$/, ''));
  return decoded;
}

export function download(filename, blobOrUrl) {
  const url = typeof blobOrUrl === 'string' ? blobOrUrl : URL.createObjectURL(blobOrUrl);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (typeof blobOrUrl !== 'string') setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function sanitizeFilename(name) {
  return String(name || 'untitled')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120) || 'untitled';
}
