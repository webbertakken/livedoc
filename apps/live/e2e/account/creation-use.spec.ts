import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test, openImport } from '../fixtures';
import { syntheticExportZip } from '../ms-whiteboard-board';
import { signIn } from './sign-in';

// Making a document is a use, a bulk import is not (docs/specs/013-workspace/explorer-home.md
// "Making a document"; docs/specs/015-api/api.md "Marking a document used"), signed in: a board
// imported on its own and a document an API client makes are in Jump back in unopened; one the API
// client makes with markUsed: false is not, nor a two-board import.

test.use({ colorScheme: 'dark', viewport: { width: 1280, height: 800 } });

// Ida, signed in to the page's context, with the editor's first-run prompts already seen; returns the headers a
// seeding call as Ida sends.
async function signedIn(page: Page, baseURL: string): Promise<Record<string, string>> {
  await page.addInitScript(() => {
    localStorage.setItem('livedoc:v2:name-confirmed', '1');
  });
  const ida = await signIn(page.context(), { baseURL, name: 'Ida Maker' });
  return ida.apiHeaders();
}

async function apiCreate(
  page: Page,
  headers: Record<string, string>,
  name: string,
  extra: Record<string, unknown> = {},
): Promise<void> {
  const id = crypto.randomUUID();
  const res = await page.request.post('/api/documents', {
    headers,
    data: { id, name, tabs: [{ id: crypto.randomUUID(), name: 'Tab 1', elements: [] }], ...extra },
  });
  expect(res.status(), `create ${name}`).toBe(201);
}

async function importBoards(page: Page, boards: 1 | 2): Promise<void> {
  await openImport(page, 'Microsoft Whiteboard');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a .zip' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'boards.zip',
    mimeType: 'application/zip',
    buffer: syntheticExportZip(boards),
  });
  // One board imports at once; several are listed first, to choose from.
  if (boards === 2) await page.getByRole('button', { name: 'Import 2 boards' }).click();
  await expect(page.getByTestId('import-documents')).toContainText('Sprint board');
}

// Jump Back In's documents: the grid on a wide screen, the strip on a phone.
const jumpBackIn = (page: Page) =>
  page.getByRole('region', { name: 'Jump Back In' }).getByRole('listitem');

test('an API client’s document is in Jump Back In unless it says markUsed: false', async ({
  page,
  baseURL,
  pageErrors,
}) => {
  const headers = await signedIn(page, baseURL!);
  await apiCreate(page, headers, 'Made by a script');
  await apiCreate(page, headers, 'One of a batch', { markUsed: false });

  await page.goto('/explorer/home?design=classic');
  await expect(jumpBackIn(page).getByRole('link', { name: 'Made by a script' })).toBeVisible({
    timeout: 30_000,
  });
  await expect(jumpBackIn(page).getByRole('link', { name: 'One of a batch' })).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});

test('signed in, a single imported board is in Jump Back In; a two-board import is not', async ({
  page,
  baseURL,
  pageErrors,
}) => {
  await signedIn(page, baseURL!);
  await importBoards(page, 2);
  await page.goto('/explorer/home?design=classic');
  await expect(page.getByRole('region', { name: 'Jump Back In' })).toContainText(
    'The documents you use most and last will gather here.',
    { timeout: 30_000 },
  );

  await importBoards(page, 1);
  await page.goto('/explorer/home?design=classic');
  await expect(jumpBackIn(page).getByRole('link')).toHaveCount(1);
  await expect(jumpBackIn(page).getByRole('link', { name: 'Sprint board' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('signed-in-import-home.png') });
  expectNoPageErrors(pageErrors);
});
