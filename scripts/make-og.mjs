#!/usr/bin/env node
/**
 * Draws the social preview image (1200 x 630) for one or more designs.
 *
 *   node scripts/make-og.mjs              all designs
 *   node scripts/make-og.mjs cinematic    one design
 *
 * Output: src/designs/<name>/og.jpg. The build copies the chosen design's image to /og.jpg.
 * Colours come from the "og" block of the design's design.json; the words come from src/data/profile.ts.
 * Needs the Chrome that is already installed (the same one the tests use). No network.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { designs } from '../design.config.mjs';

const root = process.cwd();
const asked = process.argv.slice(2);
const ids = asked.length ? asked : designs;

const profileSource = fs.readFileSync(path.join(root, 'src/data/profile.ts'), 'utf8');
const field = (name) => {
  const match = new RegExp(`\\b${name}:\\s*'((?:[^'\\\\]|\\\\.)*)'`).exec(profileSource);
  if (!match) throw new Error(`profile.ts has no "${name}"`);
  return match[1].replace(/\\'/g, "'");
};
const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const name = field('name');
const role = field('role');
const roleAlt = field('roleAlt');
const headline = field('headline');
const accent = field('headlineAccent');
const [before, after] = headline.split(accent);
const siteUrl = (/url:\s*'https?:\/\/([^']+)'/.exec(
  fs.readFileSync(path.join(root, 'src/data/site.ts'), 'utf8'),
) || [])[1];
const avatar = pathToFileURL(path.join(root, 'src/assets/avatar-cut.png')).href;

const page = (meta) => `<!doctype html><html lang="en"><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}
html,body{width:1200px;height:630px;overflow:hidden}
body{position:relative;background:${meta.og.background};color:${meta.og.text};
  font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
.glow{position:absolute;border-radius:50%;filter:blur(70px)}
.g1{width:620px;height:620px;right:-80px;top:-40px;background:${meta.og.accent};opacity:${meta.colorScheme === 'dark' ? 0.42 : 0.55}}
.g2{width:420px;height:420px;right:300px;bottom:-220px;background:${meta.og.accent2};opacity:${meta.colorScheme === 'dark' ? 0.3 : 0.75}}
.ring{position:absolute;right:38px;top:66px;width:498px;height:498px;border-radius:50%;
  border:3px solid ${meta.og.text};opacity:.22}
.face{position:absolute;right:20px;bottom:0;width:540px;height:540px;object-fit:contain;object-position:50% 100%;
/* the photo ends at the shoulders: they fade into the background, never a hard cut */
-webkit-mask-image:linear-gradient(90deg,transparent 0,#000 17%,#000 83%,transparent 100%)}
.copy{position:absolute;left:72px;top:64px;width:640px;height:502px;display:flex;flex-direction:column}
.site{font-size:22px;font-weight:600;letter-spacing:.02em;color:${meta.og.muted}}
.name{margin-top:auto;font-size:58px;line-height:1.02;font-weight:800;letter-spacing:-.025em}
.role{margin-top:16px;font-size:25px;font-weight:600;color:${meta.og.muted}}
.rule{margin:26px 0 24px;width:96px;height:8px;border-radius:4px;background:${meta.og.accent}}
.line{font-size:33px;line-height:1.24;font-weight:650;letter-spacing:-.01em;margin-bottom:auto}
.line b{font-weight:inherit;color:${meta.colorScheme === 'dark' ? meta.og.accent2 : meta.og.accent}}
</style><body>
<i class="glow g1"></i><i class="glow g2"></i><i class="ring"></i>
<img class="face" src="${avatar}" alt="">
<div class="copy">
  <p class="site">${esc(siteUrl ?? '')}</p>
  <p class="name">${esc(name)}</p>
  <p class="role">${esc(role)} · ${esc(roleAlt)}</p>
  <i class="rule"></i>
  <p class="line">${esc(before)}<b>${esc(accent)}</b>${esc(after)}</p>
</div>
</body></html>`;

const work = path.join(root, 'node_modules', '.cache', 'og');
fs.mkdirSync(work, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  for (const id of ids) {
    if (!designs.includes(id)) throw new Error(`Unknown design "${id}". Use one of: ${designs.join(', ')}`);
    const folder = path.join(root, 'src', 'designs', id);
    const meta = JSON.parse(fs.readFileSync(path.join(folder, 'design.json'), 'utf8'));
    const file = path.join(work, `${id}.html`);
    fs.writeFileSync(file, page(meta));
    const context = await browser.newContext({
      viewport: { width: 1200, height: 630 },
      deviceScaleFactor: 1,
    });
    const tab = await context.newPage();
    await tab.goto(pathToFileURL(file).href, { waitUntil: 'load' });
    const out = path.join(folder, 'og.jpg');
    await tab.screenshot({ path: out, type: 'jpeg', quality: 88 });
    await context.close();
    console.log(`${id}: ${path.relative(root, out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`);
  }
} finally {
  await browser.close();
}
