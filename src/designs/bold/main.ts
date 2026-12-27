/**
 * Bold: small extras on top of the shared kit (src/scripts/kit.ts).
 *
 * The page is complete without this file. Two things here are not motion and run for everyone: closing
 * the phone menu (after a choice, or when focus leaves it), and marking the section in view in the
 * navigation. Everything else runs only while the kit is running, so not under reduced motion.
 */

const win = window;
const doc = document;
const root = doc.documentElement;
const all = (selector: string, scope: ParentNode = doc): HTMLElement[] =>
  Array.from(scope.querySelectorAll<HTMLElement>(selector));

/* ------------------------------- menu: close after a choice, or when focus leaves */

const menu = doc.getElementById('menu');
if (menu && typeof menu.hidePopover === 'function') {
  menu.addEventListener('click', (event) => {
    if (!(event.target instanceof Element) || !event.target.closest('a')) return;
    try {
      menu.hidePopover();
    } catch {
      /* the list is not open as a popover on wide screens: nothing to close */
    }
  });
  // Tabbing on past the last link closes the menu: focus never walks through a page the menu covers.
  doc.addEventListener('focusin', (event) => {
    if (!(event.target instanceof Element) || event.target.closest('.nav')) return;
    if (menu.matches(':popover-open')) menu.hidePopover();
  });
}

/* ------------------------------------------- nav: mark the section in view */

// It is a state, not a motion: it also runs when motion is reduced.
if ('IntersectionObserver' in win) {
  const links = new Map<string, HTMLElement>();
  for (const link of all('.nav__list a')) links.set((link.getAttribute('href') ?? '').slice(1), link);
  let current: HTMLElement | null = null;
  // A hairline across the middle of the screen: whichever section it crosses is the current one.
  const spy = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const link = links.get(entry.target.id);
        if (!link) continue;
        if (entry.isIntersecting) {
          if (current && current !== link) current.removeAttribute('aria-current');
          current = link;
          link.setAttribute('aria-current', 'true');
        } else if (current === link) {
          link.removeAttribute('aria-current');
          current = null;
        }
      }
    },
    { rootMargin: '-50% 0px -50% 0px' },
  );
  for (const id of links.keys()) {
    const section = id ? doc.getElementById(id) : null;
    if (section) spy.observe(section);
  }
}

function enhance(): void {
  const hasObserver = 'IntersectionObserver' in win;

  /* ---------------------------------------------------------- scrolled flag */
  // Reveal targets are only hidden once the page has left the top, so a page that is never scrolled
  // (or is back at the top) always shows everything.
  let ticking = false;
  const flag = (): void => {
    ticking = false;
    root.classList.toggle('is-scrolled', win.scrollY > 6);
  };
  win.addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      win.requestAnimationFrame(flag);
    },
    { passive: true },
  );
  flag();

  /* --------------------------------------------------------------- count-up */
  // Only the decorative twin of a number counts. The real value sits next to it for assistive
  // technology and never changes.
  const count = (scope: HTMLElement): void => {
    for (const el of all('[data-n]', scope)) {
      const final = el.textContent ?? '';
      const match = /^(\D*)(\d+)(.*)$/.exec(final.trim());
      if (!match) continue;
      const prefix = match[1] ?? '';
      const end = Number.parseInt(match[2] ?? '0', 10);
      const suffix = match[3] ?? '';
      const started = win.performance.now();
      const step = (now: number): void => {
        const k = Math.min(1, Math.max(0, (now - started) / 520));
        el.textContent = k < 1 ? prefix + Math.round(end * (1 - Math.pow(1 - k, 3))) + suffix : final;
        if (k < 1) win.requestAnimationFrame(step);
      };
      step(started);
    }
  };

  /* ---------------------------------------------------------------- reveals */
  const waiting: HTMLElement[] = [];
  for (const el of all('[data-reveal]')) {
    // Already on screen (or above it) when the page starts: shown without a show.
    if (el.getBoundingClientRect().top < win.innerHeight) el.classList.add('is-in', 'is-seen');
    else waiting.push(el);
  }
  if (hasObserver) {
    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          reveal.unobserve(entry.target);
          entry.target.classList.add('is-in');
          count(entry.target as HTMLElement);
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.01 },
    );
    for (const el of waiting) reveal.observe(el);
  } else {
    for (const el of waiting) el.classList.add('is-in', 'is-seen');
  }

  if (hasObserver) {
    /* ------------------- looping animations rest while their section is away */
    const rest = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) entry.target.classList.toggle('is-away', !entry.isIntersecting);
      },
      { rootMargin: '120px 0px 120px 0px' },
    );
    for (const el of all('[data-scene], .site-footer')) rest.observe(el);
  }

  /* ----------------------------- clicking the portrait plays the pop again */
  const stage = doc.querySelector<HTMLElement>('.stage');
  const portrait = doc.querySelector<HTMLElement>('.pop');
  if (stage && portrait) {
    portrait.addEventListener('click', () => {
      stage.classList.add('is-replay');
      void stage.offsetWidth; // restart the CSS animations
      stage.classList.remove('is-replay');
    });
  }

  /* ------------------ stickers can be picked up with a mouse, inside the stage */
  if (stage && win.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    const home = (el: HTMLElement): void => {
      el.classList.add('is-homing');
      el.style.removeProperty('--dx');
      el.style.removeProperty('--dy');
      win.setTimeout(() => el.classList.remove('is-homing'), 500);
    };
    const resets: Array<() => void> = [];
    for (const el of all('.sticker', stage)) {
      let held = false;
      let x = 0;
      let y = 0;
      let startX = 0;
      let startY = 0;
      // How far the sticker may travel from where it is now, so it stays on the stage.
      let limit = { left: 0, right: 0, up: 0, down: 0 };
      el.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        const box = stage.getBoundingClientRect();
        const own = el.getBoundingClientRect();
        const slack = box.width * 0.08;
        limit = {
          left: x - Math.max(0, own.left - (box.left - slack)),
          right: x + Math.max(0, box.right + slack - own.right),
          up: y - Math.max(0, own.top - (box.top - slack)),
          down: y + Math.max(0, box.bottom + slack - own.bottom),
        };
        held = true;
        startX = event.clientX - x;
        startY = event.clientY - y;
        el.classList.remove('is-homing');
        el.classList.add('is-held');
        try {
          el.setPointerCapture(event.pointerId);
        } catch {
          /* capture is a nicety */
        }
        event.preventDefault();
      });
      el.addEventListener('pointermove', (event) => {
        if (!held) return;
        x = Math.min(limit.right, Math.max(limit.left, event.clientX - startX));
        y = Math.min(limit.down, Math.max(limit.up, event.clientY - startY));
        el.style.setProperty('--dx', `${x.toFixed(1)}px`);
        el.style.setProperty('--dy', `${y.toFixed(1)}px`);
      });
      const drop = (): void => {
        held = false;
        el.classList.remove('is-held');
      };
      el.addEventListener('pointerup', drop);
      el.addEventListener('pointercancel', drop);
      // A double click puts the sticker back where it was printed.
      const reset = (): void => {
        if (!x && !y) return;
        x = 0;
        y = 0;
        home(el);
      };
      el.addEventListener('dblclick', reset);
      resets.push(reset);
    }
    // Escape puts all of them back.
    doc.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') for (const reset of resets) reset();
    });
  }
}

if (root.classList.contains('kit-on')) enhance();

export {};
