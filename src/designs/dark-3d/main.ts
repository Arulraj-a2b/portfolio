/**
 * Page script for "Dark, glow and 3D". Everything here is an enhancement: the page is complete and
 * readable without this file, and under reduced motion only the two navigation helpers run.
 *
 *  1. Marks the section being read in the navigation.
 *  2. Phones: tucks the bottom dock away while the hero or the contact card is on screen.
 *  3. Plays a one-off entrance on blocks as they first near the screen (nothing is hidden beforehand).
 *  4. Pauses the looping animations of every block that is off screen.
 *  5. Fills the experience line to the reading position and lights each node as it passes.
 *  6. Moves the light on the glass cards near the pointer (fine pointers only).
 *  7. Counts the numbers up, quickly, the first time they are seen.
 *  8. Tells each pinned work card how tall the card before it is, so the styles know when they meet.
 */
const win = window;
const doc = document;
const root = doc.documentElement;

/** The kit is running, so motion is allowed. */
const motion = root.classList.contains('kit-on');
const hasObserver = 'IntersectionObserver' in win;
const finePointer = win.matchMedia('(hover: hover) and (pointer: fine)').matches;

const all = (selector: string, scope: ParentNode = doc): HTMLElement[] =>
  Array.from(scope.querySelectorAll<HTMLElement>(selector));
const clamp01 = (value: number): number => (value < 0 ? 0 : value > 1 ? 1 : value);

/* 1 ── current section in the navigation ------------------------------------ */

function initNavigation(): void {
  if (!hasObserver) return;
  const links = new Map<string, HTMLElement>();
  for (const link of all('.nav__link')) {
    const id = (link.getAttribute('href') ?? '').slice(1);
    if (id) links.set(id, link);
  }
  let current: string | null = null;
  const mark = (id: string | null): void => {
    if (id === current) return;
    if (current) links.get(current)?.removeAttribute('aria-current');
    current = id;
    if (id) links.get(id)?.setAttribute('aria-current', 'true');
  };
  const spy = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const id = entry.target.id;
        if (entry.isIntersecting) mark(id);
        else if (id === current) mark(null);
      }
    },
    { rootMargin: '-45% 0px -54% 0px' },
  );
  for (const id of links.keys()) {
    const section = doc.getElementById(id);
    if (section) spy.observe(section);
  }
}

/* 2 ── the phone dock keeps out of the way of the first and the last screen --- */

function initDock(): void {
  const first = doc.querySelector('.hero__cta');
  const last = doc.querySelector('.panel');
  if (!hasObserver || !first) return;
  let atStart = true;
  let atEnd = false;
  const apply = (): void => {
    root.classList.toggle('dock-away', atStart || atEnd);
  };
  // The observed area runs on far past one edge of the screen, so each answer is a plain "has this
  // passed that edge yet" and stays right after a jump (an anchor link, a restored scroll position).
  const FAR = '100000px';
  new IntersectionObserver(
    (entries) => {
      const entry = entries[entries.length - 1];
      if (!entry) return;
      // Away until the hero buttons have scrolled out through the top of the screen.
      atStart = entry.isIntersecting;
      apply();
    },
    { rootMargin: `0px 0px ${FAR} 0px` },
  ).observe(first);
  if (last) {
    new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        // Away again once the contact card has come well into the screen, and for the footer after it.
        atEnd = entry.isIntersecting;
        apply();
      },
      { rootMargin: `${FAR} 0px -18% 0px` },
    ).observe(last);
  }
  apply();
}

/* 3 ── entrances ------------------------------------------------------------- */

function initEntrances(): void {
  const viewport = win.innerHeight;
  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in');
        seen.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px 6% 0px' },
  );
  for (const el of all('[data-reveal]')) {
    // Anything already on the first screen stays exactly as it was painted.
    if (el.getBoundingClientRect().top < viewport * 1.04) continue;
    seen.observe(el);
  }
}

/* 4 ── nothing loops while it is off screen ----------------------------------- */

function initPausing(): void {
  const watch = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) entry.target.toggleAttribute('data-paused', !entry.isIntersecting);
    },
    { rootMargin: '160px 0px' },
  );
  for (const el of all('[data-anim]')) watch.observe(el);
}

/* 5 ── the experience line ---------------------------------------------------- */

function initTimeline(): void {
  const timeline = doc.querySelector<HTMLElement>('.timeline');
  const track = timeline?.querySelector<HTMLElement>('.timeline__track');
  if (!timeline || !track) return;
  const items = all('.tl-item', timeline);
  /** The light sits at 56% of the screen height. */
  const HEAD = 0.56;
  let marks: number[] = [];
  let near = true;
  let frame = 0;

  const paint = (): void => {
    frame = 0;
    const box = track.getBoundingClientRect();
    if (!box.height) return;
    const fill = clamp01((win.innerHeight * HEAD - box.top) / box.height);
    track.style.setProperty('--fill', fill.toFixed(4));
    items.forEach((item, i) => {
      item.classList.toggle('is-lit', fill >= (marks[i] ?? 0) - 0.004);
    });
  };
  const kick = (): void => {
    if (near && !frame) frame = win.requestAnimationFrame(paint);
  };
  /** Where each node sits along the line, 0 to 1. Offsets, not rectangles: entrances move the boxes. */
  const measure = (): void => {
    const length = track.offsetHeight;
    if (!length) return;
    marks = items.map((item) => {
      const node = item.querySelector<HTMLElement>('.role__node');
      if (!node) return 0;
      return (item.offsetTop + node.offsetTop + node.offsetHeight / 2 - track.offsetTop) / length;
    });
    paint();
  };

  measure();
  if ('ResizeObserver' in win) new ResizeObserver(measure).observe(timeline);
  new IntersectionObserver(
    (entries) => {
      near = entries[entries.length - 1]?.isIntersecting ?? true;
      kick();
    },
    { rootMargin: '240px 0px' },
  ).observe(timeline);
  win.addEventListener('scroll', kick, { passive: true });
  win.addEventListener('resize', measure);
  win.addEventListener('load', measure);
}

/* 6 ── light on the glass ----------------------------------------------------- */

function initGlass(): void {
  type Card = { el: HTMLElement; lights: HTMLElement[]; deco: HTMLElement | null; lit: boolean };
  /** How far outside a card the pointer still lights its edge (the light's radius). */
  const REACH = 240;
  const cards = new Map<Element, Card>();
  for (const el of all('.glass, .panel')) {
    cards.set(el, {
      el,
      lights: all(':scope > .glass__edge, :scope > .glass__spot, :scope > .panel__fill > .panel__spot', el),
      deco: el.querySelector<HTMLElement>(':scope > .case__deco'),
      lit: false,
    });
  }
  const visible = new Set<Card>();
  let x = 0;
  let y = 0;
  let inside = false;
  let frame = 0;

  const paint = (): void => {
    frame = 0;
    // Read every box first, then write, so the browser lays the page out once.
    const boxes = Array.from(visible, (card) => ({ card, box: card.el.getBoundingClientRect() }));
    for (const { card, box } of boxes) {
      const near =
        inside &&
        x > box.left - REACH &&
        x < box.right + REACH &&
        y > box.top - REACH &&
        y < box.bottom + REACH;
      if (near) {
        const gx = `${(x - box.left).toFixed(1)}px`;
        const gy = `${(y - box.top).toFixed(1)}px`;
        for (const light of card.lights) {
          light.style.setProperty('--gx', gx);
          light.style.setProperty('--gy', gy);
        }
        if (card.deco && box.width && box.height) {
          card.deco.style.setProperty('--dx', (clamp01((x - box.left) / box.width) - 0.5).toFixed(3));
          card.deco.style.setProperty('--dy', (clamp01((y - box.top) / box.height) - 0.5).toFixed(3));
        }
      }
      if (near !== card.lit) {
        card.lit = near;
        card.el.classList.toggle('is-lit', near);
      }
    }
  };
  const kick = (): void => {
    if (!frame) frame = win.requestAnimationFrame(paint);
  };

  const watch = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const card = cards.get(entry.target);
      if (!card) continue;
      if (entry.isIntersecting) {
        visible.add(card);
      } else {
        visible.delete(card);
        if (card.lit) {
          card.lit = false;
          card.el.classList.remove('is-lit');
        }
      }
    }
    if (inside) kick();
  });
  for (const card of cards.values()) watch.observe(card.el);

  win.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType === 'touch') return;
      x = event.clientX;
      y = event.clientY;
      inside = true;
      kick();
    },
    { passive: true },
  );
  root.addEventListener('pointerleave', () => {
    inside = false;
    kick();
  });
  win.addEventListener(
    'scroll',
    () => {
      if (inside) kick();
    },
    { passive: true },
  );
}

/* 7 ── numbers ---------------------------------------------------------------- */

function initTallies(): void {
  /** Short on purpose: long enough to read as motion, too short to read a wrong figure. */
  const DURATION = 520;
  const run = (el: HTMLElement): void => {
    const written = el.textContent ?? '';
    // One run of digits, or it stays as it is written: "1,460" would count up as "0,460".
    const parts = /^(\D*)(\d+)(\D*)$/.exec(written.trim());
    if (!parts) return;
    const prefix = parts[1] ?? '';
    const end = Number.parseInt(parts[2] ?? '0', 10);
    const suffix = parts[3] ?? '';
    // The figure keeps its finished width while it counts, so a label beside it never moves.
    el.style.minWidth = `${el.getBoundingClientRect().width.toFixed(2)}px`;
    const start = win.performance.now();
    const step = (now: number): void => {
      const k = clamp01((now - start) / DURATION);
      if (k >= 1) {
        // Always finish on exactly what the page says.
        el.textContent = written;
        el.style.minWidth = '';
        return;
      }
      el.textContent = `${prefix}${Math.round(end * (1 - Math.pow(1 - k, 3)))}${suffix}`;
      win.requestAnimationFrame(step);
    };
    win.requestAnimationFrame(step);
  };
  const watch = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        watch.unobserve(entry.target);
        run(entry.target as HTMLElement);
      }
    },
    { threshold: 0.6 },
  );
  for (const el of all('[data-tally]')) watch.observe(el);
}

/* 8 ── the pinned work cards --------------------------------------------------- */

function initStack(): void {
  const items = all('.cases__item');
  if (items.length < 2 || !('ResizeObserver' in win)) return;
  // The styles start a card's fade when the next card's top edge reaches its bottom edge, and for that
  // they need its height (--prev on the next card). Heights only change when the layout does.
  const measure = (): void => {
    const heights = items.map((item) => item.offsetHeight);
    items.forEach((item, i) => {
      if (i > 0) item.style.setProperty('--prev', `${heights[i - 1] ?? 0}px`);
    });
  };
  const watch = new ResizeObserver(measure);
  for (const item of items) watch.observe(item);
}

/* ── boot ------------------------------------------------------------------- */

initNavigation();
initDock();
if (motion && hasObserver) {
  initEntrances();
  initPausing();
  initTimeline();
  initTallies();
  initStack();
  if (finePointer) initGlass();
}

export {};
