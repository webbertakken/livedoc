import { DARK_CANVAS_BACKGROUND_COLOR, DEFAULT_BACKGROUND_COLOR } from '@livedoc/document';
import { apiBase, darkVisitor, seedDocument } from './audit-screens';
import { expect, expectNoPageErrors, mintSignedGuest, ownerHeaders, test } from './fixtures';
import { box, seedHomeDocument } from './home-seed';

// The Explorer asks only for snapshots that exist (docs/specs/006-document/document-snapshots.md, "An
// empty document is never asked for"): the list says which documents are empty, so their cards show
// the undrawn sketch at once and no thumbnail request (and no 404) reaches the console.

test('an empty document is never asked for its thumbnail; a drawn one is', async ({
  page,
  pageErrors,
  baseURL,
}) => {
  const owner = await mintSignedGuest(page.request);
  await darkVisitor(page, owner);
  const origin = new URL(baseURL!).origin;
  const drawn = await seedDocument(page, owner, origin);
  const empty = crypto.randomUUID();
  const created = await page.request.post(`${apiBase}/documents`, {
    headers: ownerHeaders(owner, { Origin: origin }),
    data: {
      id: empty,
      name: 'Nothing yet',
      tabs: [{ id: crypto.randomUUID(), name: 'Tab 1', elements: [] }],
    },
  });
  expect(created.ok()).toBe(true);

  const asked: string[] = [];
  const missing: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/thumbnail')) asked.push(r.url());
  });
  page.on('response', (r) => {
    if (r.url().includes('/thumbnail') && r.status() === 404) missing.push(r.url());
  });

  await page.goto('/explorer/recent');
  await expect(page.getByText('Nothing yet', { exact: true }).first()).toBeVisible({
    timeout: 15_000,
  });
  await expect.poll(() => asked.some((u) => u.includes(drawn)), { timeout: 15_000 }).toBe(true);

  expect(asked.filter((u) => u.includes(empty))).toEqual([]);
  expect(missing).toEqual([]);
  expectNoPageErrors(pageErrors);
});

// A thumbnail is the tab as the viewer would see it on opening it (document-snapshots.md "In the viewer's
// half"): a Default document stored in the light half previews on the dark canvas in dark chrome, before anyone
// opens it, and on the light one once the viewer switches to light.
test('a thumbnail is drawn in the viewer’s appearance, before the document is opened', async ({
  page,
  pageErrors,
  baseURL,
}) => {
  const owner = await mintSignedGuest(page.request);
  await darkVisitor(page, owner);
  const origin = new URL(baseURL!).origin;
  const drawn = await seedDocument(page, owner, origin);

  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes(`/documents/${drawn}/thumbnail`)) asked.push(r.url());
  });
  const rgb = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
  };
  // The box the snapshot sits in takes the snapshot's own canvas colour.
  const thumbCanvas = () =>
    page
      .locator('img[src^="blob:"]')
      .first()
      .evaluate((el) => getComputedStyle(el.parentElement!).backgroundColor);

  await page.goto('/explorer/recent');
  await expect
    .poll(() => asked.some((u) => u.includes('appearance=dark')), { timeout: 15_000 })
    .toBe(true);
  await expect.poll(thumbCanvas, { timeout: 15_000 }).toBe(rgb(DARK_CANVAS_BACKGROUND_COLOR));

  // Switched on the real control, which cycles: the open Explorer asks for the other half at once.
  await page.getByRole('button', { name: 'More', exact: true }).click();
  const appearance = page.getByRole('menu').getByRole('menuitem', { name: /^Appearance: / });
  await expect(appearance).toHaveText('Appearance: Dark');
  for (let i = 0; i < 3; i++) {
    if ((await appearance.textContent()) === 'Appearance: Light') break;
    await appearance.click();
  }
  await expect(appearance).toHaveText('Appearance: Light');
  await expect
    .poll(() => asked.some((u) => u.includes('appearance=light')), { timeout: 15_000 })
    .toBe(true);
  await expect.poll(thumbCanvas, { timeout: 15_000 }).toBe(rgb(DEFAULT_BACKGROUND_COLOR));

  expectNoPageErrors(pageErrors);
});

// Every picture is a bitmap (document-snapshots.md "Pictures"): the server draws what its one typeface holds, and the
// browser draws the rest once, so a board of thousands of elements costs a list no more than a box does.
test('a list shows bitmaps, whoever drew them, and the preview a large one over the small', async ({
  page,
  pageErrors,
  baseURL,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const owner = await mintSignedGuest(page.request);
  await darkVisitor(page, owner);
  const origin = new URL(baseURL!).origin;
  // Saved an hour ago: the server leaves a document just written to the browser too.
  const savedAt = Date.now() - 3_600_000;
  const plain = await seedHomeDocument(
    page.request,
    owner,
    origin,
    'Plain words',
    undefined,
    savedAt,
  );
  const emoji = await seedHomeDocument(
    page.request,
    owner,
    origin,
    'Emoji',
    [box('a', '🚀 日本語', 40, 40)],
    savedAt,
  );

  const answered = new Map<string, string>();
  page.on('response', (r) => {
    const url = new URL(r.url());
    if (!url.pathname.endsWith('/thumbnail')) return;
    const id = url.pathname.split('/').at(-2)!;
    answered.set(`${id} ${url.searchParams.get('size')}`, r.headers()['content-type'] ?? '');
  });
  await page.goto('/explorer/all');
  const picturesIn = (scope: string) =>
    page.locator(`${scope} img[src^="blob:"]`).evaluateAll((all) =>
      Promise.all(
        all.map(async (img) => {
          const { type } = await (await fetch((img as HTMLImageElement).src)).blob();
          return { type, wide: (img as HTMLImageElement).naturalWidth };
        }),
      ),
    );
  for (const { id } of [plain, emoji])
    await expect
      .poll(() => picturesIn(`[data-list] [data-explorer-document="${id}"]`), { timeout: 20_000 })
      .toEqual([{ type: 'image/png', wide: 480 }]);
  expect(answered.get(`${plain.id} small`)).toContain('image/png');
  expect(answered.get(`${emoji.id} small`)).toContain('image/svg+xml');

  for (const { id } of [plain, emoji]) {
    await page
      .locator(`[data-list] [data-explorer-document="${id}"]`)
      .click({ position: { x: 300, y: 8 } });
    // The small one stands in until the large one has faded in over it, and then goes.
    await expect
      .poll(
        async () => (await picturesIn('[aria-label="Preview"]')).map(({ wide }) => wide > 480),
        {
          timeout: 20_000,
        },
      )
      .toEqual([true]);
    expect(answered.has(`${id} large`)).toBe(true);
  }
  expectNoPageErrors(pageErrors);
});
