import { apiBase } from './audit-screens';
import { expect, guestSigFor, mintSignedGuest, ownerHeaders, test, inClassic } from './fixtures';

// A document card dragged by its picture (docs/specs/013-workspace/folders.md "Drag-and-drop",
// explorer-file-drop.md "Vocabulary"): the card is the drag, carrying the document and no picture file, and the
// folder it lands on files it.

// Classic's cards.
test.beforeEach(({ page }) => inClassic(page));

test('a card dragged by its picture moves the document into the folder', async ({
  page,
  baseURL,
}) => {
  const owner = await mintSignedGuest(page.request);
  const headers = ownerHeaders(owner, {
    Origin: new URL(baseURL!).origin,
    'Content-Type': 'application/json',
  });
  const seed = async (path: string, data: unknown) =>
    expect((await page.request.post(`${apiBase}${path}`, { headers, data })).ok()).toBe(true);
  await seed('/folders', { id: crypto.randomUUID(), name: 'Archive' });
  await seed('/documents', {
    id: crypto.randomUUID(),
    name: 'Drawn',
    folderId: null,
    tabs: [
      {
        id: crypto.randomUUID(),
        name: 'Tab 1',
        elements: [
          { id: 's1', type: 'shape', shape: 'rectangle', x: 0, y: 0, width: 200, height: 120 },
        ],
      },
    ],
  });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(
    ({ id, sig }) => {
      localStorage.setItem('livedoc:v2:self-id', id);
      if (sig) localStorage.setItem('livedoc:v2:self-sig', sig);
      localStorage.setItem('livedoc:v2:name-confirmed', '1');
      localStorage.setItem('livedoc:explorer-view', 'card');
    },
    { id: owner, sig: guestSigFor(owner) },
  );
  await page.goto('/explorer/all');
  const card = page.locator('[data-explorer-document]').first();
  const picture = card.locator('img').first();
  await expect(picture).toBeVisible({ timeout: 30_000 });
  // What the browser starts the drag from, and what it carries, as the page sees it.
  await page.evaluate(() => {
    window.addEventListener(
      'dragstart',
      (e) => {
        const w = window as unknown as { started: { source: string; types: string[] } };
        w.started = {
          source: (e.target as Element).tagName,
          types: [...(e.dataTransfer?.types ?? [])],
        };
      },
      { once: true },
    );
  });
  const folder = page.locator('[data-explorer-pane]').getByText('Archive', { exact: true }).first();
  await picture.dragTo(folder);
  const started = await page.evaluate(
    () => (window as unknown as { started: { source: string; types: string[] } }).started,
  );
  expect(started.source).not.toBe('IMG');
  expect(started.types).toContain('application/x-livedoc-id');
  expect(started.types).not.toContain('Files');
  await expect(
    page.getByRole('region', { name: 'Notifications' }).getByText('“Drawn” moved to “Archive”'),
  ).toBeVisible();
});
