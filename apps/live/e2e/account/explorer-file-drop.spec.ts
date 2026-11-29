import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { dragOnto, filesDrag } from '../file-drag';
import { signIn } from './sign-in';

// docs/specs/013-workspace/explorer-file-drop.md, signed in: a Word document and an Excel workbook dropped on the
// Explorer become a text document and a spreadsheet where they were dropped, selected together, nothing opens, and
// LiveDoc's picture of each shows without a reload. A guest is refused these kinds where sign-in is offered, so only
// an account reaches this path.

const corpus = (path: string) =>
  new Uint8Array(
    readFileSync(fileURLToPath(new URL(`../../../../packages/${path}`, import.meta.url))),
  );

test('a .docx and a .xlsx dropped by an account are added, selected, and show their previews', async ({
  page,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    localStorage.setItem('livedoc:v2:name-confirmed', '1');
    localStorage.setItem('livedoc:v2:ui-mode', 'dark');
    localStorage.setItem('livedoc:explorer-view', 'card');
  });
  await signIn(page.context(), { baseURL: baseURL!, name: 'Dee Rop' });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible({
    timeout: 30_000,
  });

  const transfer = await filesDrag(page, [
    { name: 'Report.docx', bytes: corpus('text-documents/corpus/word/SampleDoc.docx') },
    { name: 'Ledger.xlsx', bytes: corpus('sheets/corpus/excel/SampleSS.xlsx') },
  ]);
  const pane = page.locator('[data-explorer-pane]');
  await dragOnto(pane, transfer);
  await expect(page.getByTestId('explorer-file-drop-zone')).toContainText(
    'Drop files to add them to My Documents',
  );
  await pane.dispatchEvent('drop', { dataTransfer: transfer });

  const uploads = page.getByRole('region', { name: 'Uploads' });
  await expect(uploads.getByRole('heading')).toHaveText('2 files added', { timeout: 60_000 });
  expect(new URL(page.url()).pathname).toBe('/explorer/all');
  const selected = page.locator('[data-explorer-document][data-selected="true"]');
  await expect(selected).toHaveCount(2);

  // Each preview shows in place, with no reload.
  for (const name of ['Report', 'Ledger'])
    await expect(
      page.locator('[data-explorer-document]', { hasText: name }).locator('img[src^="blob:"]'),
    ).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('explorer-drop-office-dark.png') });
  expectNoPageErrors(pageErrors);
});
