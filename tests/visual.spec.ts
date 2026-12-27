import { expect, test } from '@playwright/test';
import { openHome } from './helpers';

/**
 * Whole-page pictures at three widths, compared with the stored baselines.
 * Reduced motion gives a stable, finished layout. After an intended design change, refresh the
 * baselines with `yarn test:visual --update-snapshots` and look at the new pictures before committing them.
 */
test.use({ contextOptions: { reducedMotion: 'reduce' } });

for (const view of [
  { width: 375, height: 800 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
]) {
  test(`@visual home page at ${view.width}px`, async ({ page }) => {
    await page.setViewportSize(view);
    await openHome(page);
    await expect(page).toHaveScreenshot(`home-${view.width}.png`, { fullPage: true });
  });
}
