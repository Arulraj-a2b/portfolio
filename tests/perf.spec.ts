import { expect, test } from '@playwright/test';

/**
 * Lab performance on a throttled phone: slow 4G (1.6 Mbps down, 150 ms round trip) and a 4x slower CPU.
 * Same method as the audit of the previous site, which measured LCP 3.85 s, TBT 551 ms and 732 KB.
 *
 * Run on its own (`yarn test:perf`): other tests running at the same time would steal CPU and skew it.
 */
const BUDGET = { lcpMs: 1500, fcpMs: 1000, cls: 0.02, tbtMs: 100, transferKb: 300, requests: 14 };
const RUNS = 3;

type Run = {
  fcp: number;
  lcp: number;
  lcpTag: string;
  lcpInHero: boolean;
  cls: number;
  tbt: number;
  kb: number;
  requests: number;
};

test.describe.configure({ mode: 'serial' });

test('@perf throttled phone: paint, stability, blocking time and weight are inside budget', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const runs: Run[] = [];

  for (let i = 0; i < RUNS; i++) {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    let bytes = 0;
    let requests = 0;
    cdp.on('Network.responseReceived', () => {
      requests += 1;
    });
    cdp.on('Network.loadingFinished', (event) => {
      bytes += event.encodedDataLength;
    });

    await page.addInitScript(() => {
      const store = {
        lcp: 0,
        lcpTag: '',
        lcpInHero: false,
        cls: 0,
        long: [] as Array<{ start: number; duration: number }>,
      };
      (window as unknown as { __perf: typeof store }).__perf = store;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<PerformanceEntry & { element?: Element }>) {
          store.lcp = entry.startTime;
          store.lcpTag = entry.element?.tagName.toLowerCase() ?? '?';
          store.lcpInHero = Boolean(entry.element?.closest('#top, header'));
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<
          PerformanceEntry & { value: number; hadRecentInput: boolean }
        >) {
          if (!entry.hadRecentInput) store.cls += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries())
          store.long.push({ start: entry.startTime, duration: entry.duration });
      }).observe({ type: 'longtask', buffered: true });
    });

    await page.goto('/', { waitUntil: 'load', timeout: 60_000 });
    await page.waitForTimeout(4000);

    const result = await page.evaluate(() => {
      const store = (
        window as unknown as {
          __perf: {
            lcp: number;
            lcpTag: string;
            lcpInHero: boolean;
            cls: number;
            long: Array<{ start: number; duration: number }>;
          };
        }
      ).__perf;
      const fcp = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0;
      const tbt = store.long
        .filter((task) => task.start > fcp)
        .reduce((total, task) => total + Math.max(0, task.duration - 50), 0);
      return { fcp, lcp: store.lcp, lcpTag: store.lcpTag, lcpInHero: store.lcpInHero, cls: store.cls, tbt };
    });
    runs.push({ ...result, kb: bytes / 1024, requests });
    await context.close();
  }

  const median = (values: number[]): number =>
    [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
  const summary = {
    fcp: median(runs.map((r) => r.fcp)),
    lcp: median(runs.map((r) => r.lcp)),
    cls: median(runs.map((r) => r.cls)),
    tbt: median(runs.map((r) => r.tbt)),
    kb: median(runs.map((r) => r.kb)),
    requests: median(runs.map((r) => r.requests)),
  };
  console.log(
    `perf (median of ${RUNS}): FCP ${summary.fcp.toFixed(0)} ms, LCP ${summary.lcp.toFixed(0)} ms <${runs[0]!.lcpTag}>, CLS ${summary.cls.toFixed(3)}, ` +
      `TBT ${summary.tbt.toFixed(0)} ms, ${summary.kb.toFixed(0)} KB in ${summary.requests} requests`,
  );
  console.log(
    `perf runs: ${runs.map((r) => `LCP ${r.lcp.toFixed(0)} / TBT ${r.tbt.toFixed(0)} / ${r.kb.toFixed(0)} KB`).join('  |  ')}`,
  );

  expect(summary.fcp, 'first contentful paint (ms)').toBeLessThanOrEqual(BUDGET.fcpMs);
  expect(summary.lcp, 'largest contentful paint (ms)').toBeLessThanOrEqual(BUDGET.lcpMs);
  expect(summary.cls, 'cumulative layout shift').toBeLessThanOrEqual(BUDGET.cls);
  expect(summary.tbt, 'total blocking time (ms)').toBeLessThanOrEqual(BUDGET.tbtMs);
  expect(summary.kb, 'transferred (KB)').toBeLessThanOrEqual(BUDGET.transferKb);
  expect(summary.requests, 'requests').toBeLessThanOrEqual(BUDGET.requests);
  expect(
    runs.every((r) => r.lcpInHero),
    'the largest paint is hero content',
  ).toBe(true);
});
