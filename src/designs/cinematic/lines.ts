/**
 * Typesetting done at build time: where a title breaks, how wide a line is in the display face or in
 * the text face, and how the lines of the opening title are set to one measure. The page prints the
 * results as custom properties, and the stylesheet sizes and places things from them, so a title
 * fits whatever it says and the first screen never depends on how long a line happens to be today.
 */

/**
 * Cuts a line of text into `count` runs of whole words, choosing the cut whose longest run is
 * shortest. Titles are set on two or three lines this way, whatever they say.
 */
export function splitLines(text: string, count: number): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length <= count) return words;
  let best: string[] = [];
  let bestLength = Number.POSITIVE_INFINITY;
  const walk = (start: number, left: number, lines: string[]): void => {
    if (left === 1) {
      const all = [...lines, words.slice(start).join(' ')];
      const longest = Math.max(...all.map((line) => line.length));
      if (longest < bestLength) {
        bestLength = longest;
        best = all;
      }
      return;
    }
    for (let end = start + 1; end <= words.length - (left - 1); end++) {
      walk(end, left - 1, [...lines, words.slice(start, end).join(' ')]);
    }
  };
  walk(0, count, []);
  return best;
}

/**
 * League Gothic's advance widths in thousandths of an em, at the two ends of its width axis:
 * [at 100%, at 75%]. Between the two they change in a straight line. Measured in Chrome from this
 * design's own subset (fonts/league-gothic.woff2), with the few pairs the font kerns; measure again if
 * the font file is ever replaced. Display lines are set in capitals, so capitals, figures and
 * punctuation are all that is listed. Anything else counts as the widest letter, which errs towards
 * smaller type, never towards a line that is cut off.
 */
const ADVANCE: Record<string, readonly [number, number]> = {
  A: [389, 260],
  B: [364, 253],
  C: [358, 227],
  D: [372, 258],
  E: [327, 206],
  F: [301, 216],
  G: [363, 233],
  H: [380, 238],
  I: [188, 123],
  J: [212, 140],
  K: [375, 260],
  L: [295, 212],
  M: [484, 305],
  N: [395, 247],
  O: [358, 231],
  P: [352, 246],
  Q: [358, 235],
  R: [357, 237],
  S: [338, 236],
  T: [332, 225],
  U: [368, 237],
  V: [362, 233],
  W: [512, 344.5],
  X: [374, 249.5],
  Y: [358, 261],
  Z: [316, 205],
  '0': [354, 231],
  '1': [240, 156],
  '2': [363, 239],
  '3': [352, 230],
  '4': [351, 252.5],
  '5': [342, 231],
  '6': [342, 235],
  '7': [307, 202],
  '8': [340, 234],
  '9': [342, 240],
  ' ': [154, 108],
  '.': [157, 124],
  ',': [151, 121],
  ';': [177, 136],
  ':': [177, 136],
  '!': [177, 128],
  '?': [343, 237],
  "'": [151, 121],
  '’': [151, 121],
  '‘': [151, 121],
  '“': [305, 232],
  '”': [305, 228],
  '"': [260, 204],
  '-': [217, 160],
  '–': [394, 266],
  '—': [475, 315],
  '&': [423, 317],
  '/': [352, 241],
  '(': [274, 194],
  ')': [274, 194],
  '+': [518, 341],
  '~': [603, 394],
  '%': [500, 423],
  '#': [614, 464],
  '@': [426, 347.5],
  '·': [105, 93],
  '…': [471, 318],
};
const KERN: Record<string, readonly [number, number]> = {
  AS: [-10, 0],
  AT: [-50, -40],
  AV: [-40, -20],
  AW: [-40, -20],
  AY: [-25, 0],
  BY: [-10, -10],
  EA: [2, 0],
  LA: [10, 0],
  LT: [-50, -50],
  LY: [-20, -20],
  OT: [-10, -10],
  TA: [-50, -40],
  TT: [8, 8],
  VA: [-40, -20],
  WA: [-40, -20],
  YA: [-25, 0],
};
const WIDEST: readonly [number, number] = [512, 344.5];

/** A width in em: at the full width of the face, and fully condensed. */
export type Width = { wide: number; narrow: number };

/** How wide a line is when set in capitals in the display face. */
export function measure(text: string): Width {
  const chars = [...text.trim().replace(/\s+/g, ' ').toUpperCase()];
  let wide = 0;
  let narrow = 0;
  chars.forEach((char, i) => {
    const advance = ADVANCE[char] ?? WIDEST;
    const kern = KERN[`${chars[i - 1] ?? ''}${char}`] ?? [0, 0];
    wide += advance[0] + kern[0];
    narrow += advance[1] + kern[1];
  });
  return { wide: wide / 1000, narrow: narrow / 1000 };
}

/** A number, cut into its leading "about" sign (~460), if it has one, and the rest. */
export function figure(value: string): { mark: string; rest: string } {
  const match = /^([~≈<>])(.+)$/.exec(value);
  return match ? { mark: match[1] ?? '', rest: match[2] ?? '' } : { mark: '', rest: value };
}

/** How wide a number is as Figure.astro sets it, in em: the sign at 0.62 of the size, then a gap. */
export function figureWidth(value: string): number {
  const { mark, rest } = figure(value);
  return (mark ? 0.62 * (measure(mark).wide + 0.08) : 0) + measure(rest).wide;
}

/**
 * Inter's advance widths at weight 500, in thousandths of an em: the characters from the space to the
 * tilde in their usual order, then a few marks. Measured in Chrome from this design's own subset
 * (fonts/inter.woff2); measure again if the font file is ever replaced. Kerning is left out, so a run
 * measures up to one percent over its true width, never under it.
 */
const TEXT_ADVANCE = [
  267, 304, 494, 638, 646, 993, 653, 313, 369, 369, 520, 667, 303, 463, 303, 370, 645, 415, 616, 627, 656,
  603, 630, 571, 629, 630, 303, 315, 667, 667, 667, 527, 982, 709, 657, 734, 722, 603, 589, 748, 744, 273,
  575, 688, 565, 913, 756, 767, 642, 769, 648, 646, 653, 740, 709, 1003, 701, 696, 641, 369, 370, 369, 476,
  463, 337, 568, 618, 577, 618, 587, 379, 619, 602, 252, 252, 559, 252, 888, 601, 604, 618, 618, 387, 539,
  340, 602, 574, 829, 557, 575, 559, 440, 346, 440, 667,
];
const TEXT_MARKS: Record<string, number> = {
  '·': 303,
  '’': 277,
  '‘': 277,
  '“': 474,
  '”': 471,
  '–': 500,
  '—': 1000,
  '…': 910,
  '©': 914,
};
const TEXT_WIDEST = 1003;

/**
 * How wide a run is in the text face, in em. `tracking` is its letter-spacing in em; a semibold run
 * is a little wider than a medium one. A character that is not listed counts as the widest letter.
 */
export function measureText(text: string, tracking = 0, semibold = false): number {
  const chars = [...text.trim().replace(/\s+/g, ' ')];
  const sum = chars.reduce(
    (total, char) =>
      total + (TEXT_ADVANCE[(char.codePointAt(0) ?? 0) - 32] ?? TEXT_MARKS[char] ?? TEXT_WIDEST),
    0,
  );
  return (sum / 1000) * (semibold ? 1.015 : 1) + chars.length * tracking;
}

/** Punctuation that ends a line hangs outside the measure, so the letters of every line end together. */
const HANGING = /[.,;:!?…]+$/;

/**
 * On wide screens the portrait stands where the lines behind it end. This is how far the first and the
 * second line may run in behind it, in em: the first passes over the hair, the second stops at the cheek.
 */
const BEHIND = [0.6, 0.717] as const;

/**
 * On wide screens every line is set at the full width of the face, as long as it is no wider than
 * this, in em. A longer line is condensed towards it, so a long title still stands large beside the
 * portrait.
 */
const OPEN_MEASURE = 4.2;

/** Browsers keep the width axis to a quarter of a percent, so the page asks for exactly what it will get. */
const onAxis = (exact: number): number => Math.min(100, Math.max(75, Math.round(exact * 4) / 4));

/** The width of a run at a place on the width axis. */
const at = (width: Width, stretch: number): number =>
  width.narrow + ((stretch - 75) / 25) * (width.wide - width.narrow);

/** Where on the axis a run is `target` em wide. */
const reach = (width: Width, target: number): number => {
  const range = width.wide - width.narrow;
  return onAxis(range > 0 ? 75 + (25 * (target - width.narrow)) / range : 100);
};

/**
 * Sets the lines of the opening title with the width axis of the face.
 *
 * On tall screens they are set to one measure: the shortest line at full width. Longer lines are
 * condensed to it, as far as the axis goes (75%). On wide screens they keep their full width unless
 * they are longer than OPEN_MEASURE. What comes back is in em: each line's place on the axis for the
 * two layouts (`stretch` and `open`), the measure, the widest line on tall screens with its hanging
 * punctuation, the widest line on wide screens, and how far from the left the portrait starts there.
 */
export function lockUp(texts: string[]): {
  lines: { text: string; stretch: number; open: number }[];
  measure: number;
  widest: number;
  open: number;
  anchor: number;
} {
  const set = texts.map((text) => ({
    text,
    core: measure(text.replace(HANGING, '')),
    full: measure(text),
  }));
  const target = Math.max(
    Math.min(...set.map((line) => line.core.wide)),
    Math.max(...set.map((line) => line.core.narrow)),
  );
  const lines = set.map(({ text, core, full }) => {
    const stretch = reach(core, target);
    const open = full.wide > OPEN_MEASURE ? reach(full, OPEN_MEASURE) : 100;
    return { text, stretch, open, core: at(core, stretch), width: at(full, stretch), wide: at(full, open) };
  });
  return {
    lines: lines.map(({ text, stretch, open }) => ({ text, stretch, open })),
    measure: Math.max(...lines.map((line) => line.core)),
    widest: Math.max(...lines.map((line) => line.width)),
    open: Math.max(...lines.map((line) => line.wide)),
    anchor: Math.max(1.6, ...lines.slice(0, BEHIND.length).map((line, i) => line.wide - (BEHIND[i] ?? 0))),
  };
}
