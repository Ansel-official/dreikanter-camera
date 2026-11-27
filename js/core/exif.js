/** A deliberately small JPEG/TIFF EXIF reader — enough for the exposure card. */

const TAGS = {
  0x010f: 'make',
  0x0110: 'model',
  0x0112: 'orientation',
  0x0131: 'software',
  0x0132: 'dateTime',
  0x8769: 'exifIfd',
  0x9003: 'dateOriginal',
  0x829a: 'exposureTime',
  0x829d: 'fNumber',
  0x8827: 'iso',
  0x9204: 'exposureBias',
  0x920a: 'focalLength',
  0x9209: 'flash',
  0xa002: 'pixelX',
  0xa003: 'pixelY',
  0xa434: 'lens',
  0xa405: 'focalLength35',
};

function readAscii(bytes, offset, count) {
  let end = offset + count;
  if (bytes[end - 1] === 0) end--;
  let s = '';
  for (let i = offset; i < end && i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s.trim();
}

function rational(dv, offset, little, signed = false) {
  const a = signed ? dv.getInt32(offset, little) : dv.getUint32(offset, little);
  const b = signed ? dv.getInt32(offset + 4, little) : dv.getUint32(offset + 4, little);
  return b === 0 ? 0 : a / b;
}

function readIfd(dv, bytes, offset, little, out) {
  if (offset + 2 > dv.byteLength) return;
  const count = dv.getUint16(offset, little);
  for (let i = 0; i < count; i++) {
    const entry = offset + 2 + i * 12;
    if (entry + 12 > dv.byteLength) return;
    const tag = dv.getUint16(entry, little);
    const type = dv.getUint16(entry + 2, little);
    const num = dv.getUint32(entry + 4, little);
    const valueOff = entry + 8;
    let value = null;
    const sizeMap = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
    const bytesPer = sizeMap[type] || 1;
    const total = bytesPer * num;
    const dataOff = total > 4 ? dv.getUint32(valueOff, little) : valueOff;

    if (type === 2) value = readAscii(bytes, dataOff, num);
    else if (type === 3) value = dv.getUint16(dataOff, little);
    else if (type === 4) value = dv.getUint32(dataOff, little);
    else if (type === 5) value = rational(dv, dataOff, little);
    else if (type === 10) value = rational(dv, dataOff, little, true);
    else if (type === 9) value = dv.getInt32(dataOff, little);
    else if (type === 7) value = bytes[dataOff];
    else if (type === 1) value = bytes[dataOff];

    const key = TAGS[tag];
    if (key && key !== 'exifIfd' && value !== null) out[key] = value;
    if (tag === 0x8769 && type === 4) {
      out.__exifIfd = value;
    }
  }
}

export async function parseExif(fileOrBlob) {
  try {
    const buf = await fileOrBlob.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const dv = new DataView(buf);
    if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return {};
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1];
      const len = dv.getUint16(offset + 2, false);
      if (marker === 0xe1) {
        const start = offset + 4;
        if (start + 6 > bytes.length) break;
        if (bytes[start] === 0x45 && bytes[start + 1] === 0x78 && bytes[start + 2] === 0x69 &&
            bytes[start + 3] === 0x66 && bytes[start + 4] === 0 && bytes[start + 5] === 0) {
          const tiff = start + 6;
          if (tiff + 8 > bytes.length) return {};
          const endian = String.fromCharCode(bytes[tiff], bytes[tiff + 1]);
          if (endian !== 'II' && endian !== 'MM') return {};
          const little = endian === 'II';
          if (dv.getUint16(tiff + 2, little) !== 42) return {};
          const ifd0 = dv.getUint32(tiff + 4, little);
          const out = {};
          readIfd(dv, bytes, tiff + ifd0, little, out);
          if (out.__exifIfd) readIfd(dv, bytes, tiff + out.__exifIfd, little, out);
          delete out.__exifIfd;
          return out;
        }
      }
      if (marker === 0xda) break;
      offset += 2 + len;
    }
  } catch {
    /* EXIF is a bonus, never a blocker. */
  }
  return {};
}

export function formatExif(exif) {
  const rows = [];
  if (!exif) return rows;
  const camera = [exif.make, exif.model].filter(Boolean).join(' ');
  if (camera) rows.push(['相机', camera]);
  if (exif.lens) rows.push(['镜头', exif.lens]);
  if (exif.focalLength) {
    const mm = Math.round(exif.focalLength * 10) / 10;
    rows.push(['焦距', `${mm} mm${exif.focalLength35 ? ` · ${Math.round(exif.focalLength35)} mm eq.` : ''}`]);
  }
  if (exif.fNumber) rows.push(['光圈', `f/${Math.round(exif.fNumber * 10) / 10}`]);
  if (exif.exposureTime) {
    const t = exif.exposureTime;
    rows.push(['快门', t >= 1 ? `${t.toFixed(1)} s` : `1/${Math.round(1 / t)} s`]);
  }
  if (exif.iso) rows.push(['感光度', `ISO ${exif.iso}`]);
  if (exif.exposureBias) rows.push(['曝光补偿', `${exif.exposureBias > 0 ? '+' : ''}${exif.exposureBias.toFixed(1)} EV`]);
  if (exif.dateOriginal) rows.push(['拍摄', String(exif.dateOriginal).replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3')]);
  if (exif.software) rows.push(['软件', exif.software]);
  return rows;
}
