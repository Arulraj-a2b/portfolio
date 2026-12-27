#!/usr/bin/env node
/**
 * Measures how wide each character of the display face is, so the "bold" design can work out at build
 * time how wide a headline row will be, whatever its words: where the round seal fits beside the
 * headline depends on that (see the hero in index.astro).
 *
 *   node src/designs/bold/tools/measure-display.mjs
 *
 * Reads   src/designs/bold/fonts/bricolage-grotesque.woff2
 * Writes  src/designs/bold/display-advances.json   { "unitsPerEm": 1000, "fallback": n, "advance": { "a": n, … } }
 *
 * Run it again whenever the display font file changes: the widths are specific to that file, like the
 * portrait outline is to the portrait. Only characters the font really has are listed.
 *
 * Like the other asset scripts, it measures in the installed Chrome, so no font library is needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const root = process.cwd();
const source = path.join(root, 'src/designs/bold/fonts/bricolage-grotesque.woff2');
const target = path.join(root, 'src/designs/bold/display-advances.json');
if (!fs.existsSync(source)) {
  console.error(
    'src/designs/bold/fonts/bricolage-grotesque.woff2 not found. Run this from the project root.',
  );
  process.exit(2);
}

// Basic Latin, Latin-1 and the punctuation a headline may use.
const candidates = [];
for (let code = 0x20; code <= 0x7e; code++) candidates.push(code);
for (let code = 0xa1; code <= 0xff; code++) candidates.push(code);
candidates.push(0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2026, 0x20ac);

const browser = await chromium.launch({ channel: 'chrome', headless: true });
let measured;
try {
  const page = await browser.newPage();
  measured = await page.evaluate(
    async ({ data, codes }) => {
      // The same descriptors as the @font-face rule in style.css: one instance, weight 800, width 75%.
      const face = new FontFace('Measured', `url(data:font/woff2;base64,${data})`, {
        weight: '800',
        stretch: '75%',
      });
      await face.load();
      document.fonts.add(face);
      await document.fonts.ready;
      const context = document.createElement('canvas').getContext('2d');
      const width = (text, fallback) => {
        context.font = `800 condensed 1000px "Measured", ${fallback}`;
        return context.measureText(text).width;
      };
      const advance = {};
      for (const code of codes) {
        const char = String.fromCodePoint(code);
        // A character the font does not have is drawn by the fallback: its width then follows the fallback.
        const a = width(char, 'monospace');
        const b = width(char, 'serif');
        if (Math.abs(a - b) < 0.01) advance[char] = Math.round(a);
      }
      return advance;
    },
    { data: fs.readFileSync(source).toString('base64'), codes: candidates },
  );
} finally {
  await browser.close();
}

const letters = 'abcdefghijklmnopqrstuvwxyz'.split('').filter((char) => measured[char] !== undefined);
if (letters.length < 26) {
  console.error(`Only ${letters.length} of the 26 lower-case letters were found in the font: not writing.`);
  process.exit(1);
}
// A character that is not listed is given the width of a wide lower-case letter: a safe guess.
const fallback = Math.max(...'abdeghnopqu'.split('').map((char) => measured[char]));
const out = { unitsPerEm: 1000, fallback, advance: measured };
// two-space indent: the form Prettier keeps, so the file passes the format check as written
fs.writeFileSync(target, `${JSON.stringify(out, null, 2)}\n`);
console.log(
  `display-advances.json: ${Object.keys(measured).length} characters, lower-case average ` +
    `${Math.round(letters.reduce((sum, char) => sum + measured[char], 0) / letters.length)} of 1000, fallback ${fallback}`,
);
