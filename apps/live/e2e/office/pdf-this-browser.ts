// What a browser run of a PDF document in This Browser reads and does (docs/specs/035-pdf-documents/
// live-editing-and-storage.md "Offline and This Browser"): the files this browser's own store holds, the offline
// record's live changes, and a row's menu in the Explorer.
import type { Page } from '@playwright/test';

/**
 * The files this browser's own store holds whole, by name, in the origin private file system. A file still being
 * written is there by name and empty until its write is closed: it is not held yet.
 */
export const keptFiles = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const blobs = await root.getDirectoryHandle('blobs', { create: true });
    type Entry = [string, { getFile: () => Promise<File> }];
    const names: string[] = [];
    for await (const [name, handle] of (
      blobs as unknown as { entries: () => AsyncIterable<Entry> }
    ).entries())
      if ((await handle.getFile()).size > 0) names.push(name);
    return names.sort();
  });

/** How many PDF tabs of the document's offline record hold live changes; null when this browser has no record. */
export const savedStates = (page: Page, id: string) =>
  page.evaluate(
    (documentId) =>
      new Promise<number | null>((resolve, reject) => {
        const open = indexedDB.open('livedoc-offline');
        open.onsuccess = () => {
          const read = open.result
            .transaction('documents')
            .objectStore('documents')
            .get(documentId);
          read.onsuccess = () => {
            open.result.close();
            const rec = read.result as { pdfDocuments?: unknown[] } | undefined;
            resolve(rec ? (rec.pdfDocuments?.length ?? 0) : null);
          };
          read.onerror = () => reject(read.error ?? new Error('read failed'));
        };
        open.onerror = () => reject(open.error ?? new Error('open failed'));
      }),
    id,
  );

/** A row's menu in the Explorer, by the document's name. */
export async function rowMenu(page: Page, name: string, item: string): Promise<void> {
  await page
    .getByRole('button', { name: `Menu for ${name}`, exact: true })
    .first()
    .click();
  await page.getByRole('menu').last().getByText(item, { exact: true }).click();
}
