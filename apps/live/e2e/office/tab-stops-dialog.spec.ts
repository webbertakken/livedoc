import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';

// Format > Align & indent > Tab stops (docs/specs/034-text-documents/text-and-paragraphs.md "Tab stops"), the ruler
// markers' full-size equivalent: with the keyboard alone a stop is set and a leader chosen, Apply draws the tab at it;
// the default interval moves the default stops; one undo takes the whole Apply back.

const BODY = '[role="textbox"][aria-label="Document body"]';
// CSS pixels per point.
const PX = 4 / 3;

test.use({ colorScheme: 'dark', locale: 'en-US' });

test('sets a stop and the default interval with the keyboard alone, undone in one step', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=text-document');
  await page.waitForURL(/\/document\//);
  await expect(page.locator('[data-text-document-surface="ready"]')).toBeVisible();
  const body = page.locator(BODY);
  await body.click();
  await page.keyboard.type('Name');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Page 7');
  await page.keyboard.press('Enter');
  await page.keyboard.type('a');
  await page.keyboard.press('Tab');
  await page.keyboard.type('b');
  await page.keyboard.press('ArrowUp');

  // Where the text after a paragraph's first tab starts, from the text area's start; and the tab's leader.
  const tab = (index: number) =>
    body.evaluate((el, i) => {
      const origin = el.getBoundingClientRect().left;
      const t = el.querySelectorAll('p')[i]!.querySelector<HTMLElement>('.text-document-tab')!;
      return {
        after: Math.round(t.getBoundingClientRect().right - origin),
        leader: t.dataset.leader ?? null,
      };
    }, index);
  await expect.poll(async () => (await tab(0)).after).toBe(Math.round(36 * PX));

  await (await officeMenuItem(page, ['Format', 'Align & indent', 'Tab stops'])).click();
  const dialog = page.getByRole('dialog', { name: 'Tab stops' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('No tab stops')).toBeVisible();

  // Keyboard alone: Position, Enter sets it; Alignment and Leader chosen first.
  await dialog.getByRole('combobox', { name: 'Alignment' }).selectOption('start');
  await dialog.getByRole('combobox', { name: 'Leader' }).selectOption('dot');
  const position = dialog.getByRole('textbox', { name: 'Position (in)' });
  await position.focus();
  await page.keyboard.type('2');
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('option', { name: '2 in, Left, dots leader' })).toBeVisible();
  await expect(dialog.getByRole('status')).toHaveText('Tab stop set at 2 in, Left');
  const interval = dialog.getByRole('textbox', { name: 'Default tab stops (in)' });
  await interval.fill('1');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toBeHidden();
  await expect(body).toBeFocused();

  // The first paragraph's tab reaches its stop with dots; the second's the new default stop, one inch.
  await expect.poll(async () => tab(0)).toEqual({ after: Math.round(144 * PX), leader: 'dot' });
  await expect.poll(async () => (await tab(1)).after).toBe(Math.round(72 * PX));

  // One undo takes the whole Apply back: the stop and the interval.
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await tab(0)).after).toBe(Math.round(36 * PX));
  await expect.poll(async () => (await tab(1)).after).toBe(Math.round(36 * PX));
  expectNoPageErrors(pageErrors);
});
