/**
 * Generates high-resolution PNG (256x256) and valid Windows ICO (256x256 PNG-in-ICO + 48x48 + 32x32)
 * for QA Custom & Gift Desktop OS v3.0 without external native dependencies.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const buildDir = path.join(__dirname, '..', 'build');
fs.mkdirSync(buildDir, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter None
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function blendPixel(buf, width, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= width || a <= 0) return;
  const idx = (y * width + x) * 4;
  const srcA = clamp(a, 0, 1);
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = clamp(t, 0, 1);
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}

function renderIconRGBA(size) {
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const pad = size * 0.06;
  const radius = size * 0.24;
  const half = size / 2 - pad;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Rounded squircle SDF
      const qx = Math.abs(x + 0.5 - cx) - (half - radius);
      const qy = Math.abs(y + 0.5 - cy) - (half - radius);
      const sdf = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;

      if (sdf <= 1.2) {
        const aa = clamp(0.5 - sdf, 0, 1);
        const u = x / size;
        const v = y / size;

        // Deep cosmic indigo -> royal violet -> cyan glow gradient
        let r = 16 + 48 * u + 12 * v;
        let g = 20 + 26 * (1 - v) + 60 * u * (1 - v);
        let b = 52 + 120 * (1 - u * 0.3) + 65 * v;

        // Top-left gold/amber gift glow & bottom-right cyan accent
        const g1 = Math.exp(-((u - 0.24) ** 2 + (v - 0.22) ** 2) / 0.14);
        const g2 = Math.exp(-((u - 0.80) ** 2 + (v - 0.78) ** 2) / 0.16);
        r += g1 * 185 + g2 * 10;
        g += g1 * 105 + g2 * 175;
        b += g1 * 45 + g2 * 210;

        // Subtle glass rim border
        if (sdf > -size * 0.025) {
          const rim = clamp((sdf + size * 0.025) / (size * 0.025), 0, 1);
          r = r * (1 - rim * 0.45) + 255 * rim * 0.45;
          g = g * (1 - rim * 0.45) + 255 * rim * 0.45;
          b = b * (1 - rim * 0.45) + 255 * rim * 0.45;
        }

        blendPixel(buf, size, x, y, clamp(r, 0, 255), clamp(g, 0, 255), clamp(b, 0, 255), aa);

        // Draw stylized "QA" monogram + diamond sparkle
        const nx = (x + 0.5) / size;
        const ny = (y + 0.5) / size;
        const stroke = 0.048;

        // "Q" ring on left-center (0.34, 0.52)
        const qDist = Math.abs(Math.hypot(nx - 0.34, (ny - 0.51) * 0.92) - 0.145);
        // "Q" tail
        const qTail = distToSegment(nx, ny, 0.39, 0.57, 0.49, 0.69);
        // "A" left leg, right leg, crossbar
        const aLeft = distToSegment(nx, ny, 0.56, 0.67, 0.67, 0.34);
        const aRight = distToSegment(nx, ny, 0.67, 0.34, 0.78, 0.67);
        const aBar = distToSegment(nx, ny, 0.60, 0.56, 0.74, 0.56);

        const glyphDist = Math.min(qDist, qTail, aLeft, aRight, aBar);
        if (glyphDist < stroke) {
          const ga = clamp((stroke - glyphDist) * size * 0.85, 0, 1);
          // Warm gold-to-white monogram gradient
          const gr = 255;
          const gg = Math.round(244 - 22 * ny);
          const gb = Math.round(220 - 50 * ny);
          blendPixel(buf, size, x, y, gr, gg, gb, ga * aa);
        }

        // Little gift star sparkle top-right (0.76, 0.24)
        const sx = Math.abs(nx - 0.77);
        const sy = Math.abs(ny - 0.24);
        const star = Math.min(sx + sy * 2.5, sy + sx * 2.5);
        if (star < 0.075 && sx < 0.07 && sy < 0.07) {
          const sa = clamp((0.075 - star) * size * 0.7, 0, 1);
          blendPixel(buf, size, x, y, 255, 224, 130, sa * aa);
        }
      }
    }
  }
  return buf;
}

function buildIco(pngBuffers) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, png } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0; // palette
    entry[3] = 0; // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffers.map(p => p.png)]);
}

const sizes = [256, 128, 64, 48, 32, 16];
const pngs = sizes.map((size) => ({
  size,
  png: encodePNG(size, size, renderIconRGBA(size))
}));

fs.writeFileSync(path.join(buildDir, 'icon.png'), pngs[0].png);
fs.writeFileSync(path.join(buildDir, 'icon.ico'), buildIco(pngs));
console.log('Generated build/icon.png (256x256) and build/icon.ico (multi-size) successfully.');
