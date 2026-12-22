import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { dragAcrossFirstLine, dropPdf, pageOneDrawn } from './pdf-document-pages';

// The Zoom tool and Zoom to selection (docs/specs/035-pdf-documents/reading-surface.md "The toolbar", "View";
// keyboard-shortcuts.md "Tools": Z): a dragged box zoomed to fill the view, a press a step in, and the text selected
// zoomed to fill the view.

const zoomField = (page: import('@playwright/test').Page) =>
  page.getByRole('group', { name: 'Page and zoom' }).getByRole('combobox', { name: 'Zoom' });
const percent = async (page: import('@playwright/test').Page) =>
  Number((await zoomField(page).inputValue()).replace('%', ''));

test('the Zoom tool zooms to a dragged box, and Zoom to selection to the text selected', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Zoom.pdf', await textPdf(3));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const pages = page.locator('[data-pdf-pages]');

  // With nothing selected, Zoom to selection is dimmed.
  const toSelection = await officeMenuItem(page, ['View', 'Zoom', 'Zoom to selection']);
  await expect(toSelection).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // Selected text, zoomed to: the zoom grows past fit width.
  const fitWidth = await percent(page);
  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await (await officeMenuItem(page, ['View', 'Zoom', 'Zoom to selection'])).click();
  await expect.poll(() => percent(page)).toBeGreaterThan(fitWidth * 2);

  // Z takes the Zoom tool; a box dragged round the first line zooms to it; the box shows while dragged.
  await zoomField(page).fill('100');
  await zoomField(page).press('Enter');
  await expect.poll(() => percent(page)).toBe(100);
  await pages.focus();
  await page.keyboard.press('z');
  await expect(pages).toHaveAttribute('data-pdf-area-tool', 'zoom');
  const box = (await pages.boundingBox())!;
  await page.mouse.move(box.x + 330, box.y + 90);
  await page.mouse.down();
  await page.mouse.move(box.x + 480, box.y + 120, { steps: 5 });
  await expect(page.locator('[data-pdf-area-box="zoom"]')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-zoom-box-dark.png') });
  await page.mouse.move(box.x + 640, box.y + 150, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('[data-pdf-area-box="zoom"]')).toHaveCount(0);
  await expect.poll(() => percent(page)).toBeGreaterThan(300);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.screenshot({ path: test.info().outputPath('pdf-zoomed-light.png') });
  await page.emulateMedia({ colorScheme: 'dark' });

  // A press zooms a step in; V puts the tool down.
  const before = await percent(page);
  await page.mouse.click(box.x + 300, box.y + 300);
  await expect.poll(() => percent(page)).toBeGreaterThan(before);
  await page.keyboard.press('v');
  await expect(pages).not.toHaveAttribute('data-pdf-area-tool');

  expectNoPageErrors(pageErrors);
});
