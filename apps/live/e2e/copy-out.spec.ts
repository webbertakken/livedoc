import { expect, expectNoPageErrors, test } from './fixtures';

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
