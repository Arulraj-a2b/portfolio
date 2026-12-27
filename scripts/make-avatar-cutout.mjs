#!/usr/bin/env node
/**
 * Builds the avatar assets from the studio portrait (public/avatar-3d.jpg, itself made by make-avatar.mjs):
 *
 *   src/assets/avatar-cut.png      the portrait cut out on a transparent background (Astro makes the AVIF/WebP sizes)
 *   src/assets/avatar-depth.webp   a soft depth map, white = near, used by the pointer parallax in src/scripts/kit.ts
 *
 * The portrait sits on a flat studio fill, so the cut-out is a flood from the borders through pixels close to
 * that colour, with a thin soft band at the outline. Everything runs in the installed Chrome's canvas, so no
 * image library is needed. Add --preview to also write design-src/avatar-cut-preview.png on a light background.
 *
 *   node scripts/make-avatar-cutout.mjs [--preview]
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = process.cwd();
const source = path.join(root, 'public/avatar-3d.jpg');
if (!fs.existsSync(source)) {
  console.error('public/avatar-3d.jpg not found');
  process.exit(2);
}
const b64 = fs.readFileSync(source).toString('base64');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
const out = await page.evaluate(async (data) => {
  const img = new Image();
  img.src = 'data:image/jpeg;base64,' + data;
  await img.decode();
  const W = img.naturalWidth,
    H = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const im = g.getImageData(0, 0, W, H);
  const d = im.data;

  // Background colour: the corners are a flat studio fill.
  let br = 0,
    bg = 0,
    bb = 0,
    n = 0;
  for (let y = 4; y < 60; y++)
    for (let x = 4; x < 60; x++)
      for (const xx of [x, W - 1 - x]) {
        const i = (y * W + xx) * 4;
        br += d[i];
        bg += d[i + 1];
        bb += d[i + 2];
        n++;
      }
  br /= n;
  bg /= n;
  bb /= n;

  // Distance of every pixel from the background colour (lightly blurred to calm JPEG noise).
  const dist = new Float32Array(W * H);
  for (let i = 0, p = 0; p < W * H; p++, i += 4) {
    const dr = d[i] - br,
      dg = d[i + 1] - bg,
      db = d[i + 2] - bb;
    dist[p] = Math.sqrt(dr * dr + dg * dg + db * db);
  }
  const sm = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0,
        k = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) {
          s += dist[yy * W + xx];
          k++;
        }
      sm[y * W + x] = s / k;
    }

  // Flood from the top and side borders through "near background" pixels only.
  const HI = 7.5,
    LO = 3.2;
  const reach = new Uint8Array(W * H);
  const stack = [];
  const push = (x, y) => {
    const p = y * W + x;
    if (!reach[p] && sm[p] < HI) {
      reach[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < W; x++) push(x, 0);
  for (let y = 0; y < H; y++) {
    push(0, y);
    push(W - 1, y);
  }
  while (stack.length) {
    const p = stack.pop(),
      x = p % W,
      y = (p / W) | 0;
    if (x > 0) push(x - 1, y);
    if (x < W - 1) push(x + 1, y);
    if (y > 0) push(x, y - 1);
    if (y < H - 1) push(x, y + 1);
  }

  // Alpha is decided in a thin band around the silhouette only. Far background is fully clear
  // (so stray noise in the studio fill cannot survive) and the interior is fully solid.
  const spread = (mask, r) => {
    const tmp = new Uint8Array(W * H),
      dst = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let v = 0;
        for (let xx = Math.max(0, x - r); xx <= Math.min(W - 1, x + r) && !v; xx++) v = mask[y * W + xx];
        tmp[y * W + x] = v;
      }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let v = 0;
        for (let yy = Math.max(0, y - r); yy <= Math.min(H - 1, y + r) && !v; yy++) v = tmp[yy * W + x];
        dst[y * W + x] = v;
      }
    return dst;
  };
  const solid = new Uint8Array(W * H);
  for (let p = 0; p < W * H; p++) solid[p] = reach[p] ? 0 : 1;
  const nearSubject = spread(solid, 3);
  const nearBackground = spread(reach, 2);
  const EDGE = 34;
  const alpha = new Float32Array(W * H);
  for (let p = 0; p < W * H; p++) {
    const ramp = Math.max(0, Math.min(1, (sm[p] - LO) / (EDGE - LO)));
    if (!reach[p]) alpha[p] = nearBackground[p] ? ramp : 1;
    else alpha[p] = nearSubject[p] ? ramp : 0;
  }
  const soft = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0,
        k = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++)
        for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) {
          s += alpha[yy * W + xx];
          k++;
        }
      soft[y * W + x] = s / k;
    }

  // Remove the background colour that is mixed into semi-transparent edge pixels.
  const cut = g.createImageData(W, H);
  let transparent = 0,
    partial = 0;
  for (let p = 0, i = 0; p < W * H; p++, i += 4) {
    const a = soft[p];
    if (a <= 0.003) {
      transparent++;
      continue;
    }
    if (a < 0.997) partial++;
    const inv = 1 / a;
    cut.data[i] = Math.max(0, Math.min(255, (d[i] - (1 - a) * br) * inv));
    cut.data[i + 1] = Math.max(0, Math.min(255, (d[i + 1] - (1 - a) * bg) * inv));
    cut.data[i + 2] = Math.max(0, Math.min(255, (d[i + 2] - (1 - a) * bb) * inv));
    cut.data[i + 3] = Math.round(a * 255);
  }
  const cc = document.createElement('canvas');
  cc.width = W;
  cc.height = H;
  cc.getContext('2d').putImageData(cut, 0, 0);

  const onColour = (colour) => {
    const s = document.createElement('canvas');
    s.width = 640;
    s.height = 640;
    const sg = s.getContext('2d');
    sg.fillStyle = colour;
    sg.fillRect(0, 0, 640, 640);
    sg.imageSmoothingQuality = 'high';
    sg.drawImage(cc, 0, 0, 640, 640);
    return s.toDataURL('image/png');
  };

  // Depth map: a rounded head in front of the shoulders. The field is smooth and deliberately extends
  // past the silhouette, so there is no depth edge at the outline (an edge there makes the parallax ghost).
  const D = 384,
    k = 1024 / D;
  const depth = new Float32Array(D * D);
  const ell = (x, y, cx, cy, rx, ry) => {
    const u = (x - cx) / rx,
      v = (y - cy) / ry;
    return u * u + v * v;
  };
  const comp = (t, near, far) =>
    t < 1 ? far + (near - far) * Math.sqrt(1 - t) : far * Math.exp(-(Math.sqrt(t) - 1) * 2.4);
  for (let y = 0; y < D; y++)
    for (let x = 0; x < D; x++) {
      const X = x * k,
        Y = y * k;
      let v = Math.max(
        comp(ell(X, Y, 512, 1100, 640, 420), 0.5, 0.3),
        comp(ell(X, Y, 500, 770, 190, 170), 0.52, 0.4),
        comp(ell(X, Y, 488, 410, 300, 385), 0.92, 0.5),
      );
      const nx = X - 458,
        ny = Y - 505;
      v += 0.07 * Math.exp(-(nx * nx + ny * ny) / (2 * 58 * 58));
      depth[y * D + x] = Math.min(1, v);
    }
  const blur = (srcArr, r) => {
    const tmp = new Float32Array(D * D),
      dst = new Float32Array(D * D);
    for (let y = 0; y < D; y++)
      for (let x = 0; x < D; x++) {
        let s = 0,
          q = 0;
        for (let xx = Math.max(0, x - r); xx <= Math.min(D - 1, x + r); xx++) {
          s += srcArr[y * D + xx];
          q++;
        }
        tmp[y * D + x] = s / q;
      }
    for (let y = 0; y < D; y++)
      for (let x = 0; x < D; x++) {
        let s = 0,
          q = 0;
        for (let yy = Math.max(0, y - r); yy <= Math.min(D - 1, y + r); yy++) {
          s += tmp[yy * D + x];
          q++;
        }
        dst[y * D + x] = s / q;
      }
    return dst;
  };
  const dsm = blur(blur(depth, 8), 8);
  const dc = document.createElement('canvas');
  dc.width = D;
  dc.height = D;
  const dg = dc.getContext('2d');
  const dim = dg.createImageData(D, D);
  for (let p = 0, i = 0; p < D * D; p++, i += 4) {
    const v = Math.round(dsm[p] * 255);
    dim.data[i] = v;
    dim.data[i + 1] = v;
    dim.data[i + 2] = v;
    dim.data[i + 3] = 255;
  }
  dg.putImageData(dim, 0, 0);

  return {
    background: [br, bg, bb].map((v) => +v.toFixed(1)),
    stats: {
      transparentPct: +((transparent / (W * H)) * 100).toFixed(1),
      edgePct: +((partial / (W * H)) * 100).toFixed(2),
    },
    cut: cc.toDataURL('image/png'),
    depth: dc.toDataURL('image/webp', 0.9),
    preview: onColour('#f4f2ec'),
  };
}, b64);
await browser.close();

const save = (file, url) => {
  const buffer = Buffer.from(url.split(',')[1], 'base64');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buffer);
  console.log(`  ${path.relative(root, file)}  ${(buffer.length / 1024).toFixed(1)} KB`);
};
console.log('avatar cut-out: background', out.background, out.stats);
save(path.join(root, 'src/assets/avatar-cut.png'), out.cut);
save(path.join(root, 'src/assets/avatar-depth.webp'), out.depth);
if (process.argv.includes('--preview'))
  save(path.join(root, 'design-src/avatar-cut-preview.png'), out.preview);
