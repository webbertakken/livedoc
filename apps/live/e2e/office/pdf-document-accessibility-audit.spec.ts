import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { outlinePdf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  chooseEditing,
  dragAcrossFirstLine,
  dropPdf,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// The PDF document's accessibility audit (plan 0022 Phase 20; docs/specs/035-pdf-documents/accessibility.md "Tests",
// "Keyboard alone", "Seeing"): WCAG 2.2 AA by axe in both schemes with a comment's thread beside its page, a menu open,
// a dialog open, the comments panel, Find with its results, the outline and Editing's Pages menu; a focus ring on every
// region F6 reaches; no motion when reduced motion is asked for; and the chrome reflowing at 400% zoom (a 320 px wide
// window) without scrolling sideways. The idle surface in each mode is pdf-document-scan.spec.ts's.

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

const regionInFocus = (page: Page) =>
  page.evaluate(
    () => document.activeElement?.closest<HTMLElement>('[data-region]')?.dataset.region ?? null,
  );

const runningAnimations = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === 'running')
      .map((a) => (a.effect as KeyframeEffect | null)?.target?.nodeName ?? '?'),
  );

// A mark's keyboard control takes no pointer: the pointer picks a mark on the page by its shape, so WCAG 2.5.8
// does not apply to it (accessibility.md "Keyboard alone"); a mark is as big as the text it marks, and the comments
// panel lists every mark.
const KEYBOARD_ONLY = ['[data-pdf-mark-control]'];

/** Each WCAG violation axe finds, by rule and the first element it names; target size apart from keyboard-only controls. */
async function violations(page: Page): Promise<string[]> {
  // Measured as people see it: once every menu or dialog has finished appearing.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running'),
  );
  const all = await new AxeBuilder({ page }).withTags(WCAG).disableRules(['target-size']).analyze();
  let sized = new AxeBuilder({ page }).withRules(['target-size']);
  for (const selector of KEYBOARD_ONLY) sized = sized.exclude(selector);
  const targets = await sized.analyze();
  return [...all.violations, ...targets.violations].map(
    (v) =>
      `${v.id}: ${v.nodes[0]?.target.join(' ')} (${v.nodes.length}) ${v.nodes[0]?.failureSummary ?? ''}`,
  );
}

async function opened(page: Page, name: string, bytes: Uint8Array, width = 1400, height = 900) {
  await page.setViewportSize({ width, height });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, name, bytes);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  return pageOneDrawn(page);
}

for (const colorScheme of ['dark', 'light'] as const) {
  test.describe(`in the ${colorScheme} scheme`, () => {
    test.use({ colorScheme });

    test('meets WCAG 2.2 AA with a thread, a menu, a dialog, the comments panel, Find and the outline', async ({
      page,
      pageErrors,
    }) => {
      test.setTimeout(180_000);
      const first = await opened(page, 'Lease.pdf', await textPdf(2));
      const found: Record<string, string[]> = {};

      // A comment's thread stands beside its page.
      await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
      await page.keyboard.press('Control+Alt+M');
      const draft = page.getByRole('group', { name: 'New comment' });
      await draft
        .getByRole('textbox', { name: 'Add a comment' })
        .fill('Is this the latest figure?');
      found['a thread'] = await violations(page);
      await draft.getByRole('button', { name: 'Comment', exact: true }).click();
      await expect(page.getByRole('group', { name: /^Comment by / })).toBeVisible();
      await page
        .getByRole('group', { name: /^Comment by / })
        .screenshot({ path: test.info().outputPath(`pdf-thread-${colorScheme}.png`) });
      found['a thread'].push(...(await violations(page)));

      await page
        .getByRole('menubar', { name: 'Menu bar' })
        .getByRole('menuitem', { name: 'Insert', exact: true })
        .click();
      await expect(page.getByRole('menu').first()).toBeVisible();
      found['a menu'] = await violations(page);
      await page.keyboard.press('Escape');

      await (await officeMenuItem(page, ['File', 'Properties'])).click();
      const dialog = page.getByRole('dialog', { name: 'Properties' });
      await expect(dialog).toBeVisible();
      found['a dialog'] = await violations(page);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);

      await page.locator('[data-pdf-pages]').first().focus();
      await page.keyboard.press('Control+Alt+Shift+KeyA');
      await expect(page.getByRole('complementary', { name: 'Comments' })).toBeVisible();
      found['the comments panel'] = await violations(page);

      await page
        .getByRole('toolbar', { name: 'Toolbar' })
        .getByRole('button', { name: 'Find' })
        .click();
      const find = page.getByRole('search', { name: 'Find in this PDF' });
      await find.getByRole('searchbox').fill('the');
      await expect(find.getByRole('status')).toHaveText(/[1-9]/);
      found['Find'] = await violations(page);
      await page.keyboard.press('Escape');

      await chooseEditing(page);
      await page
        .getByRole('menubar', { name: 'Menu bar' })
        .getByRole('menuitem', { name: 'Pages', exact: true })
        .click();
      await expect(page.getByRole('menu').first()).toBeVisible();
      found['Editing, the Pages menu'] = await violations(page);
      await page.keyboard.press('Escape');

      expect(found).toEqual({
        'a thread': [],
        'a menu': [],
        'a dialog': [],
        'the comments panel': [],
        Find: [],
        'Editing, the Pages menu': [],
      });
      expectNoPageErrors(pageErrors);
    });

    test('meets WCAG 2.2 AA with the outline and the thumbnails open', async ({
      page,
      pageErrors,
    }) => {
      test.setTimeout(120_000);
      await opened(page, 'Outline.pdf', outlinePdf());
      await (await officeMenuItem(page, ['View', 'Outline'])).click();
      await expect(page.getByRole('tree', { name: 'Bookmarks' })).toBeVisible();
      const outline = await violations(page);
      await (await officeMenuItem(page, ['View', 'Thumbnails'])).click();
      await expect(page.locator('[data-pdf-thumbnail]').first()).toBeVisible();
      expect({ outline, thumbnails: await violations(page) }).toEqual({
        outline: [],
        thumbnails: [],
      });
      expectNoPageErrors(pageErrors);
    });
  });
}

test.describe('with the keyboard and reduced motion', () => {
  test.use({ colorScheme: 'dark' });

  test('shows a focus ring on every region F6 reaches', async ({ page, pageErrors }) => {
    test.setTimeout(120_000);
    await opened(page, 'Lease.pdf', await textPdf(3), 1280, 860);
    await page.locator('[data-pdf-pages]').focus();
    const unringed: string[] = [];
    const seen: (string | null)[] = [];
    for (let step = 0; step < 8; step += 1) {
      await page.keyboard.press('F6');
      const region = await regionInFocus(page);
      seen.push(region);
      if (!(await focusRingShown(page))) unringed.push(region ?? '(none)');
      if (region === 'document') break;
    }
    expect(seen).toContain('document');
    expect(unringed).toEqual([]);
    expectNoPageErrors(pageErrors);
  });

  test('turns pages and zooms without motion when reduced motion is asked for', async ({
    page,
    pageErrors,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await opened(page, 'Lease.pdf', await textPdf(4), 1280, 860);
    const bar = page.getByRole('group', { name: 'Page and zoom' });
    const pages = page.locator('[data-pdf-pages]').first();
    expect(await pages.evaluate((el) => getComputedStyle(el).scrollBehavior)).toBe('auto');

    await bar.getByRole('button', { name: 'Next page' }).click();
    expect(await runningAnimations(page)).toEqual([]);
    await bar.getByRole('button', { name: 'Zoom in' }).click();
    expect(await runningAnimations(page)).toEqual([]);
    await pages.focus();
    await page.keyboard.press('End');
    expect(await runningAnimations(page)).toEqual([]);
    await page
      .getByRole('menubar', { name: 'Menu bar' })
      .getByRole('menuitem', { name: 'Insert', exact: true })
      .click();
    await expect(page.getByRole('menu').first()).toBeVisible();
    expect(await runningAnimations(page)).toEqual([]);
    expectNoPageErrors(pageErrors);
  });

  test('reflows the chrome at 400% zoom without scrolling sideways', async ({
    page,
    pageErrors,
  }) => {
    // 400% of a 1280 by 1024 window is 320 by 256 CSS pixels (WCAG 1.4.10 Reflow); the pages, a fixed layout, scroll
    // inside themselves in both directions, as accessibility.md "Seeing" allows.
    test.setTimeout(120_000);
    await opened(page, 'Lease.pdf', await textPdf(2), 320, 256);
    const sideways = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways).toBeLessThanOrEqual(0);
    await expect(page.getByRole('button', { name: /^Mode: / })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('pdf-reflow-400.png') });
    expectNoPageErrors(pageErrors);
  });
});
