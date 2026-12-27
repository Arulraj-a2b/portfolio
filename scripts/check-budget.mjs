#!/usr/bin/env node
/**
 * Weight budgets for a built home page. Run after a build.
 *
 *   node scripts/check-budget.mjs [folder]     folder defaults to dist
 *
 * Sizes are what a browser would transfer: text files gzipped, images and fonts as they are.
 * The timing budgets (LCP, CLS, TBT) are measured in the browser by tests/perf.spec.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BUDGET_KB = {
  /** HTML with its inlined CSS, any linked stylesheet, preloaded fonts and the priority image. */
  firstPaintPath: 170,
  /** The site's own JavaScript, inline and external. None of it blocks rendering. */
  ownScript: 15,
  /** Fonts the page can load. */
  fonts: 60,
  /** Everything fetched without scrolling or interacting. */
  firstLoad: 300,
};

const distName = process.argv[2] || 'dist';
const dist = path.resolve(process.cwd(), distName);
const htmlFile = path.join(dist, 'index.html');
if (!fs.existsSync(htmlFile)) {
  console.error(`${distName}/index.html not found. Build first.`);
  process.exit(2);
}
const html = fs.readFileSync(htmlFile, 'utf8');
const gz = (buffer) => zlib.gzipSync(buffer, { level: 9 }).length;
const kb = (bytes) => bytes / 1024;
const local = (url) => {
  if (!url || /^(?:[a-z]+:)?\/\//i.test(url) || url.startsWith('data:')) return null;
  const file = path.join(dist, decodeURIComponent(url.split(/[?#]/)[0]));
  return fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
};
const TEXT = new Set(['.js', '.css', '.html', '.svg', '.json', '.xml', '.txt', '.webmanifest']);
const transfer = (file) =>
  TEXT.has(path.extname(file)) ? gz(fs.readFileSync(file)) : fs.statSync(file).size;
const attr = (tag, name) => (new RegExp(`\\s${name}="([^"]*)"`, 'i').exec(tag) || [])[1];
const tags = (name) => html.match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) || [];

const rows = [];
const add = (group, label, bytes) => rows.push({ group, label, bytes });

add('document', 'index.html (with inlined CSS)', gz(Buffer.from(html)));

for (const tag of tags('link')) {
  const rel = (attr(tag, 'rel') || '').toLowerCase();
  const file = local(attr(tag, 'href'));
  if (!file) continue;
  if (rel === 'stylesheet') add('style', path.basename(file), transfer(file));
  if (rel === 'preload')
    add(attr(tag, 'as') === 'font' ? 'font' : 'preload', path.basename(file), transfer(file));
}

// Fonts referenced from CSS that were not already preloaded.
const preloaded = new Set(rows.filter((r) => r.group === 'font').map((r) => r.label));
for (const m of html.matchAll(/url\(\s*["']?([^"')]+\.woff2?)["']?\s*\)/gi)) {
  const file = local(m[1]);
  if (file && !preloaded.has(path.basename(file))) {
    preloaded.add(path.basename(file));
    add('font', path.basename(file), transfer(file));
  }
}

let inlineScript = 0;
for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
  const [, attrs, body] = m;
  if (/application\/ld\+json/i.test(attrs)) continue;
  const file = local(attr(`<script ${attrs}>`, 'src'));
  if (file) add('script', path.basename(file), transfer(file));
  else if (body.trim()) inlineScript += Buffer.byteLength(body);
}
if (inlineScript) add('script', 'inline scripts (uncompressed share of the document)', inlineScript);

// Images: the priority image counts toward first paint; other eager images toward first load.
// For an <img> with a srcset the largest candidate is taken, which is the worst case.
const largest = (tag) => {
  const candidates = [
    attr(tag, 'src'),
    ...(attr(tag, 'srcset') || '').split(',').map((part) => part.trim().split(/\s+/)[0]),
  ];
  return candidates
    .map(local)
    .filter(Boolean)
    .map((file) => ({ file, bytes: fs.statSync(file).size }))
    .sort((a, b) => b.bytes - a.bytes)[0];
};
for (const tag of tags('img')) {
  const pick = largest(tag);
  if (!pick) continue;
  const lazy = (attr(tag, 'loading') || '').toLowerCase() === 'lazy';
  const priority = (attr(tag, 'fetchpriority') || '').toLowerCase() === 'high';
  if (priority) add('priority image', path.basename(pick.file), pick.bytes);
  else if (!lazy) add('eager image', path.basename(pick.file), pick.bytes);
}

const sum = (...groups) =>
  rows.filter((r) => groups.includes(r.group)).reduce((total, r) => total + r.bytes, 0);
// Inline scripts are already inside the document's bytes, so they are not added to the path totals twice.
const external = (group) =>
  rows.filter((r) => r.group === group && !r.label.startsWith('inline')).reduce((t, r) => t + r.bytes, 0);
const totals = {
  firstPaintPath: sum('document', 'style', 'font', 'preload', 'priority image'),
  ownScript: sum('script'),
  fonts: sum('font'),
  firstLoad:
    sum('document', 'style', 'font', 'preload', 'priority image', 'eager image') + external('script'),
};

console.log(`weight budget (${distName})`);
for (const r of rows)
  console.log(`  ${r.group.padEnd(15)} ${kb(r.bytes).toFixed(1).padStart(7)} KB  ${r.label}`);
console.log('');
let failed = false;
for (const [key, limit] of Object.entries(BUDGET_KB)) {
  const value = kb(totals[key]);
  const ok = value <= limit;
  if (!ok) failed = true;
  console.log(
    `  ${ok ? 'ok  ' : 'OVER'} ${key.padEnd(15)} ${value.toFixed(1).padStart(7)} KB  of ${limit} KB`,
  );
}
if (failed) {
  console.error('\nFAILED: at least one weight budget is exceeded.');
  process.exit(1);
}
