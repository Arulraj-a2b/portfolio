import { expect, test } from '@playwright/test';
import { invisibleTextInView, openHome, scrollThrough } from './helpers';

test.describe('reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' }, viewport: { width: 1440, height: 900 } });

  test('nothing animates and the layout is finished', async ({ page }) => {
    await openHome(page);
    await expect(page.locator('html')).toHaveClass(/kit-reduced/);
    const running = await page.evaluate(
      () => document.getAnimations().filter((a) => a.playState === 'running').length,
    );
    expect(running, 'running animations').toBe(0);
    await expect(page.locator('canvas')).toHaveCount(0);

    const hidden = new Set<string>(await invisibleTextInView(page));
    await scrollThrough(page, async () => {
      for (const item of await invisibleTextInView(page)) hidden.add(item);
    });
    expect([...hidden], 'text that stays invisible under reduced motion').toEqual([]);
  });
});

test.describe('with motion', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('first-screen content is visible within a second of the document arriving', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);
    expect(await invisibleTextInView(page), 'first-screen text still invisible after 1 s').toEqual([]);
  });

  test('the kit starts and the page reacts to the pointer', async ({ page }) => {
    await openHome(page);
    await expect(page.locator('html')).toHaveClass(/kit-on/);
    const reactive = page.locator('[data-pointer]').first();
    test.skip((await reactive.count()) === 0, 'this design has no pointer-reactive element');
    await page.mouse.move(1300, 200, { steps: 10 });
    await page.waitForTimeout(700);
    const mx = await reactive.evaluate((el) =>
      Number.parseFloat((el as HTMLElement).style.getPropertyValue('--mx') || '0'),
    );
    expect(Math.abs(mx), '--mx after moving the pointer').toBeGreaterThan(0.01);
  });

  test('numbers finish on the values written in the HTML', async ({ page }) => {
    // Whatever attribute a design counts with (data-count, data-n, data-tally, or one that does not
    // exist yet), the rule is the same: every piece of text with a digit in it reads at the end what
    // it read in the HTML. The texts are noted when parsing ends, before the design's script runs.
    await page.addInitScript(() => {
      const ownText = (el: Element): string =>
        Array.from(el.childNodes)
          .filter((n) => n.nodeType === 3)
          .map((n) => n.textContent ?? '')
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
      const state = { written: new Map<Element, string>(), rewrites: 0, ownText };
      (window as unknown as { __numbers: typeof state }).__numbers = state;
      document.addEventListener('readystatechange', () => {
        if (document.readyState !== 'interactive' || state.written.size > 0) return;
        for (const el of document.querySelectorAll('body *')) {
          if (el.closest('script, style, noscript, template')) continue;
          const text = ownText(el);
          if (/\d/.test(text)) state.written.set(el, text);
        }
        new MutationObserver((records) => {
          for (const record of records) {
            const el = record.target instanceof Element ? record.target : record.target.parentElement;
            if (el && state.written.has(el)) state.rewrites += 1;
          }
        }).observe(document.body, { subtree: true, childList: true, characterData: true });
      });
    });
    await openHome(page);
    await scrollThrough(page, async () => {});
    await page.waitForTimeout(1800);
    const result = await page.evaluate(() => {
      const state = (
        window as unknown as {
          __numbers: { written: Map<Element, string>; rewrites: number; ownText: (el: Element) => string };
        }
      ).__numbers;
      const wrong: string[] = [];
      for (const [el, written] of state.written) {
        if (!el.isConnected) continue;
        const shown = state.ownText(el);
        if (shown !== written)
          wrong.push(`${el.tagName.toLowerCase()} shows "${shown}", the HTML says "${written}"`);
      }
      return { numbers: state.written.size, rewrites: state.rewrites, wrong };
    });
    expect(result.numbers, 'texts with a digit that were found in the HTML').toBeGreaterThan(0);
    test.skip(result.rewrites === 0, 'this design has no counting numbers');
    expect(result.wrong, 'numbers that end on a different value from the HTML').toEqual([]);
  });

  test('the avatar gets its depth effect when WebGL is available', async ({ page }) => {
    await openHome(page);
    const wrap = page.locator('[data-depth]').first();
    test.skip((await wrap.count()) === 0, 'this design has no depth avatar');
    const webgl = await page.evaluate(() => Boolean(document.createElement('canvas').getContext('webgl')));
    test.skip(!webgl, 'WebGL is not available in this browser');
    await expect(wrap).toHaveAttribute('data-depth-ready', 'on', { timeout: 8000 });
    const box = await wrap.locator('canvas').boundingBox();
    expect(box && box.width > 100 && box.height > 100, 'the canvas covers the portrait').toBeTruthy();
    // The image stays in the page for assistive technology and as the fallback.
    await expect(wrap.locator('img')).toHaveAttribute('alt', /.+/);
  });
});

/**
 * The script can land well after the first paint (a slow connection, a busy phone). The page is
 * complete without it, so its arrival must not move anything: the same 0.02 budget as the throttled
 * performance test, measured with the design's script held back for 600 ms.
 */
const LATE_MS = 600;
for (const view of [
  { name: 'desktop', width: 1440, height: 900, phone: false },
  { name: 'phone', width: 390, height: 844, phone: true },
]) {
  test.describe(`a script that arrives late (${view.name} ${view.width}x${view.height})`, () => {
    test.use({
      viewport: { width: view.width, height: view.height },
      hasTouch: view.phone,
      isMobile: view.phone,
    });

    test(`the layout does not move when the script lands ${LATE_MS} ms late`, async ({ page }) => {
      let held = 0;
      await page.route(/\.m?js(\?.*)?$/, async (route) => {
        held += 1;
        await new Promise((resolve) => setTimeout(resolve, LATE_MS));
        await route.continue();
      });
      await page.addInitScript(() => {
        const shift = { total: 0, moved: [] as string[] };
        (window as unknown as { __shift: typeof shift }).__shift = shift;
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as Array<
            PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: Array<{ node?: Node }> }
          >) {
            if (entry.hadRecentInput) continue;
            shift.total += entry.value;
            for (const source of entry.sources ?? []) {
              const node = source.node instanceof Element ? source.node : source.node?.parentElement;
              if (!node) continue;
              const cls = typeof node.className === 'string' ? node.className.trim().split(/\s+/)[0] : '';
              const name = `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : cls ? `.${cls}` : ''}`;
              if (!shift.moved.includes(name) && shift.moved.length < 6) shift.moved.push(name);
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      await page.goto('/', { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(2000);

      expect(held, 'script requests that were held back').toBeGreaterThan(0);
      await expect(page.locator('html'), 'the late script still starts the kit').toHaveClass(/kit-on/);
      const shift = await page.evaluate(
        () => (window as unknown as { __shift: { total: number; moved: string[] } }).__shift,
      );
      expect(
        shift.total,
        `layout shift with the script ${LATE_MS} ms late (moved: ${shift.moved.join(', ') || 'nothing'})`,
      ).toBeLessThanOrEqual(0.02);
    });
  });
}
