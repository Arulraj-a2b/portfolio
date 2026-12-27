import { defineConfig } from '@playwright/test';
import { designs } from './design.config.mjs';

/**
 * Every test runs against every design, each served from its own build (dist-designs/<name>/, written
 * by `node scripts/build-designs.mjs`, which `yarn test` runs first). That is what keeps the designs
 * that are not live ready to switch on.
 *
 *   yarn test                     all designs
 *   DESIGN=bold yarn test         one design
 *
 * The builds are served by scripts/serve-dist.mjs so that compression and caching match a real host.
 * The tests use the Chrome that is already installed.
 */
const only = process.env.DESIGN;
const ids: string[] = only ? [only] : designs;
const port = (id: string): number => 4331 + Math.max(0, designs.indexOf(id));

export default defineConfig({
  testDir: 'tests',
  // A run for one design keeps its traces apart, so runs for different designs can overlap.
  outputDir: only ? `test-results/${only}` : 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  // The performance test throttles the CPU; running it next to other tests would skew its numbers.
  workers: process.env.PERF ? 1 : undefined,
  reporter: [['list']],
  timeout: 60_000,
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' },
  },
  use: {
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  projects: ids.map((id) => ({
    name: id,
    use: { baseURL: `http://127.0.0.1:${port(id)}` },
  })),
  webServer: ids.map((id) => ({
    command: `node scripts/serve-dist.mjs dist-designs/${id} ${port(id)}`,
    url: `http://127.0.0.1:${port(id)}`,
    reuseExistingServer: true,
    timeout: 30_000,
  })),
});
