import type { Page } from '@playwright/test';
import {
  applyFlowchartStep,
  createFlowchartStart,
  planFlowchartStep,
  settleFlowcharts,
  type Element,
} from '@livedoc/document';
import {
  expect,
  expectNoPageErrors,
  openStartBlank,
  savedTabElements,
  seedTab,
  test,
} from './fixtures';

// A flowchart grows and stays laid out with the canvas's code (docs/specs/009-elements/flowchart.md "The layout",
// D171; docs/specs/006-document/kinds-outside-the-canvas.md "The editor's state", Growth): Tab on a selected step
// grows the next one, and a generic edit (a delete) lays the chart out again in the same commit, through the settle
// the canvas state registers with the core.

test.use({ colorScheme: 'dark' });

type Saved = Element & { id: string };

// Start, then two steps grown below it: Start -> s1 -> s2.
function chart(): Element[] {
  const start = createFlowchartStart(400, 100);
  let els: Element[] = [start];
  let from = start.id;
  for (const n of [1, 2]) {
    const plan = planFlowchartStep(els, from, 'next', { step: `s${n}`, connector: `c${n}` })!;
    els = applyFlowchartStep(els, plan);
    from = plan.step.id;
  }
  return els.map((e) => (e.id === 's1' ? { ...e, label: 'Review' } : e));
}

const element = (page: Page, id: string) => page.locator(`[data-element-id="${id}"]`).first();
const box = (els: readonly Element[], id: string) =>
  els.find((e) => e.id === id) as Element & { x: number; y: number };

test('Tab on a selected step grows the next one, connected from it', async ({
  page,
  pageErrors,
}) => {
  await openStartBlank(page);
  await seedTab(page, chart());
  await element(page, 's2').click();
  await page.keyboard.press('Tab');
  await page.keyboard.type('Ship');
  await page.keyboard.press('Escape');
  const els = await savedTabElements<Saved>(page, (e) =>
    e.some((x) => x.type === 'shape' && x.label === 'Ship'),
  );
  const grown = els.find((x) => x.type === 'shape' && x.label === 'Ship')!;
  expect(grown.type === 'shape' && grown.flowchartId).toBeTruthy();
  expect(
    els.some(
      (x) =>
        x.type === 'arrow' &&
        x.from.kind === 'pinned' &&
        x.from.elementId === 's2' &&
        x.to.kind === 'pinned' &&
        x.to.elementId === grown.id,
    ),
  ).toBe(true);
  expectNoPageErrors(pageErrors);
});

test('deleting a step lays the chart out again in the same commit', async ({
  page,
  pageErrors,
}) => {
  const seed = chart();
  await openStartBlank(page);
  await seedTab(page, seed);
  await element(page, 's1').click();
  await page.keyboard.press('Delete');
  const els = await savedTabElements<Saved>(page, (e) => !e.some((x) => x.id === 's1'));
  // The last step moved: without the settle it would keep its place below the deleted one.
  expect(box(els, 's2')).not.toMatchObject({ x: box(seed, 's2').x, y: box(seed, 's2').y });
  // Where the package's own settle puts it for the same edit.
  const settled = box(settleFlowcharts(seed, els), 's2');
  expect(box(els, 's2')).toMatchObject({ x: settled.x, y: settled.y });
  expectNoPageErrors(pageErrors);
});
