import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from '../fixtures';

// What opening a text document loads beyond its route's first load (docs/specs/034-text-documents/performance.md
// "Budgets", "Loaded on first use"): the JavaScript fetched until the surface is ready, gzipped as the export serves
// it, held to its budget; and, in Chromium, how much of it the opening and a first keystroke run. Bytes, never time, so
// it holds on any runner. The parts loaded on first use arrive later, while idle: the probe stops at ready.

/** The budget, gzipped KiB: the result of loading dialogs on first use plus its margin (performance.md). */
export const TEXT_DOCUMENT_OPEN_KIB = 539;

const OUT = join(process.cwd(), 'out');
const gzipped = (path: string) => {
  const file = join(OUT, path);
  return existsSync(file) ? gzipSync(readFileSync(file)).length : 0;
};

test.use({ colorScheme: 'dark' });

test('opening a text document loads within its budget beyond the route’s first load', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(!existsSync(join(OUT, 'document', 'placeholder.html')), 'needs the static export');
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const url = page.url();

  // A fresh page opening it by its address, as a person does; what it fetches until ready, the idle prefetch held off.
  const fresh = await context.newPage();
  await fresh.addInitScript(() => {
    (window as unknown as { requestIdleCallback: () => number }).requestIdleCallback = () => 0;
  });
  const fetched: string[] = [];
  fresh.on('response', (r) => {
    const path = new URL(r.url()).pathname.replace(/^\/live/, '');
    if (path.endsWith('.js')) fetched.push(path);
  });
  const coverage = browserName === 'chromium';
  if (coverage) await fresh.coverage.startJSCoverage({ resetOnNavigation: false });
  await fresh.goto(url);
  await expect(fresh.locator('[data-text-document-surface="ready"]')).toBeVisible();
  await fresh.locator('[role="textbox"][aria-label="Document body"]').click();
  await fresh.keyboard.type('x');

  const html = readFileSync(join(OUT, 'document', 'placeholder.html'), 'utf8');
  const firstLoad = new Set(
    [...html.matchAll(/\/_next\/static\/chunks\/[\w.-]+\.js/g)].map((m) => m[0]),
  );
  const beyond = [...new Set(fetched)].filter((p) => !firstLoad.has(p));
  const kib = Math.round(beyond.reduce((sum, p) => sum + gzipped(p), 0) / 102.4) / 10;

  let usedPct: number | null = null;
  if (coverage) {
    let total = 0;
    let used = 0;
    for (const entry of await fresh.coverage.stopJSCoverage()) {
      const path = new URL(entry.url).pathname.replace(/^\/live/, '');
      if (!beyond.includes(path)) continue;
      const ran = new Uint8Array((entry.source ?? '').length);
      for (const fn of entry.functions)
        for (const r of fn.ranges) ran.fill(r.count > 0 ? 1 : 0, r.startOffset, r.endOffset);
      total += ran.length;
      used += ran.reduce((a, b) => a + b, 0);
    }
    usedPct = total ? Math.round((used / total) * 100) : null;
  }
  const report = { files: beyond.length, kib, budgetKib: TEXT_DOCUMENT_OPEN_KIB, usedPct };
  console.log(`[text-document weight] ${JSON.stringify(report)}`);
  test
    .info()
    .annotations.push({ type: 'text-document-weight', description: JSON.stringify(report) });
  expect(kib).toBeLessThanOrEqual(TEXT_DOCUMENT_OPEN_KIB);
});
