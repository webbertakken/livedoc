import type { Page } from '@playwright/test';
import { emptyLayout, WorkbookRecord } from '@livedoc/sheets';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import { seedOfflineDocuments } from '../offline-seed';
import { officeMenuItem } from './office-menus';

// A spreadsheet's version history and a cell's edit history (plan 0020 Phase 12 box 1; docs/specs/029-sheets/
// review.md "Version history", "A cell's edit history"): a version named from File › Version History, ⌘⌥⇧H opening the
// mode, the version drawn with its changes tinted and stepped through with ⌘⌥ N then R, Restore asked once and undone
// with Undo, and the cell menu's Show Edit History stepping back through what each write left in a cell.

const READY = '[data-spreadsheet-surface="ready"]';
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

test.use({ colorScheme: 'dark', launchOptions: { args: ['--mute-audio'] } });

async function typeAt(page: Page, ref: string, text: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(ref);
  await nameBox.press('Enter');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

async function inputOf(page: Page, ref: string): Promise<string> {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(ref);
  await nameBox.press('Enter');
  return page.getByRole('textbox', { name: 'Formula bar' }).first().inputValue();
}

// Waits until the stored sheets hold the text: the write reached the room.
async function stored(page: Page, id: string, text: string) {
  const headers = await pageOwnerHeaders(page, { Origin: new URL(page.url()).origin });
  await expect
    .poll(async () =>
      (await page.request.get(`${apiBase}/documents/${id}/sheets`, { headers })).text(),
    )
    .toContain(text);
}

async function chord(page: Page, keys: readonly string[]) {
  await page.keyboard.down('Control');
  await page.keyboard.down('Alt');
  for (const key of keys) await page.keyboard.press(key);
  await page.keyboard.up('Alt');
  await page.keyboard.up('Control');
}

test('names a version, shows its changes, restores it and undoes the restore', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const id = new URL(page.url()).pathname.split('/')[2]!;
  await typeAt(page, 'A1', 'pear');
  await typeAt(page, 'B4', 'plum');
  await stored(page, id, 'plum');

  // File › Version History › Name Current Version.
  await (await officeMenuItem(page, ['File', 'Version History', 'Name Current Version'])).click();
  const naming = page.getByRole('dialog', { name: 'Name current version' });
  await expect(naming.getByRole('button', { name: 'Save' })).toBeDisabled();
  await naming.getByRole('textbox', { name: 'Version name' }).fill('Fruit');
  await naming.getByRole('button', { name: 'Save' }).click();
  await expect(naming).toHaveCount(0);

  await typeAt(page, 'A1', 'apple');
  await stored(page, id, 'apple');

  // ⌘⌥⇧H (Ctrl+Alt+Shift+H here) opens the mode on the current version.
  await chord(page, ['Shift+H']);
  const mode = page.getByRole('dialog', { name: 'Version history' });
  await expect(mode).toBeVisible();
  await expect(mode.getByRole('heading', { level: 1 })).toHaveText('Current version');
  const list = mode.getByRole('listbox', { name: 'Versions' });
  await expect(list).toBeFocused();
  await expect(list.getByRole('option', { name: /^Fruit/ })).toBeVisible();
  await expect(mode.getByRole('checkbox', { name: 'Show changes' })).toHaveCount(0);

  // The named version: drawn read only, its changes tinted, its sheet tab dotted.
  await list.press('ArrowDown');
  await expect(mode.getByRole('heading', { level: 1 })).toHaveText('Fruit');
  await expect(mode.getByRole('checkbox', { name: 'Show changes' })).toBeChecked();
  const picture = mode.getByRole('region', { name: 'Sheet1 · version' });
  await expect(picture).toBeVisible();
  await expect(mode.getByRole('tab', { name: /^Sheet1/ })).toHaveAttribute('aria-selected', 'true');
  await expect(mode.getByRole('tab', { name: /^Sheet1/ }).getByLabel('changed')).toBeVisible();

  // ⌘⌥ N then R: the changes in rows then columns, ringed and said; ⌘⌥ P then R back.
  await chord(page, ['KeyN', 'KeyR']);
  await expect(mode.locator('[data-change-ring]')).toHaveCount(1);
  await expect(mode.getByRole('status')).toHaveText(/^Change 1 of 2, A1$/);
  await chord(page, ['KeyN', 'KeyR']);
  await expect(mode.getByRole('status')).toHaveText(/^Change 2 of 2, B4$/);
  await page.screenshot({ path: test.info().outputPath('spreadsheet-version-changes.png') });
  await chord(page, ['KeyP', 'KeyR']);
  await expect(mode.getByRole('status')).toHaveText(/^Change 1 of 2, A1$/);

  // Show changes off: nothing tinted, nothing to step to.
  await mode.getByRole('checkbox', { name: 'Show changes' }).click();
  await expect(mode.locator('[data-change-ring]')).toHaveCount(0);
  await expect(mode.getByRole('tab', { name: /^Sheet1/ }).getByLabel('changed')).toHaveCount(0);
  await chord(page, ['KeyN', 'KeyR']);
  await expect(mode.getByRole('status')).toHaveText('No changes shown');

  // Restore it: asked once, then the spreadsheet reads as it did and the mode closes.
  await list.focus();
  await list.press('Shift+F10');
  await page.getByRole('menuitem', { name: 'Restore this version' }).click();
  const restore = page.getByRole('dialog', { name: 'Restore this version?' });
  await expect(restore).toContainText('Your current spreadsheet will revert to this version.');
  await page.screenshot({ path: test.info().outputPath('spreadsheet-version-restore.png') });
  await restore.getByRole('button', { name: 'Restore' }).click();
  await expect(mode).toHaveCount(0);
  await expect.poll(() => inputOf(page, 'A1')).toBe('pear');
  expect(await inputOf(page, 'B4')).toBe('plum');

  // Undo puts back what was there before the restore.
  await page.keyboard.press('Control+Z');
  await expect.poll(() => inputOf(page, 'A1')).toBe('apple');
  expectNoPageErrors(pageErrors);
});

test('dims Version History in This Browser, saying why', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/explorer');
  let n = 7;
  const rand = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const id = crypto.randomUUID();
  await seedOfflineDocuments(page, [
    {
      id,
      name: 'Kept here',
      folderId: null,
      createdAt: 1,
      savedAt: 1,
      tabs: [{ id: 'sheet-tab-1', name: 'Sheet1', kind: 'sheet', elements: [] }],
      sheets: [
        {
          id: 'sheetLocal1',
          tabId: 'sheet-tab-1',
          title: 'Sheet1',
          layout: emptyLayout(rand, 50, 6),
          cells: [],
          rev: 0,
          createdAt: 1,
          updatedAt: 1,
          updatedBy: { id: '', name: 'Someone', color: '#94a3b8' },
        },
      ],
      workbook: WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' }),
    },
  ]);
  await page.goto(`/document/${id}`);
  await expect(page.locator(READY)).toBeVisible();
  await officeMenuItem(page, ['File', 'Version History', 'See Version History']);
  for (const item of [/^See Version History/, /^Name Current Version/])
    await expect(page.getByRole('menuitem', { name: item })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  await expect(page.getByRole('menuitem', { name: /^See Version History/ })).toContainText(
    'LiveDoc only',
  );
});

test('steps back through a cell’s edit history from the cell menu', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const id = new URL(page.url()).pathname.split('/')[2]!;
  await typeAt(page, 'C2', 'first');
  await stored(page, id, 'first');
  await typeAt(page, 'C2', 'second');
  await stored(page, id, 'second');

  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill('C2');
  await nameBox.press('Enter');
  await page.keyboard.press('Shift+F10');
  await page
    .getByRole('menu', { name: 'Context menu' })
    .getByRole('menuitem', { name: /^Show Edit History/ })
    .click();
  const card = page.getByRole('dialog', { name: 'Edit history' });
  await expect(card).toBeFocused();
  await expect(card.locator('[data-edit-history-value]')).toHaveText('second');
  await expect(card.getByRole('button', { name: 'Newer edit' })).toBeDisabled();
  await page.screenshot({ path: test.info().outputPath('spreadsheet-edit-history.png') });

  // ← goes to the older edit, ▶ back to the newer.
  await card.press('ArrowLeft');
  await expect(card.locator('[data-edit-history-value]')).toHaveText('first');
  await card.getByRole('button', { name: 'Newer edit' }).click();
  await expect(card.locator('[data-edit-history-value]')).toHaveText('second');

  // Escape closes it, the grid takes the keys again.
  await card.press('Escape');
  await expect(card).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});
