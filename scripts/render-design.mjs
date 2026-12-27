#!/usr/bin/env node
/**
 * Renders one built design in the installed Chrome, takes screenshots and reports problems.
 * It is how a design gets looked at, by a person or an agent, at many sizes in one go.
 *
 *   node scripts/build-designs.mjs <design>
 *   node scripts/render-design.mjs <design> [label] [--steps N]
 *
 * Screenshots and report.json go to .shots/<design>/<label>/ (label defaults to "latest"):
 *   desktop-early (150 ms after load), desktop-top, desktop-pointer-right, desktop-pointer-left,
 *   desktop-scroll-NNN, desktop-full, tablet-*, mobile-*, small-top (360x640), laptop-top (1366x657),
 *   nojs-top, nojs-full, reduced-top, reduced-full.
 * --steps sets how many scroll positions are captured on desktop (default 4, max 12).
 * --devices also captures every screen the tests use (tests/helpers.ts SCREENS: phones upright and on
 *   their side, tablets, laptops, desktops), three pictures each: device-<width>x<height>-top, -mid, -end.
 *
 * A whole-page picture of a long page (a phone page is often over 16,000 px, more than Chrome can paint
 * in one go: the top of the page used to come round again near the end) is taken in tiles and stitched.
 * When that fails the picture is left out and the output says so, rather than showing a wrong one.
 *
 * The script serves the build itself on a free port, so several renders can run at once.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { chromium } from '@playwright/test';

const argv = process.argv.slice(2);
let steps = 4;
let devices = false;
const positional = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--steps') {
    steps = Math.max(2, Math.min(12, Number(argv[++i]) || 4));
    continue;
  }
  if (argv[i] === '--devices') {
    devices = true;
    continue;
  }
  positional.push(argv[i]);
}
const design = (positional[0] || '').replace(/\/+$/, '');
const label = (positional[1] || 'latest').replace(/[^\w.-]/g, '-');
const root = path.resolve('dist-designs', design);
if (!design || !fs.existsSync(path.join(root, 'index.html'))) {
  console.error(
    'usage: node scripts/render-design.mjs <design> [label] [--steps N]\n' +
      `(dist-designs/${design || '<design>'}/index.html not found: run node scripts/build-designs.mjs ${design || '<design>'} first)`,
  );
  process.exit(2);
}
const outDir = path.resolve('.shots', design, label);
fs.mkdirSync(outDir, { recursive: true });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
};
const TEXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.xml', '.webmanifest']);

function fileFor(urlPath) {
  let p = decodeURIComponent(urlPath);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(root, p));
  if (!file.startsWith(root + path.sep)) return null;
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return null;
  return file;
}
const server = await new Promise((resolve) => {
  const srv = http.createServer((req, res) => {
    const file = fileFor(new URL(req.url, 'http://x').pathname);
    if (!file) {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(file).pipe(res);
  });
  srv.listen(0, '127.0.0.1', () => resolve(srv));
});
const origin = `http://127.0.0.1:${server.address().port}`;
const url = `${origin}/`;

const INIT = () => {
  window.__m = { lcp: null, cls: 0, long: 0 };
  try {
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) {
        window.__m.lcp = {
          t: Math.round(e.startTime),
          tag: e.element ? e.element.tagName.toLowerCase() : '?',
          text: ((e.element && e.element.textContent) || '').trim().slice(0, 40),
          url: (e.url || '').split('/').pop(),
        };
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value;
    }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((l) => {
      window.__m.long += l.getEntries().length;
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    /* older browser: no metrics */
  }
};

const AUDIT = (touch) => {
  const de = document.documentElement;
  const vw = de.clientWidth;
  const vh = window.innerHeight;
  const res = {
    vw,
    overflowX: Math.max(0, de.scrollWidth - vw),
    pageHeight: de.scrollHeight,
    wide: [],
    smallTaps: [],
    tinyText: [],
    hiddenInView: [],
    runningAnimations: 0,
    h1: document.querySelectorAll('h1').length,
    imgsNoAlt: document.querySelectorAll('img:not([alt])').length,
    title: document.title,
    canvases: document.querySelectorAll('canvas').length,
    cvInFirstScreen: false,
    h1InFirstScreen: false,
  };
  try {
    res.runningAnimations = document.getAnimations().filter((a) => a.playState === 'running').length;
  } catch {
    /* not supported */
  }
  const clipped = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
      if (getComputedStyle(p).overflowX !== 'visible') return true;
    return false;
  };
  const opacityOf = (el) => {
    let o = 1;
    for (let p = el; p && p !== de; p = p.parentElement) {
      o *= parseFloat(getComputedStyle(p).opacity);
      if (o < 0.02) break;
    }
    return o;
  };
  const name = (el) => {
    const cls =
      typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.')
        : '';
    return (el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls).slice(0, 60);
  };
  for (const link of document.querySelectorAll('a[href$=".pdf"]')) {
    const r = link.getBoundingClientRect();
    if (r.width > 0 && r.top >= 0 && r.bottom <= vh && opacityOf(link) > 0.5) res.cvInFirstScreen = true;
  }
  const h1 = document.querySelector('h1');
  if (h1) {
    const r = h1.getBoundingClientRect();
    res.h1InFirstScreen = r.height > 0 && r.top >= 0 && r.bottom <= vh + 1;
  }
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (res.overflowX > 0 && r.right > vw + 1 && r.left < vw && res.wide.length < 8 && !clipped(el))
      res.wide.push(name(el) + ' right=' + Math.round(r.right));
    const ownText = Array.prototype.some.call(
      el.childNodes,
      (n) => n.nodeType === 3 && n.textContent.trim().length > 1,
    );
    if (ownText && !el.closest('[aria-hidden="true"]')) {
      const size = parseFloat(cs.fontSize);
      if (size < 12 && res.tinyText.length < 8) res.tinyText.push(name(el) + ' ' + size + 'px');
      if (
        r.bottom > 0 &&
        r.top < vh &&
        r.right > 0 &&
        r.left < vw &&
        res.hiddenInView.length < 8 &&
        opacityOf(el) < 0.05
      )
        res.hiddenInView.push(name(el));
    }
    if (
      touch &&
      cs.display !== 'inline' &&
      !el.classList.contains('skip-link') &&
      el.matches('a[href], button, input, select, textarea, summary, [role="button"], [role="switch"]') &&
      (r.width < 43.5 || r.height < 43.5) &&
      res.smallTaps.length < 10
    ) {
      res.smallTaps.push(name(el) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
  }
  return res;
};

const fractions = (n) => Array.from({ length: n }, (_, i) => (i + 1) / n);
const VIEWS = [
  { name: 'desktop', width: 1440, height: 900, touch: false, scroll: fractions(steps) },
  { name: 'tablet', width: 768, height: 1024, touch: true, scroll: [0.4, 0.85] },
  { name: 'mobile', width: 390, height: 844, touch: true, scroll: [0.3, 0.6, 0.9] },
];

const report = {
  design,
  label,
  views: {},
  console: [],
  failed: [],
  externalHosts: [],
  weight: {},
  problems: [],
  warnings: [],
  notes: [],
  lengths: [],
};
const files = [];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ whole-page pictures */

/** Chrome paints a capture on one surface of at most 16,384 px a side. Anything taller goes in tiles. */
const ONE_SHOT_MAX = 12000;
const TILE = 8000;
const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG (8-bit RGB or RGBA, not interlaced: what Chrome writes) to { width, height, data: RGBA rows }. */
function decodePng(buffer) {
  if (!buffer.subarray(0, 8).equals(PNG_HEAD)) throw new Error('not a PNG');
  let width = 0;
  let height = 0;
  let channels = 0;
  const packed = [];
  for (let at = 8; at < buffer.length;) {
    const size = buffer.readUInt32BE(at);
    const type = buffer.toString('latin1', at + 4, at + 8);
    const body = buffer.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      channels = body[9] === 6 ? 4 : body[9] === 2 ? 3 : 0;
      if (body[8] !== 8 || !channels || body[12] !== 0) throw new Error('unsupported PNG layout');
    } else if (type === 'IDAT') packed.push(body);
    at += size + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(packed));
  const stride = width * channels;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const from = y * (stride + 1) + 1;
    const to = y * stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? rows[to + x - channels] : 0;
      const up = y > 0 ? rows[to + x - stride] : 0;
      const corner = x >= channels && y > 0 ? rows[to + x - stride - channels] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const dl = Math.abs(p - left);
        const du = Math.abs(p - up);
        const dc = Math.abs(p - corner);
        guess = dl <= du && dl <= dc ? left : du <= dc ? up : corner;
      }
      rows[to + x] = (raw[from + x] + guess) & 255;
    }
  }
  if (channels === 4) return { width, height, data: rows };
  const data = Buffer.alloc(width * height * 4, 255);
  for (let i = 0, o = 0; i < rows.length; i += 3, o += 4) rows.copy(data, o, i, i + 3);
  return { width, height, data };
}

/** RGBA rows to a PNG file. Every row is stored as the difference from the row above. */
function encodePng({ width, height, data }) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const to = y * (stride + 1);
    raw[to] = 2;
    for (let x = 0; x < stride; x++) {
      const up = y > 0 ? data[(y - 1) * stride + x] : 0;
      raw[to + 1 + x] = (data[y * stride + x] - up) & 255;
    }
  }
  const chunk = (type, body) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'latin1');
    body.copy(out, 8);
    out.writeUInt32BE(zlib.crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    PNG_HEAD,
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Writes a picture of the whole page. Returns a note for the output when the page was too tall for one
 * capture, and throws when no true picture could be made (the caller then leaves the file out).
 */
async function wholePage(page, file) {
  const size = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    height: Math.max(document.documentElement.scrollHeight, document.body ? document.body.scrollHeight : 0),
  }));
  if (size.height <= ONE_SHOT_MAX) {
    await page.screenshot({ path: file, fullPage: true });
    return null;
  }
  const tiles = [];
  for (let y = 0; y < size.height; y += TILE) {
    const height = Math.min(TILE, size.height - y);
    const tile = decodePng(
      await page.screenshot({ fullPage: true, clip: { x: 0, y, width: size.width, height } }),
    );
    if (tile.width !== size.width || tile.height !== height)
      throw new Error(
        `tile at ${y} px came back ${tile.width}x${tile.height}, expected ${size.width}x${height}`,
      );
    tiles.push(tile);
  }
  fs.writeFileSync(
    file,
    encodePng({
      width: size.width,
      height: size.height,
      data: Buffer.concat(tiles.map((tile) => tile.data)),
    }),
  );
  return `${size.height} px tall, taken in ${tiles.length} tiles of up to ${TILE} px and stitched`;
}

async function view(v) {
  const ctx = await browser.newContext({
    viewport: { width: v.width, height: v.height },
    deviceScaleFactor: 1,
    isMobile: v.touch,
    hasTouch: v.touch,
    reducedMotion: 'no-preference',
  });
  const page = await ctx.newPage();
  const shot = async (n, opts = {}) => {
    const f = path.join(outDir, `${v.name}-${n}.png`);
    try {
      if (opts.fullPage) {
        const note = await wholePage(page, f);
        if (note) report.notes.push(`${path.basename(f)}: ${note}`);
      } else await page.screenshot({ path: f, ...opts });
      files.push(f);
    } catch (e) {
      fs.rmSync(f, { force: true });
      report.warnings.push(
        `${v.name}: no ${path.basename(f)} this time (${String(e.message).split('\n')[0]}); use the scroll pictures`,
      );
    }
  };
  const seen = new Map();
  if (v.name === 'desktop') {
    page.on('response', (resp) => {
      const u = resp.url();
      if (!seen.has(u)) seen.set(u, resp);
    });
  }
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning')
      report.console.push(`${v.name} ${m.type()}: ${m.text().slice(0, 200)}`);
  });
  page.on('pageerror', (e) => report.console.push(`${v.name} uncaught: ${String(e.message).slice(0, 200)}`));
  page.on('requestfailed', (r) =>
    report.failed.push(
      `${v.name}: ${r.url().replace(origin, '')} (${r.failure() ? r.failure().errorText : 'failed'})`,
    ),
  );
  page.on('response', (r) => {
    if (r.status() >= 400)
      report.failed.push(`${v.name}: ${r.url().replace(origin, '')} (HTTP ${r.status()})`);
  });
  await page.addInitScript(INIT);
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  if (v.name === 'desktop') {
    await sleep(150);
    await shot('early');
  }
  await sleep(2600);
  const a = await page.evaluate(AUDIT, v.touch);
  await shot('top');
  if (v.name === 'desktop') {
    await page.mouse.move(Math.round(v.width * 0.86), Math.round(v.height * 0.42), { steps: 14 });
    await sleep(900);
    await shot('pointer-right');
    await page.mouse.move(Math.round(v.width * 0.14), Math.round(v.height * 0.62), { steps: 14 });
    await sleep(900);
    await shot('pointer-left');
    await page.mouse.move(Math.round(v.width * 0.5), Math.round(v.height * 0.5), { steps: 6 });
  }
  const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  if (max > 40) {
    for (const f of v.scroll) {
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), Math.round(max * f));
      await sleep(700);
      await shot('scroll-' + String(Math.round(f * 100)).padStart(3, '0'));
    }
  }
  const m = await page.evaluate(() => window.__m).catch(() => null);
  const b = await page.evaluate(AUDIT, v.touch).catch(() => null);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await sleep(400);
  if (v.name !== 'tablet') await shot('full', { fullPage: true });
  report.views[v.name] = {
    size: `${v.width}x${v.height}`,
    screens: +(a.pageHeight / v.height).toFixed(1),
    top: a,
    end: b ? { overflowX: b.overflowX, smallTaps: b.smallTaps, tinyText: b.tinyText, wide: b.wide } : null,
    metrics: m,
  };

  if (v.name === 'desktop') {
    const by = {};
    const hosts = new Set();
    for (const [u, resp] of seen) {
      const type = resp.request().resourceType();
      let kb = 0;
      if (u.startsWith(origin)) {
        const file = fileFor(new URL(u).pathname);
        if (file) {
          const buf = fs.readFileSync(file);
          kb =
            (TEXT.has(path.extname(file).toLowerCase())
              ? zlib.gzipSync(buf, { level: 9 }).length
              : buf.length) / 1024;
        }
      } else if (!u.startsWith('data:') && !u.startsWith('blob:')) {
        hosts.add(new URL(u).host);
      }
      by[type] = (by[type] || 0) + kb;
    }
    report.weight = Object.fromEntries(Object.entries(by).map(([k, val]) => [k, +val.toFixed(1)]));
    report.weight.total = +Object.values(by)
      .reduce((s, x) => s + x, 0)
      .toFixed(1);
    report.externalHosts = [...hosts];
  }
  await ctx.close();
}

/** One first-screen capture at a given size and setting, with the same audit. */
async function special(name, viewport, options, wait, full) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, ...options });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  await sleep(wait);
  let a = null;
  try {
    a = await page.evaluate(AUDIT, Boolean(options.hasTouch));
  } catch {
    /* JavaScript is off in this context */
  }
  const f = path.join(outDir, `${name}-top.png`);
  await page.screenshot({ path: f });
  files.push(f);
  if (full) {
    const g = path.join(outDir, `${name}-full.png`);
    try {
      const note = await wholePage(page, g);
      if (note) report.notes.push(`${path.basename(g)}: ${note}`);
      files.push(g);
    } catch (e) {
      fs.rmSync(g, { force: true });
      report.warnings.push(`${name}: no ${path.basename(g)} this time (${String(e.message).split('\n')[0]})`);
    }
  }
  await ctx.close();
  return a;
}

/** The same screens as tests/helpers.ts SCREENS. Keep the two lists in step. */
const DEVICES = [
  [320, 568, true],
  [360, 640, true],
  [375, 667, true],
  [390, 664, true],
  [414, 720, true],
  [430, 780, true],
  [568, 320, true],
  [667, 375, true],
  [844, 390, true],
  [932, 430, true],
  [768, 1024, true],
  [820, 1180, true],
  [1024, 768, true],
  [1280, 720, false],
  [1366, 657, false],
  [1440, 900, false],
  [1920, 1080, false],
  [2560, 1440, false],
];

/** Top, middle and end of the page on one device, with the first-screen audit. */
async function device([width, height, touch]) {
  const name = `device-${width}x${height}`;
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    hasTouch: touch,
    isMobile: touch && Math.min(width, height) < 600,
  });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  await sleep(2200);
  const a = await page.evaluate(AUDIT, touch).catch(() => null);
  const grab = async (suffix) => {
    const f = path.join(outDir, `${name}-${suffix}.png`);
    await page
      .screenshot({ path: f })
      .then(() => files.push(f))
      .catch(() => {});
  };
  await grab('top');
  const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  for (const [suffix, fraction] of [
    ['mid', 0.45],
    ['end', 1],
  ]) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), Math.round(max * fraction));
    await sleep(600);
    await grab(suffix);
  }
  const b = await page.evaluate(AUDIT, touch).catch(() => null);
  await ctx.close();
  return { name, top: a, end: b };
}

try {
  for (const v of VIEWS) await view(v);
  if (devices) {
    report.devices = [];
    for (const d of DEVICES) report.devices.push(await device(d));
  }
  // The sizes where a first screen most often breaks: a small phone with browser bars, a short laptop.
  report.small = await special(
    'small',
    { width: 360, height: 640 },
    { isMobile: true, hasTouch: true },
    2600,
    false,
  );
  report.laptop = await special('laptop', { width: 1366, height: 657 }, {}, 2600, false);
  report.noJs = await special('nojs', { width: 1440, height: 900 }, { javaScriptEnabled: false }, 1200, true);
  report.reducedMotion = await special(
    'reduced',
    { width: 1440, height: 900 },
    { reducedMotion: 'reduce' },
    1500,
    true,
  );
} finally {
  await browser.close();
  server.close();
}

// Verdicts
const P = report.problems;
const W = report.warnings;
report.console = [...new Set(report.console)];
report.failed = [...new Set(report.failed)];
for (const c of report.console) (c.includes(' warning: ') ? W : P).push('console ' + c);
for (const f of report.failed) P.push('request failed ' + f);
for (const [n, v] of Object.entries(report.views)) {
  if (v.top.overflowX > 0)
    P.push(
      `${n}: page is ${v.top.overflowX}px wider than the screen (${v.top.wide.join('; ') || 'no single element found'})`,
    );
  if (v.end && v.end.overflowX > v.top.overflowX)
    P.push(
      `${n}: page becomes ${v.end.overflowX}px wider than the screen after scrolling (${v.end.wide.join('; ')})`,
    );
  if (v.top.hiddenInView.length)
    P.push(
      `${n}: text in the first screen is still invisible 2.6 s after load: ${v.top.hiddenInView.join(', ')}`,
    );
  const taps = [...new Set([...(v.top.smallTaps || []), ...((v.end && v.end.smallTaps) || [])])];
  if (taps.length) P.push(`${n}: tap targets under 44px: ${taps.join(', ')}`);
  const tiny = [...new Set([...(v.top.tinyText || []), ...((v.end && v.end.tinyText) || [])])];
  if (tiny.length) P.push(`${n}: text under 12px: ${tiny.join(', ')}`);
  if (v.top.h1 !== 1) P.push(`${n}: found ${v.top.h1} <h1> elements, expected exactly 1`);
  if (v.top.imgsNoAlt) P.push(`${n}: ${v.top.imgsNoAlt} <img> without an alt attribute`);
  if (!v.top.cvInFirstScreen) P.push(`${n}: no CV link is fully visible in the first screen`);
  if (v.metrics && v.metrics.cls > 0.02)
    P.push(`${n}: layout shift ${v.metrics.cls.toFixed(3)} (budget 0.02)`);
}
for (const [n, a] of [
  ['small phone 360x640', report.small],
  ['short laptop 1366x657', report.laptop],
]) {
  if (!a) continue;
  if (a.overflowX > 0) P.push(`${n}: page is ${a.overflowX}px wider than the screen (${a.wide.join('; ')})`);
  if (!a.cvInFirstScreen) P.push(`${n}: no CV link is fully visible in the first screen`);
  if (!a.h1InFirstScreen) W.push(`${n}: the headline is not fully inside the first screen`);
  if (a.hiddenInView.length)
    P.push(`${n}: text in the first screen is invisible: ${a.hiddenInView.join(', ')}`);
  if (a.smallTaps && a.smallTaps.length) P.push(`${n}: tap targets under 44px: ${a.smallTaps.join(', ')}`);
}
for (const d of report.devices ?? []) {
  if (!d.top) continue;
  if (d.top.overflowX > 0)
    P.push(`${d.name}: page is ${d.top.overflowX}px wider than the screen (${d.top.wide.join('; ')})`);
  if (d.end && d.end.overflowX > d.top.overflowX)
    P.push(`${d.name}: page becomes ${d.end.overflowX}px wider than the screen after scrolling`);
  if (!d.top.cvInFirstScreen) P.push(`${d.name}: no CV link is fully visible in the first screen`);
  if (d.top.hiddenInView.length)
    P.push(`${d.name}: text in the first screen is invisible: ${d.top.hiddenInView.join(', ')}`);
  const taps = [...new Set([...(d.top.smallTaps || []), ...((d.end && d.end.smallTaps) || [])])];
  if (taps.length) P.push(`${d.name}: tap targets under 44px: ${taps.join(', ')}`);
  if (!d.top.h1InFirstScreen) W.push(`${d.name}: the headline is not fully inside the first screen`);
}
if (report.noJs && report.noJs.hiddenInView.length)
  P.push(`no JavaScript: text in the first screen is invisible: ${report.noJs.hiddenInView.join(', ')}`);
if (report.noJs && report.noJs.overflowX > 0)
  P.push(`no JavaScript: page is ${report.noJs.overflowX}px wider than the screen`);
if (report.reducedMotion && report.reducedMotion.runningAnimations > 0)
  P.push(`reduced motion: ${report.reducedMotion.runningAnimations} animations still running`);
if (report.reducedMotion && report.reducedMotion.hiddenInView.length)
  P.push(
    `reduced motion: text in the first screen is invisible: ${report.reducedMotion.hiddenInView.join(', ')}`,
  );
if (report.views.desktop && report.views.desktop.top.runningAnimations === 0)
  W.push('desktop: no CSS animation is running 2.6 s after load (check that the page visibly moves)');
if (report.weight.total > 300)
  P.push(`weight ${report.weight.total} KB is over the 300 KB first-load budget`);
if (report.weight.font > 60) P.push(`fonts ${report.weight.font} KB are over the 60 KB budget`);
for (const h of report.externalHosts)
  P.push(`request to another host (everything must be self-hosted): ${h}`);

// How long the page is on every screen that was measured, in screens (page height / screen height).
// The aim is 12 or fewer; the warning starts at 14, and always gives the figure for every screen.
const AIM = 12;
const WARN_OVER = 14;
const measured = new Map();
const measure = (size, audit) => {
  const [, height] = size.split('x').map(Number);
  if (audit && audit.pageHeight && height) measured.set(size, +(audit.pageHeight / height).toFixed(1));
};
for (const v of Object.values(report.views)) measure(v.size, v.top);
measure('360x640', report.small);
measure('1366x657', report.laptop);
for (const d of report.devices ?? []) measure(d.name.replace('device-', ''), d.top);
report.lengths = [...measured]
  .map(([size, screens]) => ({ size, screens }))
  .sort((a, b) => Number.parseInt(a.size, 10) - Number.parseInt(b.size, 10) || a.size.localeCompare(b.size));
const lengthList = report.lengths.map((entry) => `${entry.size} ${entry.screens}`).join(', ');
const long = report.lengths.filter((entry) => entry.screens > WARN_OVER);
if (long.length)
  W.push(
    `the page is over ${WARN_OVER} screens long on ${long.length} of the ${report.lengths.length} screens measured ` +
      `(aim for ${AIM} or fewer). Screens per device: ${lengthList}`,
  );

report.files = files.map((f) => path.relative(process.cwd(), f));
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));

console.log(`== ${design} @ ${label}`);
for (const [n, v] of Object.entries(report.views)) {
  const m = v.metrics || {};
  console.log(
    `${n.padEnd(8)} ${v.size.padEnd(9)} overflowX ${v.top.overflowX}  height ${v.top.pageHeight} (${v.screens} screens)  animations ${v.top.runningAnimations}  canvases ${v.top.canvases}  LCP ${m.lcp ? m.lcp.t + ' ms <' + m.lcp.tag + '> ' + (m.lcp.url || '"' + m.lcp.text + '"') : 'n/a'}  CLS ${(m.cls || 0).toFixed(3)}  long tasks ${m.long || 0}`,
  );
}
console.log(
  `weight   ${Object.entries(report.weight)
    .map(([k, v]) => `${k} ${v} KB`)
    .join(', ')}   (text files gzipped; local server, unthrottled)`,
);
console.log(
  `length   ${lengthList}   (screens: page height / screen height${devices ? '' : '; --devices measures all 18'})`,
);
for (const note of report.notes) console.log(`note     ${note}`);
console.log(
  P.length
    ? `PROBLEMS (${P.length}):\n  - ${P.join('\n  - ')}`
    : 'PROBLEMS: none found by the automatic checks',
);
if (W.length) console.log(`WARNINGS (${W.length}):\n  - ${W.join('\n  - ')}`);
console.log(`shots    ${path.relative(process.cwd(), outDir)}/  (${files.length} images)`);
console.log(`         ${files.map((f) => path.basename(f)).join('  ')}`);
