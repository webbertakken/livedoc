import { writeFileSync } from 'node:fs';
import type { Browser, Page } from '@playwright/test';
import { expect, seedTab, startBlankDocument, test } from '../fixtures';

// A text document opened on a slow device against a canvas document opened the same way
// (docs/specs/034-text-documents/performance.md "Budgets", "Opening, 4x CPU, 4 Mbit/s, 100 ms"): each from a cold cache
// in its own browser context, 4x CPU, 4 Mbit/s each way and 100 ms of latency, from navigation to its content drawn.
// Alternated, three runs each (TD_OPEN_RUNS); reports the medians, what each downloaded and every request's timing
// (waterfall-*.json beside the report), and fails when the text document's is not below.

const RUNS = Number(process.env.TD_OPEN_RUNS ?? 3);
// 4 Mbit/s in bytes a second, as DevTools takes it.
const FOUR_MBIT = (4 * 1024 * 1024) / 8;

/** The budget: a text document opens in at most this share of a canvas document's time (92% measured, 2026-11-29). */
export const TEXT_DOCUMENT_OPEN_BUDGET = { shareOfCanvas: 0.95 } as const;

type Kind = 'text document' | 'canvas document';

async function made(page: Page, kind: Kind): Promise<string> {
  if (kind === 'text document') {
    await page.goto('/new?kind=text-document');
    await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
    await page.locator('[role="textbox"][aria-label="Document body"]').click();
    await page.keyboard.type('Opened on a slow device');
    await expect(page.getByRole('button', { name: 'All changes saved' })).toBeVisible({
      timeout: 30_000,
    });
  } else {
    await startBlankDocument(page);
    await seedTab(page, [
      {
        id: 'box',
        type: 'shape',
        shape: 'square',
        x: 0,
        y: 0,
        width: 160,
        height: 80,
        label: 'Opened',
      },
    ]);
  }
  return page.url();
}

async function openedMs(browser: Browser, state: string, url: string, kind: Kind) {
  const context = await browser.newContext({
    storageState: JSON.parse(state),
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 100,
    downloadThroughput: FOUR_MBIT,
    uploadThroughput: FOUR_MBIT,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const started = Date.now();
  await page.goto(url, { timeout: 120_000 });
  if (kind === 'text document')
    await page
      .getByText('Opened on a slow device')
      .waitFor({ timeout: 120_000 })
      .then(() => page.locator('[data-text-document-surface="ready"]').waitFor());
  else await page.locator('[data-element-id="box"]').first().waitFor({ timeout: 120_000 });
  const ms = Date.now() - started;
  // What it downloaded: script and the rest, in KiB over the wire, and when the last script arrived.
  const load = await page.evaluate(() => {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const kib = (list: PerformanceResourceTiming[]) =>
      Math.round(list.reduce((sum, e) => sum + e.transferSize, 0) / 1024);
    const scripts = entries.filter((e) => e.initiatorType === 'script' || e.name.endsWith('.js'));
    return {
      scriptKiB: kib(scripts),
      otherKiB: kib(entries.filter((e) => !scripts.includes(e))),
      requests: entries.length,
      lastScriptMs: Math.round(Math.max(0, ...scripts.map((e) => e.responseEnd))),
      biggest: [...scripts]
        .sort((a, b) => b.transferSize - a.transferSize)
        .slice(0, 6)
        .map((e) => `${e.name.split('/').pop()}:${Math.round(e.transferSize / 1024)}`),
    };
  });
  console.log(`[text-document open perf] ${kind} ${ms} ms ${JSON.stringify(load)}`);
  // Every request's start, end and size, for reading the waterfall afterwards.
  const waterfall = await page.evaluate(() =>
    (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((e) => ({
      name: e.name.replace(location.origin, ''),
      start: Math.round(e.startTime),
      end: Math.round(e.responseEnd),
      kib: Math.round(e.transferSize / 1024),
      by: e.initiatorType,
    })),
  );
  writeFileSync(
    test.info().outputPath(`waterfall-${kind.replace(' ', '-')}.json`),
    JSON.stringify(waterfall, null, 1),
  );
  await context.close();
  return ms;
}

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

test('a text document opens below a canvas document on a slow device', async ({
  browser,
  page,
}) => {
  test.skip(Boolean(process.env.CI), 'measured on the reference workstation, not a CI runner');
  test.setTimeout(900_000);
  const urls = {
    'text document': await made(page, 'text document'),
    'canvas document': await made(page, 'canvas document'),
  } as const;
  const state = JSON.stringify(await page.context().storageState());

  const times: Record<Kind, number[]> = { 'text document': [], 'canvas document': [] };
  for (let run = 0; run < RUNS; run += 1)
    for (const kind of ['text document', 'canvas document'] as const)
      times[kind].push(await openedMs(browser, state, urls[kind], kind));

  const report = {
    textDocumentMs: times['text document'],
    canvasDocumentMs: times['canvas document'],
    textMedianMs: median(times['text document']),
    canvasMedianMs: median(times['canvas document']),
  };
  console.log(`[text-document open perf] ${JSON.stringify(report)}`);
  expect(report.textMedianMs).toBeLessThanOrEqual(
    report.canvasMedianMs * TEXT_DOCUMENT_OPEN_BUDGET.shareOfCanvas,
  );
});
