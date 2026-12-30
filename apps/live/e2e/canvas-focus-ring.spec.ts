import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, seedTab, test } from './fixtures';

// docs/specs/008-canvas/canvas-performance.md "The canvas's focus ring": a canvas holding keyboard focus shows its
// ring, and a drag or a pencil stroke on it still repaints around what moves, not the whole canvas. Tiles rastered are counted, not
// timed. Dark mode; synthesised board.

const CANVAS = '[data-canvas-a11y-root]';
const SHAPE = {
  id: 'sq',
  type: 'shape',
  shape: 'square',
  x: 400,
  y: 300,
  width: 100,
  height: 80,
  fillColor: '#ffffff',
};
const COUNTED_MOVES = 10;
// A 1600 by 900 view is some 28 raster tiles; a small shape with its selection chrome, or a short stroke, touches a
// handful.
const MOST_TILES_PER_MOVE = 12;

async function tilesRasteredPerMove(page: Page, from: { x: number; y: number }) {
  const cdp = await page.context().newCDPSession(page);
  let tiles = 0;
  cdp.on('Tracing.dataCollected', ({ value }) => {
    const events = value as { name?: string; args?: { tileData?: unknown } }[];
    tiles += events.filter((e) => e.name === 'RasterTask' && e.args?.tileData).length;
  });
  const traced = new Promise<void>((resolve) =>
    cdp.once('Tracing.tracingComplete', () => resolve()),
  );
  const nextFrames = () =>
    page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  // Past the drag threshold before counting: lifting a shape or starting a stroke is not a move's work.
  await page.mouse.move(from.x + 20, from.y + 10);
  await nextFrames();
  await cdp.send('Tracing.start', {
    categories: 'disabled-by-default-devtools.timeline',
    transferMode: 'ReportEvents',
  });
  for (let i = 1; i <= COUNTED_MOVES; i++) {
    await page.mouse.move(from.x + 20 + i * 6, from.y + 10 + i * 3);
    await nextFrames();
  }
  await cdp.send('Tracing.end');
  await traced;
  await page.mouse.up();
  await cdp.detach();
  return tiles / COUNTED_MOVES;
}

// A canvas holding one small shape, focused and ringed as after any key press, with `key`'s tool in hand.
async function openRingedCanvas(page: Page, key: string) {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/new?blank=1');
  await page.locator(CANVAS).waitFor({ timeout: 30_000 });
  await seedTab(page, [SHAPE]);
  const shape = page.locator('[data-element-id="sq"]').first();
  await shape.waitFor();
  // A press on bare canvas focuses it, and any key after that shows its ring.
  await page.mouse.click(1200, 700);
  await page.keyboard.press(key);
  await expect(page.locator(`${CANVAS}:focus-visible`)).toBeVisible();
  expect(
    await page.locator(CANVAS).evaluate((el) => getComputedStyle(el, '::after').borderTopWidth),
  ).toBe('2px');
  await page.waitForTimeout(1000);
  return shape;
}

async function expectRepaintOnlyAroundWhatMoves(page: Page, from: { x: number; y: number }) {
  const tiles = await tilesRasteredPerMove(page, from);

  // Counted at all, or the bound below would pass on a trace that recorded nothing.
  expect(tiles).toBeGreaterThan(0);
  expect(tiles).toBeLessThanOrEqual(MOST_TILES_PER_MOVE);
  await expect(page.locator(`${CANVAS}:focus-visible`)).toBeVisible();
}

test('a drag on a canvas with keyboard focus repaints only around what moves', async ({
  page,
  pageErrors,
}) => {
  const shape = await openRingedCanvas(page, 'v');
  const box = (await shape.boundingBox())!;

  await expectRepaintOnlyAroundWhatMoves(page, {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  });

  expectNoPageErrors(pageErrors);
});

test('a pencil stroke on a canvas with keyboard focus repaints only around the stroke', async ({
  page,
  pageErrors,
}) => {
  await openRingedCanvas(page, 'p');

  await expectRepaintOnlyAroundWhatMoves(page, { x: 900, y: 600 });

  expectNoPageErrors(pageErrors);
});
