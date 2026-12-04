import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';

// The spreadsheet's accessibility audit (plan 0020 Phase 17; docs/specs/029-sheets/surface.md "Accessibility",
// grid-and-editing.md "Accessibility"): WCAG 2.2 AA by axe in both schemes, idle, with a menu open and with a dialog
// open; every band a landmark; the keyboard alone reaching the menu bar, the toolbar, the sheet bar and back to the
// grid, with a focus ring; the grid's cells read with their values; no motion when reduced motion is asked for; and
// the surface reflowing at 400% zoom (a 320 px wide window) without scrolling sideways.

const READY = '[data-spreadsheet-surface="ready"]';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Whether the focused element shows a focus ring: an outline or a ring drawn as a shadow (WCAG 2.4.7). */
const focusRingShown = (page: Page) =>
  page.evaluate(() => {
    const style = getComputedStyle(document.activeElement!);
    return (
      (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
      style.boxShadow !== 'none'
    );
  });

const nameBox = (page: Page) => page.getByRole('textbox', { name: 'Name box' });

async function typeIn(page: Page, ref: string, text: string): Promise<void> {
  await nameBox(page).fill(ref);
  await nameBox(page).press('Enter');
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
}

async function open(page: Page, width = 1280, height = 900): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
}

/** Each WCAG violation axe finds, by rule and the first element it names. */
async function violations(page: Page): Promise<string[]> {
  // Measured as people see it: once every menu or dialog has finished appearing.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
  const found = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return found.violations.map(
    (v) =>
      `${v.id}: ${v.nodes[0]?.target.join(' ')} (${v.nodes.length}) ${v.nodes[0]?.failureSummary ?? ''}`,
  );
}

for (const colorScheme of ['dark', 'light'] as const) {
  test.describe(`in the ${colorScheme} scheme`, () => {
    test.use({ colorScheme });

    test('meets WCAG 2.2 AA idle, with a menu open and with a dialog open', async ({
      page,
      pageErrors,
    }) => {
      test.setTimeout(120_000);
      await open(page);
      await typeIn(page, 'A1', 'Costs');
      await typeIn(page, 'B1', '1200');
      await typeIn(page, 'B2', '=B1*12');
      expect(await violations(page)).toEqual([]);

      await page
        .getByRole('menubar', { name: 'Menu bar' })
        .getByRole('menuitem', { name: 'Format', exact: true })
        .click();
      await expect(page.getByRole('menu').first()).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.keyboard.press('Escape');

      await page.getByRole('grid').focus();
      await page.keyboard.press('Control+/');
      await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      expectNoPageErrors(pageErrors);
    });
  });
}

test.describe('with the keyboard and assistive technology', () => {
  test.use({ colorScheme: 'dark' });

  test('names every band as a landmark, and the grid by its whole sheet', async ({
    page,
    pageErrors,
  }) => {
    await open(page);
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByRole('menubar', { name: 'Menu bar' })).toHaveCount(1);
    await expect(page.getByRole('toolbar').first()).toBeVisible();
    await expect(page.getByRole('tablist').first()).toBeVisible();
    const grid = page.getByRole('grid');
    await expect(grid).toHaveCount(1);
    // A new spreadsheet's sheet: 1,000 rows by 26 columns (sheet-store.md "Changing the workbook").
    await expect(grid).toHaveAttribute('aria-rowcount', '1000');
    await expect(grid).toHaveAttribute('aria-colcount', '26');
    expectNoPageErrors(pageErrors);
  });

  test('says the active cell by its address and its value as drawn', async ({
    page,
    pageErrors,
  }) => {
    await open(page);
    await typeIn(page, 'A1', '12%');
    await nameBox(page).fill('A1');
    await nameBox(page).press('Enter');
    const said = () =>
      page.evaluate(() => {
        const grid = document.querySelector('[role="grid"][aria-activedescendant]');
        const id = grid?.getAttribute('aria-activedescendant');
        return id ? (document.getElementById(id)?.textContent ?? null) : null;
      });
    await expect.poll(said).toBe('A1 12.00%');
    await page.keyboard.press('ArrowRight');
    await expect.poll(said).toMatch(/^B1\b/);
    expectNoPageErrors(pageErrors);
  });

  test('reaches the menu bar, the toolbar and the sheet bar with the keyboard alone, and comes back', async ({
    page,
    pageErrors,
  }) => {
    test.setTimeout(90_000);
    await open(page);
    const grid = page.getByRole('grid');
    await expect(grid).toBeFocused();

    // F6 moves part to part: the menu bar's first menu takes focus, arrows move along it.
    const menubar = page.getByRole('menubar', { name: 'Menu bar' });
    for (let i = 0; i < 8 && !(await menubar.locator(':focus').count()); i++)
      await page.keyboard.press('F6');
    await expect(menubar.getByRole('menuitem', { name: 'File', exact: true })).toBeFocused();
    expect(await focusRingShown(page)).toBe(true);
    await page.keyboard.press('ArrowRight');
    await expect(menubar.getByRole('menuitem', { name: 'Edit', exact: true })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('menu').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);

    // The toolbar is one tab stop: arrows move within it.
    const toolbar = page.getByRole('toolbar').first();
    for (let i = 0; i < 8 && !(await toolbar.locator(':focus').count()); i++)
      await page.keyboard.press('F6');
    const first = await toolbar.locator(':focus').getAttribute('aria-label');
    expect(await focusRingShown(page)).toBe(true);
    await page.keyboard.press('ArrowRight');
    expect(await toolbar.locator(':focus').getAttribute('aria-label')).not.toBe(first);

    // The sheet bar's open sheet, then back to the grid, where typing lands in the active cell.
    for (let i = 0; i < 8 && !(await page.getByRole('tablist').locator(':focus').count()); i++)
      await page.keyboard.press('F6');
    await expect(page.getByRole('tab', { name: 'Sheet1', selected: true })).toBeFocused();
    expect(await focusRingShown(page)).toBe(true);
    for (let i = 0; i < 8 && !(await grid.evaluate((g) => g === document.activeElement)); i++)
      await page.keyboard.press('F6');
    await expect(grid).toBeFocused();
    await page.keyboard.type('Here');
    await page.keyboard.press('Enter');
    await nameBox(page).fill('A1');
    await nameBox(page).press('Enter');
    await expect(page.getByRole('textbox', { name: 'Formula bar' })).toHaveValue('Here');
    expectNoPageErrors(pageErrors);
  });

  test('opens menus and moves the selection without motion when reduced motion is asked for', async ({
    page,
    pageErrors,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const running = () =>
      page.evaluate(() =>
        document
          .getAnimations()
          .filter((a) => a.playState === 'running')
          .map((a) => (a.effect as KeyframeEffect | null)?.target?.nodeName ?? '?'),
      );
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('PageDown');
    expect(await running()).toEqual([]);
    await page
      .getByRole('menubar', { name: 'Menu bar' })
      .getByRole('menuitem', { name: 'Insert', exact: true })
      .click();
    await expect(page.getByRole('menu').first()).toBeVisible();
    expect(await running()).toEqual([]);
    expectNoPageErrors(pageErrors);
  });

  test('reflows at 400% zoom without scrolling sideways', async ({ page, pageErrors }) => {
    // 400% of a 1280 by 1024 window is 320 by 256 CSS pixels (WCAG 1.4.10 Reflow); the grid scrolls inside itself.
    await open(page, 320, 256);
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways).toBeLessThanOrEqual(0);
    await expect(page.getByRole('grid')).toBeVisible();
    expectNoPageErrors(pageErrors);
  });
});
