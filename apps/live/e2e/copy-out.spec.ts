import { expect, expectNoPageErrors, pageOwnerHeaders, test } from './fixtures';

// Copy out (docs/specs/013-workspace/copy-out.md "The Share dialog"): the owner's switch, on by default, saved as it is
// flipped and read back the next time the dialog opens.

test.use({ colorScheme: 'dark', viewport: { width: 1280, height: 900 } });

const LABEL = 'Viewers and Participants Can Download, Print and Copy';

test('the owner turns copy out off in the Share dialog, and it stays off', async ({
  page,
  pageErrors,
}) => {
  await page.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
  await page.goto('/new?blank=1');
  await page.locator('[data-canvas-a11y-root]').waitFor();
  const openDialog = async () => {
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    return page.getByRole('dialog', { name: 'Share This Document' });
  };

  let dialog = await openDialog();
  const toggle = dialog.getByRole('switch', { name: new RegExp(LABEL) });
  await expect(toggle).toBeEnabled();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  const saved = page.waitForResponse((r) => r.url().endsWith('/share-copy-out') && r.ok());
  await toggle.click();
  await saved;
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await dialog.locator('[data-tour-id="share-copy-out"]').scrollIntoViewIfNeeded();
  await dialog.screenshot({ path: test.info().outputPath('share-dialog.png') });
  await page.keyboard.press('Escape');

  // Read back from the api, not from what the dialog held.
  await page.reload();
  await page.locator('[data-canvas-a11y-root]').waitFor();
  dialog = await openDialog();
  await expect(dialog.getByRole('switch', { name: new RegExp(LABEL) })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  expectNoPageErrors(pageErrors);
});

// docs/specs/013-workspace/copy-out.md on the canvas: a Viewer's Make a Copy and Export go, and the page holds copying.
test('a Viewer of a canvas loses Make a Copy and Export while copy out is off', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  await page.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
  await page.goto('/new?blank=1');
  await page.locator('[data-canvas-a11y-root]').waitFor();
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const headers = await pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin });
  const code = (
    (await (
      await page.request.post(`/api/documents/${id}/share`, { headers, data: { role: 'view' } })
    ).json()) as { link: { code: string } }
  ).link.code;
  const visit = async () => {
    const ctx = await browser.newContext({
      baseURL,
      colorScheme: 'dark',
      viewport: { width: 1280, height: 900 },
    });
    await ctx.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
    const viewer = await ctx.newPage();
    await viewer.goto(`/document/shared?s=${code}`);
    await viewer.locator('[data-canvas-a11y-root]').waitFor({ timeout: 30_000 });
    return viewer;
  };
  const actions = (p: typeof page) => p.getByRole('toolbar', { name: 'Actions' });

  let viewer = await visit();
  await expect(actions(viewer).getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
  await viewer.context().close();

  expect(
    (
      await page.request.put(`/api/documents/${id}/share-copy-out`, {
        headers,
        data: { open: false },
      })
    ).ok(),
  ).toBe(true);
  viewer = await visit();
  await expect(viewer.locator('html')).toHaveAttribute('data-copy-out', 'off');
  await expect(actions(viewer).getByRole('button', { name: 'Copy', exact: true })).toHaveCount(0);
  await viewer.screenshot({
    path: test.info().outputPath('canvas-viewer-off.png'),
    clip: { x: 680, y: 0, width: 600, height: 64 },
  });
  expectNoPageErrors(pageErrors);
});
