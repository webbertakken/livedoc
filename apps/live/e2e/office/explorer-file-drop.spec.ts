import type { JSHandle, Locator, Page } from '@playwright/test';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';

// docs/specs/013-workspace/explorer-file-drop.md: files dragged from the computer onto the Explorer land where they are
// dropped, with the upload list's progress; nothing opens, what was made is selected, and a PDF's preview is drawn.

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

/** A drag of these files, as the operating system hands one to the page. */
async function filesDrag(
  page: Page,
  files: { name: string; bytes: Uint8Array }[],
): Promise<JSHandle<DataTransfer>> {
  return page.evaluateHandle(
    (list) => {
      const transfer = new DataTransfer();
      for (const { name, base64 } of list) {
        const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        transfer.items.add(new File([data], name));
      }
      return transfer;
    },
    files.map(({ name, bytes }) => ({ name, base64: Buffer.from(bytes).toString('base64') })),
  );
}

async function dragOnto(target: Locator, transfer: JSHandle<DataTransfer>) {
  await target.dispatchEvent('dragenter', { dataTransfer: transfer });
  await target.dispatchEvent('dragover', { dataTransfer: transfer });
}

const uploads = (page: Page) => page.getByRole('region', { name: 'Uploads' });
const selected = (page: Page) => page.locator('[data-explorer-document][data-selected="true"]');

test('PDFs, a spreadsheet and a text document dropped on the pane are added, selected, and nothing opens', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const previews = page.waitForResponse(
    (r) =>
      r.request().method() === 'PUT' &&
      /\/pdf-documents\/[^/]+\/thumbnail$/.test(new URL(r.url()).pathname),
  );
  const transfer = await filesDrag(page, [
    { name: 'Lease.pdf', bytes: await textPdf(2) },
    { name: 'Invoice.pdf', bytes: await textPdf(1) },
    { name: 'Budget.csv', bytes: new TextEncoder().encode('Item,Cost\nTea,3\n') },
    { name: 'Notes.md', bytes: new TextEncoder().encode('# Notes\n\nBring tea.\n') },
    { name: 'Holiday.zip', bytes: new Uint8Array([80, 75, 3, 4]) },
  ]);
  const pane = page.locator('[data-explorer-pane]');
  await dragOnto(pane, transfer);
  await expect(page.getByTestId('explorer-file-drop-zone')).toContainText(
    'Drop files to add them to My Documents',
  );
  await page.screenshot({ path: test.info().outputPath('explorer-drop-zone-dark.png') });
  await pane.dispatchEvent('drop', { dataTransfer: transfer });

  // Each file has its row and bar; the one LiveDoc can't open says why, with Retry.
  await expect(uploads(page).getByRole('heading')).toHaveText('4 files added, 1 failed', {
    timeout: 60_000,
  });
  const bars = uploads(page).getByRole('progressbar');
  await expect(bars).toHaveCount(6);
  await expect(uploads(page).getByRole('progressbar', { name: 'Lease.pdf' })).toHaveAttribute(
    'aria-valuenow',
    '100',
  );
  await expect(uploads(page).getByText("LiveDoc can't open this kind of file")).toBeVisible();
  await expect(uploads(page).getByRole('button', { name: 'Retry Holiday.zip' })).toBeVisible();

  // Nothing opened; the four documents are the selection.
  expect(new URL(page.url()).pathname).toBe('/explorer/all');
  await expect(selected(page)).toHaveCount(4);
  await expect(selected(page).getByRole('link', { name: 'Lease', exact: true })).toBeVisible();
  await expect(selected(page).getByRole('link', { name: 'Invoice', exact: true })).toBeVisible();
  await expect(selected(page).getByRole('link', { name: 'Budget', exact: true })).toBeVisible();
  await expect(selected(page).getByRole('link', { name: 'Notes', exact: true })).toBeVisible();
  expect((await previews).ok()).toBe(true);
  // The PDFs' previews are drawn here; every preview shows without a reload.
  for (const name of ['Lease.pdf', 'Invoice.pdf'])
    await expect(uploads(page).getByRole('listitem').filter({ hasText: name })).toHaveAttribute(
      'data-upload-preview',
      'done',
    );
  // A text document made from a file has content as it is made (card 66), so LiveDoc's picture of it shows too.
  for (const name of ['Lease', 'Invoice', 'Notes'])
    await expect(
      page.locator('[data-explorer-document]', { hasText: name }).locator('img[src^="blob:"]'),
    ).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: test.info().outputPath('explorer-drop-added-dark.png') });

  // Escape clears the selection.
  await page.keyboard.press('Escape');
  await expect(selected(page)).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});

test('a file dropped on a folder lands in that folder', async ({ page, baseURL, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  // The guest the page settled, once it has: the folder is theirs.
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('livedoc:v2:self-sig')), {
      timeout: 15_000,
    })
    .toBeTruthy();
  const headers = await pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin });
  const folderId = crypto.randomUUID();
  const made = await page.request.post(`${apiBase}/folders`, {
    headers,
    data: { id: folderId, name: 'Contracts', parentId: null },
  });
  expect(made.status(), await made.text()).toBe(201);
  await page.reload();
  const folder = page
    .locator('[data-explorer-pane]')
    .getByText('Contracts', { exact: true })
    .first();
  await expect(folder).toBeVisible();

  const transfer = await filesDrag(page, [{ name: 'Signed.pdf', bytes: await textPdf(1) }]);
  await dragOnto(folder, transfer);
  await expect(page.getByTestId('explorer-file-drop-zone')).toContainText(
    'Drop files to add them to Contracts',
  );
  await page.screenshot({ path: test.info().outputPath('explorer-drop-folder-dark.png') });
  await folder.dispatchEvent('drop', { dataTransfer: transfer });
  await expect(uploads(page).getByRole('heading')).toHaveText('1 file added', { timeout: 60_000 });
  expect(new URL(page.url()).pathname).toBe('/explorer/all');

  const listed = await page.request.get(`${apiBase}/documents`, { headers });
  const { documents } = (await listed.json()) as {
    documents: { name: string; folderId: string | null }[];
  };
  expect(documents.find((d) => d.name === 'Signed')?.folderId).toBe(folderId);
  expectNoPageErrors(pageErrors);
});
