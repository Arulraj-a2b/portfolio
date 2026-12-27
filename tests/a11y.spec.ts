import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { openHome } from './helpers';

// Reduced motion puts every element in its finished state, so contrast is judged on what people read.
test.use({ contextOptions: { reducedMotion: 'reduce' } });

for (const view of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]) {
  test(`axe finds no WCAG A or AA violations (${view.name})`, async ({ page }) => {
    await page.setViewportSize({ width: view.width, height: view.height });
    await openHome(page);
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const summary = results.violations.map(
      (v) =>
        `${v.id} (${v.impact}): ${v.help} [${v.nodes.length} node(s), first: ${v.nodes[0]?.target.join(' ')}]`,
    );
    expect(summary).toEqual([]);
  });
}

test.describe('with motion', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });
  for (const view of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'phone', width: 390, height: 844 },
  ]) {
    // Entrance animations may fade text, but never below the contrast people need to read it.
    test(`axe finds no WCAG A or AA violations while scrolling (${view.name})`, async ({ page }) => {
      await page.setViewportSize({ width: view.width, height: view.height });
      await openHome(page);
      const found = new Set<string>();
      for (const at of [0, 0.25, 0.5, 0.75, 1]) {
        await page.evaluate((share) => {
          const y = (document.documentElement.scrollHeight - innerHeight) * share;
          window.scrollTo({ top: y, behavior: 'instant' });
        }, at);
        await page.waitForTimeout(600);
        const results = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        for (const v of results.violations)
          for (const node of v.nodes) found.add(`${v.id}: ${node.target.join(' ')}`);
      }
      expect([...found]).toEqual([]);
    });
  }
});

test('the page has one h1, ordered headings and the main landmarks', async ({ page }) => {
  await openHome(page);
  const outline = await page.evaluate(() =>
    Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6')).map((h) => Number(h.tagName[1])),
  );
  expect(outline.filter((level) => level === 1)).toHaveLength(1);
  expect(outline[0], 'the first heading is the h1').toBe(1);
  for (let i = 1; i < outline.length; i++) {
    expect(outline[i]! - outline[i - 1]!, `heading ${i + 1} skips a level`).toBeLessThanOrEqual(1);
  }
  await expect(page.locator('header').first()).toBeVisible();
  await expect(page.locator('main')).toHaveCount(1);
  await expect(page.locator('nav[aria-label]').first()).toBeAttached();
  await expect(page.locator('footer').first()).toBeAttached();
});

test('keyboard: the skip link comes first and every stop shows a focus indicator', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHome(page);
  await page.keyboard.press('Tab');
  const first = page.locator(':focus');
  await expect(first).toHaveClass(/skip-link/);
  await expect(first).toBeInViewport();

  const unmarked: string[] = [];
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab');
    const state = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      const outlined = style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0;
      const shadowed = style.boxShadow !== 'none';
      return {
        label: `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`,
        marked: outlined || shadowed,
      };
    });
    if (state && !state.marked) unmarked.push(state.label);
  }
  expect(unmarked, 'focused elements without a visible focus indicator').toEqual([]);
});

test('the skip link moves focus to the main content', async ({ page }) => {
  await openHome(page);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#main$/);
});
