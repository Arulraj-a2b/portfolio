import { expect, test } from '@playwright/test';
import { CV_LINK, invisibleTextInView, scrollThrough } from './helpers';

// The page has to be complete for crawlers and for visitors whose scripts fail or arrive late.
test.use({ javaScriptEnabled: false });

for (const view of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]) {
  test(`without JavaScript every section is readable (${view.name})`, async ({ page }) => {
    await page.setViewportSize({ width: view.width, height: view.height });
    await page.goto('/', { waitUntil: 'load' });
    await page.waitForTimeout(1200);

    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator(CV_LINK).first()).toBeVisible();
    for (const id of ['work', 'experience', 'skills', 'contact']) {
      await expect(page.locator(`#${id}`), `section #${id}`).toBeAttached();
    }

    const hidden = new Set<string>(await invisibleTextInView(page));
    await scrollThrough(page, async () => {
      for (const item of await invisibleTextInView(page)) hidden.add(item);
    });
    expect([...hidden], 'text that stays invisible without JavaScript').toEqual([]);
  });
}
