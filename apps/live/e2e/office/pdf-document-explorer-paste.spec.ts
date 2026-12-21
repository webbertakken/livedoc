import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dropPdf, pageOneDrawn } from './pdf-document-pages';

// A PDF file pasted on the Explorer (docs/specs/013-workspace/explorer-file-drop.md "Pasting files";
// files-print-and-sync.md "Opening"): taken as a drop on the folder in view, it becomes a PDF document listed in the
// uploads, which opens.

test('a PDF file pasted on the Explorer becomes a PDF document', async ({ page, pageErrors }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Pasted lease.pdf', await textPdf(1), {
    pasted: true,
    beforeOpen: () => page.screenshot({ path: test.info().outputPath('pdf-explorer-paste.png') }),
  });
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  expectNoPageErrors(pageErrors);
});
