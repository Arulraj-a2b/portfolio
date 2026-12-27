import type { Page } from '@playwright/test';

export const CV_LINK = 'a[href$="Arulraj_Venkadachalam_CV.pdf"]';

export type Screen = {
  name: string;
  width: number;
  height: number;
  /** Emulates a touch screen (tap-target rules apply). */
  touch: boolean;
  /** Emulates a phone browser (mobile viewport handling). */
  mobile: boolean;
  /**
   * How much of the hero has to fit without scrolling:
   * 'all'   the name, the whole headline and a CV link
   * 'start' the name, the start of the headline and a CV link (very small or very short screens)
   */
  firstScreen: 'all' | 'start';
};

/**
 * Every screen each design is checked on: phones upright and on their side, tablets both ways,
 * laptops and desktops. Phone heights are what the browser really shows with its bars on screen
 * (an iPhone with a 844 px tall display gives a page about 664 px), not the display size.
 */
export const SCREENS: Screen[] = [
  { name: 'phone 320 (smallest)', width: 320, height: 568, touch: true, mobile: true, firstScreen: 'start' },
  { name: 'phone 360', width: 360, height: 640, touch: true, mobile: true, firstScreen: 'all' },
  { name: 'phone 375', width: 375, height: 667, touch: true, mobile: true, firstScreen: 'all' },
  { name: 'phone 390', width: 390, height: 664, touch: true, mobile: true, firstScreen: 'all' },
  { name: 'phone 414', width: 414, height: 720, touch: true, mobile: true, firstScreen: 'all' },
  { name: 'phone 430 (largest)', width: 430, height: 780, touch: true, mobile: true, firstScreen: 'all' },
  { name: 'phone on its side 568', width: 568, height: 320, touch: true, mobile: true, firstScreen: 'start' },
  { name: 'phone on its side 667', width: 667, height: 375, touch: true, mobile: true, firstScreen: 'start' },
  { name: 'phone on its side 844', width: 844, height: 390, touch: true, mobile: true, firstScreen: 'start' },
  { name: 'phone on its side 932', width: 932, height: 430, touch: true, mobile: true, firstScreen: 'start' },
  { name: 'tablet 768', width: 768, height: 1024, touch: true, mobile: false, firstScreen: 'all' },
  { name: 'tablet 820', width: 820, height: 1180, touch: true, mobile: false, firstScreen: 'all' },
  {
    name: 'tablet on its side 1024',
    width: 1024,
    height: 768,
    touch: true,
    mobile: false,
    firstScreen: 'all',
  },
  { name: 'laptop 1280', width: 1280, height: 720, touch: false, mobile: false, firstScreen: 'all' },
  { name: 'laptop 1366 (short)', width: 1366, height: 657, touch: false, mobile: false, firstScreen: 'all' },
  { name: 'desktop 1440', width: 1440, height: 900, touch: false, mobile: false, firstScreen: 'all' },
  { name: 'desktop 1920', width: 1920, height: 1080, touch: false, mobile: false, firstScreen: 'all' },
  { name: 'desktop 2560', width: 2560, height: 1440, touch: false, mobile: false, firstScreen: 'all' },
];

/** Upright screens in order of width, for rules about how sizes change as the screen grows. */
export const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920] as const;
export const heightFor = (width: number): number => (width < 768 ? 800 : 900);

/** Loads the home page and waits until fonts are in and entrance animations have finished. */
export async function openHome(page: Page): Promise<void> {
  await page.goto('/', { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
}

/** Scrolls the page in steps so scroll-linked states are exercised, calling `at` after each step. */
export async function scrollThrough(page: Page, at: () => Promise<void>): Promise<void> {
  const { max, step } = await page.evaluate(() => ({
    max: document.documentElement.scrollHeight - window.innerHeight,
    step: Math.round(window.innerHeight * 0.8),
  }));
  for (let y = 0; y <= max + step; y += step) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), Math.min(y, max));
    await page.waitForTimeout(250);
    await at();
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
}

/** Elements with their own text that are inside the viewport but effectively invisible. */
export async function invisibleTextInView(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const effectiveOpacity = (el: Element): number => {
      let opacity = 1;
      for (
        let node: Element | null = el;
        node && node !== document.documentElement;
        node = node.parentElement
      ) {
        opacity *= Number.parseFloat(getComputedStyle(node).opacity);
        if (opacity < 0.02) break;
      }
      return opacity;
    };
    for (const el of document.querySelectorAll('main *, header *, footer *')) {
      const hasText = Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 1,
      );
      if (!hasText) continue;
      if (el.closest('[aria-hidden="true"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw)
        continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || effectiveOpacity(el) < 0.05) {
        found.push(`${el.tagName.toLowerCase()}: ${(el.textContent ?? '').trim().slice(0, 40)}`);
      }
    }
    return found;
  });
}

/**
 * The in-page measuring kit behind cutOffText, overlappingText and textFaults. It is installed once per
 * page as window.__probe and reads the page as a visitor sees it:
 *
 * - A "line" is one painted line of an element's own text (Range rectangles, one per line box), with an
 *   "ink" box cut down from the font's full line box to the glyphs that are really drawn (measured on a
 *   canvas), so tight display type does not look like an overlap.
 * - Hit tests (elementsFromPoint, with pointer-events switched on for everything while a scan runs) say
 *   whether a point of a line is painted at all (clip-path and overflow both remove it from the hit
 *   test) and what is painted above it.
 *
 * What is read as text: every element with text of its own that is visible (not display: none, not
 * visibility: hidden, at least half opaque), not screen-reader-only, and not decoration. Decoration is
 * anything inside aria-hidden="true", with one exception: an aria-hidden element that sits next to a
 * .sr-only sibling is the visible twin of real text (the designs use that pair for split headlines and
 * counting numbers) and is checked like any other text.
 *
 * Opt-outs a design can set, on the element or any ancestor:
 *   data-pan      content that travels sideways by design (a ticker): never checked.
 *   data-overlap  an element that is meant to lie over, under or outside its neighbours (a sticker on a
 *                 corner, a caption on a picture): not reported as covering, covered, overlapping or
 *                 wider than its box. The other cut-off checks still apply to it.
 */
type Box = { left: number; top: number; right: number; bottom: number };
type Kind = 'cut' | 'cover';
type Probe = {
  /**
   * One reading at the current scroll position. Returns what is wrong for certain and remembers what
   * may only be a passing state (text half way through a reveal, text under a header).
   */
  read: (kind: Kind, atTop: boolean) => string[];
  /** Scroll positions for a closer look: around every place a remembered element was seen. */
  revisit: (kind: Kind) => number[];
  /** The remembered elements that were not once seen whole (cut) or clear (cover). */
  verdict: (kind: Kind) => string[];
};
declare global {
  interface Window {
    __probe?: Probe;
  }
}

function installProbe(): void {
  if (window.__probe) return;
  type Context = {
    opacity: number;
    hidden: boolean;
    srOnly: boolean;
    decoration: boolean;
    pan: boolean;
    optOut: boolean;
    pinned: boolean;
    inert: boolean;
    /** Rotation in radians from 2D transforms; NaN when a 3D tilt is involved. */
    turn: number;
  };
  /** `index` counts the element's lines from its first, whether or not they are on screen. */
  type Line = { el: Element; index: number; box: Box; ink: Box; turned: boolean };
  type Hit =
    | { kind: 'clear' }
    | { kind: 'off' }
    | { kind: 'hidden' }
    | { kind: 'allowed' }
    | { kind: 'covered'; by: Element; pinned: boolean };

  const de = document.documentElement;
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'OPTION', 'TITLE']);
  const INTERACTIVE = 'a[href], button, summary, [role="button"], [role="switch"], [role="tab"]';
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const inkCache = new Map<string, { up: number; down: number; fontUp: number; fontDown: number }>();
  const alphaMaps = new Map<string, Uint8ClampedArray | null>();
  // Per element: the lines that were seen right at some scroll position, and the lines in doubt.
  // Line -1 stands for the element as a whole (it ran off the side of the screen).
  type Doubt = { reasons: Map<string, number>; from: number; to: number; lines: Set<number> };
  const good: Record<Kind, WeakMap<Element, Set<number>>> = { cut: new WeakMap(), cover: new WeakMap() };
  const doubt: Record<Kind, Map<Element, Doubt>> = { cut: new Map(), cover: new Map() };
  let contexts = new Map<Element, Context>();

  /** tag, then the id or the first class: enough for a fixer to find the element. */
  const name = (el: Element): string => {
    const cls =
      typeof el.className === 'string' && el.className.trim()
        ? `.${el.className.trim().split(/\s+/)[0]}`
        : '';
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : cls}`;
  };
  const label = (el: Element): string =>
    `${name(el)} "${(el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 36)}"`;

  /** Alpha of a computed colour: rgb(), rgba(), and the newer forms that write "/ alpha". */
  const alphaOf = (colour: string): number => {
    if (colour === 'transparent') return 0;
    const slash = /\/\s*([\d.]+)(%?)\s*\)\s*$/.exec(colour);
    if (slash) return Number.parseFloat(slash[1] ?? '1') / (slash[2] ? 100 : 1);
    const legacy = /^rgba\(([^)]+)\)$/.exec(colour);
    if (legacy) return Number.parseFloat(legacy[1]?.split(',')[3] ?? '1');
    return 1;
  };
  /** Splits "a, b(c, d), e" at the commas that are not inside brackets. */
  const splitTop = (list: string): string[] => {
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < list.length; i++) {
      const ch = list[i];
      if (ch === '(') depth += 1;
      else if (ch === ')') depth -= 1;
      else if (ch === ',' && depth === 0) {
        parts.push(list.slice(start, i).trim());
        start = i + 1;
      }
    }
    parts.push(list.slice(start).trim());
    return parts;
  };
  /**
   * How solid a background-image is at one point of its box. A straight gradient is worked out at the
   * point (a header's band of colour that fades out at its lower edge is solid above the fade). Any
   * other gradient counts as its most transparent colour, and a picture as nothing: unknown is never
   * reported as a cover.
   */
  const imageAlpha = (image: string, size: string, box: Box, x: number, y: number): number => {
    if (!image || image === 'none') return 0;
    let best = 0;
    for (const layer of splitTop(image)) {
      const parsed = /^(repeating-)?(linear|radial|conic)-gradient\((.*)\)$/s.exec(layer);
      if (!parsed) continue;
      const args = splitTop(parsed[3] ?? '');
      let angle = Math.PI;
      const head = args[0] ?? '';
      const turn = /^(-?[\d.]+)(deg|grad|rad|turn)$/.exec(head);
      if (turn) {
        const unit = { deg: Math.PI / 180, grad: Math.PI / 200, rad: 1, turn: 2 * Math.PI }[turn[2] ?? 'deg'];
        angle = Number.parseFloat(turn[1] ?? '180') * (unit ?? Math.PI / 180);
        args.shift();
      } else if (head.startsWith('to ')) {
        const w = box.right - box.left;
        const h = box.bottom - box.top;
        const dx = head.includes('right') ? 1 : head.includes('left') ? -1 : 0;
        const dy = head.includes('top') ? 1 : head.includes('bottom') ? -1 : 0;
        angle = dx && dy ? Math.atan2(dx * h, dy * w) : Math.atan2(dx, dy);
        args.shift();
      } else if (
        parsed[2] !== 'linear' &&
        !/^(rgba?|hsla?|oklch|oklab|lch|lab|hwb|color)\(|^#|^transparent/.test(head)
      ) {
        args.shift();
      }
      const stops: Array<{ alpha: number; at: number | null }> = [];
      const w = box.right - box.left;
      const h = box.bottom - box.top;
      const length = Math.abs(w * Math.sin(angle)) + Math.abs(h * Math.cos(angle)) || 1;
      for (const arg of args) {
        const colour = /^(?:[a-z-]+\([^)]*\)|#[0-9a-f]+|[a-z]+)/i.exec(arg)?.[0] ?? '';
        if (!colour) continue;
        const places: number[] = [];
        for (const place of arg.slice(colour.length).match(/calc\([^)]*\)|-?[\d.]+(?:%|px)/g) ?? []) {
          let at = 0;
          for (const term of place.matchAll(/([+-])?\s*([\d.]+)(%|px)/g)) {
            const value = Number.parseFloat(term[2] ?? '0') * (term[1] === '-' ? -1 : 1);
            at += term[3] === '%' ? value / 100 : value / length;
          }
          places.push(at);
        }
        if (places.length === 0) stops.push({ alpha: alphaOf(colour), at: null });
        for (const at of places) stops.push({ alpha: alphaOf(colour), at });
      }
      if (stops.length === 0) continue;
      const plain = size === 'auto' || size === 'auto auto' || size === '100% 100%' || size === 'cover';
      if (parsed[1] || parsed[2] !== 'linear' || !plain) {
        best = Math.max(best, Math.min(...stops.map((stop) => stop.alpha)));
        continue;
      }
      // Stops without a place are spread evenly between their neighbours, as the browser does.
      if (stops[0]!.at === null) stops[0]!.at = 0;
      if (stops[stops.length - 1]!.at === null) stops[stops.length - 1]!.at = 1;
      for (let i = 1; i < stops.length; i++) {
        if (stops[i]!.at !== null) {
          stops[i]!.at = Math.max(stops[i]!.at ?? 0, stops[i - 1]!.at ?? 0);
          continue;
        }
        let next = i;
        while (stops[next]!.at === null) next += 1;
        const from = stops[i - 1]!.at ?? 0;
        stops[i]!.at = from + ((stops[next]!.at ?? 1) - from) / (next - i + 1);
      }
      const t =
        0.5 +
        ((x - (box.left + box.right) / 2) * Math.sin(angle) -
          (y - (box.top + box.bottom) / 2) * Math.cos(angle)) /
          length;
      let alpha = stops[stops.length - 1]!.alpha;
      if (t <= (stops[0]!.at ?? 0)) alpha = stops[0]!.alpha;
      else
        for (let i = 1; i < stops.length; i++) {
          const from = stops[i - 1]!;
          const to = stops[i]!;
          if (t > (to.at ?? 1)) continue;
          const span = (to.at ?? 1) - (from.at ?? 0);
          alpha = span <= 0 ? to.alpha : from.alpha + ((to.alpha - from.alpha) * (t - (from.at ?? 0))) / span;
          break;
        }
      best = Math.max(best, alpha);
    }
    return best;
  };

  const contextOf = (el: Element): Context => {
    const known = contexts.get(el);
    if (known) return known;
    const parent = el.parentElement;
    const up: Context =
      parent && el !== de
        ? contextOf(parent)
        : {
            opacity: 1,
            hidden: false,
            srOnly: false,
            decoration: false,
            pan: false,
            optOut: false,
            pinned: false,
            inert: false,
            turn: 0,
          };
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    // (the old `clip` property is still how many screen-reader-only classes hide their text)
    const oldClip = style.getPropertyValue('clip');
    const clips =
      style.overflowX !== 'visible' || style.clipPath !== 'none' || (oldClip !== 'auto' && oldClip !== '');
    let turn = up.turn;
    const matrix = /^matrix(3d)?\(([^)]+)\)$/.exec(style.transform);
    if (matrix) {
      const m = (matrix[2] ?? '').split(',').map(Number);
      if (matrix[1]) {
        const tilted = [m[2], m[6], m[8], m[9]].some((v) => Math.abs(v ?? 0) > 0.001);
        turn = tilted ? Number.NaN : turn + Math.atan2(m[1] ?? 0, m[0] ?? 1);
      } else turn += Math.atan2(m[1] ?? 0, m[0] ?? 1);
    }
    if (style.rotate && style.rotate !== 'none') {
      const parts = style.rotate.trim().split(/\s+/);
      const last = parts[parts.length - 1] ?? '0';
      const unit = last.endsWith('rad') ? 1 : last.endsWith('turn') ? 2 * Math.PI : Math.PI / 180;
      turn = parts.length > 1 && parts[0] !== 'z' ? Number.NaN : turn + Number.parseFloat(last) * unit;
    }
    let decoration = up.decoration;
    if (el.getAttribute('aria-hidden') === 'true') {
      const twin = Array.from(parent?.children ?? []).some(
        (sibling) => sibling !== el && sibling.classList.contains('sr-only'),
      );
      decoration = up.decoration || !twin;
    }
    const own: Context = {
      opacity: up.opacity * Number.parseFloat(style.opacity || '1'),
      hidden: style.visibility === 'hidden' || style.visibility === 'collapse',
      srOnly: up.srOnly || (clips && (box.width <= 2 || box.height <= 2)),
      decoration,
      pan: up.pan || el.hasAttribute('data-pan'),
      optOut: up.optOut || el.hasAttribute('data-overlap'),
      pinned: up.pinned || style.position === 'fixed' || style.position === 'sticky',
      inert: up.inert || el.hasAttribute('inert'),
      turn,
    };
    contexts.set(el, own);
    return own;
  };

  /** How far the glyphs of this text really reach above and below the baseline, in the element's font. */
  const inkOf = (
    text: string,
    style: CSSStyleDeclaration,
  ): { up: number; down: number; fontUp: number; fontDown: number } => {
    const shown =
      style.textTransform === 'uppercase'
        ? text.toUpperCase()
        : style.textTransform === 'lowercase'
          ? text.toLowerCase()
          : text;
    const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const key = `${font}|${shown}`;
    const cached = inkCache.get(key);
    if (cached) return cached;
    let result = { up: 1, down: 0, fontUp: 1, fontDown: 0 };
    if (pen) {
      pen.font = font;
      const m = pen.measureText(shown);
      result = {
        up: m.actualBoundingBoxAscent,
        down: m.actualBoundingBoxDescent,
        fontUp: m.fontBoundingBoxAscent,
        fontDown: m.fontBoundingBoxDescent,
      };
    }
    inkCache.set(key, result);
    return result;
  };

  /** Every painted line of visible, real text that touches the viewport. */
  const linesInView = (): Line[] => {
    const vw = de.clientWidth;
    const vh = window.innerHeight;
    const lines: Line[] = [];
    const range = document.createRange();
    for (const el of document.querySelectorAll('body *')) {
      if (SKIP.has(el.tagName)) continue;
      let own = false;
      for (const node of el.childNodes) {
        if (node.nodeType === 3 && (node.textContent ?? '').trim().length > 0) {
          own = true;
          break;
        }
      }
      if (!own) continue;
      const outer = el.getBoundingClientRect();
      if (outer.width < 1 || outer.height < 1) continue;
      if (outer.bottom <= -200 || outer.top >= vh + 200 || outer.right <= -400 || outer.left >= vw + 400)
        continue;
      const context = contextOf(el);
      if (context.decoration || context.srOnly || context.hidden || context.pan || context.inert) continue;
      if (context.opacity < 0.5) continue;
      const style = getComputedStyle(el);
      const turned = Number.isNaN(context.turn) || Math.abs(Math.sin(context.turn)) > 0.01;
      let index = -1;
      for (const node of el.childNodes) {
        const text = (node.textContent ?? '').trim();
        if (node.nodeType !== 3 || !text) continue;
        range.selectNodeContents(node);
        for (const r of range.getClientRects()) {
          if (r.width < 2 || r.height < 2) continue;
          index += 1;
          if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
          const box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
          let ink: Box;
          if (!turned) {
            const m = inkOf(text, style);
            const scale = r.height / Math.max(1, m.fontUp + m.fontDown);
            const top = r.top + Math.max(0, m.fontUp - m.up) * scale;
            const bottom = r.bottom - Math.max(0, m.fontDown - m.down) * scale;
            ink = top + 2 < bottom ? { left: r.left, top, right: r.right, bottom } : box;
          } else {
            // Turned text: the rectangle is the box around a slanted line. Keep only its heart, which
            // is inside the real line whatever the angle.
            const size = Number.parseFloat(style.fontSize) || 16;
            const cx = (r.left + r.right) / 2;
            const cy = (r.top + r.bottom) / 2;
            const half = Math.min(r.width / 2, size);
            ink = { left: cx - half, right: cx + half, top: cy - size * 0.2, bottom: cy + size * 0.2 };
          }
          lines.push({ el, index, box, ink, turned });
        }
      }
    }
    return lines;
  };

  /** Whether a picture has paint at this point (a cut-out portrait is mostly empty box). */
  const pictureAlpha = (img: HTMLImageElement, x: number, y: number): number => {
    if (!img.complete || !img.naturalWidth) return 0;
    const src = img.currentSrc || img.src;
    let map = alphaMaps.get(src);
    const N = 96;
    if (map === undefined) {
      map = null;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = N;
        canvas.height = N;
        const g = canvas.getContext('2d', { willReadFrequently: true });
        if (g) {
          g.drawImage(img, 0, 0, N, N);
          map = g.getImageData(0, 0, N, N).data;
        }
      } catch {
        map = null;
      }
      alphaMaps.set(src, map);
    }
    if (!map) return 1;
    const r = img.getBoundingClientRect();
    const style = getComputedStyle(img);
    let w = r.width;
    let h = r.height;
    let left = r.left;
    let top = r.top;
    const ratio = img.naturalWidth / img.naturalHeight;
    if (style.objectFit === 'contain' || style.objectFit === 'cover') {
      const wider = r.width / r.height > ratio;
      const fitWidth = style.objectFit === 'contain' ? !wider : wider;
      w = fitWidth ? r.width : r.height * ratio;
      h = fitWidth ? r.width / ratio : r.height;
      const [px, py] = style.objectPosition
        .split(' ')
        .map((v) => (v.endsWith('%') ? Number.parseFloat(v) / 100 : 0.5));
      left = r.left + (r.width - w) * (px ?? 0.5);
      top = r.top + (r.height - h) * (py ?? 0.5);
    }
    const u = Math.floor(((x - left) / w) * N);
    const v = Math.floor(((y - top) / h) * N);
    if (u < 0 || v < 0 || u >= N || v >= N) return 0;
    return (map[(v * N + u) * 4 + 3] ?? 255) / 255;
  };

  /** A fill that hides what is behind it at this point, or a blur of it. */
  const solid = (style: CSSStyleDeclaration, opacity: number, box: Box, x: number, y: number): boolean => {
    if (opacity < 0.5) return false;
    const fill = Math.max(
      alphaOf(style.backgroundColor),
      imageAlpha(style.backgroundImage, style.backgroundSize, box, x, y),
    );
    if (fill * opacity >= 0.5) return true;
    return Boolean(style.backdropFilter) && style.backdropFilter !== 'none';
  };

  /** Whether an element puts something solid at this point: a fill, a picture, a blur of what is behind. */
  const paints = (el: Element, x: number, y: number): boolean => {
    const context = contextOf(el);
    if (context.opacity < 0.5) return false;
    const style = getComputedStyle(el);
    if (el instanceof HTMLImageElement) return pictureAlpha(el, x, y) * context.opacity >= 0.5;
    if (el instanceof HTMLVideoElement || el instanceof HTMLIFrameElement) return true;
    if (el instanceof SVGElement && !(el instanceof SVGSVGElement)) {
      const filled =
        style.fill !== 'none' && alphaOf(style.fill) * Number.parseFloat(style.fillOpacity || '1') >= 0.5;
      const stroked =
        style.stroke !== 'none' &&
        Number.parseFloat(style.strokeWidth || '0') >= 3 &&
        alphaOf(style.stroke) * Number.parseFloat(style.strokeOpacity || '1') >= 0.5;
      return filled || stroked;
    }
    const r = el.getBoundingClientRect();
    if (solid(style, context.opacity, r, x, y)) return true;
    // A ::before or ::after laid over the element (a glass panel, a card's fill) is hit as the element.
    if (style.position === 'static') return false;
    for (const pseudo of ['::before', '::after']) {
      const ps = getComputedStyle(el, pseudo);
      if (ps.content === 'none' || ps.display === 'none' || ps.visibility === 'hidden') continue;
      if (ps.position !== 'absolute' || ps.transform !== 'none') continue;
      const left = r.left + el.clientLeft + Number.parseFloat(ps.left);
      const top = r.top + el.clientTop + Number.parseFloat(ps.top);
      const box = {
        left,
        top,
        right: left + Number.parseFloat(ps.width),
        bottom: top + Number.parseFloat(ps.height),
      };
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) continue;
      if (solid(ps, context.opacity * Number.parseFloat(ps.opacity || '1'), box, x, y)) return true;
    }
    return false;
  };

  /** What a visitor gets at one point of a line: the text, nothing (clipped away), or something on top. */
  const hitAt = (el: Element, x: number, y: number): Hit => {
    if (x < 1 || y < 1 || x > de.clientWidth - 1 || y > window.innerHeight - 1) return { kind: 'off' };
    const stack = document.elementsFromPoint(x, y);
    const at = stack.findIndex((e) => e === el || el.contains(e));
    if (at < 0) return { kind: 'hidden' };
    for (const above of stack.slice(0, at)) {
      if (above.contains(el)) continue;
      if (!paints(above, x, y)) continue;
      const context = contextOf(above);
      if (context.optOut) return { kind: 'allowed' };
      return { kind: 'covered', by: above, pinned: context.pinned };
    }
    return { kind: 'clear' };
  };

  /** Why a point of a line is not painted: the nearest thing that clips it there. */
  const clipAt = (
    el: Element,
    x: number,
    y: number,
  ): { how: 'fine' | 'overflow' | 'clip-path' | 'unknown'; by: Element | null } => {
    let shaped: Element | null = null;
    for (let node: Element | null = el; node && node !== de; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (!shaped && style.clipPath !== 'none') shaped = node;
      const ox = style.overflowX;
      const oy = style.overflowY;
      if (ox === 'visible' && oy === 'visible') continue;
      const r = node.getBoundingClientRect();
      const outX = x < r.left || x > r.right;
      const outY = y < r.top || y > r.bottom;
      if (!(outX && ox !== 'visible') && !(outY && oy !== 'visible')) continue;
      // An ellipsis, a clamped paragraph and a box that scrolls all say so themselves.
      const clamp = style.getPropertyValue('-webkit-line-clamp');
      if (style.textOverflow === 'ellipsis' || (clamp && clamp !== 'none')) return { how: 'fine', by: node };
      if ((outX && (ox === 'auto' || ox === 'scroll')) || (outY && (oy === 'auto' || oy === 'scroll')))
        return { how: 'fine', by: node };
      return { how: 'overflow', by: node };
    }
    return shaped ? { how: 'clip-path', by: shaped } : { how: 'unknown', by: null };
  };

  /** The points of a line that get looked at: its middle, and near each end when the line is level. */
  const pointsOf = (line: Line): Array<[number, number]> => {
    const { ink } = line;
    const y = (ink.top + ink.bottom) / 2;
    const x = (ink.left + ink.right) / 2;
    if (line.turned) return [[x, y]];
    const inset = Math.min(6, (ink.right - ink.left) / 4);
    return [
      [x, y],
      [ink.left + inset, y],
      [ink.right - inset, y],
    ];
  };

  const withHits = <T>(run: () => T): T => {
    const style = document.createElement('style');
    style.textContent = '*{pointer-events:auto!important}';
    document.head.append(style);
    contexts = new Map();
    try {
      return run();
    } finally {
      style.remove();
    }
  };

  const byElement = (lines: Line[]): Map<Element, Line[]> => {
    const groups = new Map<Element, Line[]>();
    for (const line of lines) {
      const group = groups.get(line.el);
      if (group) group.push(line);
      else groups.set(line.el, [line]);
    }
    return groups;
  };

  /** Files what one reading says about one line: right here, or in doubt with the reason. */
  const note = (kind: Kind, el: Element, line: number, problem: string | null, looked: boolean): void => {
    let fine = good[kind].get(el);
    if (!problem) {
      if (!looked) return;
      if (!fine) good[kind].set(el, (fine = new Set()));
      fine.add(line);
      return;
    }
    if (fine?.has(line)) return;
    const y = window.scrollY;
    const known = doubt[kind].get(el);
    if (known) {
      known.from = Math.min(known.from, y);
      known.to = Math.max(known.to, y);
      known.lines.add(line);
      known.reasons.set(problem, (known.reasons.get(problem) ?? 0) + 1);
    } else doubt[kind].set(el, { reasons: new Map([[problem, 1]]), from: y, to: y, lines: new Set([line]) });
  };

  const readCut = (atTop: boolean): string[] => {
    const found = new Set<string>();
    const vw = de.clientWidth;
    const vh = window.innerHeight;
    const offEdge = new Map<Element, string>();
    // 1. The element's own box clips its text (certain), or the element runs off the side of the
    //    screen. That is certain at the top of the page, where nothing has moved yet; further down
    //    it is in doubt, because a line that slides away with the scroll was whole before it left.
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      if (SKIP.has(el.tagName)) continue;
      const hasText = Array.from(el.childNodes).some(
        (n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 1,
      );
      if (!hasText) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 2 || r.height <= 2 || r.bottom <= 0 || r.top >= vh) continue;
      const context = contextOf(el);
      if (context.decoration || context.srOnly || context.hidden || context.pan) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none') continue;
      const clips = style.overflowX === 'hidden' || style.overflowX === 'clip';
      if (clips && style.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 1) {
        found.add(`${label(el)} is ${el.scrollWidth - el.clientWidth}px wider than its box`);
        continue;
      }
      if (r.left < -1 || r.right > vw + 1) {
        const by = Math.round(Math.max(-r.left, r.right - vw));
        offEdge.set(el, `${label(el)} runs ${by}px off the edge of the screen`);
      }
    }
    const groups = byElement(linesInView());
    for (const el of offEdge.keys()) if (!groups.has(el)) groups.set(el, []);
    for (const [el, lines] of groups) {
      // 2. A part of a line is not painted: a clip-path or an ancestor's overflow has taken it. In
      //    doubt as well, because a reveal that follows the scroll looks the same until it is done.
      let anyPainted = false;
      for (const line of lines) {
        let problem: string | null = null;
        let painted = 0;
        for (const [x, y] of pointsOf(line)) {
          const hit = hitAt(el, x, y);
          if (hit.kind === 'off') continue;
          if (hit.kind !== 'hidden') {
            painted += 1;
            continue;
          }
          const clip = clipAt(el, x, y);
          if (problem || (clip.how !== 'overflow' && clip.how !== 'clip-path')) continue;
          const whose = !clip.by || clip.by === el ? 'its own' : `${name(clip.by)}'s`;
          problem = `${label(el)} is partly hidden by ${whose} ${clip.how}`;
        }
        if (painted > 0) anyPainted = true;
        note('cut', el, line.index, problem, painted > 0);
      }
      const off = offEdge.get(el) ?? null;
      if (off && atTop) found.add(off);
      else note('cut', el, -1, off, anyPainted);

      // 3. A line sticks out of the box that is drawn around it and does not clip: the link or button
      //    it labels, or the nearest box with a border or a fill (a tile, a chip, a card). Nothing is
      //    hidden, but the words lie on the frame or on whatever is next to it. Certain.
      if (contextOf(el).optOut) continue;
      for (const line of lines) {
        const { box, ink } = line;
        let frame: Element | null = null;
        for (let node: Element | null = el, level = 0; node && node !== document.body && level < 6; level++) {
          const style = getComputedStyle(node);
          if (style.display !== 'inline' && style.display !== 'contents') {
            const edged = ['Top', 'Right', 'Bottom', 'Left'].some(
              (side) =>
                Number.parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 &&
                alphaOf(style.getPropertyValue(`border-${side.toLowerCase()}-color`)) > 0.1,
            );
            if (node.matches(INTERACTIVE) || edged || alphaOf(style.backgroundColor) >= 0.5) {
              frame = node;
              break;
            }
            // A box that clips is the business of check 2, and a box placed by hand (a badge on a
            // corner) is meant to stand where it stands.
            if (style.overflowX !== 'visible' || style.position === 'absolute' || style.position === 'fixed')
              break;
          }
          node = node.parentElement;
        }
        if (!frame) continue;
        const r = frame.getBoundingClientRect();
        if (r.width <= 2) continue;
        const what = !frame.matches(INTERACTIVE)
          ? `the box drawn around it (${name(frame)})`
          : frame.tagName === 'A'
            ? 'the link it labels'
            : 'the button it labels';
        const wide = Math.max(r.left - box.left, box.right - r.right);
        const tall = line.turned ? 0 : Math.max(r.top - ink.top, ink.bottom - r.bottom);
        if (wide > 2) found.add(`${label(el)} is ${Math.round(wide)}px wider than ${what}`);
        else if (tall > 2 + (ink.bottom - ink.top) * 0.1)
          found.add(`${label(el)} is ${Math.round(tall)}px taller than ${what}`);
      }
    }
    return [...found].slice(0, 16);
  };

  const readCover = (atTop: boolean): string[] => {
    const found = new Set<string>();
    const lines = linesInView().filter((line) => !contextOf(line.el).optOut);
    const problems = new Map<Line, string>();
    const clear = new Set<Line>();

    // 1. Something solid lies on the middle or on an end of a line.
    for (const line of lines) {
      for (const [x, y] of pointsOf(line)) {
        const hit = hitAt(line.el, x, y);
        if (hit.kind === 'clear') clear.add(line);
        if (hit.kind === 'covered' && !problems.has(line))
          problems.set(line, `${label(line.el)} is covered by ${name(hit.by)}`);
      }
    }

    // 2. Two lines of text from different elements are drawn on each other.
    for (let i = 0; i < lines.length; i++) {
      const a = lines[i]!;
      for (let j = i + 1; j < lines.length; j++) {
        const b = lines[j]!;
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const w = Math.min(a.ink.right, b.ink.right) - Math.max(a.ink.left, b.ink.left);
        const h = Math.min(a.ink.bottom, b.ink.bottom) - Math.max(a.ink.top, b.ink.top);
        const least = Math.min(a.ink.bottom - a.ink.top, b.ink.bottom - b.ink.top);
        if (w <= 3 || h <= 3 || h <= least * 0.2) continue;
        // Both have to be painted where they meet: text under a solid header is covered, not mixed.
        const x = Math.max(a.ink.left, b.ink.left) + w / 2;
        const y = Math.max(a.ink.top, b.ink.top) + h / 2;
        if (hitAt(a.el, x, y).kind !== 'clear' || hitAt(b.el, x, y).kind !== 'clear') continue;
        const pair = [label(a.el), label(b.el)].sort().join(' overlaps ');
        if (!problems.has(a)) problems.set(a, pair);
        if (!problems.has(b)) problems.set(b, pair);
      }
    }

    // At the top of the page nothing has moved yet, so whatever is covered there is a fault. Further
    // down a header, a dock or a pinned scene passes over text, and scenes cross: in doubt until the
    // line has been seen clear at some scroll position.
    for (const line of lines) {
      const problem = problems.get(line) ?? null;
      if (problem && atTop) found.add(problem);
      else note('cover', line.el, line.index, problem, clear.has(line));
    }
    return [...found].slice(0, 16);
  };

  /** The elements with a line that was in doubt and has not been seen right anywhere. */
  const open = (kind: Kind): Doubt[] =>
    [...doubt[kind]]
      .filter(([el, entry]) => {
        if (!el.isConnected) return false;
        const fine = good[kind].get(el);
        return [...entry.lines].some((line) => !fine?.has(line));
      })
      .map(([, entry]) => entry);

  window.__probe = {
    read: (kind, atTop) => withHits(() => (kind === 'cut' ? readCut(atTop) : readCover(atTop))),
    revisit: (kind) => {
      const vh = window.innerHeight;
      const max = de.scrollHeight - vh;
      const step = Math.max(40, Math.round(vh * 0.2));
      const places = new Set<number>();
      for (const entry of open(kind)) {
        const from = Math.max(0, entry.from - vh * 0.8);
        const to = Math.min(max, entry.to + vh * 0.8);
        for (let y = Math.floor(from / step) * step; y <= to; y += step) places.add(Math.min(y, max));
      }
      const sorted = [...places].sort((a, b) => a - b);
      const stride = Math.ceil(sorted.length / 160);
      return sorted.filter((_, i) => i % stride === 0);
    },
    verdict: (kind) =>
      [
        ...new Set(
          open(kind).map((entry) => {
            // The reason seen most often: a header passes over a line once, the real cover is there every time.
            const [reason] = [...entry.reasons].sort((a, b) => b[1] - a[1])[0] ?? ['?'];
            return `${reason}, at every scroll position`;
          }),
        ),
      ].slice(0, 16),
  };
}

/**
 * Waits for what is still moving to stop: transitions and animations that end (the ones that loop for
 * ever are left alone), then a moment for scripted easing.
 */
export async function settle(page: Page): Promise<void> {
  await page
    .waitForFunction(
      () =>
        document.getAnimations().every((a) => {
          if (a.playState !== 'running' || !(a.timeline instanceof DocumentTimeline)) return true;
          const end = a.effect?.getComputedTiming().endTime;
          return typeof end !== 'number' || !Number.isFinite(end);
        }),
      null,
      { timeout: 2000 },
    )
    .catch(() => {});
  await page.waitForTimeout(350);
}

/** What the two text checks found: see cutOffText and overlappingText for what each list holds. */
export type TextFaults = { cutOff: string[]; overlapping: string[] };
const KINDS: Kind[] = ['cut', 'cover'];

/**
 * One reading of the page at its current scroll position. When it finds something it reads again once
 * the page has come to rest, and only what is there both times counts: a transition caught half way is
 * not a fault.
 */
async function reading(page: Page, kinds: Kind[], atTop: boolean): Promise<string[][]> {
  await page.evaluate(installProbe);
  const read = (): Promise<string[][]> =>
    page.evaluate(([list, top]) => list.map((kind) => window.__probe!.read(kind, top)), [
      kinds,
      atTop,
    ] as const);
  const first = await read();
  if (first.every((list) => list.length === 0)) return first;
  await settle(page);
  const second = await read();
  return first.map((list, i) => list.filter((item) => second[i]?.includes(item)));
}

/**
 * Text that is cut off at the current scroll position, for certain:
 * - a label wider than the box that clips it;
 * - a line that sticks out of the box drawn around it when that box does not clip: the link or button
 *   it labels, or the nearest box with a border or a fill. The words then lie on the frame or on
 *   whatever is next to it.
 * - with `atTop`, text that runs off the left or right edge of the screen.
 * Two more kinds are remembered and only reported by textFaults, because a scene that plays with the
 * scroll passes through them: text that runs off the edge once the page has scrolled, and a line that
 * is partly not painted because a clip-path or an ancestor's overflow removes it. They are faults when
 * the line is not whole at any scroll position.
 * See installProbe for what counts as text and for the opt-outs.
 */
export async function cutOffText(page: Page, atTop = false): Promise<string[]> {
  return (await reading(page, ['cut'], atTop))[0] ?? [];
}

/**
 * Text that cannot be read because something is on it, at the current scroll position:
 * - two lines of text from different elements drawn on each other (their glyph boxes share more than
 *   3 px each way and more than a fifth of the smaller line's height, and both are painted there);
 * - a line with something solid on its middle or on either end: a filled box, a picture, a drawn
 *   shape, a blurred panel. An element's own ancestors and descendants never count.
 * With `atTop` every such line is returned: nothing has moved yet, so it is a fault. Without it they
 * are only remembered, because further down a header, a dock or a pinned scene passes over text and
 * scenes cross; textFaults reports the lines that were not clear at any scroll position (the footer's
 * last line under a dock, a title that always has a sticker on it).
 */
export async function overlappingText(page: Page, atTop: boolean): Promise<string[]> {
  return (await reading(page, ['cover'], atTop))[0] ?? [];
}

/**
 * Both text checks over the whole page in one pass: a reading at the top, one at every step of the
 * scroll, then a slower pass around every line that was in doubt. Returns the certain faults plus the
 * lines that were not seen right at any scroll position.
 */
export async function textFaults(page: Page): Promise<TextFaults> {
  const found = KINDS.map(() => new Set<string>());
  const keep = (lists: string[][]): void =>
    lists.forEach((list, i) => list.forEach((item) => found[i]?.add(item)));
  keep(await reading(page, KINDS, true));
  await scrollThrough(page, async () => keep(await reading(page, KINDS, false)));
  const places = await page.evaluate(
    (kinds) => [...new Set(kinds.flatMap((kind) => window.__probe!.revisit(kind)))].sort((a, b) => a - b),
    KINDS,
  );
  for (const top of places) {
    await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), top);
    await page.waitForTimeout(160);
    const left = await page.evaluate((kinds) => {
      for (const kind of kinds) window.__probe!.read(kind, false);
      return kinds.reduce((total, kind) => total + window.__probe!.verdict(kind).length, 0);
    }, KINDS);
    if (left === 0) break;
  }
  keep(await page.evaluate((kinds) => kinds.map((kind) => window.__probe!.verdict(kind)), KINDS));
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  return { cutOff: [...(found[0] ?? [])], overlapping: [...(found[1] ?? [])] };
}
