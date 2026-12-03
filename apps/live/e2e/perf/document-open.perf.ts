import { writeFileSync } from 'node:fs';
import type { BrowserContext, Page } from '@playwright/test';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, pageOwnerHeaders, seedTab, startBlankDocument, test } from '../fixtures';
import { dropPdf, pageOneDrawn } from '../office/pdf-document-pages';

// Every kind of document opened on a slow device (docs/specs/016-platform/web-performance.md "Opening a document, by
// kind"; docs/specs/034-text-documents/performance.md "Budgets"): a canvas document, a text document, a spreadsheet
// and a PDF document, each opened afresh in a new page with the browser's cache off, 4x CPU, 4 Mbit/s each way and
// 100 ms of latency, from navigation to its content drawn. Alternated, three runs each (DOC_OPEN_RUNS); reports each
// kind's medians of the open, its Largest Contentful Paint and the latency of its first interaction, what it
// downloaded (waterfall-*.json beside the report), and fails when a text document's open is not below a canvas
// document's by its budget.

const RUNS = Number(process.env.DOC_OPEN_RUNS ?? 3);
// 4 Mbit/s in bytes a second, as DevTools takes it.
const FOUR_MBIT = (4 * 1024 * 1024) / 8;

/**
 * The guard: a text document opens in at most this share of a canvas document's time on the runner. The target is 85%
 * (Webber, 2026-12-03), judged on previews (performance.md "Judging a change to the open"); this guard holds until
 * the target does (92% measured on the e2e stack, 2026-11-29; 91% on previews, 2026-12-03).
 */
export const TEXT_DOCUMENT_OPEN_BUDGET = { shareOfCanvas: 0.95 } as const;

// 'mixed': a text document with a canvas tab after it, opened on its writing (kinds-outside-the-canvas.md "The
// editor's state": a document with a canvas tab waits for the canvas's code at the open).
const KINDS = ['canvas', 'text document', 'spreadsheet', 'pdf', 'mixed'] as const;
type Kind = (typeof KINDS)[number];

const TEXT_BODY = '[role="textbox"][aria-label="Document body"]';
const SPREADSHEET_READY = '[data-spreadsheet-surface="ready"]';

/**
 * A folder of the guest's own, on the server. Where sign-in is offered (docs.nu, a pull request's preview) a guest's new
 * document starts in This Browser (docs/specs/006-document/save-locations.md "The default depends on who is
 * creating"), which an open then reads from IndexedDB, never the server; one made in a folder lives on the server, as
 * a signed-in person's does, on every stack alike.
 */
async function probeFolder(page: Page): Promise<string> {
  await page.goto('/explorer/all');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('livedoc:v2:self-id')), {
      timeout: 30_000,
    })
    .toBeTruthy();
  const headers = await pageOwnerHeaders(page, { 'Content-Type': 'application/json' });
  const id = crypto.randomUUID();
  const status = await page.evaluate(
    async ({ base, id, headers }) =>
      (
        await fetch(`${base}/folders`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ id, name: 'Open probe' }),
        })
      ).status,
    { base: process.env.NEXT_PUBLIC_API_BASE ?? '/api', id, headers },
  );
  expect(status, 'the probe folder').toBeLessThan(300);
  return id;
}

/** Makes one document of the kind in the folder, its content saved, and answers its address. */
async function made(page: Page, kind: Kind, folder: string): Promise<string> {
  if (kind === 'text document' || kind === 'mixed') {
    await page.goto(`/new?kind=text-document&folder=${folder}`);
    await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
    await page.locator(TEXT_BODY).click();
    await page.keyboard.type('Opened on a slow device');
    await expect(page.getByRole('button', { name: 'All changes saved' })).toBeVisible({
      timeout: 30_000,
    });
    if (kind === 'mixed') {
      await page.getByRole('button', { name: 'Add tab' }).click();
      await page.locator('[data-add-tab-row="tab"]').click();
      await expect(page.locator('[data-canvas-a11y-root]')).toBeVisible();
      await page.getByRole('button', { name: /all tabs/ }).click();
      await page.getByRole('dialog', { name: 'Tabs' }).getByText('Untitled document').click();
      await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
    }
  } else if (kind === 'spreadsheet') {
    await page.goto(`/new?kind=spreadsheet&folder=${folder}`);
    await page.waitForURL(/\/document\//);
    await expect(page.locator(SPREADSHEET_READY)).toBeVisible();
    const nameBox = page.getByRole('textbox', { name: 'Name box' });
    await nameBox.fill('A1');
    await nameBox.press('Enter');
    // A spreadsheet shows no save status, and a write still in hand when the page goes is lost: wait for the cell's
    // write to be answered, then prove it kept with a fresh load.
    const written = page.waitForResponse(
      (r) => r.url().includes('/writes') && r.request().method() === 'POST' && r.ok(),
      { timeout: 30_000 },
    );
    await page.keyboard.type('Opened');
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-sheet-cells]')).toContainText('Opened');
    await written;
    await page.reload();
    await expect(page.locator('[data-sheet-cells]')).toContainText('Opened', { timeout: 30_000 });
  } else if (kind === 'pdf') {
    await page.goto('/explorer/all');
    // The drop lands once the pane is drawn (its listener and its place): on a preview's latency, not at once.
    await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible({
      timeout: 60_000,
    });
    await dropPdf(page, 'Opened.pdf', await textPdf(3), { byAddress: true });
    await pageOneDrawn(page);
  } else {
    await startBlankDocument(page, `/new?folder=${folder}`);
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

/** Waits for the kind's content drawn, and answers what a first interaction presses. */
async function contentDrawn(page: Page, kind: Kind): Promise<() => Promise<void>> {
  const wait = { timeout: 120_000 };
  if (kind === 'text document' || kind === 'mixed') {
    await page.getByText('Opened on a slow device').waitFor(wait);
    await page.locator('[data-text-document-surface="ready"]').waitFor(wait);
    return async () => {
      await page.locator(TEXT_BODY).click();
      await page.keyboard.type('x');
    };
  }
  if (kind === 'spreadsheet') {
    await page.locator('[data-sheet-cells]').getByText('Opened').first().waitFor(wait);
    return async () => {
      await page.keyboard.press('ArrowDown');
      await page.keyboard.type('x');
    };
  }
  if (kind === 'pdf') {
    await page.locator('[data-pdf-page="1"][data-pdf-page-drawn="true"]').waitFor(wait);
    return () => page.keyboard.press('PageDown');
  }
  const box = page.locator('[data-element-id="box"]').first();
  await box.waitFor(wait);
  return () => box.click();
}

// Observes the page's paints and events from its start: Largest Contentful Paint, and every event of at least 16 ms
// (the floor the browser reports), as a page's INP reads them. A string: an init script travels without its imports.
const OBSERVE = `
  window.__vitals = { lcp: 0, events: [] };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__vitals.lcp = Math.max(window.__vitals.lcp, e.startTime);
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (e.interactionId) window.__vitals.events.push(e.duration);
  }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  // Every module a chunk registers (Turbopack pushes [script, id, factory, id, factory, ...]): a module registered by
  // more than one chunk was downloaded more than once.
  window.__modules = new Map();
  const record = (chunk) => {
    if (!Array.isArray(chunk)) return;
    for (let i = 1; i + 1 < chunk.length; i += 2)
      if (typeof chunk[i + 1] === 'function') {
        const seen = window.__modules.get(chunk[i]);
        window.__modules.set(chunk[i], { count: (seen ? seen.count : 0) + 1, chars: String(chunk[i + 1]).length });
      }
  };
  const watch = (list) => {
    const push = list.push.bind(list);
    list.push = (...chunks) => { chunks.forEach(record); return push(...chunks); };
    return list;
  };
  let registry = watch([]);
  Object.defineProperty(globalThis, 'TURBOPACK', {
    configurable: true,
    get: () => registry,
    set: (value) => { registry = watch(value); },
  });
`;

type Opened = {
  ms: number;
  lcpMs: number;
  interactionMs: number;
  scriptKiB: number;
  transferKiB: number;
  duplicateKiB: number;
};
type KindReport = {
  openMs: number;
  lcpMs: number;
  interactionMs: number;
  scriptKiB: number;
  duplicateKiB: number;
  transferKiB: number;
  runsMs: number[];
};

async function opened(context: BrowserContext, url: string, kind: Kind, run: number) {
  const page = await context.newPage();
  await page.addInitScript(OBSERVE);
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
  const interact = await contentDrawn(page, kind);
  const ms = Date.now() - started;
  // The first interaction once the content is drawn, its event counted once the next frame has painted.
  await interact();
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await page.waitForTimeout(500);
  const read = await page.evaluate(() => {
    const vitals = (window as unknown as { __vitals: { lcp: number; events: number[] } }).__vitals;
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const scripts = entries.filter((e) => e.initiatorType === 'script' || e.name.endsWith('.js'));
    return {
      lcpMs: Math.round(vitals.lcp),
      interactionMs: Math.round(Math.max(0, ...vitals.events)),
      // The code the open runs (decoded), and every byte that crossed the throttled link (compressed as docs.nu
      // sends it: docs/specs/003-system-architecture/e2e-smoke.md).
      scriptKiB: Math.round(scripts.reduce((sum, e) => sum + e.decodedBodySize, 0) / 1024),
      transferKiB: Math.round(entries.reduce((sum, e) => sum + e.transferSize, 0) / 1024),
      // The minified code of every module registered more than once, past its first copy (uncompressed).
      duplicateKiB: Math.round(
        [
          ...(
            window as unknown as { __modules: Map<unknown, { count: number; chars: number }> }
          ).__modules.values(),
        ].reduce((sum, m) => sum + (m.count - 1) * m.chars, 0) / 1024,
      ),
      waterfall: entries.map((e) => ({
        name: e.name.replace(location.origin, ''),
        start: Math.round(e.startTime),
        // When it left (after any wait for a connection) and when its first byte came back.
        sent: Math.round(e.requestStart),
        firstByte: Math.round(e.responseStart),
        protocol: e.nextHopProtocol,
        end: Math.round(e.responseEnd),
        kib: Math.round(e.transferSize / 1024),
        decodedKiB: Math.round(e.decodedBodySize / 1024),
        by: e.initiatorType,
      })),
    };
  });
  const { waterfall, ...vitals } = read;
  const result: Opened = { ms, ...vitals };
  console.log(`[document open perf] ${kind} ${JSON.stringify(result)}`);
  writeFileSync(
    test.info().outputPath(`waterfall-${kind.replace(' ', '-')}-${run + 1}.json`),
    JSON.stringify(waterfall, null, 1),
  );
  await page.close();
  return result;
}

const median = (values: readonly number[]) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

test('every kind of document opens on a slow device, a text document below a canvas document', async ({
  page,
}) => {
  // On CI, only its own nightly job runs it (.github/workflows/document-open-perf.yml), not every perf run.
  test.skip(
    Boolean(process.env.CI) && !process.env.DOCUMENT_OPEN_PROBE,
    'measured by its own nightly job',
  );
  test.setTimeout(1_800_000);
  // One browser context throughout: a PDF dropped by a guest is kept in This Browser, which a new context lacks.
  const urls = {} as Record<Kind, string>;
  const folder = await probeFolder(page);
  for (const kind of KINDS) urls[kind] = await made(page, kind, folder);

  const runs = Object.fromEntries(KINDS.map((k) => [k, [] as Opened[]])) as Record<Kind, Opened[]>;
  for (let run = 0; run < RUNS; run += 1)
    for (const kind of KINDS) runs[kind].push(await opened(page.context(), urls[kind], kind, run));

  const report = {} as Record<Kind, KindReport>;
  for (const kind of KINDS)
    report[kind] = {
      openMs: median(runs[kind].map((r) => r.ms)),
      lcpMs: median(runs[kind].map((r) => r.lcpMs)),
      interactionMs: median(runs[kind].map((r) => r.interactionMs)),
      scriptKiB: median(runs[kind].map((r) => r.scriptKiB)),
      duplicateKiB: median(runs[kind].map((r) => r.duplicateKiB)),
      transferKiB: median(runs[kind].map((r) => r.transferKiB)),
      runsMs: runs[kind].map((r) => r.ms),
    };
  console.log(`[document open perf] ${JSON.stringify(report)}`);
  writeFileSync(test.info().outputPath('document-open.json'), JSON.stringify(report, null, 1));
  expect(report['text document'].openMs).toBeLessThanOrEqual(
    report.canvas.openMs * TEXT_DOCUMENT_OPEN_BUDGET.shareOfCanvas,
  );
});
