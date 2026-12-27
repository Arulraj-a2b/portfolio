/*
 * Cinematic scroll: the few things CSS cannot know on its own.
 * Everything else is driven by the motion kit (--p, --pin, --mx, --my) and plain CSS.
 * None of this is needed to read the page: it runs under reduced motion too, where it only
 * marks the current scene in the navigation and looks after the phone menu.
 */
const doc = document;
const root = doc.documentElement;
const all = <T extends Element = HTMLElement>(selector: string): T[] =>
  Array.from(doc.querySelectorAll<T>(selector));

/* 1. Stacked chapter cards (tall screens). A card taller than the screen must scroll to its end
      before it sticks, so each card reports its own height and the CSS turns that into the offset. */
const cards = all('.chapter__card');
if (cards.length && 'ResizeObserver' in window) {
  const sizes = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const card = entry.target as HTMLElement;
      card.style.setProperty('--h', `${Math.ceil(card.offsetHeight)}px`);
    }
  });
  for (const card of cards) sizes.observe(card);
}

/* 2. The navigation marks the scene that is on screen. Later scenes slide over earlier ones,
      so when two overlap the later one wins. */
type Scene = { el: Element; links: HTMLAnchorElement[]; on: boolean };
const links = all<HTMLAnchorElement>('.nav a[href^="#"], .menu__panel a[href^="#"]');
const scenes: Scene[] = all('main > section').map((el) => ({
  el,
  links: el.id ? links.filter((link) => link.getAttribute('href') === `#${el.id}`) : [],
  on: false,
}));
if (links.length && scenes.length && 'IntersectionObserver' in window) {
  const watch = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const scene = scenes.find((item) => item.el === entry.target);
        if (scene) scene.on = entry.isIntersecting;
      }
      let active: Scene | undefined;
      for (const scene of scenes) if (scene.on) active = scene;
      for (const link of links) {
        if (active?.links.includes(link)) link.setAttribute('aria-current', 'true');
        else link.removeAttribute('aria-current');
      }
    },
    { rootMargin: '-50% 0px -49% 0px' },
  );
  for (const scene of scenes) watch.observe(scene.el);
}

/* 3. Looping decoration is paused while its scene is off screen. */
const live = all('[data-live]');
if (live.length && 'IntersectionObserver' in window) {
  const watch = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) entry.target.classList.toggle('is-off', !entry.isIntersecting);
    },
    { rootMargin: '15% 0px' },
  );
  for (const el of live) watch.observe(el);
}

/* 4. The phone menu is a <details>, so it opens without this script. With it, the menu closes when a
      link is chosen or Escape is pressed, and the page behind it does not scroll while it is open. */
const menu = doc.querySelector<HTMLDetailsElement>('.menu');
if (menu) {
  const button = menu.querySelector<HTMLElement>('summary');
  const close = (returnFocus: boolean): void => {
    if (!menu.open) return;
    menu.open = false;
    if (returnFocus) button?.focus();
  };
  menu.addEventListener('toggle', () => root.classList.toggle('menu-open', menu.open));
  menu.addEventListener('click', (event) => {
    if (event.target instanceof Element && event.target.closest('a')) close(false);
  });
  // Focus that lands outside the menu closes it, so the keyboard never ends up behind the open panel.
  // (Listening for where focus arrives, not where it leaves: a tap does not always move focus, and the
  // menu must still be there when the tap's click reaches the link.)
  doc.addEventListener('focusin', (event) => {
    if (event.target instanceof Node && !menu.contains(event.target)) close(false);
  });
  doc.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close(true);
  });
  // When the screen grows to where the navigation takes over from the menu, the menu is gone: close it.
  window.addEventListener('resize', () => {
    if (menu.open && button && button.offsetParent === null) close(false);
  });
}

/* 5. Keyboard focus is never left out of sight. The title card stays pinned while later content slides
      over it, so a browser counts its two buttons as on screen and does not scroll to them. When one of
      them takes keyboard focus while something lies on top of it, the page returns to the top, where the
      card is clear. A pointer click is left alone: it can only land on a button that is in view. */
const hero = doc.getElementById('top');
if (hero) {
  hero.addEventListener('focusin', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement) || !target.matches(':focus-visible')) return;
    const box = target.getBoundingClientRect();
    const y = box.top + box.height / 2;
    const clear = [0.2, 0.5, 0.8].every((share) => {
      const onTop = doc.elementFromPoint(box.left + box.width * share, y);
      return onTop !== null && target.contains(onTop);
    });
    if (!clear) window.scrollTo({ top: 0 });
  });
}

export {};
