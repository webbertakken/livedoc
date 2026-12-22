import type { Page } from '@playwright/test';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, openStartBlank, test } from '../fixtures';
import { dragOnto, filesDrag } from '../file-drag';

// A self-host with every optional service off (docs/specs/003-system-architecture/e2e-smoke.md "Self-hosted") has no
// file storage, so no PDF document can be kept on it (docs/specs/006-document/blob-store.md "Without object storage").
// New Document dims PDF document with why and makes nothing of it (new-document-menu.md, D852), as the wizard does;
// a dropped PDF is refused by name before a byte is sent, with nothing made; `/new?kind=pdf-document` says why; and
// a canvas's add menu offers no PDF from a file.

const NO_FILE_STORAGE = 'This server has no file storage.';

// Every api answer of 500 or more, as `<status> <path>`, and every request to file storage, as `<method> <path>`.
function watchApi(page: Page) {
  const failures: string[] = [];
  const sentToFiles: string[] = [];
  page.on('response', (res) => {
    const url = new URL(res.url());
    if (url.pathname.startsWith('/api/') && res.status() >= 500)
      failures.push(`${res.status()} ${url.pathname}`);
  });
  page.on('request', (req) => {
    const url = new URL(req.url());
    if (url.pathname.startsWith('/api/files/')) sentToFiles.push(`${req.method()} ${url.pathname}`);
  });
  return { failures, sentToFiles };
}

// The api has answered what it stores: what dims PDF document is known.
const capabilitiesAnswered = (page: Page) =>
  page.waitForResponse((res) => new URL(res.url()).pathname === '/api/capabilities');

test('PDF document is dimmed with why, and a PDF is kept nowhere', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  const api = watchApi(page);
  await page.setViewportSize({ width: 1280, height: 860 });

  // New Document: PDF document's row selects and says why in its pane; nothing is made of it.
  const answered = capabilitiesAnswered(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await answered;
  await page.getByRole('button', { name: 'More new document choices' }).click();
  const row = page.getByRole('menuitem', { name: 'PDF document, blank' });
  await expect(row).toHaveAttribute('aria-disabled', 'true');
  await expect(row).toHaveAccessibleDescription(NO_FILE_STORAGE);
  await row.hover();
  const pane = page.getByRole('group', { name: 'PDF document templates' });
  await expect(pane.getByText(NO_FILE_STORAGE)).toBeVisible();
  await expect(pane.getByRole('menuitem', { name: 'Open a PDF file' })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await page.screenshot({ path: test.info().outputPath('new-document-pdf-dimmed-dark.png') });
  // Forced: Playwright waits for a dimmed (aria-disabled) item to be enabled before it clicks.
  await row.click({ force: true });
  await page.keyboard.press('6');
  await expect(page.getByRole('menu', { name: 'New Document' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/explorer/all');
  await page.keyboard.press('Escape');

  // A dropped PDF is refused by name, before a byte of it is read; nothing is made.
  const transfer = await filesDrag(page, [{ name: 'Lease.pdf', bytes: await textPdf(1) }]);
  const explorer = page.locator('[data-explorer-pane]');
  await dragOnto(explorer, transfer);
  await explorer.dispatchEvent('drop', { dataTransfer: transfer });
  const uploads = page.getByRole('region', { name: 'Uploads' });
  await expect(uploads.getByRole('listitem').filter({ hasText: 'Lease.pdf' })).toContainText(
    NO_FILE_STORAGE,
    { timeout: 30_000 },
  );
  await expect(page.locator('[data-explorer-document]', { hasText: 'Lease' })).toHaveCount(0);

  // The wizard dims its PDF document card with why; a Blank PDF asked for by address says why, nothing made.
  const wizardAnswered = capabilitiesAnswered(page);
  await page.goto('/new');
  await wizardAnswered;
  const card = page.getByRole('button', { name: /^PDF document ?:/ });
  await expect(card).toHaveAttribute('aria-disabled', 'true');
  await expect(card).toContainText(NO_FILE_STORAGE);
  await expect(page.getByRole('button', { name: 'Open a PDF file' })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('new-wizard-pdf-dimmed-dark.png') });
  await page.goto('/new?kind=pdf-document');
  await expect(page.getByText("This PDF couldn't be made")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(NO_FILE_STORAGE)).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/new');

  // A canvas's add menu offers no PDF from a file once the host has said it stores none.
  const canvasAnswered = capabilitiesAnswered(page);
  await openStartBlank(page);
  await canvasAnswered;
  await page.locator('[data-document-group]').getByRole('button', { name: 'Add tab' }).click();
  await expect(page.getByRole('menuitem').first()).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'PDF from a file' })).toHaveCount(0);

  // File storage was never asked; the only failing answers are image storage's expected 503s.
  expect(api.sentToFiles).toEqual([]);
  expect(api.failures.filter((f) => !/^503 \/api\/images(\/|$)/.test(f))).toEqual([]);
  expectNoPageErrors(pageErrors);
});
