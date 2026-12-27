/**
 * Patterns for the two contact details that must never be printed by accident: a phone number and an
 * email address. Used by scripts/check-content.mjs and scripts/check-seo.mjs.
 *
 * A pattern is used, not a list, so that no digit of a real phone number is stored in the repository.
 * The samples at the bottom are made-up numbers from placeholder and reserved ranges.
 */

/** What may sit between the digits of one number, besides punctuation: a space, a tab, a non-breaking space. */
const GAP = '[ \\t\\u00a0]';
/** Not the tail of a word or of another number, and not the decimals of one (3.14159…). */
const START = '(?<![\\w+])(?<!\\d\\.)';
/** Not the head of a word or of a longer number, and not followed by decimals. */
const END = '(?!\\w)(?!\\.\\d)';

const PHONE_PATTERNS = [
  // International: "+" and then 8 to 15 digits, with spaces, dots, hyphens or brackets between them.
  new RegExp(`(?<![\\w+])\\+\\d(?:(?:${GAP}|[().-]){0,2}\\d){7,14}(?!\\d)`, 'g'),
  // Ten to twelve digits written together: ten digits, or ten after a 0 or a country code.
  new RegExp(`${START}\\d{10,12}${END}`, 'g'),
  // Ten digits in the usual groups: 5+5, 3+3+4 (with or without brackets) and 4+3+3.
  new RegExp(
    `${START}(?:` +
      `\\d{5}(?:${GAP}|-)\\d{5}` +
      `|\\(\\d{3}\\)${GAP}?\\d{3}(?:${GAP}|[.-])\\d{4}` +
      `|\\d{3}(?:${GAP}|[.-])\\d{3}(?:${GAP}|[.-])\\d{4}` +
      `|\\d{4}(?:${GAP}|-)\\d{3}(?:${GAP}|-)\\d{3}` +
      `)${END}`,
    'g',
  ),
  // An area code that starts with 0, then the number.
  new RegExp(`${START}0\\d{2,4}(?:${GAP}|-)\\d{6,8}${END}`, 'g'),
];

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;

/** Merges overlapping [from, to) ranges and returns them as { index, length }, in order. */
function spans(ranges) {
  const merged = [];
  for (const range of ranges.sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  return merged.map(([from, to]) => ({ index: from, length: to - from }));
}

/** Every phone number in a text, as { index, length }. */
export function findPhoneNumbers(text) {
  return spans(
    PHONE_PATTERNS.flatMap((pattern) =>
      [...text.matchAll(pattern)].map((match) => [match.index, match.index + match[0].length]),
    ),
  );
}

/** Every email address in a text, as { index, length }. */
export function findEmails(text) {
  return spans([...text.matchAll(EMAIL)].map((match) => [match.index, match.index + match[0].length]));
}

/**
 * The same text, the same length, with every digit of a phone number and every character of an email
 * address replaced by a dot. Whatever a check prints goes through this first, so a failure message can
 * sit in a log without repeating the detail it found.
 */
export function redact(text) {
  const out = text.split('');
  for (const { index, length } of findPhoneNumbers(text)) {
    for (let i = index; i < index + length; i += 1) if (/\d/.test(out[i])) out[i] = '•';
  }
  for (const { index, length } of findEmails(text)) {
    for (let i = index; i < index + length; i += 1) out[i] = '•';
  }
  return out.join('');
}

/** A short, redacted piece of `text` around a position, for a failure message. */
export function excerpt(text, index, length, around = 40) {
  return redact(text)
    .slice(Math.max(0, index - around), index + length + around)
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The phone pattern checks itself on every run, so an edit that makes it miss a number, or fire on a
 * year, a count, a version or a hash, is caught at once. Returns what it got wrong (empty when sound).
 */
export function selfTest() {
  const numbers = [
    '+91 98765 43210',
    '+91-98765-43210',
    '+919876543210',
    'tel:+919876543210',
    '+1 (415) 555-0100',
    '+44 20 7946 0958',
    '98765 43210',
    '98765-43210',
    '9876543210',
    '09876543210',
    '91-9876543210',
    'wa.me/919876543210',
    '(415) 555-0100',
    '415-555-0100',
    '415.555.0100',
    '9876 543 210',
    '0427 2345678',
  ];
  const notNumbers = [
    'Salem, India (UTC+5:30)',
    'UTC+05:30',
    '2017 – 2020',
    '2015 - 2017',
    '2017-2020',
    'Jan 2025 – Present',
    'May 2020 – Oct 2021',
    '© 2026',
    '6+ years',
    '45+ architecture decision records',
    '120+ repositories',
    '~460 Playwright tests',
    '80 versions in 11 weeks',
    '16 9 76 ~460 6',
    '3,458 test files',
    '2,029 of 3,269',
    '25 of 31',
    '90 to 95 percent',
    'React 19',
    'Tailwind CSS v4',
    'v1.0.9',
    '1.0.10',
    'Node 22.23.4',
    '3.14159265358979',
    '881651d43294c384',
    'a0ce255ccafb0753e2',
    '/_astro/inter.C_9zmyjv.woff2',
    '2026-12-26T16:25:45.883Z',
    '1798302345883',
    '1200 x 630',
    '#0a0a0b',
    'ISO 8601',
    'max-image-preview:large',
    'id1234567890abc',
  ];
  return [
    ...numbers.filter((sample) => findPhoneNumbers(sample).length === 0).map((s) => `missed "${s}"`),
    ...notNumbers.filter((sample) => findPhoneNumbers(sample).length > 0).map((s) => `fired on "${s}"`),
  ];
}
