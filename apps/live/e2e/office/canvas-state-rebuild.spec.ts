import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

// The canvas's state mounts with the first canvas tab (docs/specs/006-document/kinds-outside-the-canvas.md "The
// editor's state"): adding one to a document without one mounts it around the editor's pane and rebuilds that pane.
// The rebuild loses nothing: split view's read-only pane keeps where it was scrolled, the canvas draws, and the writing
// keeps its words and its caret across the add and back.

const SURFACE_READY = '[data-text-document-surface="ready"]';
const CANVAS = '[data-canvas-root]';
const OTHER_PANE = '[data-split-surface-pane="text-document"]';

test.use({ viewport: { width: 1440, height: 900 } });

async function addTab(page: Page, row: 'tab' | 'text-document'): Promise<void> {
  await page.locator('[data-document-group]').getByRole('button', { name: 'Add tab' }).click();
  await page.locator(`[data-add-tab-row="${row}"]`).click();
}

test('adding the first canvas tab mounts the canvas’s state and loses nothing', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // The trace lines of a production build, for the canvas's state only (lib/debug-log.ts).
  await page.addInitScript(() => localStorage.setItem('livedoc:debug', 'canvas-state'));
  const lines: string[] = [];
  page.on('console', (message) => {
    if (message.text().startsWith('[canvas-state]')) lines.push(message.text());
  });

  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(SURFACE_READY)).toBeVisible();
  await page.locator(`${SURFACE_READY} [role="textbox"]`).click();
  for (let line = 1; line <= 60; line++) {
    await page.keyboard.type(`Alpha ${line}`);
    await page.keyboard.press('Enter');
  }

  // A second text document, written in, then the first beside it, read-only, scrolled into its middle.
  await addTab(page, 'text-document');
  await expect(page.locator(SURFACE_READY)).toBeVisible();
  await expect(page.getByText('Alpha 1', { exact: true })).toHaveCount(0);
  await page.locator(`${SURFACE_READY} [role="textbox"]`).click();
  await page.keyboard.type('Beta here');
  await page.locator('[data-document-group]').getByRole('button', { name: 'Tab menu' }).click();
  await page
    .getByRole('dialog', { name: 'Tab menu' })
    .getByRole('button', { name: 'Side by Side' })
    .click();
  const other = page.locator(OTHER_PANE);
  await expect(other.getByText('Alpha 30', { exact: true })).toBeVisible();
  const scroller = other.locator('.overflow-y-auto').first();
  await scroller.evaluate((el) => (el.scrollTop = 600));
  await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBe(600);
  expect(lines.filter((l) => l.startsWith('[canvas-state] mounted'))).toEqual([]);

  // The first canvas tab: the canvas's state mounts, the canvas draws, the other pane stays where it was.
  await addTab(page, 'tab');
  await expect(page.locator(CANVAS)).toBeVisible();
  await expect
    .poll(() => lines.filter((l) => l.startsWith('[canvas-state] mounted')).length)
    .toBe(1);
  await expect(other.getByText('Alpha 30', { exact: true })).toBeVisible();
  expect(
    await other
      .locator('.overflow-y-auto')
      .first()
      .evaluate((el) => el.scrollTop),
  ).toBe(600);
  await page.screenshot({ path: test.info().outputPath('canvas-beside-the-writing.png') });

  // Back to the writing: its words, and its caret where it was left.
  await page.locator('[data-document-group] [data-tab-stack]').click();
  const list = page.getByRole('dialog', { name: 'Tabs' });
  await list.getByText('Text document', { exact: true }).click();
  await expect(page.locator(SURFACE_READY).filter({ hasText: 'Beta here' })).toBeVisible();
  await page.keyboard.type(', still');
  await expect(page.getByText('Beta here, still', { exact: true })).toBeVisible();
  expect(lines.filter((l) => l.startsWith('[canvas-state] unmounted'))).toEqual([]);
});

// A document opened on its writing waits for nothing of the canvas: its state mounts at the switch to its canvas tab
// (director's ruling, 2026-11-30), and stays when the writing is shown again.
test('a document opened on its writing mounts the canvas’s state only at its canvas tab', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem('livedoc:debug', 'canvas-state'));
  const lines: string[] = [];
  page.on('console', (message) => {
    if (message.text().startsWith('[canvas-state]')) lines.push(message.text());
  });
  const mounted = () => lines.filter((l) => l.startsWith('[canvas-state] mounted')).length;

  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(SURFACE_READY)).toBeVisible();
  await addTab(page, 'tab');
  await expect(page.locator(CANVAS)).toBeVisible();
  await page.locator('[data-document-group] [data-tab-stack]').click();
  await page
    .getByRole('dialog', { name: 'Tabs' })
    .getByText('Untitled document', { exact: true })
    .click();
  await expect(page.locator(SURFACE_READY)).toBeVisible();

  // Opened again on its writing: nothing of the canvas mounts.
  lines.length = 0;
  await page.reload();
  await expect(page.locator(SURFACE_READY)).toBeVisible();
  await page.locator(`${SURFACE_READY} [role="textbox"]`).click();
  await page.keyboard.type('Writing first');
  await page.waitForTimeout(1_000);
  expect(mounted()).toBe(0);

  // Its canvas tab: the state mounts, the canvas draws; back to the writing, it stays.
  await page.locator('[data-document-group] [data-tab-stack]').click();
  await page.getByRole('dialog', { name: 'Tabs' }).getByText('Tab 2', { exact: true }).click();
  await expect(page.locator(CANVAS)).toBeVisible();
  await expect.poll(mounted).toBe(1);
  await page.locator('[data-document-group] [data-tab-stack]').click();
  await page
    .getByRole('dialog', { name: 'Tabs' })
    .getByText('Untitled document', { exact: true })
    .click();
  await expect(page.getByText('Writing first', { exact: true })).toBeVisible();
  expect(lines.filter((l) => l.startsWith('[canvas-state] unmounted'))).toEqual([]);
});
