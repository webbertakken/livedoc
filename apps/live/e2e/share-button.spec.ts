import type { Locator } from '@playwright/test';
import { expect, expectNoPageErrors, test } from './fixtures';

// Share as an icon button (docs/specs/004-interface-design/share-button.md): in the editor's actions group it is the
// size of Search and Settings beside it, its glyph alone, named "Share" with a hover card, reachable by keyboard, and
// it opens the same share dialog.

test.use({ colorScheme: 'dark', viewport: { width: 1440, height: 900 } });

async function sizeOf(locator: Locator): Promise<{ width: number; height: number }> {
  const box = await locator.boundingBox();
  expect(box).toBeTruthy();
  return { width: Math.round(box!.width), height: Math.round(box!.height) };
}

test('Share is an icon button like Settings in the editor', async ({ page, pageErrors }) => {
  await page.addInitScript(() => localStorage.setItem('livedoc:v2:name-confirmed', '1'));
  await page.goto('/new?blank=1');
  await page.locator('[data-canvas-a11y-root]').waitFor();
  const actions = page.getByRole('toolbar', { name: 'Actions' });
  const share = actions.getByRole('button', { name: 'Share', exact: true });
  const settings = actions.getByRole('button', { name: 'Application settings' });

  await expect(share).toBeVisible();
  await expect(share).toHaveText('');
  expect(await sizeOf(share)).toEqual(await sizeOf(settings));
  await page.screenshot({
    path: test.info().outputPath('share-icon.png'),
    clip: { x: 840, y: 0, width: 600, height: 64 },
  });

  // The hover card says the state: a new document is private.
  await expect(share).toHaveAccessibleDescription('Private to you. Invite people with a link.');

  await share.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Share This Document' })).toBeVisible();
  expectNoPageErrors(pageErrors);
});
