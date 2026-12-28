import type { Page } from '@playwright/test';
import { apiBase } from './audit-screens';
import {
  expect,
  expectNoPageErrors,
  guestSigFor,
  mintSignedGuest,
  ownerHeaders,
  test,
} from './fixtures';

// The place's own menu (docs/specs/013-workspace/folders.md "The place's own menu"): a right-click under the list, or on
// the column headers, makes a folder there, and what is ticked is dragged into it.

const NAMES = ['Alpha', 'Bravo', 'Charlie', 'Delta'];

async function arrive(page: Page, baseURL: string, design: string, view = 'list') {
  const owner = await mintSignedGuest(page.request);
  const headers = ownerHeaders(owner, {
    Origin: new URL(baseURL).origin,
    'Content-Type': 'application/json',
  });
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(`${apiBase}${path}`, { headers, data });
    expect(res.ok(), `seeding ${path} failed: ${res.status()}`).toBe(true);
  };
  const folderId = crypto.randomUUID();
  await post('/folders', { id: folderId, name: 'Orders' });
  for (const name of NAMES)
    await post('/documents', {
      id: crypto.randomUUID(),
      name,
      folderId,
      tabs: [{ id: crypto.randomUUID(), name: 'Tab 1', elements: [] }],
    });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(
    ({ id, sig, design, view }) => {
      localStorage.setItem('livedoc:v2:self-id', id);
      if (sig) localStorage.setItem('livedoc:v2:self-sig', sig);
      localStorage.setItem('livedoc:v2:name-confirmed', '1');
      localStorage.setItem('livedoc:v2:ui-mode', 'dark');
      localStorage.setItem('livedoc:v2:explorer-design', design);
      localStorage.setItem('livedoc:explorer-view', view);
    },
    { id: owner, sig: guestSigFor(owner), design, view },
  );
  await page.goto(`/explorer/folder?id=${folderId}`);
  await expect(documents(page)).toHaveCount(NAMES.length, { timeout: 30_000 });
}

const documents = (page: Page) => page.locator('[data-explorer-pane] [data-explorer-document]');
const placeMenu = (page: Page) => page.getByRole('menu', { name: 'Orders' });
const nameField = (page: Page) => page.getByRole('textbox', { name: 'Rename New folder' });

test.use({ viewport: { width: 1440, height: 900 } });

test('a right-click under the list makes a folder, and what is ticked is dragged into it', async ({
  page,
  pageErrors,
  baseURL,
}) => {
  await arrive(page, baseURL!, 'split');
  for (const name of ['Alpha', 'Bravo', 'Charlie'])
    await page.getByRole('checkbox', { name: `Select ${name}` }).check();

  const last = (await documents(page).last().boundingBox())!;
  const at = { x: last.x + 200, y: last.y + last.height + 120 };
  await page.mouse.click(at.x, at.y, { button: 'right' });
  const menu = (await placeMenu(page).boundingBox())!;
  expect(Math.abs(menu.x - at.x) + Math.abs(menu.y - at.y)).toBeLessThan(4);
  // Escape closes the menu, never what is ticked with it.
  await page.keyboard.press('Escape');
  await expect(placeMenu(page)).toHaveCount(0);
  await expect(page.getByRole('toolbar', { name: 'Selection' })).toContainText('3 selected');
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'New Subfolder' }).click();
  await nameField(page).fill('Paid');
  await page.keyboard.press('Enter');

  // What was ticked is still ticked, and one of them takes the others along.
  await expect(page.getByRole('toolbar', { name: 'Selection' })).toContainText('3 selected');
  const folder = page.locator('[data-list] [data-list-row][data-name="Paid"]');
  await documents(page).filter({ hasText: 'Bravo' }).dragTo(folder);
  await expect(page.getByText('3 documents moved to “Paid”')).toBeVisible();
  await expect(documents(page)).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});

for (const [design, header] of [
  ['classic', 'Name'],
  ['index', 'Sort by name'],
] as const)
  test(`the column headers of ${design} open it too, by the keyboard as well`, async ({
    page,
    pageErrors,
    baseURL,
  }) => {
    await arrive(page, baseURL!, design, 'details');
    const column = page
      .locator('[data-explorer-pane]')
      .getByRole('button', { name: new RegExp(`^${header}`) });
    await column.click({ button: 'right' });
    await expect(placeMenu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(placeMenu(page)).toHaveCount(0);

    await column.focus();
    await page.keyboard.press('Shift+F10');
    await expect(page.getByRole('menuitem', { name: 'New Subfolder' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(nameField(page)).toBeFocused();
    expectNoPageErrors(pageErrors);
  });
