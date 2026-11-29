import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, test } from '../fixtures';

// The text document's accessibility audit (docs/specs/034-text-documents/editing-surface.md "Accessibility";
// office-shell.md): WCAG 2.2 AA by axe in both schemes, idle, with a menu open and with a dialog open; the landmarks;
// the keyboard alone reaching the menu bar, the toolbar and back; no motion when reduced motion is asked for; and the
// chrome reflowing at 400% zoom (a 320 px wide window) without scrolling sideways.

/** Whether the focused element shows a focus ring: an outline or a ring drawn as a shadow (WCAG 2.4.7). */
const focusRingShown = (page: Page) =>
  page.evaluate(() => {
    const style = getComputedStyle(document.activeElement!);
    return (
      (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
      style.boxShadow !== 'none'
    );
  });

const BODY = '[role="textbox"][aria-label="Document body"]';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function open(page: Page, width = 1280, height = 900): Promise<void> {
  await page.setViewportSize({ width, height });
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  await page.locator(BODY).click();
  await page.keyboard.type('The cat sat on the mat.');
}

// The ruler's margin and indent markers are under 24 px with a full-size equivalent (WCAG 2.5.8, Equivalent): the
// margins in File > Page setup, the indents in Indentation options, the tab stops in Tab stops (editing-surface.md
// "Accessibility"); proven below.
const EQUIVALENT = [
  '.text-document-ruler-marker.margin',
  '.text-document-ruler-marker.indent',
  '.text-document-ruler-marker.stop',
];

/** Each WCAG violation axe finds, by rule and the first element it names; target size apart from the ruler's markers. */
async function violations(page: Page): Promise<string[]> {
  // Measured as people see it: once every menu or dialog has finished appearing.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
  const all = await new AxeBuilder({ page }).withTags(WCAG).disableRules(['target-size']).analyze();
  let sized = new AxeBuilder({ page }).withRules(['target-size']);
  for (const selector of EQUIVALENT) sized = sized.exclude(selector);
  const targets = await sized.analyze();
  return [...all.violations, ...targets.violations].map(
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
      expect(await violations(page)).toEqual([]);

      await page
        .getByRole('menubar')
        .getByRole('menuitem', { name: 'Format', exact: true })
        .click();
      await expect(page.getByRole('menu').first()).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.keyboard.press('Escape');

      await page.locator(BODY).click();
      await page.keyboard.press('Control+/');
      await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      expectNoPageErrors(pageErrors);
    });
  });
}

test.describe('with the keyboard and assistive technology', () => {
  test.use({ colorScheme: 'dark' });

  test('meets WCAG 2.2 AA with tab stops on the ruler, each set and taken away in the Tab stops dialog', async ({
    page,
    pageErrors,
  }) => {
    test.setTimeout(120_000);
    await open(page);
    const openTabStops = async () => {
      await page.locator(BODY).click();
      await page
        .getByRole('menubar')
        .getByRole('menuitem', { name: 'Format', exact: true })
        .click();
      await page.getByRole('menuitem', { name: /^Align & indent/ }).click();
      await page.getByRole('menuitem', { name: /^Tab stops/ }).click();
      return page.getByRole('dialog', { name: 'Tab stops' });
    };
    // Two stops made in the dialog alone, with the keyboard.
    let dialog = await openTabStops();
    for (const at of ['1', '3']) {
      await dialog.getByRole('textbox', { name: /^Position/ }).fill(at);
      await dialog.getByRole('textbox', { name: /^Position/ }).press('Enter');
    }
    await expect(
      dialog.getByRole('listbox', { name: 'Tab stops' }).getByRole('option'),
    ).toHaveCount(2);
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await expect(page.locator('.text-document-ruler-marker.stop')).toHaveCount(2);
    expect(await violations(page)).toEqual([]);

    // Each marker the ruler draws, the dialog lists, and takes away with Delete.
    dialog = await openTabStops();
    await expect(
      dialog.getByRole('listbox', { name: 'Tab stops' }).getByRole('option'),
    ).toHaveCount(2);
    await dialog.getByRole('listbox', { name: 'Tab stops' }).focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Delete');
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await expect(page.locator('.text-document-ruler-marker.stop')).toHaveCount(1);
    expectNoPageErrors(pageErrors);
  });

  test('sets each ruler marker axe excuses from target size in a full-size dialog', async ({
    page,
    pageErrors,
  }) => {
    await open(page);
    await page.getByRole('menubar').getByRole('menuitem', { name: 'File', exact: true }).click();
    await page.getByRole('menuitem', { name: /^Page setup/ }).click();
    const setup = page.getByRole('dialog', { name: 'Page setup' });
    for (const side of ['Left', 'Right'])
      await expect(
        setup
          .getByRole('spinbutton', { name: new RegExp(side) })
          .or(setup.getByLabel(new RegExp(`^${side}`)))
          .first(),
      ).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator(BODY).click();
    await page.getByRole('menubar').getByRole('menuitem', { name: 'Format', exact: true }).click();
    await page.getByRole('menuitem', { name: /^Align & indent/ }).click();
    await page.getByRole('menuitem', { name: /^Indentation options/ }).click();
    const indents = page.getByRole('dialog', { name: 'Indentation options' });
    await expect(indents.getByLabel(/^Left/).first()).toBeVisible();
    await expect(indents.getByLabel(/^Right/).first()).toBeVisible();
    await expect(indents.getByLabel(/^Special/).first()).toBeVisible();
    expectNoPageErrors(pageErrors);
  });

  test('names its landmarks, and the body as a multi-line text box in the main region', async ({
    page,
    pageErrors,
  }) => {
    await open(page);
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByRole('menubar')).toHaveCount(1);
    await expect(page.getByRole('toolbar').first()).toBeVisible();
    const body = page.getByRole('main').locator(BODY);
    await expect(body).toHaveAttribute('aria-multiline', 'true');
    expectNoPageErrors(pageErrors);
  });

  test('reaches the menu bar and the toolbar with the keyboard alone, and comes back', async ({
    page,
    pageErrors,
  }) => {
    await open(page);
    // F6 moves to the next part: the menu bar's first menu takes focus, arrows move along it.
    const menubar = page.getByRole('menubar');
    for (let i = 0; i < 6 && !(await menubar.locator(':focus').count()); i++)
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
    for (let i = 0; i < 6 && !(await toolbar.locator(':focus').count()); i++)
      await page.keyboard.press('F6');
    const first = await toolbar.locator(':focus').getAttribute('aria-label');
    expect(await focusRingShown(page)).toBe(true);
    await page.keyboard.press('ArrowRight');
    expect(await toolbar.locator(':focus').getAttribute('aria-label')).not.toBe(first);
    expect(
      await toolbar.evaluate(
        (bar) => [...bar.querySelectorAll('button')].filter((b) => b.tabIndex === 0).length,
      ),
    ).toBe(1);

    // Back to the writing, where it was.
    for (let i = 0; i < 6 && !(await page.locator(`${BODY}:focus`).count()); i++)
      await page.keyboard.press('F6');
    await expect(page.locator(BODY)).toBeFocused();
    await page.keyboard.type(' Still here.');
    await expect(page.locator(BODY)).toContainText('The cat sat on the mat. Still here.');
    expectNoPageErrors(pageErrors);
  });

  test('opens menus without motion when reduced motion is asked for', async ({
    page,
    pageErrors,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await page.getByRole('menubar').getByRole('menuitem', { name: 'Insert', exact: true }).click();
    const menu = page.getByRole('menu').first();
    await expect(menu).toBeVisible();
    const moving = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .map((a) => (a.effect as KeyframeEffect | null)?.target?.nodeName ?? '?'),
    );
    expect(moving).toEqual([]);
    expectNoPageErrors(pageErrors);
  });

  test('reflows its chrome at 400% zoom without scrolling sideways', async ({
    page,
    pageErrors,
  }) => {
    // 400% of a 1280 by 1024 window is 320 by 256 CSS pixels (WCAG 1.4.10 Reflow).
    await open(page, 320, 256);
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways).toBeLessThanOrEqual(0);
    await expect(page.locator(BODY)).toBeVisible();
    expectNoPageErrors(pageErrors);
  });
});
