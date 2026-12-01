import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, openStartBlank, test } from '../fixtures';
import { pageOneDrawn } from './pdf-document-pages';

// docs/specs/035-pdf-documents/reading-surface.md "The view is the person's": a PDF tab shown again, another tab of
// its document shown in between, opens on the page and zoom it was left on.

test.use({ viewport: { width: 1280, height: 860 } });

test('a PDF tab shown again opens on its page and zoom', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await openStartBlank(page);
  const group = page.locator('[data-document-group]');
  await group.getByRole('button', { name: 'Add tab' }).click();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('menuitem', { name: 'PDF from a file' }).click();
  await (
    await choosing
  ).setFiles({
    name: 'Ten pages.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await textPdf(10)),
  });
  await pageOneDrawn(page);

  const zoom = page.getByRole('combobox', { name: 'Zoom' });
  const pageBox = page.getByRole('textbox', { name: /page/i }).first();
  await page.getByRole('button', { name: 'Zoom in' }).click();
  const zoomed = await zoom.inputValue();
  await pageBox.fill('5');
  await pageBox.press('Enter');
  await expect(pageBox).toHaveValue('5');

  const tabs = () => group.getByRole('button', { name: /all tabs/ });
  await tabs().click();
  await page.getByRole('dialog', { name: 'Tabs' }).getByText('Tab 1', { exact: true }).click();
  await expect(page.locator('[data-canvas-root]')).toBeVisible();
  await tabs().click();
  await page.getByRole('dialog', { name: 'Tabs' }).getByText('Ten pages', { exact: true }).click();

  await expect(pageBox).toHaveValue('5');
  await expect(zoom).toHaveValue(zoomed);
  await page.screenshot({ path: test.info().outputPath('pdf-tab-return.png') });
  expectNoPageErrors(pageErrors);
});
