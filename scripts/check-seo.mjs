#!/usr/bin/env node
/**
 * Metadata check for a built site. Run after a build.
 *
 *   node scripts/check-seo.mjs [folder]     folder defaults to dist
 *
 * Fails when something a search engine, a link preview or an AI assistant relies on is missing, doubled
 * or out of step with the page: title and description, language, canonical address, robots rules, every
 * Open Graph and Twitter tag, the preview image and its stated size, the structured data (WebSite,
 * ProfilePage, Person) and that it says nothing the page does not show, no phone number or email in the
 * head, the sitemap, robots.txt, the 404 page and the files a build must not contain.
 *
 * The head is generated from src/data by src/layouts/Base.astro. This check is what catches a regression.
 */
import fs from 'node:fs';
import path from 'node:path';
import { findEmails, findPhoneNumbers } from './contact-patterns.mjs';

const LANG = 'en-GB';
const TITLE_LENGTH = [20, 70];
const DESCRIPTION_LENGTH = [70, 170];
const PREVIEW = { width: 1200, height: 630, type: 'image/jpeg', maxBytes: 600 * 1024 };
/** Everything a preview or a crawler needs sits in the first part of the document, before the styles. */
const HEAD_DATA_WITHIN = 32 * 1024;
/** The title, the link previews and the structured data carry the current job title and no other. */
const OTHER_TITLE = /\b(?:lead|staff|architect)\b/i;
const CLAIMS_OTHER_TITLE =
  /\b(?:(?:lead|staff)\s+(?:frontend\s+|software\s+)?(?:engineer|developer)|architect)\b/i;
/** Crawlers that must be able to read the site: search engines, and the fetchers behind AI search. */
const MUST_READ = [
  '*',
  'Googlebot',
  'Bingbot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'Claude-SearchBot',
  'Claude-User',
  'PerplexityBot',
];

const distName = process.argv[2] || 'dist';
const dist = path.resolve(distName);
const inDist = (file) => path.join(dist, file);
const read = (file) => (fs.existsSync(inDist(file)) ? fs.readFileSync(inDist(file), 'utf8') : null);
const html = read('index.html');
if (!html) {
  console.error(`${distName}/index.html not found. Build first.`);
  process.exit(2);
}

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
  return Boolean(ok);
};

/* Helpers ------------------------------------------------------------------- */

const squash = (text) => text.replace(/\s+/g, ' ').trim();
const decode = (text) =>
  text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, '&');
/** Text compared loosely: case, curly quotes, soft hyphens and spacing do not matter. */
const loose = (text) =>
  squash(text)
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u00ad\u200b\u200c\u200d\ufeff]/g, '');
const withoutCode = (source) =>
  source.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
const textOf = (source) => squash(decode(withoutCode(source).replace(/<[^>]+>/g, ' ')));
/** Every tag of one kind, as a map of its attributes. */
const tagsOf = (source, name) =>
  [...source.matchAll(new RegExp(`<${name}\\b([^>]*)>`, 'gi'))].map((tag) =>
    Object.fromEntries(
      [...tag[1].matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map((a) => [a[1].toLowerCase(), decode(a[2] ?? '')]),
    ),
  );
const isIsoDate = (value) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:T[\d:.]+(?:Z|[+-]\d{2}:\d{2}))?$/.test(value);

/** Type, width and height of a JPEG or PNG file, read from its own header. */
function imageInfo(file) {
  const bytes = fs.readFileSync(file);
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) {
    return {
      type: 'image/png',
      width: bytes.readUInt32BE(16),
      height: bytes.readUInt32BE(20),
      bytes: bytes.length,
    };
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    while (at + 9 < bytes.length) {
      if (bytes[at] !== 0xff) {
        at += 1;
        continue;
      }
      const marker = bytes[at + 1];
      // The frame headers (SOF0 to SOF15, but not DHT, JPG or DAC) carry the picture's size.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return {
          type: 'image/jpeg',
          width: bytes.readUInt16BE(at + 7),
          height: bytes.readUInt16BE(at + 5),
          bytes: bytes.length,
        };
      }
      // Markers that stand alone have no length to skip.
      if (marker === 0xff || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) at += 2;
      else at += 2 + bytes.readUInt16BE(at + 2);
    }
  }
  return null;
}

/** The site address from astro.config.mjs and the identity from profile.ts: what the head must agree with. */
const config = fs.readFileSync(path.resolve('astro.config.mjs'), 'utf8');
const site = (/const SITE = '([^']+)'/.exec(config) || [])[1];
const profileSource = fs.readFileSync(path.resolve('src/data/profile.ts'), 'utf8');
const field = (name) => {
  const match = new RegExp(`\\b${name}:\\s*'((?:[^'\\\\]|\\\\.)*)'`).exec(profileSource);
  return match ? match[1].replace(/\\'/g, "'") : null;
};
const who = {
  name: field('name'),
  role: field('role'),
  jobTitle: field('jobTitle'),
  location: field('location'),
  employer: field('employer'),
};
check(Boolean(site), 'could not read SITE from astro.config.mjs');
for (const [key, value] of Object.entries(who))
  check(Boolean(value), `could not read "${key}" from src/data/profile.ts`);
const home = `${site}/`;
/** The file in the build that an address on the site points at, or null when it is not on the site. */
const fileFor = (url) =>
  typeof url === 'string' && url.startsWith(home) ? inDist(url.slice(home.length)) : null;

const headEnd = html.indexOf('</head>');
const head = html.slice(0, headEnd);
const body = html.slice(headEnd);
const pageText = loose(textOf(body));
const onPage = (text) => pageText.includes(loose(String(text)));
const metas = tagsOf(head, 'meta');
const links = tagsOf(head, 'link');
/** The content of every meta tag with this name or property. */
const metaAll = (name) =>
  metas.filter((m) => m.name === name || m.property === name).map((m) => m.content ?? '');
/** The content of a meta tag that must be there exactly once. */
const meta = (name) => {
  const found = metaAll(name);
  check(found.length === 1, `${name}: expected exactly one tag, found ${found.length}`);
  return found[0] ?? null;
};
const linkAll = (rel) => links.filter((l) => (l.rel ?? '').split(/\s+/).includes(rel));

/* Title, description, language ---------------------------------------------- */

const titles = [...head.matchAll(/<title>([^<]*)<\/title>/g)].map((m) => decode(m[1]));
check(titles.length === 1, `expected exactly one title element, found ${titles.length}`);
const title = titles[0] ?? '';
check(
  title.length >= TITLE_LENGTH[0] && title.length <= TITLE_LENGTH[1],
  `title must be ${TITLE_LENGTH[0]} to ${TITLE_LENGTH[1]} characters, is ${title.length}: "${title}"`,
);
check(title.startsWith(who.name ?? '\0'), `title must start with the name "${who.name}": "${title}"`);
check(title.includes(who.role ?? '\0'), `title must carry the role "${who.role}": "${title}"`);

const description = meta('description') ?? '';
check(
  description.length >= DESCRIPTION_LENGTH[0] && description.length <= DESCRIPTION_LENGTH[1],
  `description must be ${DESCRIPTION_LENGTH[0]} to ${DESCRIPTION_LENGTH[1]} characters, is ${description.length}`,
);
check(description.includes(who.role ?? '\0'), `description must say the level and role "${who.role}"`);
check(
  description.includes(who.location ?? '\0'),
  `description must say the city and country "${who.location}"`,
);
check(
  /\(UTC[+-]\d{1,2}(?::\d{2})?\)/.test(description),
  'description must give the UTC offset, for example "(UTC+5:30)"',
);
check(
  description.indexOf(who.role ?? '\0') < 80 && description.indexOf(who.location ?? '\0') < 80,
  'description must give role and place in its first 80 characters: some link previews show no more',
);

check(metaAll('keywords').length === 0, 'the keywords meta tag is back: search engines ignore it, remove it');
check(new RegExp(`<html[^>]* lang="${LANG}"`).test(html), `html lang must be "${LANG}"`);
check(
  /<meta charset="utf-8"/i.test(head.slice(0, 200)),
  'the charset must be declared at the very start of the head',
);
check(metaAll('viewport').length === 1, 'viewport meta missing or doubled');
check(metaAll('theme-color').length === 1, 'theme-color missing or doubled');
check(meta('author') === who.name, `author must be "${who.name}"`);

/* Canonical and robots ------------------------------------------------------- */

const canonicals = linkAll('canonical');
check(canonicals.length === 1, `expected exactly one canonical link, found ${canonicals.length}`);
const canonical = canonicals[0]?.href ?? null;
check(canonical === home, `canonical must be the absolute home address "${home}", is "${canonical}"`);

const robots = (meta('robots') ?? '')
  .toLowerCase()
  .split(',')
  .map((rule) => rule.trim());
for (const rule of ['index', 'follow', 'max-image-preview:large']) {
  check(robots.includes(rule), `robots meta must include "${rule}"`);
}
for (const rule of ['noindex', 'nofollow', 'none', 'nosnippet', 'noarchive', 'nocache', 'noimageindex']) {
  check(!robots.includes(rule), `robots meta must not say "${rule}" on the home page`);
}
check(
  !robots.some((rule) => /^max-snippet:\s*0$/.test(rule) || /^max-image-preview:\s*none$/.test(rule)),
  'robots meta must not switch snippets or image previews off',
);

/* Icons and manifest ---------------------------------------------------------- */

const icons = [...linkAll('icon'), ...linkAll('apple-touch-icon')];
check(
  linkAll('icon').length >= 1 && linkAll('apple-touch-icon').length === 1,
  'favicon or apple icon missing',
);
for (const icon of icons) {
  const file = inDist(icon.href ?? '');
  if (!check(fs.existsSync(file), `icon is not in the build output: ${icon.href}`)) continue;
  const declared = /^(\d+)x(\d+)$/.exec(icon.sizes ?? '');
  const real = imageInfo(file);
  if (declared && real) {
    check(
      real.width === Number(declared[1]) && real.height === Number(declared[2]),
      `icon ${icon.href} is ${real.width}x${real.height}, the tag says ${icon.sizes}`,
    );
  }
}
check(
  icons.some((icon) => Number((/^(\d+)x/.exec(icon.sizes ?? '') || [])[1]) >= 48),
  'declare one square icon of at least 48 px: search engines ask for that size or larger',
);
check(linkAll('manifest').length === 1, 'web manifest link missing or doubled');
let manifest = null;
try {
  manifest = JSON.parse(read('manifest.webmanifest') ?? '');
} catch {
  manifest = null;
}
if (check(Boolean(manifest), 'manifest.webmanifest missing or not valid JSON')) {
  check(manifest.name === who.name, `manifest name must be "${who.name}"`);
  check(manifest.lang === LANG, `manifest lang must be "${LANG}"`);
  for (const icon of manifest.icons ?? []) {
    check(fs.existsSync(inDist(icon.src)), `manifest icon is not in the build output: ${icon.src}`);
  }
}

/* Open Graph and Twitter ------------------------------------------------------ */

const [givenName, familyName] = [meta('profile:first_name'), meta('profile:last_name')];
check(
  `${givenName} ${familyName}` === who.name,
  `profile:first_name and profile:last_name must make up "${who.name}", are "${givenName}" and "${familyName}"`,
);
const ogAlt = meta('og:image:alt');
check(Boolean(ogAlt), 'og:image:alt must describe the preview image');
for (const [name, expected] of [
  ['og:type', 'profile'],
  ['og:locale', LANG.replace('-', '_')],
  ['og:url', home],
  ['og:site_name', who.name],
  ['og:title', title],
  ['og:description', description],
  ['og:image:type', PREVIEW.type],
  ['og:image:width', String(PREVIEW.width)],
  ['og:image:height', String(PREVIEW.height)],
  ['twitter:card', 'summary_large_image'],
  ['twitter:title', title],
  ['twitter:description', description],
  ['twitter:image:alt', ogAlt],
]) {
  const value = meta(name);
  check(value === expected, `${name} should be "${expected}" but is "${value}"`);
}
const ogImage = meta('og:image');
check(meta('twitter:image') === ogImage, 'twitter:image should be the same address as og:image');
const ogFile = fileFor(ogImage);
if (check(Boolean(ogFile), `og:image must be an absolute address on the site: ${ogImage}`)) {
  if (check(fs.existsSync(ogFile), `og:image file is not in the build output: ${ogImage}`)) {
    const real = imageInfo(ogFile);
    check(
      real && real.type === PREVIEW.type && real.width === PREVIEW.width && real.height === PREVIEW.height,
      `the preview image must be a ${PREVIEW.width} x ${PREVIEW.height} JPEG as the tags say, the file is ` +
        (real ? `${real.type} ${real.width} x ${real.height}` : 'not a JPEG or PNG'),
    );
    check(
      real && real.bytes <= PREVIEW.maxBytes,
      `the preview image is ${Math.round((real?.bytes ?? 0) / 1024)} KB: over 600 KB some messengers drop it`,
    );
  }
}

/* Links to the CV and the profiles -------------------------------------------- */

const cvLinks = links.filter((l) => l.rel === 'alternate' && l.type === 'application/pdf');
check(
  cvLinks.length === 1,
  `expected one link to the CV (rel="alternate" type="application/pdf"), found ${cvLinks.length}`,
);
const cvFile = fileFor(cvLinks[0]?.href);
check(
  cvFile && fs.existsSync(cvFile),
  `the CV link must be an absolute address of a file in the build: ${cvLinks[0]?.href}`,
);
check(Boolean(cvLinks[0]?.title), 'the CV link needs a title that says what the file is');
const me = linkAll('me').map((l) => l.href);

// A search-console token set in src/data/site.ts must reach the page, or the site cannot be verified.
const siteSource = fs.readFileSync(path.resolve('src/data/site.ts'), 'utf8');
for (const [service, tag] of [
  ['google', 'google-site-verification'],
  ['bing', 'msvalidate.01'],
]) {
  const token = (new RegExp(`\\b${service}:\\s*'([^']*)'`).exec(siteSource) || [])[1] ?? '';
  const printed = metaAll(tag);
  check(
    /^[\w-]*$/.test(token),
    `the ${service} token in src/data/site.ts must be the value of the tag's content attribute only, not the whole tag`,
  );
  check(
    token ? printed.length === 1 && printed[0] === token : printed.length === 0,
    token
      ? `the ${service} verification token in src/data/site.ts is not in the head (${tag})`
      : `the head carries a ${tag} tag, but src/data/site.ts has no ${service} token`,
  );
}

/* Structured data -------------------------------------------------------------- */

const ldBlocks = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)];
check(ldBlocks.length === 1, `expected exactly one structured data block, found ${ldBlocks.length}`);
let graph = null;
try {
  const data = JSON.parse(ldBlocks[0]?.[1] ?? '');
  check(data['@context'] === 'https://schema.org', 'structured data @context must be https://schema.org');
  graph = data['@graph'];
} catch {
  graph = null;
}
check(Array.isArray(graph), 'structured data missing or not valid JSON');
if (Array.isArray(graph)) {
  const node = (type) => {
    const found = graph.filter((entry) => entry['@type'] === type);
    check(found.length === 1, `structured data must have exactly one ${type}, found ${found.length}`);
    return found[0] ?? {};
  };
  check(
    graph.length === 3,
    `structured data must have three nodes (WebSite, ProfilePage, Person), has ${graph.length}`,
  );
  const website = node('WebSite');
  const page = node('ProfilePage');
  const person = node('Person');
  const refers = (value, target) => Boolean(target?.['@id']) && value?.['@id'] === target['@id'];

  check(website.url === home, 'WebSite.url must be the canonical address');
  check(
    website.name === who.name,
    `WebSite.name must be "${who.name}": it is the site name search results show`,
  );
  check(website.inLanguage === LANG, `WebSite.inLanguage must be "${LANG}"`);
  check(refers(website.publisher, person), 'WebSite.publisher must point at the Person');

  check(page.url === home, 'ProfilePage.url must be the canonical address');
  check(page.name === title, 'ProfilePage.name must be the page title');
  check(page.description === description, 'ProfilePage.description must be the meta description');
  check(page.inLanguage === LANG, `ProfilePage.inLanguage must be "${LANG}"`);
  check(refers(page.isPartOf, website), 'ProfilePage.isPartOf must point at the WebSite');
  check(refers(page.mainEntity, person), 'ProfilePage.mainEntity must point at the Person');
  check(
    isIsoDate(page.dateModified),
    `ProfilePage.dateModified must be an ISO 8601 date, is "${page.dateModified}"`,
  );
  check(
    !isIsoDate(page.dateModified) || Date.parse(page.dateModified) <= Date.now() + 5 * 60_000,
    'ProfilePage.dateModified is in the future',
  );

  check(person.name === who.name, `Person.name must be "${who.name}"`);
  check(person.url === home, 'Person.url must be the canonical address');
  check(person.jobTitle === who.jobTitle, `Person.jobTitle must be the title he holds, "${who.jobTitle}"`);
  check(onPage(person.jobTitle ?? '\0'), `Person.jobTitle "${person.jobTitle}" is not on the page`);
  check(person.description === description, 'Person.description must be the meta description');
  const portrait = typeof person.image === 'string' ? { url: person.image } : (person.image ?? {});
  const portraitFile = fileFor(portrait.url);
  if (
    check(
      portraitFile && fs.existsSync(portraitFile),
      `Person.image must be a file in the build: ${portrait.url}`,
    )
  ) {
    const real = imageInfo(portraitFile);
    check(Boolean(real), 'Person.image must be a JPEG or PNG');
    if (real && portrait.width) {
      check(
        real.width === portrait.width && real.height === portrait.height,
        `Person.image is ${real.width} x ${real.height}, the structured data says ${portrait.width} x ${portrait.height}`,
      );
    }
    check(real && real.width * real.height >= 50_000, 'Person.image is too small: at least 50,000 pixels');
  }
  const address = person.address ?? {};
  check(
    address.addressLocality && address.addressRegion && /^[A-Z]{2}$/.test(address.addressCountry ?? ''),
    'Person.address needs a locality, a region and a two-letter country code',
  );
  check(
    onPage(address.addressLocality ?? '\0'),
    `Person.address locality "${address.addressLocality}" is not on the page`,
  );
  check(person.worksFor?.name === who.employer, `Person.worksFor must name the employer, "${who.employer}"`);
  check(onPage(person.worksFor?.name ?? '\0'), 'Person.worksFor names an employer that is not on the page');

  const lists = {
    knowsAbout: person.knowsAbout,
    knowsLanguage: person.knowsLanguage,
    alumniOf: person.alumniOf,
  };
  for (const [key, value] of Object.entries(lists)) {
    if (
      !check(Array.isArray(value) && value.length > 0, `Person.${key} must be a list with at least one entry`)
    )
      continue;
    const names = value.map((entry) => (typeof entry === 'string' ? entry : entry.name));
    // Structured data may not say what the page does not show.
    for (const name of names) check(onPage(name ?? '\0'), `Person.${key} "${name}" is not on the page`);
    const seen = new Set(names.map((name) => loose(String(name))));
    check(seen.size === names.length, `Person.${key} lists something twice`);
  }

  const sameAs = Array.isArray(person.sameAs) ? person.sameAs : [];
  check(
    sameAs.some((url) => /^https:\/\/([a-z]+\.)?linkedin\.com\//.test(url)) &&
      sameAs.some((url) => /^https:\/\/github\.com\//.test(url)),
    'Person.sameAs must list the LinkedIn and GitHub profiles',
  );
  const bodyLinks = new Set(tagsOf(body, 'a').map((a) => a.href));
  for (const url of sameAs) check(bodyLinks.has(url), `Person.sameAs ${url} is not a link on the page`);
  check(
    me.length === sameAs.length && me.every((url) => sameAs.includes(url)),
    'the rel="me" links in the head must be the same profiles as Person.sameAs',
  );

  // Nothing private, and no job title other than the current one, anywhere in the structured data.
  const walk = (value, trail) => {
    if (Array.isArray(value)) value.forEach((entry, index) => walk(entry, `${trail}[${index}]`));
    else if (value && typeof value === 'object') {
      for (const [key, inner] of Object.entries(value)) {
        check(
          !['telephone', 'email', 'faxNumber', 'contactPoint'].includes(key),
          `structured data must not carry "${key}" (${trail})`,
        );
        walk(inner, `${trail}.${key}`);
      }
    } else if (typeof value === 'string') {
      check(findEmails(value).length === 0, `structured data carries an email address (${trail})`);
      check(findPhoneNumbers(value).length === 0, `structured data carries a phone number (${trail})`);
      if (!/\.knowsAbout\[/.test(trail)) {
        check(
          !CLAIMS_OTHER_TITLE.test(value),
          `structured data claims a job title other than the current one (${trail}): "${value}"`,
        );
      }
    }
  };
  walk(graph, 'graph');
  check(
    !OTHER_TITLE.test(person.jobTitle ?? ''),
    `Person.jobTitle claims a job title other than the current one: "${person.jobTitle}"`,
  );
}

/* No private detail and no unheld title in the head ------------------------------- */

const headText = withoutCode(head);
check(findEmails(headText).length === 0 && !/mailto:/i.test(headText), 'the head carries an email address');
check(
  findPhoneNumbers(decode(headText)).length === 0 && !/\btel:/i.test(headText),
  'the head carries a phone number',
);
for (const name of ['og:title', 'twitter:title', 'og:image:alt', 'twitter:image:alt']) {
  for (const value of metaAll(name)) {
    check(!OTHER_TITLE.test(value), `${name} claims a job title other than the current one: "${value}"`);
  }
}
check(!OTHER_TITLE.test(title), `the title claims a job title other than the current one: "${title}"`);
check(!CLAIMS_OTHER_TITLE.test(description), 'the description claims a job title other than the current one');
const ldEnd = ldBlocks[0] ? ldBlocks[0].index + ldBlocks[0][0].length : 0;
check(
  Buffer.byteLength(html.slice(0, ldEnd)) <= HEAD_DATA_WITHIN,
  `the tags and the structured data must end within the first ${HEAD_DATA_WITHIN / 1024} KB of the page`,
);
const firstStyle = head.indexOf('<style');
check(
  firstStyle === -1 || ldEnd <= firstStyle,
  'the tags and the structured data must come before the inlined styles',
);

/* The page itself ------------------------------------------------------------------ */

const count = (re, source = html) => (source.match(re) || []).length;
check(count(/<h1[\s>]/g) === 1, `the home page must have exactly one h1, found ${count(/<h1[\s>]/g)}`);
check(count(/<main[\s>]/g) === 1, 'the home page must have exactly one main landmark');
check(count(/<img\b(?![^>]*\balt=)[^>]*>/g) === 0, 'every img needs an alt attribute');

/* Sitemap, robots.txt, 404, stray pages ----------------------------------------------- */

const sitemapIndex = read('sitemap-index.xml');
const sitemap = read('sitemap-0.xml');
check(Boolean(sitemapIndex) && Boolean(sitemap), 'sitemap-index.xml or sitemap-0.xml missing');
if (sitemapIndex && sitemap) {
  const indexed = [...sitemapIndex.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  check(
    indexed.length === 1 && indexed[0] === `${home}sitemap-0.xml`,
    `sitemap-index.xml must list exactly ${home}sitemap-0.xml, lists: ${indexed.join(', ')}`,
  );
  const urls = [...sitemap.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => ({
    loc: (/<loc>([^<]*)<\/loc>/.exec(m[1]) || [])[1],
    lastmod: (/<lastmod>([^<]*)<\/lastmod>/.exec(m[1]) || [])[1],
  }));
  check(
    urls.length === 1 && urls[0].loc === home,
    `the sitemap must list exactly one address, the home page, lists: ${urls.map((u) => u.loc).join(', ')}`,
  );
  check(isIsoDate(urls[0]?.lastmod), 'the sitemap entry needs a lastmod date');
  const modified = Array.isArray(graph)
    ? graph.find((entry) => entry['@type'] === 'ProfilePage')?.dateModified
    : null;
  check(
    urls[0]?.lastmod === modified,
    `sitemap lastmod (${urls[0]?.lastmod}) and dateModified (${modified}) must be the same`,
  );
}

const robotsTxt = read('robots.txt');
if (check(Boolean(robotsTxt), 'robots.txt missing')) {
  const sitemapLines = [...robotsTxt.matchAll(/^sitemap:\s*(\S+)\s*$/gim)].map((m) => m[1]);
  check(
    sitemapLines.length === 1 && sitemapLines[0] === `${home}sitemap-index.xml`,
    `robots.txt must name the sitemap once: Sitemap: ${home}sitemap-index.xml`,
  );
  // Groups of user-agent lines, each with the rules that follow them.
  const groups = [];
  let open = null;
  for (const line of robotsTxt.split(/\r?\n/)) {
    const rule = /^\s*([a-z-]+)\s*:\s*(.*?)\s*(?:#.*)?$/i.exec(line);
    if (!rule) continue;
    const [key, value] = [rule[1].toLowerCase(), rule[2]];
    if (key === 'user-agent') {
      if (!open || open.rules.length) groups.push((open = { agents: [], rules: [] }));
      open.agents.push(value.toLowerCase());
    } else if (open && (key === 'allow' || key === 'disallow')) open.rules.push([key, value]);
  }
  for (const agent of MUST_READ) {
    const group =
      groups.find((g) => g.agents.includes(agent.toLowerCase())) ??
      groups.find((g) => g.agents.includes('*'));
    const shut = group?.rules.some(([key, value]) => key === 'disallow' && value === '/');
    check(
      !shut,
      `robots.txt shuts the whole site to ${agent}: it would drop out of search results and AI answers`,
    );
  }
}

const notFound = read('404.html');
if (check(Boolean(notFound), '404.html missing')) {
  const lostHead = notFound.slice(0, notFound.indexOf('</head>'));
  const lostRobots = tagsOf(lostHead, 'meta')
    .filter((m) => m.name === 'robots')
    .map((m) => m.content);
  check(lostRobots.length === 1 && /\bnoindex\b/.test(lostRobots[0]), 'the 404 page must be noindex');
  check(!/rel="canonical"/.test(lostHead), 'the 404 page must not have a canonical address');
  check(
    !/property="og:|application\/ld\+json/.test(notFound),
    'the 404 page must not carry social tags or structured data',
  );
  check(count(/<h1[\s>]/g, notFound) === 1, 'the 404 page must have exactly one h1');
  check(new RegExp(`<html[^>]* lang="${LANG}"`).test(notFound), `the 404 page must say lang="${LANG}"`);
}

// Only the home page and the 404 page are built. The /preview/<design> pages exist in `yarn dev` alone.
const htmlFiles = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(full);
    return entry.name.endsWith('.html') ? [path.relative(dist, full)] : [];
  });
const built = htmlFiles(dist).sort();
check(
  built.length === 2 && built[0] === '404.html' && built[1] === 'index.html',
  `a build must hold index.html and 404.html and no other page, holds: ${built.join(', ')}`,
);
check(!fs.existsSync(inDist('preview')), 'the dev-only /preview pages are in the build output');

/* llms.txt (optional) ------------------------------------------------------------------- */

const llms = read('llms.txt');
if (llms !== null) {
  check(llms.startsWith(`# ${who.name}\n`), `llms.txt must open with "# ${who.name}"`);
  check(llms.includes(description), 'llms.txt must carry the same description as the page');
  check(Boolean(cvLinks[0]?.href) && llms.includes(cvLinks[0].href), 'llms.txt must say where the CV is');
  check(
    findEmails(llms).length === 0 && findPhoneNumbers(llms).length === 0,
    'llms.txt carries an email address or a phone number',
  );
  for (const line of llms.split('\n').filter((l) => l.trim() && !/^(#|>|- \[)/.test(l))) {
    const text = line.replace(/^- /, '').replace(/^[A-Za-z ]+: /, '');
    check(onPage(text), `llms.txt says something the page does not: "${text.slice(0, 80)}"`);
  }
}

/* Response headers (netlify.toml) ---------------------------------------------------------- */

const hosting = fs.readFileSync(path.resolve('netlify.toml'), 'utf8');
const headerRules = hosting
  .split('[[headers]]')
  .slice(1)
  .map((block) => ({
    path: (/for\s*=\s*"([^"]+)"/.exec(block) || [])[1],
    robots: (/X-Robots-Tag\s*=\s*"([^"]*)"/i.exec(block.split(/\n\s*\[\[/)[0]) || [])[1] ?? null,
  }));
const robotsHeader = (forPath) => headerRules.find((rule) => rule.path === forPath)?.robots ?? null;
check(
  !/noindex|none/i.test(robotsHeader('/*') ?? '') && !/noindex|none/i.test(robotsHeader('/') ?? ''),
  'netlify.toml sends X-Robots-Tag: noindex for the whole site: it would leave search results',
);
if (llms !== null) {
  check(
    /noindex/i.test(robotsHeader('/llms.txt') ?? ''),
    'netlify.toml must send X-Robots-Tag: noindex for /llms.txt, or the text file can show up in search beside the page',
  );
}

/* Report ------------------------------------------------------------------------------- */

if (failures.length) {
  console.error(`seo check FAILED (${failures.length}):\n  - ${failures.join('\n  - ')}`);
  process.exit(1);
}
console.log(
  `seo check (${distName}) passed: "${title}" (${title.length}), description ${description.length} characters, ` +
    `${graph.length} structured data nodes, ${graph.find((entry) => entry['@type'] === 'Person').knowsAbout.length} topics, ` +
    `sitemap 1 address${llms === null ? '' : ', llms.txt'}`,
);
