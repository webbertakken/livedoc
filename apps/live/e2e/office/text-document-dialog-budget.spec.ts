import { expect, test } from '../fixtures';

// A dialog loaded on first use still opens within one interaction (docs/specs/034-text-documents/performance.md
// "Loaded on first use"). A timing budget, so it runs alone (docs/specs/003-system-architecture/e2e-smoke.md
// "Timing budgets").

test.use({ colorScheme: 'dark' });

test('a dialog fetched while idle opens the first time within one interaction (INP under 200 ms)', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'Event Timing is Chromium’s');
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { __events: number[] };
    w.__events = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__events.push(entry.duration);
    }).observe({
      type: 'event',
      durationThreshold: 16,
      buffered: false,
    } as PerformanceObserverInit);
  });
  // The parts are fetched while idle after ready, as a person's browser does while they read.
  await page.waitForTimeout(3_000);
  await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: /^Page setup/ }).click();
  await expect(page.getByRole('dialog', { name: 'Page setup' })).toBeVisible();
  await page.waitForTimeout(500);
  const slowest = Math.max(
    0,
    ...(await page.evaluate(() => (window as unknown as { __events: number[] }).__events)),
  );
  console.log(`[text-document weight] first dialog open: slowest interaction ${slowest} ms`);
  expect(slowest).toBeLessThan(200);
});
