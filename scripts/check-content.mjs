#!/usr/bin/env node
/**
 * Content gates for a built site. Run after a build.
 *
 *   node scripts/check-content.mjs [folder]     folder defaults to dist
 *
 *   1. Public-safe   no denied term in any built page, script, stylesheet, text or data file, and no
 *                    phone number in anything a visitor or a crawler can read. The terms are in two
 *                    files of the same shape: src/data/checks/public-safe.json, and an optional
 *                    git-ignored public-safe.private.json. The check says when the second is missing.
 *   2. Complete      every piece of content is on the page. The reference is the content contract
 *                    (src/components/Structure.astro), built as dist-designs/_contract/.
 *   3. Facts         every fact in src/data/checks/facts.json is on the page and still matches the CV
 *   4. Roles         every role has the same employer, title and dates as the CV
 *   5. Education     every qualification matches the CV
 *   6. Skills        every skill, technology chip, stack item and key strength comes from the CV
 *   6b. Tiles        every number tile is listed in facts.json with the CV text that backs it
 *   7. CV file       the PDF in public/ is the PUBLIC edition the CV folder last built, and the text of
 *                    that edition has no denied term and no phone number
 *
 * The CV comparisons need the CV folder next to this one (../arulraj-resume), or at the path in the
 * CV_DIR environment variable (for a git worktree, where "next to" is somewhere else). Where it is
 * missing (CI, Netlify) those parts are skipped, the check says the CV file could not be verified, and
 * the page-only checks still run.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { excerpt, findPhoneNumbers, selfTest } from './contact-patterns.mjs';

const root = process.cwd();
const distName = process.argv[2] || 'dist';
const dist = path.resolve(root, distName);
const resumeDir = process.env.CV_DIR
  ? path.resolve(root, process.env.CV_DIR)
  : path.resolve(root, '..', 'arulraj-resume');
const failures = [];
const notes = [];
const fail = (message) => failures.push(message);

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error(`${distName}/index.html not found. Build first.`);
  process.exit(2);
}

const readJson = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const squash = (text) => text.replace(/\s+/g, ' ').trim();
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const decode = (text) =>
  text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)));
const withoutCode = (html) =>
  html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');

/** Visible text of a page: scripts, styles and tags removed. */
const visibleText = (html) => squash(decode(withoutCode(html).replace(/<[^>]+>/g, ' ')));

/** Text compared loosely: case, curly quotes, soft hyphens and spacing do not matter. */
const loose = (text) =>
  squash(text)
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u00ad\u200b\u200c\u200d\ufeff]/g, '');

/** A technology name reduced to letters, digits, "+" and "#", for comparing lists across documents. */
const key = (text) => text.toLowerCase().replace(/[^a-z0-9+#]/g, '');

/** Everything a visitor, a crawler or a link preview can read: text, readable attributes and structured data. */
function readableSurface(html) {
  const parts = [visibleText(html)];
  for (const m of html.matchAll(
    /\s(?:href|src|content|alt|title|aria-label|download|value|placeholder)="([^"]*)"/gi,
  )) {
    let value = decode(m[1]);
    if (value.startsWith('/_astro/') || value.startsWith('data:')) continue;
    // A link can carry a number or a name in percent-encoded form ("%2B91…"): read it as it will be used.
    if (value.includes('%')) {
      try {
        value = decodeURIComponent(value);
      } catch {
        /* not a valid encoding: keep the value as written */
      }
    }
    parts.push(value);
  }
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi))
    parts.push(m[1]);
  return parts.join('\n');
}

function htmlFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(full);
    return entry.name.endsWith('.html') ? [full] : [];
  });
}

function newestIn(target) {
  const full = path.join(root, target);
  if (!fs.existsSync(full)) return 0;
  const stat = fs.statSync(full);
  if (!stat.isDirectory()) return stat.mtimeMs;
  return Math.max(0, ...fs.readdirSync(full).map((name) => newestIn(path.join(target, name))));
}

/* 1. Public-safe ---------------------------------------------------------- */

const patternFaults = selfTest();
if (patternFaults.length) {
  console.error(
    `the phone-number pattern (scripts/contact-patterns.mjs) is broken: ${patternFaults.join('; ')}`,
  );
  process.exit(2);
}

// Two lists of the same shape: the committed one, and an optional git-ignored one.
const PRIVATE_LIST = 'src/data/checks/public-safe.private.json';
const safePublic = readJson('src/data/checks/public-safe.json');
const safePrivate = fs.existsSync(path.join(root, PRIVATE_LIST)) ? readJson(PRIVATE_LIST) : null;
if (!safePrivate) {
  console.error(
    [
      '',
      '  !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!',
      '  !!!  THE PRIVATE LIST OF TERMS IS NOT BEING CHECKED',
      `  !!!  ${PRIVATE_LIST} is missing.`,
      '  !!!  It is git-ignored on purpose, so a fresh clone does not have it. Only the public wording',
      '  !!!  rules and the phone-number pattern were applied to this build. Restore the file from the',
      '  !!!  private backup before trusting this result or deploying.',
      '  !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!',
      '',
    ].join('\n'),
  );
}
const termsIn = (list) => [...(safePublic[list] ?? []), ...(safePrivate?.[list] ?? [])];

const contentSource = fs.readFileSync(path.join(root, 'src/data/content.ts'), 'utf8');
const switchedOn = (name) => new RegExp(`export const ${name}\\s*=\\s*true`).test(contentSource);
// The independent projects are on the page only while the client section is on as well.
const independentShown = switchedOn('showIndependent') && switchedOn('openToProjects');
const denied = [...termsIn('always'), ...(independentShown ? [] : termsIn('whenIndependentHidden'))];
// Words matched exactly as written, capitals included, and only as a word of their own. Used for a
// name whose lower-case form is an ordinary English word that a design may use. A hyphen does not make
// the name part of another word: "Name-based" and "pre-Name" still name it.
const exactWords = termsIn('exactWords').map(({ term, why }) => ({
  term,
  why,
  pattern: new RegExp(`(?<![\\p{L}\\p{N}_])${escapeRegExp(term)}(?![\\p{L}\\p{N}_])`, 'u'),
}));

/**
 * Checks one text that people can read. `surface` is everything a visitor or a crawler can read there:
 * it is searched for the denied terms, ignoring case, and for phone numbers. `visible` is the running
 * text a person sees: it is searched for the exact words. What a failure quotes is redacted first.
 */
function scanReadable(surface, visible, where) {
  const lower = surface.toLowerCase();
  for (const { term, why } of denied) {
    const at = lower.indexOf(term.toLowerCase());
    if (at === -1) continue;
    fail(`public-safe: "${term}" (${why}) appears in ${where}: "…${excerpt(surface, at, term.length)}…"`);
  }
  for (const { term, why, pattern } of exactWords) {
    const match = pattern.exec(visible);
    if (!match) continue;
    fail(
      `public-safe: the word "${term}" (${why}) appears in the visible text of ${where}: ` +
        `"…${excerpt(visible, match.index, term.length)}…"`,
    );
  }
  for (const { index, length } of findPhoneNumbers(surface)) {
    fail(
      `public-safe: a phone number appears in ${where}: "…${excerpt(surface, index, length)}…" ` +
        '(digits hidden here). No phone number may be published.',
    );
  }
}

const pages = htmlFiles(dist);
for (const file of pages) {
  const html = fs.readFileSync(file, 'utf8');
  scanReadable(readableSurface(html), visibleText(html), path.relative(root, file));
}
// The words must not ship in any other form either: a script that imports the data, an inline
// data block, a data-* attribute. Every text file in the build is searched as raw text. Phone numbers
// are left to the scans of readable text, where digits cannot collide with minified code.
const RAW_TEXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.xml', '.txt', '.webmanifest', '.svg']);
const wordTerms = denied.filter(({ term }) => /[a-z]/i.test(term));
function textFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return textFiles(full);
    return RAW_TEXT.has(path.extname(entry.name).toLowerCase()) ? [full] : [];
  });
}
// Plain-text files (llms.txt, robots.txt) are read by people and crawlers as they are.
for (const file of textFiles(dist).filter((name) => name.endsWith('.txt'))) {
  const text = fs.readFileSync(file, 'utf8');
  scanReadable(text, text, path.relative(root, file));
}
for (const file of textFiles(dist)) {
  // Embedded files (base64) can contain any short run of letters by chance.
  const raw = fs
    .readFileSync(file, 'utf8')
    .replace(/data:[a-z0-9.+/-]+;base64,[a-z0-9+/=]+/gi, ' ')
    .toLowerCase();
  for (const { term, why } of wordTerms) {
    if (!raw.includes(term.toLowerCase())) continue;
    const message = `public-safe: "${term}" (${why}) appears in ${path.relative(root, file)}`;
    if (!failures.some((f) => f.startsWith(message)))
      fail(`${message} (in the file's source, not its visible text)`);
  }
}

/* The page under test, the content contract, and the CV -------------------- */

const pageHtml = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const pageLoose = loose(visibleText(pageHtml));

const contractFile = path.join(root, 'dist-designs', '_contract', 'index.html');
const contractSources = ['src/data', 'src/components', 'src/layouts', 'design.config.mjs'];
const contractIsStale =
  !fs.existsSync(contractFile) ||
  fs.statSync(contractFile).mtimeMs < Math.max(...contractSources.map(newestIn));
if (contractIsStale) {
  const built = spawnSync('node', [path.join('scripts', 'build-designs.mjs'), '_contract', '--quiet'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (built.status !== 0) {
    console.error(`could not build the content contract:\n${built.stdout ?? ''}${built.stderr ?? ''}`);
    process.exit(2);
  }
}
const contractHtml = fs.readFileSync(contractFile, 'utf8');
const marked = (name) =>
  [
    ...contractHtml.matchAll(new RegExp(`<li\\b([^>]*\\bdata-check="${name}"[^>]*)>([\\s\\S]*?)</li>`, 'gi')),
  ].map((m) => ({
    text: squash(decode(m[2].replace(/<[^>]+>/g, ' '))),
    org: decode((/\bdata-org="([^"]*)"/.exec(m[1]) || [])[1] ?? ''),
  }));

let cv = null;
let cvText = null;
const cvSource = path.join(resumeDir, 'content.js');
if (fs.existsSync(cvSource)) {
  cv = createRequire(import.meta.url)(cvSource);
  const strings = [];
  const walk = (value) => {
    if (typeof value === 'string') strings.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(cv);
  cvText = squash(strings.join(' '));
} else {
  notes.push(`no CV source at ${path.relative(root, cvSource)}: CV comparisons skipped`);
}
const upper = (text) => squash(text).toUpperCase().replace(/[-–—]/g, '–');
/** The dates of the earliest role on the CV, for example "MAY 2020 – OCT 2021". */
const cvRolesEarly = () =>
  cv?.experience?.length ? String(cv.experience[cv.experience.length - 1].dates ?? '') : null;

/* 2. Complete ------------------------------------------------------------- */

const contractBody = withoutCode(contractHtml.slice(contractHtml.indexOf('<body')));
const pieces = [
  ...new Set(
    contractBody
      .split(/<[^>]+>/)
      .map((text) => squash(decode(text)))
      .filter((text) => text.length >= 2),
  ),
];
for (const piece of pieces) {
  if (!pageLoose.includes(loose(piece))) {
    fail(`complete: missing from the page: "${piece.length > 90 ? `${piece.slice(0, 90)}…` : piece}"`);
  }
}

/* 3. Facts ---------------------------------------------------------------- */

const factsFile = readJson('src/data/checks/facts.json');
for (const fact of factsFile.facts) {
  if (!pageLoose.includes(loose(fact.site))) fail(`facts: "${fact.site}" (${fact.id}) is not on the page`);
  if (cvText && !new RegExp(fact.cv, 'i').test(cvText)) {
    fail(`facts: the CV no longer says /${fact.cv}/ (${fact.id}). The page and the CV have drifted apart.`);
  }
}

/* 3b. Years of experience --------------------------------------------------- */

// The site works the figure out from the month the first job started (src/data/profile.ts). The
// page must show that figure, and the CV must say the same, so neither falls behind the calendar.
const start = /careerStart\s*=\s*\{\s*year:\s*(\d{4}),\s*month:\s*(\d{1,2})/.exec(
  fs.readFileSync(path.join(root, 'src/data/profile.ts'), 'utf8'),
);
if (!start) fail('years: careerStart not found in src/data/profile.ts');
else {
  const now = new Date();
  const months = (now.getFullYear() - Number(start[1])) * 12 + (now.getMonth() + 1 - Number(start[2]));
  const years = Math.floor(months / 12);
  if (!pageLoose.includes(`${years}+ years`))
    fail(
      `years: the page should say "${years}+ years" (first job started ${start[1]}-${start[2].padStart(2, '0')})`,
    );
  if (cvText && !new RegExp(`\\b${years}\\+ years`).test(cvText))
    fail(
      `years: experience is now ${years}+ years, but the CV does not say "${years}+ years". Update the CV.`,
    );
  const firstRole = cvRolesEarly();
  if (firstRole && !new RegExp(`\\b${start[1]}\\b`).test(firstRole))
    fail(`years: careerStart says ${start[1]} but the CV's first role is dated "${firstRole}"`);
}

/* 4. Roles ---------------------------------------------------------------- */

const roles = readJson('src/data/experience.json');
const cvRoles = cv?.experience ?? null;
const cvRoleFor = (org) => cvRoles?.find((entry) => upper(entry.org ?? '').startsWith(upper(org)));
for (const role of roles) {
  if (!cvRoles) continue;
  const match = cvRoleFor(role.org);
  if (!match) {
    fail(`roles: ${role.org} is on the page but not in the CV`);
    continue;
  }
  if (upper(match.role) !== upper(role.role))
    fail(`roles: ${role.org} title is "${role.role}" on the page and "${match.role}" in the CV`);
  if (upper(match.dates) !== upper(role.dates))
    fail(`roles: ${role.org} dates are "${role.dates}" on the page and "${match.dates}" in the CV`);
}
if (cvRoles && cvRoles.length !== roles.length) {
  fail(`roles: the CV lists ${cvRoles.length} roles and the page lists ${roles.length}`);
}

/* 5. Education ------------------------------------------------------------ */

const schools = readJson('src/data/education.json');
const cvSchools = cv?.education ?? null;
if (cvSchools) {
  for (const school of schools) {
    const match = cvSchools.find((row) => String(row[1] ?? '').includes(school.school));
    if (!match) {
      fail(`education: ${school.school} is on the page but not in the CV`);
      continue;
    }
    if (key(match[0]) !== key(school.award))
      fail(`education: ${school.school} is "${school.award}" on the page and "${match[0]}" in the CV`);
    if (!String(match[1]).includes(school.place))
      fail(`education: ${school.school} is in "${school.place}" on the page, the CV says "${match[1]}"`);
    if (upper(match[2]) !== upper(school.years))
      fail(`education: ${school.school} years are "${school.years}" on the page and "${match[2]}" in the CV`);
  }
  if (cvSchools.length !== schools.length)
    fail(`education: the CV lists ${cvSchools.length} qualifications and the page lists ${schools.length}`);
}

/* 6. Skills --------------------------------------------------------------- */

const skillItems = marked('skill');
const stackItems = marked('stack');
if (!skillItems.length || !stackItems.length)
  fail('skills: the content contract has no marked skill or stack items (data-check attributes missing)');
if (cvText) {
  const cvKey = key(cvText);
  const reworded = new Set((factsFile.skillsWordedDifferently ?? []).map(key));
  for (const { text } of skillItems) {
    if (!cvKey.includes(key(text)) && !reworded.has(key(text)))
      fail(`skills: "${text}" is on the page but not in the CV`);
  }
  for (const { text, org } of stackItems) {
    const line = key(cvRoleFor(org)?.skillsLine ?? '');
    if (!line.includes(key(text)))
      fail(`skills: "${text}" is listed for ${org} on the page but not in that role's line in the CV`);
  }
  // Key strengths: the same eight as the CV, where "and" and "&" count as the same word.
  const strength = (text) => key(text.replace(/&/g, ' and ')).replace(/and/g, '');
  const cvStrengths = (cv.strengths ?? []).map(strength);
  const siteStrengths = marked('strength').map(({ text }) => text);
  for (const text of siteStrengths) {
    if (!cvStrengths.includes(strength(text))) fail(`skills: key strength "${text}" is not one of the CV's`);
  }
  if (siteStrengths.length !== cvStrengths.length)
    fail(
      `skills: the CV lists ${cvStrengths.length} key strengths and the page lists ${siteStrengths.length}`,
    );
}

/* 6b. Tiles ---------------------------------------------------------------- */

const tiles = [
  ...contractHtml.matchAll(
    /<div\b[^>]*\bdata-check="tile"[^>]*>\s*<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi,
  ),
].map((m) => ({ value: squash(decode(m[1])), label: squash(decode(m[2])) }));
if (!tiles.length) fail('tiles: the content contract has no marked number tiles (data-check="tile" missing)');
const standsAlone = (value) => new RegExp(`(^|[^0-9a-z])${escapeRegExp(value)}([^0-9a-z]|$)`, 'i');
for (const tile of tiles) {
  const listed = (factsFile.tiles ?? []).find((t) => t.value === tile.value && t.label === tile.label);
  if (!listed) {
    fail(`tiles: "${tile.value} ${tile.label}" is on the page but has no entry under "tiles" in facts.json`);
    continue;
  }
  if (cvText && !new RegExp(listed.cv, 'i').test(cvText))
    fail(`tiles: the CV no longer backs "${tile.value} ${tile.label}" (/${listed.cv}/)`);
  if (!standsAlone(tile.value).test(pageLoose))
    fail(`tiles: the number "${tile.value}" (${tile.label}) is not on the page`);
}

/* 7. CV file -------------------------------------------------------------- */

// The CV folder builds two editions: the full CV, and a public one without the phone number. Only the public edition may be on
// the site: a search engine indexes the text of a PDF just as it indexes a page. So, with the CV folder
// present, anything else in public/ FAILS the check: the full edition, an older build, or a missing
// public edition. A PDF cannot be read without a library, so the check compares the file with the
// public edition by hash and then reads that edition's TXT build, which the CV folder makes from the
// same content.
const pdfName = 'Arulraj_Venkadachalam_CV.pdf';
const sha = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const sitePdf = path.join(root, 'public', pdfName);
const builtPdf = path.join(dist, pdfName);
const fullPdf = path.join(resumeDir, pdfName);
const publicPdf = path.join(resumeDir, 'Arulraj_Venkadachalam_CV_public.pdf');
const publicTxt = path.join(resumeDir, 'Arulraj_Venkadachalam_CV_public.txt');
const copyHint = `cp ${path.relative(root, publicPdf)} public/${pdfName}`;
if (!fs.existsSync(sitePdf)) {
  fail(`cv: public/${pdfName} is missing`);
} else if (!fs.existsSync(resumeDir)) {
  notes.push(
    `the CV download could NOT be verified as the public edition: no CV folder at ${path.relative(root, resumeDir)}`,
  );
} else if (!fs.existsSync(publicPdf)) {
  fail(
    `cv: the CV folder has no public edition (${path.basename(publicPdf)}). ` +
      `Build it there with CV_EDITION=public, then: ${copyHint}`,
  );
} else if (sha(sitePdf) !== sha(publicPdf)) {
  const isFull = fs.existsSync(fullPdf) && sha(sitePdf) === sha(fullPdf);
  fail(
    isFull
      ? `cv: public/${pdfName} is the FULL edition of the CV, which carries the phone number. ` +
          `Only the public edition may be on the site: ${copyHint}`
      : `cv: public/${pdfName} is not the public edition the CV folder last built. Copy it across: ${copyHint}`,
  );
} else if (!fs.existsSync(publicTxt)) {
  fail(`cv: the public edition has no TXT build to read (${path.basename(publicTxt)}). Rebuild the CV.`);
} else {
  const before = failures.length;
  const text = fs.readFileSync(publicTxt, 'utf8');
  scanReadable(text, text, `the public CV (${path.basename(publicTxt)}, the text of the download)`);
  if (failures.length === before) {
    notes.push('the CV download is the public edition, and its text has no denied term and no phone number');
  }
}
if (!fs.existsSync(builtPdf)) fail(`cv: ${pdfName} is not in the build output`);
else if (fs.existsSync(sitePdf) && sha(builtPdf) !== sha(sitePdf)) {
  fail(
    `cv: ${distName}/${pdfName} is not the file in public/: this build is older than the CV. Build again.`,
  );
}

/* Report ------------------------------------------------------------------ */

/** How many terms of one list are in force for this build. */
const inForce = (list) =>
  (list.always ?? []).length +
  (independentShown ? 0 : (list.whenIndependentHidden ?? []).length) +
  (list.exactWords ?? []).length;
console.log(
  `content check (${distName}): ${pages.length} page(s), denied terms: ${inForce(safePublic)} public and ` +
    `${safePrivate ? `${inForce(safePrivate)} private` : 'NO private (list missing: not checked)'}, ` +
    `the phone-number pattern, ${pieces.length} pieces of content, ${factsFile.facts.length} facts, ` +
    `${tiles.length} number tiles, ${skillItems.length + stackItems.length} skills, ` +
    `independent projects ${independentShown ? 'shown' : 'hidden'}`,
);
for (const note of notes) console.log(`  note: ${note}`);
if (failures.length) {
  console.error(`FAILED (${failures.length}):\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log('  all content checks passed');
