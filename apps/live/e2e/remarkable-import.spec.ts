// The reMarkable import end to end (docs/specs/020-import-export/remarkable-import.md "Where it lives", "Documents"),
// on notebooks built from rmscene's pages: list, import, report, one document per notebook, a Sketch tab per page.
import { Buffer } from 'node:buffer';
import type { Page } from '@playwright/test';
import { layerFingerprint, type Element } from '@livedoc/document';
import { fixture, rmdoc } from '@livedoc/remarkable/testing';
import type { StoredDocument, StoredTab } from './stored';
import {
  test,
  expect,
  expectNoPageErrors,
  pageOwnerHeaders,
  startBlankDocument,
  switchToTab,
} from './fixtures';

test.use({ colorScheme: 'dark' });

const notebook = (
  id: string,
  visibleName: string,
  pages: { id: string; bytes?: Uint8Array }[],
) => ({
  name: `${visibleName}.rmdoc`,
  mimeType: 'application/zip',
  buffer: Buffer.from(
    rmdoc({
      id,
      metadata: {
        visibleName,
        type: 'DocumentType',
        createdTime: '1764400000000',
        lastModified: '1764403600000',
      },
      pages,
    }),
  ),
});

// The open document's tabs as the api stored them: name, mode, background and element count.
async function storedTabs(page: Page) {
  const headers = await pageOwnerHeaders(page);
  return page.evaluate(async (headers) => {
    const id = location.pathname.split('/').filter(Boolean).pop()!;
    const stored = (await (
      await fetch(`/api/documents/${id}`, { headers })
    ).json()) as StoredDocument;
    return Promise.all(
      (stored.document?.tabs ?? []).map(async (t: { id: string; name: string }) => {
        const got = (await (
          await fetch(`/api/documents/${id}/tabs/${t.id}`, { headers })
        ).json()) as StoredTab;
        return {
          name: t.name,
          opensIn: got.tab?.opensIn,
          backgroundPattern: got.tab?.backgroundPattern,
          elements: (got.tab?.elements ?? []).length,
        };
      }),
    );
  }, headers);
}

// The Explorer page header's "Import from" toolbar opens the import.
async function openRemarkableImport(page: Page): Promise<void> {
  await page.goto('/explorer/recent');
  await page
    .getByRole('toolbar', { name: 'Import from' })
    .getByRole('button', { name: 'Import from reMarkable' })
    .click();
}

test('reMarkable notebooks open as their own documents, a Sketch tab per page', async ({
  page,
  pageErrors,
}) => {
  await startBlankDocument(page);
  await openRemarkableImport(page);
  const dialog = page.getByRole('dialog', { name: 'Import from reMarkable' });
  await page.screenshot({ path: test.info().outputPath('remarkable-pick.png') });
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose files', exact: true }).click();
  await (
    await chooser
  ).setFiles([
    notebook('11111111-0000-4000-8000-000000000001', 'Meeting notes', [
      { id: 'p1', bytes: fixture('Normal_AB.rm') },
      { id: 'p2', bytes: fixture('Color_and_tool_v3.14.4.rm') },
    ]),
    notebook('11111111-0000-4000-8000-000000000002', 'Ideas', [
      { id: 'p1', bytes: fixture('Lines_v2.rm') },
    ]),
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') },
  ]);

  // Several notebooks are listed first, each with its date and pages; the refused file is left out.
  const list = page.getByRole('group', { name: 'Notebooks to import' });
  await expect(list).toContainText('Meeting notes');
  await expect(list).toContainText('Edited 29 Nov 2025 · 2 pages');
  await expect(list).toContainText('Ideas');
  await expect(dialog.getByRole('alert')).toHaveText(
    '1 file will be left out; the report says why.',
  );
  await page.screenshot({ path: test.info().outputPath('remarkable-list.png') });

  await page.getByRole('button', { name: 'Import 2 notebooks' }).click();
  const report = page.getByTestId('import-image-report');
  await expect(report).toContainText('Import complete');
  await expect(report).toContainText("notes.txt · This file couldn't be read.");
  const documents = page.getByTestId('import-documents');
  await expect(documents).toContainText('Meeting notes');
  await expect(documents).toContainText('Ideas');
  await page.screenshot({ path: test.info().outputPath('remarkable-report.png') });

  await documents.getByRole('link', { name: 'Meeting notes' }).click();
  await expect(page.getByText('Meeting notes').first()).toBeVisible();
  // The document says where it came from and when it last synced (docs/specs/020-import-export/remarkable-import.md
  // "Notebook origin"), the date the api stamped.
  const synced = new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const mark = page.getByRole('img', { name: `From reMarkable, last synced ${synced}` });
  await expect(mark).toBeVisible();
  await mark.hover();
  await expect(page.getByRole('tooltip')).toContainText(`Last synced ${synced}.`);
  await page.screenshot({ path: test.info().outputPath('remarkable-synced.png') });
  await page.mouse.move(0, 0);
  // Typed text lands as text on the first page.
  await expect(page.getByText('AB', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('remarkable-page-1.png') });
  // A tab per page, in page order, each opening in Sketch mode on a plain page.
  await expect
    .poll(() => storedTabs(page), { timeout: 15_000 })
    .toEqual([
      { name: 'Page 1', opensIn: 'draw', backgroundPattern: 'blank', elements: 1 },
      { name: 'Page 2', opensIn: 'draw', backgroundPattern: 'blank', elements: 25 },
    ]);
  await switchToTab(page, 'Page 2');
  await expect(page.locator('[data-document-group]')).toContainText('Page 2');
  await page.screenshot({ path: test.info().outputPath('remarkable-page-2.png') });
  expectNoPageErrors(pageErrors);
});

// What a notebook's import recorded is the fingerprint of each tab's elements, so a later import tells a person's edit
// from a save that changed no element (docs/specs/020-import-export/remarkable-import.md "Importing again"). The
// fingerprint taken from the landed elements is the one the api's stored elements give, and reading a tab in the editor
// leaves them as they were.
test('opening an imported notebook leaves each tab\u2019s elements as its origin recorded them', async ({
  page,
  pageErrors,
}) => {
  await startBlankDocument(page);
  await openRemarkableImport(page);
  const chooser = page.waitForEvent('filechooser');
  await page
    .getByRole('dialog', { name: 'Import from reMarkable' })
    .getByRole('button', { name: 'Choose files', exact: true })
    .click();
  await (
    await chooser
  ).setFiles([
    notebook('11111111-0000-4000-8000-000000000003', 'Field notes', [
      { id: 'p1', bytes: fixture('Normal_AB.rm') },
      { id: 'p2', bytes: fixture('Color_and_tool_v3.14.4.rm') },
      { id: 'p3' },
    ]),
  ]);
  await expect(page.getByTestId('import-image-report')).toContainText('Import complete');
  await page.getByTestId('import-documents').getByRole('link', { name: 'Field notes' }).click();
  await expect(page.getByText('Field notes').first()).toBeVisible();

  // Open every tab, the blank one too: what a person reading the notebook does.
  for (const name of ['Page 1', 'Page 2', 'Page 3']) {
    await switchToTab(page, name);
    await expect(page.locator('[data-document-group]')).toContainText(name);
  }

  const headers = await pageOwnerHeaders(page);
  const read = () =>
    page.evaluate(async (headers) => {
      const id = location.pathname.split('/').filter(Boolean).pop()!;
      const got = (await (await fetch(`/api/documents/${id}`, { headers })).json()) as {
        document: { tabs: { id: string; name: string }[]; notebookOrigin: StoredOrigin | null };
      };
      const tabs = await Promise.all(
        got.document.tabs.map(async (t) => {
          const { tab } = (await (
            await fetch(`/api/documents/${id}/tabs/${t.id}`, { headers })
          ).json()) as { tab: { rev: number; elements?: Element[] } };
          return { id: t.id, name: t.name, rev: tab.rev, elements: tab.elements ?? [] };
        }),
      );
      return { origin: got.document.notebookOrigin, tabs };
    }, headers);
  type StoredOrigin = { pages: { tabId: string; rev: number; fingerprint: string | null }[] };

  // The origin holds a fingerprint per page, and the stored tab's elements still have it.
  const { origin, tabs } = await read();
  expect(origin?.pages).toHaveLength(3);
  for (const recorded of origin!.pages) {
    const tab = tabs.find((t) => t.id === recorded.tabId)!;
    expect(recorded.fingerprint, tab.name).toMatch(/^[0-9a-f]{16}$/);
    expect(layerFingerprint(tab.elements), tab.name).toBe(recorded.fingerprint);
  }
  expectNoPageErrors(pageErrors);
});
