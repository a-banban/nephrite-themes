#!/usr/bin/env node
/**
 * 生成 icon.png（128x128，宝石切面图形），纯手写 PNG 编码，零依赖。
 * 用法: node scripts/make-icon.mjs
 * 改配色只需动下方 PALETTE 与 SIZE。
 */
import { writeFileSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SIZE = 128;
const SS = 4; // 超采样倍数，用于抗锯齿

const PALETTE = {
  bgTop: [17, 17, 27],
  bgBottom: [24, 24, 37],
  ring: [40, 184, 148],
  facetLight: [50, 230, 185],
  facetMid: [34, 180, 146],
  facetDark: [20, 110, 92]
};

const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// 正六边形顶点（尖朝上）
const hexPoints = (cx, cy, r, rotation = -Math.PI / 2) =>
  Array.from({ length: 6 }, (_, i) => {
    const angle = rotation + (i * Math.PI) / 3;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
  });

const inPolygon = (x, y, pts) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};

const distToPolygon = (x, y, pts) => {
  let min = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [x1, y1] = pts[j];
    const [x2, y2] = pts[i];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
    min = Math.min(min, Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)));
  }
  return min;
};

const W = SIZE * SS;
const cx = W / 2;
const cy = W / 2;
const outerR = W * 0.33;
const innerR = outerR * 0.52;
const outer = hexPoints(cx, cy, outerR);
const inner = hexPoints(cx, cy, innerR);

const px = new Uint8Array(W * W * 4);

for (let y = 0; y < W; y++) {
  for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const dx = x - cx;
    const dy = y - cy;
    const radius = Math.hypot(dx, dy);

    // 圆角方形底板
    const corner = W * 0.235;
    const qx = Math.max(0, Math.abs(dx) - (cx - corner));
    const qy = Math.max(0, Math.abs(dy) - (cy - corner));
    if (Math.hypot(qx, qy) > corner) {
      px[i + 3] = 0;
      continue;
    }

    // 底板竖向渐变 + 轻微的左上高光
    let color = lerp(PALETTE.bgTop, PALETTE.bgBottom, y / W);
    const glow = Math.max(0, 1 - Math.hypot(dx + W * 0.16, dy + W * 0.16) / (W * 0.62));
    color = lerp(color, PALETTE.ring, glow * glow * 0.16);

    // 外六边形描边
    const dOuter = distToPolygon(x, y, outer);
    const stroke = W * 0.021;
    if (dOuter <= stroke) {
      const edge = 1 - dOuter / stroke;
      color = lerp(color, PALETTE.facetMid, edge * 0.9);
    }

    // 内六边形：按角度切六块不同明度的切面
    if (inPolygon(x, y, inner)) {
      let angle = Math.atan2(dy, dx) + Math.PI / 2;
      if (angle < 0) angle += Math.PI * 2;
      const sector = Math.floor(angle / (Math.PI / 3)) % 6;
      const facetColors = [
        PALETTE.facetLight,
        PALETTE.facetMid,
        PALETTE.facetDark,
        PALETTE.facetMid,
        PALETTE.facetDark,
        PALETTE.facetMid
      ];
      color = facetColors[sector];
    }

    px[i] = color[0];
    px[i + 1] = color[1];
    px[i + 2] = color[2];
    px[i + 3] = 255;
  }
}

// 超采样降采样（box filter），带 alpha 权重
const out = Buffer.alloc(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const i = ((y * SS + sy) * W + (x * SS + sx)) * 4;
        const alpha = px[i + 3] / 255;
        r += px[i] * alpha;
        g += px[i + 1] * alpha;
        b += px[i + 2] * alpha;
        a += alpha;
      }
    }
    const o = (y * SIZE + x) * 4;
    if (a > 0) {
      out[o] = Math.round(r / a);
      out[o + 1] = Math.round(g / a);
      out[o + 2] = Math.round(b / a);
    }
    out[o + 3] = Math.round((a / (SS * SS)) * 255);
  }
}

/* ---------- PNG 编码 ---------- */
const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[i] = c;
  }
  return table;
})();

const crc32 = (buf) => {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};

const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
};

const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0);
ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8;  // bit depth
ihdr[9] = 6;  // color type RGBA

// 每行前加 filter 字节 0
const raw = Buffer.alloc((SIZE * 4 + 1) * SIZE);
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0;
  out.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
}

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0))
]);

const outPath = join(ROOT, 'icon.png');
writeFileSync(outPath, png);
console.log(`已生成 icon.png (${SIZE}x${SIZE}, ${(png.length / 1024).toFixed(1)} KB)`);
