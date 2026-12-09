// Draws the app icon (no dependencies) and writes PNGs into public/.
// Run: npm run icons
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [0xfb, 0xf6, 0xee];
const GREEN = [0x7c, 0xb3, 0x6a];
const INK = [0x3a, 0x32, 0x26];
const WHITE = [0xff, 0xff, 0xff];

const clamp = (x) => Math.max(0, Math.min(1, x));
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

// Signed-distance shapes in unit coordinates; negative = inside.
function shapes(x, y) {
  const out = [];
  const r = Math.hypot(x - 0.5, y - 0.5);
  // Repeat arc around the circle, with a gap at the top right.
  let ang = (Math.atan2(y - 0.5, x - 0.5) * 180) / Math.PI; // -180..180, 0 = right, 90 = down
  const inArc = !(ang > -80 && ang < -25);
  if (inArc) out.push([Math.abs(r - 0.375) - 0.03, INK]);
  // Arrowhead at the end of the arc (pointing clockwise, at -80deg).
  const a = (-80 * Math.PI) / 180;
  const hx = 0.5 + 0.375 * Math.cos(a), hy = 0.5 + 0.375 * Math.sin(a);
  const tip = [hx + 0.075, hy - 0.005], l = [hx - 0.01, hy - 0.07], rr = [hx - 0.01, hy + 0.07];
  const vals = [[tip, l], [l, rr], [rr, tip]].map(([p, q]) => {
      const nx = q[1] - p[1], ny = p[0] - q[0];
      const len = Math.hypot(nx, ny);
      return ((x - p[0]) * nx + (y - p[1]) * ny) / len;
    });
  // Inside when all edge distances share a sign (works for either winding).
  const tri = Math.min(Math.max(...vals), Math.max(...vals.map((v) => -v)));
  out.push([tri, INK]);
  out.push([r - 0.27, GREEN]);
  const check = Math.min(segDist(x, y, 0.385, 0.505, 0.465, 0.585), segDist(x, y, 0.465, 0.585, 0.625, 0.42));
  out.push([check - 0.042, WHITE]);
  return out;
}

function draw(size) {
  const px = new Uint8Array(size * size * 3);
  const aa = 1.2 / size;
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = (i + 0.5) / size, y = (j + 0.5) / size;
      let c = [...BG];
      for (const [d, col] of shapes(x, y)) {
        const cov = clamp(0.5 - d / aa);
        if (cov > 0) c = c.map((v, k) => v * (1 - cov) + col[k] * cov);
      }
      px.set(c.map(Math.round), (j * size + i) * 3);
    }
  return png(size, px);
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgb) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    Buffer.from(rgb.buffer, y * size * 3, size * 3).copy(raw, y * (size * 3 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
  writeFileSync(new URL(`../public/${name}`, import.meta.url), draw(size));
  console.log('wrote public/' + name);
}
