#!/usr/bin/env node
/**
 * Draws the die-cut outline that sits behind the portrait in the "bold" design, so the photo reads as one
 * more sticker: the cut-out's silhouette, grown outward and smoothed, as a single SVG path.
 *
 *   node src/designs/bold/tools/trace-portrait.mjs [--grow 12]
 *
 * Reads   src/assets/avatar-cut.png
 * Writes  src/designs/bold/portrait-plate.json   { "viewBox": "0 0 640 640", "d": "M…Z" }
 *
 * Run it again whenever the portrait changes: the outline is specific to the picture, like the depth map.
 * --grow is the width of the paper rim in pixels of the 640 px picture.
 *
 * Like the other asset scripts, it reads the picture in the installed Chrome's canvas, so no image library
 * is needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = process.cwd();
const source = path.join(root, 'src/assets/avatar-cut.png');
const target = path.join(root, 'src/designs/bold/portrait-plate.json');
if (!fs.existsSync(source)) {
  console.error('src/assets/avatar-cut.png not found. Run this from the project root.');
  process.exit(2);
}
const growAt = process.argv.indexOf('--grow');
const grow = growAt === -1 ? 12 : Number(process.argv[growAt + 1]) || 12;

const BOX = 640; // the path's coordinate space
const N = 320; // the size the outline is worked out at
const PAD = 24; // room around the picture, so the grown shape may leave the box
const S = N + PAD * 2;
const scale = BOX / N;

/* 1. The picture's alpha, N x N --------------------------------------------- */

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let alpha;
try {
  const page = await browser.newPage();
  alpha = await page.evaluate(
    async ({ data, size }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.imageSmoothingQuality = 'high';
      context.drawImage(img, 0, 0, size, size);
      const pixels = context.getImageData(0, 0, size, size).data;
      const out = [];
      for (let i = 3; i < pixels.length; i += 4) out.push(pixels[i]);
      return out;
    },
    { data: fs.readFileSync(source).toString('base64'), size: N },
  );
} finally {
  await browser.close();
}

/* 2. Solid shape, grown by a disc, then smoothed ------------------------------ */

let field = new Float32Array(S * S);
// The threshold leaves out the faintest wisps of hair; the grown rim covers them anyway.
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) field[(y + PAD) * S + (x + PAD)] = alpha[y * N + x] > 70 ? 1 : 0;
// The shirt runs off the bottom of the picture: carry it on downwards so the outline does not close there.
for (let y = N + PAD; y < S; y++) for (let x = 0; x < S; x++) field[y * S + x] = field[(N + PAD - 1) * S + x];

const radius = grow / scale;
const reach = Math.ceil(radius);
const grown = new Float32Array(S * S);
for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    let hit = 0;
    for (let dy = -reach; dy <= reach && !hit; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= S) continue;
      for (let dx = -reach; dx <= reach; dx++) {
        const xx = x + dx;
        if (xx < 0 || xx >= S) continue;
        if (dx * dx + dy * dy <= radius * radius && field[yy * S + xx] > 0.5) {
          hit = 1;
          break;
        }
      }
    }
    grown[y * S + x] = hit;
  }
}

function blur(src, r) {
  const tmp = new Float32Array(S * S);
  const dst = new Float32Array(S * S);
  const width = r * 2 + 1;
  const clamp = (v) => Math.min(S - 1, Math.max(0, v));
  for (let y = 0; y < S; y++) {
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += src[y * S + clamp(x)];
    for (let x = 0; x < S; x++) {
      tmp[y * S + x] = sum / width;
      sum += src[y * S + clamp(x + r + 1)] - src[y * S + clamp(x - r)];
    }
  }
  for (let x = 0; x < S; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[clamp(y) * S + x];
    for (let y = 0; y < S; y++) {
      dst[y * S + x] = sum / width;
      sum += tmp[clamp(y + r + 1) * S + x] - tmp[clamp(y - r) * S + x];
    }
  }
  return dst;
}
field = grown;
for (let i = 0; i < 3; i++) field = blur(field, 4);

/* 3. The 0.5 level of that field as a closed loop (marching squares) ---------- */

const at = (x, y) => (x < 0 || y < 0 || x >= S || y >= S ? 0 : field[y * S + x]);
const cross = (a, b) => (0.5 - a) / (b - a);
const segments = [];
for (let y = -1; y < S; y++) {
  for (let x = -1; x < S; x++) {
    const a = at(x, y);
    const b = at(x + 1, y);
    const c = at(x + 1, y + 1);
    const d = at(x, y + 1);
    const code = (a > 0.5 ? 8 : 0) | (b > 0.5 ? 4 : 0) | (c > 0.5 ? 2 : 0) | (d > 0.5 ? 1 : 0);
    if (code === 0 || code === 15) continue;
    const top = [x + cross(a, b), y];
    const right = [x + 1, y + cross(b, c)];
    const bottom = [x + cross(d, c), y + 1];
    const left = [x, y + cross(a, d)];
    if (code === 1 || code === 14) segments.push([left, bottom]);
    else if (code === 2 || code === 13) segments.push([bottom, right]);
    else if (code === 3 || code === 12) segments.push([left, right]);
    else if (code === 4 || code === 11) segments.push([top, right]);
    else if (code === 6 || code === 9) segments.push([top, bottom]);
    else if (code === 7 || code === 8) segments.push([left, top]);
    else if (code === 5) segments.push([left, top], [bottom, right]);
    else segments.push([top, right], [left, bottom]);
  }
}
const keyOf = (p) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
const neighbours = new Map();
for (const [p, q] of segments) {
  for (const [from, to] of [
    [p, q],
    [q, p],
  ]) {
    const key = keyOf(from);
    if (!neighbours.has(key)) neighbours.set(key, []);
    neighbours.get(key).push(to);
  }
}
const visited = new Set();
const loops = [];
for (const [first] of segments) {
  if (visited.has(keyOf(first))) continue;
  const loop = [];
  let current = first;
  let previous = null;
  while (current && !visited.has(keyOf(current))) {
    visited.add(keyOf(current));
    loop.push(current);
    const before = previous;
    previous = current;
    current = (neighbours.get(keyOf(current)) ?? []).find((n) => !before || keyOf(n) !== keyOf(before));
  }
  loops.push(loop);
}
loops.sort((a, b) => b.length - a.length);
if (!loops.length || loops[0].length < 20) {
  console.error('no outline found: is the picture transparent around the figure?');
  process.exit(1);
}

/* 4. Fewer points (Douglas-Peucker), then a smooth curve through the edge midpoints */

function simplify(points, tolerance) {
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const [ax, ay] = points[i];
    const [bx, by] = points[j];
    const length = Math.hypot(bx - ax, by - ay) || 1;
    let worst = 0;
    let index = -1;
    for (let k = i + 1; k < j; k++) {
      const distance =
        Math.abs((by - ay) * points[k][0] - (bx - ax) * points[k][1] + bx * ay - by * ax) / length;
      if (distance > worst) {
        worst = distance;
        index = k;
      }
    }
    if (worst > tolerance && index > 0) {
      keep[index] = 1;
      stack.push([i, index], [index, j]);
    }
  }
  return points.filter((_, i) => keep[i]);
}
const points = simplify(loops[0], 1).map(([x, y]) => [
  Math.round((x - PAD) * scale),
  Math.round((y - PAD) * scale),
]);
const middle = (p, q) => [Math.round((p[0] + q[0]) / 2), Math.round((p[1] + q[1]) / 2)];
const count = points.length;
const start = middle(points[count - 1], points[0]);
let d = `M${start[0]} ${start[1]}`;
for (let i = 0; i < count; i++) {
  const point = points[i];
  const next = middle(point, points[(i + 1) % count]);
  d += `Q${point[0]} ${point[1]} ${next[0]} ${next[1]}`;
}
d = `${d}Z`.replace(/ -/g, '-');

fs.writeFileSync(target, `${JSON.stringify({ viewBox: `0 0 ${BOX} ${BOX}`, d }, null, 2)}\n`);
console.log(
  `${path.relative(root, target)}: ${count} points, ${d.length} characters, rim ${grow}px at ${BOX}px`,
);
