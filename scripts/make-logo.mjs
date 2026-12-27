// Draws the logo mark (the yellow "AV" badge of the bold design) as design-src/logo-source.png, the
// source that scripts/make-icons.mjs turns into the favicon set.
// Usage: node scripts/make-logo.mjs && node scripts/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = process.cwd();
const font = fs
  .readFileSync(
    path.join(
      root,
      'node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wdth-normal.woff2',
    ),
  )
  .toString('base64');
const INK = '#111111';
const YELLOW = '#ffd23f';
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 64 64">
  <rect x="6" y="6" width="54" height="54" rx="13" fill="${INK}"/>
  <rect x="3" y="3" width="54" height="54" rx="13" fill="${YELLOW}" stroke="${INK}" stroke-width="4"/>
  <text x="30" y="42" text-anchor="middle" font-size="34" fill="${INK}" style="font-family:'Bricolage Grotesque';font-stretch:75%;font-weight:800;letter-spacing:-1px">AV</text>
</svg>`;
const html = `<!doctype html><style>@font-face{font-family:"Bricolage Grotesque";src:url(data:font/woff2;base64,${font}) format("woff2");font-weight:200 800;font-stretch:75% 100%}body{margin:0}</style>${svg}`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(root, 'design-src', 'logo-source.png'), omitBackground: true });
await browser.close();
console.log('wrote design-src/logo-source.png');
