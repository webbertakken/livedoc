import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { officeMenuItem } from '../office/office-menus';
import { slowestOfShare } from './keystroke-share';

// A large spreadsheet against the budgets (plan 0020 Phase 17; docs/specs/029-sheets/performance.md "What is
// measured"): File › Open of a workbook of ROWS rows by 10 columns (nine numbers and a running total, a chain the whole
// sheet long), the surface ready and the heap it takes, opening it again from its room, keystrokes in a cell, frames
// while wheel-scrolling, Ctrl+End, and a change at the chain's head worked out to its foot. Reports what it measured;
// fails only on a budget missed. SHEET_PERF_ROWS sets the size (5,000 rows, 50,000 cells, by default).

const READY = '[data-spreadsheet-surface="ready"]';
const ROWS = Number(process.env.SHEET_PERF_ROWS ?? 5_000);
const KEYSTROKES = 60;

/** The budgets the probe holds the workbook to (performance.md "Budgets"). */
export const SPREADSHEET_SCALE_BUDGETS = {
  /** 95 of 100 keystrokes painted within this, in milliseconds (Event Timing, rounded to 8 by the browser). */
  keystrokeP95Ms: 24,
  /** No keystroke slower than this, in milliseconds. */
  keystrokeMaxMs: 100,
} as const;

const COLUMNS = 'ABCDEFGHI';

/** A flat ODF workbook of `rows` rows: A to I numbers, J the running total of every row so far (values only, no
 *  paragraphs, so a million cells stay under the file limit). */
function workbookFile(rows: number): string {
  const out: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<office:document xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3" office:mimetype="application/vnd.oasis.opendocument.spreadsheet">',
    '<office:body><office:spreadsheet><table:table table:name="Data"><table:table-column table:number-columns-repeated="10"/>',
  ];
  let total = 0;
  for (let r = 1; r <= rows; r++) {
    const cells: string[] = [];
    for (let c = 0; c < COLUMNS.length; c++) {
      const v = ((r * 7 + c * 13) % 97) + 1;
      total += v;
      cells.push(`<table:table-cell office:value-type="float" office:value="${v}"/>`);
    }
    const formula = r === 1 ? 'of:=SUM([.A1:.I1])' : `of:=[.J${r - 1}]+SUM([.A${r}:.I${r}])`;
    cells.push(
      `<table:table-cell table:formula="${formula}" office:value-type="float" office:value="${total}"/>`,
    );
    out.push(`<table:table-row>${cells.join('')}</table:table-row>`);
  }
  out.push('</table:table></office:spreadsheet></office:body></office:document>');
  const path = join(mkdtempSync(join(tmpdir(), 'livedoc-sheet-')), 'Large.fods');
  writeFileSync(path, out.join('\n'));
  return path;
}

/** The page's JavaScript heap once collected, in MiB (Chromium's own count, through the DevTools protocol). */
async function heapMiB(page: Page): Promise<number> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('Performance.enable');
  const { metrics } = await cdp.send('Performance.getMetrics');
  await cdp.detach();
  const used = metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0;
  return Math.round((used / 1024 / 1024) * 10) / 10;
}

/** What a screen reader hears for the active cell: its address and its value as drawn. */
const activeSaid = (page: Page) =>
  page.evaluate(() => {
    const grid = document.querySelector('[role="grid"][aria-activedescendant]');
    const id = grid?.getAttribute('aria-activedescendant');
    return id ? (document.getElementById(id)?.textContent ?? '') : '';
  });

const nameBox = (page: Page) => page.getByRole('textbox', { name: 'Name box' });

async function goTo(page: Page, ref: string): Promise<void> {
  await nameBox(page).fill(ref);
  await nameBox(page).press('Enter');
}

/** The longest main-thread task from now until `done` settles, in milliseconds (Long Tasks API). */
async function watchLongTasks(page: Page): Promise<() => Promise<number>> {
  await page.evaluate(() => {
    const w = window as unknown as { __long: number[] };
    w.__long = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__long.push(entry.duration);
    }).observe({ type: 'longtask', buffered: false });
  });
  return () =>
    page.evaluate(() => Math.max(0, ...(window as unknown as { __long: number[] }).__long));
}

test(`a spreadsheet of ${ROWS * 10} cells: opened, typed in, scrolled and worked out within the budgets`, async ({
  page,
}) => {
  // Measured on the reference workstation, quiet (performance.md "How it is measured"): never on a CI runner.
  test.skip(Boolean(process.env.CI), 'measured on the reference workstation, not a CI runner');
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  // The store says when every row is paged in (`[sheets] sheets.pages.done`): typing is measured after it.
  await page.addInitScript(
    (flag) => localStorage.setItem('livedoc:debug', flag),
    process.env.SHEET_PERF_TRACE ? '*' : 'sheets',
  );
  let pagesDone = 0;
  page.on('console', (message) => {
    if (message.text().startsWith('[sheets] sheets.pages.done')) pagesDone++;
    // SHEET_PERF_TRACE=1: every line the page logs, timed, for finding where an open waits.
    if (process.env.SHEET_PERF_TRACE)
      console.log(`[page ${Math.round(performance.now())}] ${message.text().slice(0, 200)}`);
  });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const file = workbookFile(ROWS);

  // File › Open to the opened workbook's first cells drawn.
  const before = page.url();
  const open = await officeMenuItem(page, ['File', 'Open']);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), open.click()]);
  // SHEET_PERF_OPEN_PROFILE=<file>: the open's CPU profile, written however the open ends.
  const openProfile = process.env.SHEET_PERF_OPEN_PROFILE
    ? await page.context().newCDPSession(page)
    : null;
  if (openProfile) {
    await openProfile.send('Profiler.enable');
    await openProfile.send('Profiler.setSamplingInterval', { interval: 1000 });
    await openProfile.send('Profiler.start');
  }
  const opening = performance.now();
  await chooser.setFiles(file);
  try {
    await page.waitForURL((url) => url.href !== before, { timeout: 600_000 });
  } finally {
    if (openProfile) {
      const { profile } = await openProfile.send('Profiler.stop');
      writeFileSync(process.env.SHEET_PERF_OPEN_PROFILE!, JSON.stringify(profile));
      await openProfile.detach();
    }
  }
  await expect(page.locator(READY)).toBeVisible({ timeout: 600_000 });
  await goTo(page, 'J1');
  await expect.poll(() => activeSaid(page), { timeout: 600_000 }).toMatch(/^J1 \d/);
  const openMs = Math.round(performance.now() - opening);
  // SHEET_PERF_AFTER_PROFILE=<file>: the main thread's CPU profile for 40 s after the open's first cells.
  if (process.env.SHEET_PERF_AFTER_PROFILE) {
    const after = await page.context().newCDPSession(page);
    await after.send('Profiler.enable');
    await after.send('Profiler.setSamplingInterval', { interval: 1000 });
    await after.send('Profiler.start');
    await page.waitForTimeout(40_000);
    const { profile } = await after.send('Profiler.stop');
    writeFileSync(process.env.SHEET_PERF_AFTER_PROFILE, JSON.stringify(profile));
    await after.detach();
  }
  const heapOpenedMiB = await heapMiB(page);

  // Opened again from its room, as anyone who follows its link opens it.
  const reopening = performance.now();
  const pagedBefore = pagesDone;
  // SHEET_PERF_REOPEN_PROFILE=<file>: the reopen's CPU profile, from the reload to the first cells drawn.
  const reopenProfile = process.env.SHEET_PERF_REOPEN_PROFILE
    ? await page.context().newCDPSession(page)
    : null;
  if (reopenProfile) {
    await reopenProfile.send('Profiler.enable');
    await reopenProfile.send('Profiler.setSamplingInterval', { interval: 1000 });
    await reopenProfile.send('Profiler.start');
  }
  await page.reload();
  const reloadedMs = Math.round(performance.now() - reopening);
  await expect(page.locator(READY)).toBeVisible({ timeout: 600_000 });
  const reopenReadyMs = Math.round(performance.now() - reopening);
  await goTo(page, 'J1');
  await expect.poll(() => activeSaid(page), { timeout: 600_000 }).toMatch(/^J1 \d/);
  const reopenMs = Math.round(performance.now() - reopening);
  if (reopenProfile) {
    const { profile } = await reopenProfile.send('Profiler.stop');
    writeFileSync(process.env.SHEET_PERF_REOPEN_PROFILE!, JSON.stringify(profile));
    await reopenProfile.detach();
  }
  await expect.poll(() => pagesDone, { timeout: 600_000 }).toBeGreaterThan(pagedBefore);
  const reopenWholeMs = Math.round(performance.now() - reopening);

  // Keystrokes in an empty cell, 40 ms apart.
  await goTo(page, 'L2');
  await page.evaluate(() => {
    const w = window as unknown as { __keys: number[] };
    w.__keys = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        if (entry.name === 'keydown' || entry.name === 'keypress') w.__keys.push(entry.duration);
    }).observe({
      type: 'event',
      durationThreshold: 16,
      buffered: false,
    } as PerformanceObserverInit);
  });
  // SHEET_PERF_PROFILE=<file>: the typing's CPU profile, for finding where a slow keystroke goes.
  const profiling = process.env.SHEET_PERF_PROFILE
    ? await page.context().newCDPSession(page)
    : null;
  if (profiling) {
    await profiling.send('Profiler.enable');
    await profiling.send('Profiler.setSamplingInterval', { interval: 100 });
    await profiling.send('Profiler.start');
  }
  for (let i = 0; i < KEYSTROKES; i++) {
    await page.keyboard.type('x');
    await page.waitForTimeout(40);
  }
  if (profiling) {
    const { profile } = await profiling.send('Profiler.stop');
    writeFileSync(process.env.SHEET_PERF_PROFILE!, JSON.stringify(profile));
    await profiling.detach();
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const keys = await page.evaluate(() => (window as unknown as { __keys: number[] }).__keys);
  const everyKeystroke = [...keys, ...Array<number>(Math.max(0, KEYSTROKES - keys.length)).fill(8)];
  const keystrokeP95Ms = slowestOfShare(everyKeystroke, 0.95);
  const keystrokeMaxMs = keys.length > 0 ? Math.max(...keys) : 0;

  // Frames while wheel-scrolling down the sheet: 60 wheel steps, one a frame.
  await goTo(page, 'A1');
  const grid = page.getByRole('grid');
  const box = (await grid.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __framing: boolean };
    w.__frames = [];
    w.__framing = true;
    let last = performance.now();
    const tick = (now: number) => {
      w.__frames.push(now - last);
      last = now;
      if (w.__framing) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  for (let i = 0; i < 60; i++) {
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(300);
  const frames = await page.evaluate(() => {
    const w = window as unknown as { __frames: number[]; __framing: boolean };
    w.__framing = false;
    return w.__frames.slice(1);
  });
  const frameP95Ms = Math.round(slowestOfShare(frames, 0.95) * 10) / 10;
  const frameMaxMs = Math.round(Math.max(...frames) * 10) / 10;
  const fps = Math.round((frames.length / frames.reduce((a, b) => a + b, 0)) * 1000);

  // Ctrl+End to the last filled cell, said and drawn.
  await goTo(page, 'A1');
  const jumping = performance.now();
  await page.keyboard.press('Control+End');
  await expect.poll(() => activeSaid(page), { timeout: 60_000 }).toMatch(new RegExp(`^J${ROWS} `));
  const ctrlEndMs = Math.round(performance.now() - jumping);
  const footBefore = await activeSaid(page);

  // A change at the chain's head, worked out to its foot: the longest main-thread task while it runs.
  const longest = await watchLongTasks(page);
  await goTo(page, 'A1');
  const changing = performance.now();
  await page.keyboard.type('1000');
  await page.keyboard.press('Enter');
  await goTo(page, `J${ROWS}`);
  await expect.poll(() => activeSaid(page), { timeout: 300_000 }).not.toBe(footBefore);
  const chainMs = Math.round(performance.now() - changing);
  const chainLongestTaskMs = Math.round(await longest());
  const heapEndMiB = await heapMiB(page);

  const report = {
    cells: ROWS * 10,
    formulas: ROWS,
    openMs,
    reopenMs,
    reopenWholeMs,
    reloadedMs,
    reopenReadyMs,
    heapOpenedMiB,
    heapEndMiB,
    keystrokesOf16MsOrMore: keys.length,
    keystrokeP95Ms,
    keystrokeMaxMs,
    frames: frames.length,
    fps,
    frameP95Ms,
    frameMaxMs,
    ctrlEndMs,
    chainMs,
    chainLongestTaskMs,
  };
  console.log(`[spreadsheet perf] ${JSON.stringify(report)}`);
  test.info().annotations.push({ type: 'spreadsheet-scale', description: JSON.stringify(report) });
  expect(keystrokeP95Ms).toBeLessThanOrEqual(SPREADSHEET_SCALE_BUDGETS.keystrokeP95Ms);
  expect(keystrokeMaxMs).toBeLessThanOrEqual(SPREADSHEET_SCALE_BUDGETS.keystrokeMaxMs);
});
