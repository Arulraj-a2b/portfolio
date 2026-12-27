#!/usr/bin/env node
/**
 * Cuts a font file down to the characters and the range of weights (or widths) this site uses,
 * and writes it as WOFF2. This is what keeps each design's fonts inside the 60 KB budget.
 *
 *   node scripts/subset-font.mjs <in.woff2|.ttf|.otf> <out.woff2> [--axes "wght=400:700,opsz=14"] [--extra "→★"]
 *
 *   --axes   for variable fonts. "wght=400:700" keeps that range; "opsz=14" pins the axis to one value.
 *            Axes not listed are kept whole.
 *   --extra  characters to keep on top of the standard set below.
 *
 * The standard set is printable ASCII plus the punctuation and symbols the copy can contain. It is a
 * fixed set, not "whatever the page uses today", so new wording does not silently fall back to another font.
 */
import fs from 'node:fs';
import path from 'node:path';
import subsetFont from 'subset-font';

const args = process.argv.slice(2);
const positional = [];
let axesText = '';
let extra = '';
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--axes') axesText = args[++i] ?? '';
  else if (args[i] === '--extra') extra = args[++i] ?? '';
  else positional.push(args[i]);
}
const [input, output] = positional;
if (!input || !output) {
  console.error('usage: node scripts/subset-font.mjs <in> <out.woff2> [--axes "wght=400:700"] [--extra "…"]');
  process.exit(2);
}

let text = '';
for (let code = 0x20; code <= 0x7e; code++) text += String.fromCodePoint(code);
// no-break space, pound, section, copyright, registered, degree, plus-minus, middle dot, multiplication,
// dashes, curly quotes, bullet, ellipsis, euro, rupee, trade mark, arrows, minus, approximately.
text += '\u00a0£§©®°±·×÷–—‘’“”•…€₹™←↑→↓↗↘−≈';
text += extra;

const variationAxes = {};
for (const part of axesText
  .split(',')
  .map((p) => p.trim())
  .filter(Boolean)) {
  const [tag, value] = part.split('=');
  if (!tag || !value) continue;
  if (value.includes(':')) {
    const [min, max] = value.split(':').map(Number);
    variationAxes[tag] = { min, max };
  } else {
    variationAxes[tag] = Number(value);
  }
}

const source = fs.readFileSync(input);
const result = await subsetFont(source, text, {
  targetFormat: 'woff2',
  ...(Object.keys(variationAxes).length ? { variationAxes } : {}),
});
fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true });
fs.writeFileSync(output, result);
console.log(
  `${path.basename(input)} ${(source.length / 1024).toFixed(1)} KB -> ${output} ${(result.length / 1024).toFixed(1)} KB` +
    (axesText ? `  (axes ${axesText})` : ''),
);
