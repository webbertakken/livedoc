import type { Page } from '@playwright/test';
import { textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import { dragAcrossFirstLine, dropPdf, PAGE_ONE, pageOneDrawn } from './pdf-document-pages';

// A PDF document's thumbnail (docs/specs/035-pdf-documents/live-editing-and-storage.md "A browser's thumbnail";
// docs/specs/006-document/document-snapshots.md), in a real browser with its own canvas: LiveDoc's servers hold no
// PDF engine, so an Editor's open surface sends the first page, on white, with the live marks over it. The api then
// answers every list with a white page holding that picture.

test.use({ colorScheme: 'dark' });

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';
const MARKS = `${PAGE_ONE} [data-pdf-mark]`;
const NAME = 'Service agreement';

/** What the picture inside a thumbnail's SVG holds: its size, its corner's colour, and how much of it is highlighted. */
const pictureIn = (page: Page, svg: string) =>
  page.evaluate(async (markup) => {
    const href = /href="(data:image\/jpeg;base64,[^"]+)"/.exec(markup)?.[1];
    if (!href) return null;
    const image = new Image();
    image.src = href;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let highlighted = 0;
    let rows = 0;
    // A highlight multiplied onto white paper: red and green stay high, blue falls.
    for (let at = 0; at < data.length; at += 4)
      if (data[at]! > 200 && data[at + 1]! > 200 && data[at + 2]! < 190) {
        highlighted += 1;
        rows += Math.floor(at / 4 / canvas.width);
      }
    return {
      width: canvas.width,
      height: canvas.height,
      corner: [data[0]!, data[1]!, data[2]!],
      highlighted,
      // The row the highlight is on, on average, in the picture's pixels.
      highlightRow: highlighted > 0 ? rows / highlighted : null,
    };
  }, svg);

test('an Editor’s open PDF sends its first page, marks included, for the lists to draw', async ({
  page,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  const headers = async () => pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin });
  const thumbnail = async (id: string) =>
    page.request.get(`${apiBase}/documents/${id}/thumbnail`, { headers: await headers() });
  // The surface asks whether a picture is wanted as it opens. The answer is held until a highlight is made, so the
  // one picture this test waits for is known to be drawn with a mark on the page.
  let answer = () => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  const asked: string[] = [];
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  // The drop draws the first page as the document's preview (explorer-file-drop.md "After the drop"); the open
  // surface's own picture is watched from before it opens, since it asks at once, which a route set later can miss.
  await dropPdf(page, `${NAME}.pdf`, await textPdf(2), {
    beforeOpen: () =>
      page.route('**/pdf-documents/*/thumbnail', async (route) => {
        asked.push(route.request().method());
        if (route.request().method() === 'GET') await held;
        await route.continue();
      }),
  });
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const id = new URL(page.url()).pathname.split('/')[2]!;

  // The drop's preview: the first page, nothing on it yet.
  const dropped = await thumbnail(id);
  expect(dropped.status()).toBe(200);
  expect((await pictureIn(page, await dropped.text()))!.highlighted).toBe(0);

  await page.getByRole('button', { name: 'Highlight', exact: true }).click();
  await dragAcrossFirstLine(page, first);
  await expect(page.locator(MARKS)).toHaveCount(1);
  await expect.poll(() => asked).toEqual(['GET']);
  answer();

  // Wanted, so sent: the api answers a white page holding a JPEG of the first page, its highlight on it.
  await expect
    .poll(
      async () => (await pictureIn(page, await (await thumbnail(id)).text()))?.highlighted ?? 0,
      {
        timeout: 30_000,
      },
    )
    .toBeGreaterThan(200);
  const drawn = await thumbnail(id);
  expect(drawn.headers()['content-type']).toContain('image/svg+xml');
  const picture = await pictureIn(page, await drawn.text());
  expect(picture).toMatchObject({ width: 480 });
  expect(picture!.highlighted).toBeGreaterThan(200);
  // On the line it was dragged across (68 points from the top of a 612-point-wide page), at the picture's scale.
  const line = (68 * 480) / 612;
  expect(Math.abs(picture!.highlightRow! - line)).toBeLessThan(6);
  // Light paper, whatever the scheme: the page's corner is white.
  for (const channel of picture!.corner) expect(channel).toBeGreaterThan(240);
  expect(asked).toEqual(['GET', 'PUT']);

  // The Explorer's row draws it.
  await page.goto('/explorer/all');
  const thumbnailBox = page.locator('[data-document-thumbnail]').first();
  // Shown whole: the picture fades in over the sketch that stood for it, and the sketch leaves once the fade is over.
  const shownWhole = async () => {
    await expect(thumbnailBox.locator('img[src^="blob:"]')).toBeVisible({ timeout: 30_000 });
    await expect(thumbnailBox.getByTestId('thumbnail-loader')).toHaveCount(0);
  };
  await shownWhole();
  await page.screenshot({ path: test.info().outputPath('pdf-thumbnail-dark.png') });
  // A scheme has its own snapshot, asked for again: the same light paper in both.
  const lightAnswered = page.waitForResponse(
    (response) =>
      response.url().includes(`/documents/${id}/thumbnail?`) &&
      response.url().includes('appearance=light'),
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await lightAnswered;
  await shownWhole();
  await page.screenshot({ path: test.info().outputPath('pdf-thumbnail-light.png') });
  expectNoPageErrors(pageErrors);
});
