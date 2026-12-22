import { scannedPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { downloadedPdf, dropPdf, PAGE_ONE, pageOneDrawn, scannedWords } from './pdf-document-pages';

// The Highlight tool on a scan (docs/specs/035-pdf-documents/marks.md "Making a mark": An Area highlight): a drag where
// there is no text highlights the area it spans, shown as it goes; it is moved by the arrow keys, undone in one step,
// and leaves as a Square with no border that darkens what is under it.
test('Highlight dragged across a scan highlights the area, which moves and leaves as a Square', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = await scannedPdf([
    await scannedWords(page, ['Invoice 2041', 'Paid in full on delivery', 'Due on 1 March']),
  ]);
  await dropPdf(page, 'Scan.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const area = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="area"]`);

  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('u');
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'highlight');
  const box = (await first.boundingBox())!;
  const at = (x: number, y: number) => [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(0.1, 0.175));
  await page.mouse.down();
  await page.mouse.move(...at(0.62, 0.225), { steps: 8 });
  await expect(page.locator(`${PAGE_ONE} [data-pdf-draft="area"]`)).toBeVisible();
  await page.mouse.up();
  await expect(area).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('pdf-area-highlight.png') });

  // One step of undo, and redone.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(area).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(area).toHaveCount(1);

  // Selected with Select in hand, named for what it is, and moved by an arrow key.
  await page.keyboard.press('v');
  await page.mouse.click(...at(0.3, 0.2));
  const control = page.locator(`${PAGE_ONE} [data-pdf-mark-control]`);
  await expect(control).toHaveAccessibleName(/^Area highlight/);
  const before = (await area.boundingBox())!;
  await control.press('Shift+ArrowRight');
  await expect.poll(async () => (await area.boundingBox())!.x).toBeGreaterThan(before.x + 5);
  await expect(await officeMenuItem(page, ['Format', 'Opacity', '50%'])).toBeEnabled();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  const written = (await downloadedPdf(page)).subarray(stored.length).toString('latin1');
  expect(written).toContain('/Subtype /Square');
  expect(written).toContain('/LDh true');
  expect(written).toContain('/BM /Multiply');
  expectNoPageErrors(pageErrors);
});
