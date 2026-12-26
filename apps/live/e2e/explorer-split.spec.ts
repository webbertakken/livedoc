import AxeBuilder from '@axe-core/playwright';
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

// Split, the Explorer's default (docs/specs/013-workspace/explorer-designs.md "Split"), for a guest: documents ticked,
// moved and dragged together (explorer-selection.md), the way about on a phone, and an accessibility scan in both
// colour schemes. What it shares with the other designs is e2e/explorer-designs.spec.ts.

const NAMES = ['Alpha', 'Bravo', 'Charlie', 'Delta'];
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function arrive(page: Page, baseURL: string, scheme: 'dark' | 'light' = 'dark') {
  const owner = await mintSignedGuest(page.request);
  const headers = ownerHeaders(owner, {
    Origin: new URL(baseURL).origin,
    'Content-Type': 'application/json',
  });
  const post = async (path: string, data: unknown) => {
    const res = await page.request.post(`${apiBase}${path}`, { headers, data });
    expect(res.ok(), `seeding ${path} failed: ${res.status()}`).toBe(true);
  };
  await post('/folders', { id: crypto.randomUUID(), name: 'Archive' });
  for (const name of NAMES)
    await post('/documents', {
      id: crypto.randomUUID(),
      name,
      folderId: null,
      tabs: [{ id: crypto.randomUUID(), name: 'Tab 1', elements: [] }],
    });
  await page.emulateMedia({ colorScheme: scheme });
  await page.addInitScript(
    ({ id, sig, scheme }) => {
      localStorage.setItem('livedoc:v2:self-id', id);
      if (sig) localStorage.setItem('livedoc:v2:self-sig', sig);
      localStorage.setItem('livedoc:v2:name-confirmed', '1');
      localStorage.setItem('livedoc:v2:ui-mode', scheme);
    },
    { id: owner, sig: guestSigFor(owner), scheme },
  );
  await page.goto('/explorer/all');
  await expect(rows(page)).toHaveCount(NAMES.length, { timeout: 30_000 });
}

const rows = (page: Page) => page.locator('[data-list] [data-explorer-document]');
const row = (page: Page, name: string) =>
  page.locator(`[data-list] [data-explorer-document][data-name="${name}"]`);
const box = (page: Page, name: string) => page.getByRole('checkbox', { name: `Select ${name}` });
const bar = (page: Page) => page.getByRole('toolbar', { name: 'Selection' });
const toasts = (page: Page) => page.getByRole('region', { name: 'Notifications' });

test.describe('on a desktop', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('ticks from the first check box on, and a press ticks nothing', async ({
    page,
    pageErrors,
    baseURL,
  }) => {
    await arrive(page, baseURL!);
    await row(page, 'Bravo').hover();
    await box(page, 'Bravo').check();
    await expect(bar(page)).toHaveCount(0);
    await box(page, 'Delta').check();
    await expect(bar(page)).toContainText('2 selected');

    await row(page, 'Alpha').click({ position: { x: 330, y: 8 } });
    await expect(page.getByRole('complementary', { name: 'Preview' })).toContainText('Alpha');
    for (const name of NAMES) await expect(box(page, name)).not.toBeChecked();

    // The one shown is ticked by its own box, and by X on its name.
    await box(page, 'Alpha').check();
    await box(page, 'Alpha').uncheck();
    await row(page, 'Alpha').getByRole('link', { name: 'Alpha' }).focus();
    await page.keyboard.press('x');
    await expect(box(page, 'Alpha')).toBeChecked();
    expectNoPageErrors(pageErrors);
  });

  test('a row’s own button opens its menu, and a folder opens from anywhere on its row', async ({
    page,
    pageErrors,
    baseURL,
  }) => {
    await arrive(page, baseURL!);
    const folder = page.locator('[data-list] [data-list-row][data-name="Archive"]');
    for (const [name, of] of [
      ['Bravo', row(page, 'Bravo')],
      ['Archive', folder],
    ] as const) {
      await of.hover();
      await of.getByRole('button', { name: `Menu for ${name}` }).click();
      await expect(page.getByRole('menuitem', { name: 'Rename' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    const { width, height } = (await folder.boundingBox())!;
    await folder.click({ position: { x: width - 60, y: height / 2 } });
    await expect(page).toHaveURL(/\/explorer\/folder\?id=/);
    expectNoPageErrors(pageErrors);
  });

  test('moves what is ticked with one toast and one Undo', async ({
    page,
    pageErrors,
    baseURL,
  }) => {
    await arrive(page, baseURL!);
    for (const name of ['Alpha', 'Charlie']) {
      await row(page, name).hover();
      await box(page, name).check();
    }
    await row(page, 'Alpha').dragTo(
      page.locator('[data-list] [data-list-row][data-name="Archive"]'),
    );
    await expect(rows(page)).toHaveCount(2);
    await expect(toasts(page)).toContainText('2 documents moved to “Archive”');
    await toasts(page).getByRole('button', { name: /^Undo/ }).click();
    await expect(rows(page)).toHaveCount(4);
    expectNoPageErrors(pageErrors);
  });

  for (const scheme of ['dark', 'light'] as const)
    test(`passes WCAG 2.2 AA in ${scheme}, with documents ticked`, async ({ page, baseURL }) => {
      await arrive(page, baseURL!, scheme);
      for (const name of ['Alpha', 'Bravo']) {
        await row(page, name).hover();
        await box(page, name).check();
      }
      await expect(bar(page)).toBeVisible();
      // A row's time fades as the pointer comes and goes: read at rest.
      await page.mouse.move(1000, 850);
      await expect
        .poll(() =>
          page.evaluate(
            () => document.getAnimations().filter((a) => a.playState === 'running').length,
          ),
        )
        .toBe(0);
      const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
      expect(
        violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.target.join(' ')).join()}`),
      ).toEqual([]);
      await page.screenshot({ path: test.info().outputPath(`split-${scheme}.png`) });
    });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the places are a drawer, Select ticks, and a touch opens a document', async ({
    page,
    pageErrors,
    baseURL,
  }) => {
    await arrive(page, baseURL!);
    const places = page.getByRole('navigation', { name: 'Explorer' });
    await page.getByRole('button', { name: 'Places' }).tap();
    await places.getByRole('treeitem', { name: 'Trash' }).tap();
    await expect(page).toHaveURL(/\/explorer\/trash\/?$/);
    await expect(places).toBeHidden();
    await page.goBack();

    await page.getByRole('button', { name: 'Menu for Bravo' }).tap();
    await page.getByRole('menuitem', { name: 'Select', exact: true }).tap();
    await expect(box(page, 'Bravo')).toBeChecked();
    await page.screenshot({ path: test.info().outputPath('split-phone-selecting.png') });

    await row(page, 'Delta').getByRole('link', { name: 'Delta' }).tap();
    await expect(page).toHaveURL(/\/document\//);
    expectNoPageErrors(pageErrors);
  });
});
