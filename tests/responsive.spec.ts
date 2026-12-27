import { expect, test } from '@playwright/test';
import { CV_LINK, SCREENS, WIDTHS, heightFor, openHome, scrollThrough, textFaults } from './helpers';

/**
 * Every design, on every screen in SCREENS: phones upright and on their side, tablets, laptops,
 * desktops. Each screen gets the same five tests.
 */
for (const screen of SCREENS) {
  test.describe(`${screen.name} (${screen.width}x${screen.height})`, () => {
    test.use({
      viewport: { width: screen.width, height: screen.height },
      hasTouch: screen.touch,
      isMobile: screen.mobile,
    });

    test('nothing is wider than the screen, at any scroll position', async ({ page }) => {
      await openHome(page);
      const overflow = (): Promise<number> =>
        page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(await overflow(), 'horizontal overflow at the top').toBeLessThanOrEqual(0);
      await scrollThrough(page, async () => {
        expect(await overflow(), 'horizontal overflow while scrolling').toBeLessThanOrEqual(0);
      });
    });

    // One pass over the page for both lists (see textFaults): the scroll is the slow part.
    test('no text is cut off, on other text or under another element', async ({ page }) => {
      await openHome(page);
      const faults = await textFaults(page);
      expect.soft(faults.cutOff, 'text that is cut off').toEqual([]);
      expect.soft(faults.overlapping, 'text on other text or under another element').toEqual([]);
    });

    test('no text is smaller than 12px', async ({ page }) => {
      await openHome(page);
      const tiny = await page.evaluate(() => {
        const found: string[] = [];
        for (const el of document.querySelectorAll('body *')) {
          const hasText = Array.from(el.childNodes).some(
            (n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 1,
          );
          if (!hasText || el.closest('[aria-hidden="true"]')) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 1 || r.height < 1) continue;
          const size = Number.parseFloat(getComputedStyle(el).fontSize);
          if (size < 12)
            found.push(
              `${el.tagName.toLowerCase()} ${size}px "${(el.textContent ?? '').trim().slice(0, 30)}"`,
            );
        }
        return found;
      });
      expect(tiny).toEqual([]);
    });

    if (screen.touch) {
      test('every tap target is at least 44 by 44 px', async ({ page }) => {
        await openHome(page);
        const small = await page.evaluate(() => {
          const found: string[] = [];
          const selector =
            'a[href], button, input, select, textarea, summary, [role="button"], [role="switch"]';
          for (const el of document.querySelectorAll(selector)) {
            const style = getComputedStyle(el);
            // Links that sit inside a sentence are exempt, as in WCAG 2.5.8.
            if (style.display === 'inline' || style.visibility === 'hidden') continue;
            const r = el.getBoundingClientRect();
            if (r.width < 1 || r.height < 1) continue;
            if (el.classList.contains('skip-link')) continue;
            if (r.width < 43.5 || r.height < 43.5) {
              found.push(
                `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`,
              );
            }
          }
          return found;
        });
        expect(small).toEqual([]);
      });
    }

    test('the first screen shows the name, the headline and a way to get the CV', async ({ page }) => {
      await openHome(page);
      const state = await page.evaluate((cvSelector) => {
        const vw = document.documentElement.clientWidth;
        const vh = window.innerHeight;
        const opacityOf = (el: Element): number => {
          let opacity = 1;
          for (
            let node: Element | null = el;
            node && node !== document.documentElement;
            node = node.parentElement
          )
            opacity *= Number.parseFloat(getComputedStyle(node).opacity);
          return opacity;
        };
        const inView = (el: Element): boolean => {
          const r = el.getBoundingClientRect();
          return (
            r.width > 0 &&
            r.height > 0 &&
            r.top >= -1 &&
            r.bottom <= vh + 1 &&
            r.left >= -1 &&
            r.right <= vw + 1 &&
            getComputedStyle(el).visibility !== 'hidden' &&
            opacityOf(el) > 0.5
          );
        };
        const h1 = document.querySelector('h1');
        const h1Box = h1?.getBoundingClientRect();
        // The name can be the full name or its short form; either has to be readable.
        const name = Array.from(document.querySelectorAll('header *, main *')).some(
          (el) =>
            !el.closest('[aria-hidden="true"]') &&
            Array.from(el.childNodes).some((n) => n.nodeType === 3 && /Arulraj/.test(n.textContent ?? '')) &&
            inView(el),
        );
        return {
          name,
          cv: Array.from(document.querySelectorAll(cvSelector)).some(inView),
          h1Top: h1Box ? Math.round(h1Box.top) : null,
          h1Bottom: h1Box ? Math.round(h1Box.bottom) : null,
          h1Visible: h1 ? getComputedStyle(h1).visibility !== 'hidden' && opacityOf(h1) > 0.5 : false,
          vh,
        };
      }, CV_LINK);

      expect(state.name, 'the name is readable in the first screen').toBe(true);
      expect(state.cv, 'a CV link is fully inside the first screen').toBe(true);
      expect(state.h1Visible, 'the headline is visible').toBe(true);
      expect(state.h1Top, 'the headline has a position').not.toBeNull();
      if (screen.firstScreen === 'all') {
        expect(state.h1Top!, 'the headline starts inside the first screen').toBeGreaterThanOrEqual(0);
        expect(state.h1Bottom!, `the whole headline fits in the first ${state.vh}px`).toBeLessThanOrEqual(
          state.vh + 1,
        );
      } else {
        // Very small or very short screens: at least the first line of the headline shows.
        expect(state.h1Top!, 'the headline starts inside the first screen').toBeLessThanOrEqual(
          state.vh - 40,
        );
      }
    });
  });
}

test('the headline never gets smaller as the screen gets wider', async ({ browser }) => {
  const sizes: number[] = [];
  for (const width of WIDTHS) {
    const context = await browser.newContext({ viewport: { width, height: heightFor(width) } });
    const page = await context.newPage();
    await page.goto('/', { waitUntil: 'load' });
    sizes.push(await page.locator('h1').evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize)));
    await context.close();
  }
  for (let i = 1; i < sizes.length; i++) {
    expect(
      sizes[i],
      `h1 at ${WIDTHS[i]}px (${sizes[i]}px) vs ${WIDTHS[i - 1]}px (${sizes[i - 1]}px)`,
    ).toBeGreaterThanOrEqual(sizes[i - 1]! - 0.5);
  }
});
