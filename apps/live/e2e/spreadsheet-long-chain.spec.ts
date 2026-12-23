import { randomUUID } from 'node:crypto';
import { emptyLayout, WorkbookRecord } from '@livedoc/sheets';
import { expect, expectNoPageErrors, guestSigFor, mintSignedGuest, test } from './fixtures';
import {
  ENGINE_ANSWER_MARK,
  heldEngineAnswers,
  holdEngineAnswers,
  installEngineHold,
  releaseEngineAnswers,
} from './held-sheet-engine';
import { isKeystroke, longestMainThreadTaskCpuMs, traceWhile } from './main-thread-cpu';
import { seedOfflineDocuments } from './offline-seed';
import { READY, typeInto } from './spreadsheet-typing';

// docs/specs/029-sheets/formulas.md "Recalculation", performance.md "Rules": the engine works in a Web Worker, so a
// long chain worked out again never holds up the page. 10,000 links, each also summing 400 cells (4 million reads),
// changed at its head. Read from the order things happen in and the CPU the page used, never the time on the clock: a
// busy runner slows the test and changes nothing it asserts.

// No Playwright trace: it snapshots the page around every action, on the main thread measured here.
test.use({ colorScheme: 'dark', trace: 'off', launchOptions: { args: ['--mute-audio'] } });

// The limits on waiting end a hung run; nothing asserted depends on them.
const eventually = expect.configure({ timeout: 60_000 });

test('a long chain worked out again never holds up typing', async ({
  browser,
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  const owner = await mintSignedGuest(page.request);
  await installEngineHold(page);
  await page.addInitScript(
    ({ id, sig }) => {
      localStorage.setItem('livedoc:v2:self-id', id);
      if (sig) localStorage.setItem('livedoc:v2:self-sig', sig);
      localStorage.setItem('livedoc:v2:name-confirmed', '1');
    },
    { id: owner, sig: guestSigFor(owner) },
  );
  await page.goto('/explorer/home');
  let n = 17;
  const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const LINKS = 10_000;
  const SUMMED = 400;
  const layout = emptyLayout(rand, LINKS, 6);
  const [colA, colB] = [layout.cols[0]!, layout.cols[1]!];
  const cells: { r: string; c: string; i: object }[] = [
    { r: layout.rows[0]!, c: colA, i: { n: 1 } },
  ];
  for (let r = 0; r < SUMMED; r++) cells.push({ r: layout.rows[r]!, c: colB, i: { n: 1 } });
  for (let r = 1; r < LINKS; r++)
    cells.push({
      r: layout.rows[r]!,
      c: colA,
      i: {
        f: {
          t: '=@0+SUM(@1)',
          r: [
            { r1: layout.rows[r - 1]!, c1: colA },
            { r1: layout.rows[0]!, c1: colB, r2: layout.rows[SUMMED - 1]!, c2: colB, a: 15 },
          ],
        },
      },
    });
  const id = randomUUID();
  const now = Date.now();
  await seedOfflineDocuments(page, [
    {
      id,
      name: 'Long chain',
      folderId: null,
      createdAt: now,
      savedAt: now,
      tabs: [{ id: 'sheet-tab-1', name: 'Sheet1', kind: 'sheet', elements: [] }],
      sheets: [
        {
          id: 'sheetChain1',
          tabId: 'sheet-tab-1',
          title: 'Sheet1',
          layout,
          cells: cells as never,
          rev: 0,
          createdAt: now,
          updatedAt: now,
          updatedBy: { id: '', name: 'Someone', color: '#94a3b8' },
        },
      ],
      workbook: WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' }),
    },
  ]);
  await page.goto(`/document/${id}`);
  await eventually(page.locator(READY)).toBeVisible();
  const drawn = page.getByRole('grid', { name: 'Sheet1 grid' }).locator('[data-sheet-cells]');
  const shown = (text: string) => drawn.getByText(text, { exact: true });
  // Its first workout in: the third link is 1 + 2 × 400.
  await eventually(shown('801')).toBeVisible();

  const trace = await traceWhile(browser, page, async () => {
    await holdEngineAnswers(page);
    await typeInto(page, 'A1', '2');
    // Typed while the chain is still being worked out: it shows, the third link still its last value.
    await typeInto(page, 'D1', 'typed');
    await eventually(shown('typed')).toBeVisible();
    await eventually(shown('801')).toBeVisible();
    await eventually.poll(() => heldEngineAnswers(page)).toBeGreaterThan(0);

    await releaseEngineAnswers(page);
    await eventually(shown('802')).toBeVisible();
    // The chain's last link, once the Worker is done.
    const nameBox = page.getByRole('textbox', { name: 'Name box' });
    await nameBox.fill(`A${LINKS}`);
    await nameBox.press('Enter');
    await eventually(shown(String(2 + (LINKS - 1) * SUMMED))).toBeVisible();
  });
  // Every task that takes in a keystroke or an answer: what working the chain out costs the page.
  const longest = longestMainThreadTaskCpuMs(
    trace,
    (e) => isKeystroke(e) || e.name === ENGINE_ANSWER_MARK,
  );
  const longestOfAny = longestMainThreadTaskCpuMs(trace);
  console.info(
    `[sheets perf] longest main-thread task while recalculating ${longest.toFixed(0)} ms of CPU, of any kind ${longestOfAny.toFixed(0)} ms`,
  );
  // performance.md "Budgets": no keystroke past 100 ms; a slower machine's headroom on top.
  expect(longest).toBeLessThan(250);
  expectNoPageErrors(pageErrors);
});
