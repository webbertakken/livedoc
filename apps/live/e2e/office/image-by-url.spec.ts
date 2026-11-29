import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import { solidPng } from './office-pictures';

// Insert > Image > By URL (docs/specs/034-text-documents/objects.md "Inserting", docs/specs/009-elements/images.md "A
// picture by its address"): an address the api refuses says why in the dialog, which stays; an address it fetches
// places the picture at the caret, stored in the gallery. The stack never reaches the web: the api's answer for a
// public picture is given here, while its refusal of an http address is the real api's.

const BODY = '[role="textbox"][aria-label="Document body"]';
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

test.use({ colorScheme: 'dark' });

test('a picture is inserted by its address, and a refused address says why', async ({
  page,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 860 });
  // A public picture, as the api answers one it fetched.
  await page.route('**/api/images/by-url?*', async (route) => {
    const asked = new URL(route.request().url()).searchParams.get('url') ?? '';
    if (!asked.startsWith('https://pictures.example/')) return route.continue();
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      headers: { 'X-Image-Original-Name': 'teal.png', 'Cache-Control': 'no-store' },
      body: solidPng(240, 120, [0, 128, 128]),
    });
  });
  await page.goto('/new?kind=text-document');
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const body = page.locator(BODY);
  await body.click();
  await page.keyboard.type('A picture: ');

  const openByUrl = async () => {
    await page
      .getByRole('menubar', { name: 'Menu bar' })
      .getByRole('menuitem', { name: 'Insert' })
      .click();
    await page.getByRole('menuitem', { name: 'Image', exact: true }).click();
    await page.getByRole('menuitem', { name: 'By URL', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Insert image' });
    await expect(dialog).toBeVisible();
    return dialog;
  };

  // An http address: the api refuses it, the dialog stays and says why.
  const dialog = await openByUrl();
  const field = dialog.getByLabel('Image URL');
  await field.fill('http://pictures.example/teal.png');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText('Use an https address of a picture.');
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await page.waitForTimeout(300);
  await dialog.screenshot({ path: test.info().outputPath('image-by-url-refused.png') });

  // An https picture: placed at the caret, its pixels at 96 an inch, selected.
  await field.fill('https://pictures.example/teal.png');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Insert', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const pictures = body.locator('.text-document-picture img');
  await expect(pictures).toHaveCount(1);
  await expect(body.locator('.ProseMirror-selectednode.text-document-picture')).toHaveCount(1);
  expect(await pictures.first().evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBe(240);
  // Stored in the gallery, named by its address.
  const headers = await pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin });
  await expect
    .poll(async () => {
      const res = await page.request.get(`${apiBase}/images`, { headers });
      const listed = res.ok()
        ? ((await res.json()) as { images: { originalName?: string }[] })
        : null;
      return listed?.images.map((i) => i.originalName) ?? [];
    })
    .toContain('teal.png');
  expectNoPageErrors(pageErrors);
});
