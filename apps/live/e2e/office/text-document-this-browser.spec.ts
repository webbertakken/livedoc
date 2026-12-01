import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { seedOfflineDocuments } from '../offline-seed';

// A text document in This Browser (docs/specs/034-text-documents/live-editing-and-storage.md "A text document in This
// Browser"): no room; its writing is saved in this browser, back after a reload, and downloads as its file.

const BODY = '[role="textbox"][aria-label="Document body"]';
const READY = '[data-text-document-surface="ready"]';

// How many text document states the document's offline record holds.
function savedStates(id: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('livedoc-offline');
    open.onsuccess = () => {
      const read = open.result.transaction('documents').objectStore('documents').get(id);
      read.onsuccess = () => {
        open.result.close();
        resolve(
          (read.result as { textDocuments?: unknown[] } | undefined)?.textDocuments?.length ?? 0,
        );
      };
      read.onerror = () => reject(read.error ?? new Error('read failed'));
    };
    open.onerror = () => reject(open.error ?? new Error('open failed'));
  });
}

test('a text document in This Browser keeps its writing across a reload and downloads it', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer');
  const id = crypto.randomUUID();
  await seedOfflineDocuments(page, [
    {
      id,
      name: 'Kept here',
      folderId: null,
      createdAt: 1,
      savedAt: 1,
      tabs: [{ id: 't1', name: 'Kept here', kind: 'text-document', format: 'odf', elements: [] }],
    },
  ]);
  await page.goto(`/document/${id}`);
  await expect(page.locator(READY)).toBeVisible();
  await page.locator(BODY).click();
  await page.keyboard.type('Written with no server.');
  // Saved in this browser a moment after the typing stops: the status says so once nothing is left to write. A count
  // of saved states alone let a save made mid-typing pass on a slow machine, and the reload lost the rest.
  await expect(page.locator('[data-save-status]')).toHaveAttribute(
    'data-save-status',
    'this-browser',
  );
  await expect.poll(() => page.evaluate(savedStates, id)).toBeGreaterThanOrEqual(1);

  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  await expect(page.locator(BODY)).toHaveText('Written with no server.');
  // Its save status says where it is kept (editing-surface.md "The title row").
  await expect(page.locator('[data-save-status]')).toHaveAttribute(
    'data-save-status',
    'this-browser',
  );

  const downloadItem = await officeMenuItem(page, [
    'File',
    'Download',
    'OpenDocument format (.odt)',
  ]);
  const [download] = await Promise.all([page.waitForEvent('download'), downloadItem.click()]);
  expect(download.suggestedFilename()).toBe('Kept here.odt');
  expectNoPageErrors(pageErrors);
});

// "A page's last moment": a reload inside the save delay begins a save the browser never finishes; the parting copy
// written as the page goes carries the last words into the next open.
test('a text document in This Browser keeps words typed just before a reload', async ({
  page,
  pageErrors,
}) => {
  await page.goto('/explorer');
  const id = crypto.randomUUID();
  await seedOfflineDocuments(page, [
    {
      id,
      name: 'Last words',
      folderId: null,
      createdAt: 1,
      savedAt: 1,
      tabs: [{ id: 't1', name: 'Last words', kind: 'text-document', format: 'odf', elements: [] }],
    },
  ]);
  await page.goto(`/document/${id}`);
  await expect(page.locator(READY)).toBeVisible();
  await page.locator(BODY).click();
  // The page reloads itself the moment the save status reads "saving": within TEXT_DOCUMENT_LOCAL_SAVE_MS, before
  // anything is saved. Polled from the test instead, a loaded machine could finish the save before the poll saw it.
  await page.evaluate(() => {
    const leaveWhileSaving = () => {
      if (
        document.querySelector('[data-save-status]')?.getAttribute('data-save-status') !== 'saving'
      )
        return;
      sessionStorage.setItem('left-while', 'saving');
      location.reload();
    };
    new MutationObserver(leaveWhileSaving).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['data-save-status'],
    });
  });
  const reloaded = page.waitForEvent('load');
  await page.keyboard.insertText('Gone at once.');
  await reloaded;
  expect(await page.evaluate(() => sessionStorage.getItem('left-while'))).toBe('saving');
  await expect(page.locator(READY)).toBeVisible();
  await expect(page.locator(BODY)).toHaveText('Gone at once.');
  expectNoPageErrors(pageErrors);
});
