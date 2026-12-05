import type { Page } from '@playwright/test';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import { officeMenuItem, sheetTabArrow } from './office-menus';
import { cellCentre } from './sheet-cells';

// Comments in a spreadsheet (docs/specs/029-sheets/review.md "In the grid", "Who may do what"): Insert › Comment on a
// range opens a new thread's card beside it and Comment starts the thread, its top-left cell marked orange; resting on
// the cell shows its first comment; a Participant on a share link sees the marker, opens the card and replies, which
// the Editor sees live; the thread stays across a reload; Resolve takes the marker away for both.

const READY = '[data-spreadsheet-surface="ready"]';
const MARKER = '[data-sheet-comment-marker]';
const HOVER = '[data-sheet-comment-card]';
const CARD = '[data-sheet-thread-card]';
const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

async function select(page: Page, range: string) {
  const nameBox = page.getByRole('textbox', { name: 'Name box' });
  await nameBox.fill(range);
  await nameBox.press('Enter');
}

test('a comment on cells is added, replied to by a Participant, and resolved', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  await select(page, 'B2');
  await page.keyboard.type('Revenue');
  await page.keyboard.press('Enter');

  // Insert › Comment on B2:C3 opens the new thread's card beside the range; Comment starts it.
  await select(page, 'B2:C3');
  await (await officeMenuItem(page, ['Insert', 'Comment'])).click();
  const draft = page.getByRole('group', { name: 'New comment' });
  await expect(draft.getByRole('textbox', { name: 'Add a comment' })).toBeFocused();
  await page.keyboard.type('Is this the final figure?');
  await page.screenshot({ path: test.info().outputPath('spreadsheet-comment-draft.png') });
  await draft.getByRole('button', { name: 'Comment' }).click();
  const card = page.locator(CARD);
  await expect(card.getByText('Is this the final figure?')).toBeVisible();
  await expect(page.getByRole('group', { name: /^Comment by .+ on B2:C3$/ })).toBeVisible();
  await expect(page.locator(MARKER)).toHaveCount(1);
  await expect(page.getByRole('gridcell', { name: 'B2 Revenue, has comment' })).toHaveCount(1);
  // The card stands right of the range.
  const c3 = await cellCentre(page, 3, 2);
  expect((await card.boundingBox())!.x).toBeGreaterThan(c3.x);
  await page.waitForTimeout(300);
  await page.screenshot({ path: test.info().outputPath('spreadsheet-comment-thread.png') });

  // Escape lets the card go; resting on the cell shows the first comment.
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await select(page, 'E8');
  const b2 = await cellCentre(page, 2, 2);
  await page.mouse.move(b2.x, b2.y);
  await expect(page.locator(HOVER)).toContainText('Is this the final figure?');
  await page.screenshot({ path: test.info().outputPath('spreadsheet-comment-hover.png') });

  // A Participant on a share link sees the marker, opens the card on the cell and replies; the Editor sees it live.
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const origin = new URL(baseURL!).origin;
  const headers = await pageOwnerHeaders(page, { Origin: origin });
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers,
    data: { role: 'participate' },
  });
  const code = ((await share.json()) as { link: { code: string } }).link.code;
  const ctx = await browser.newContext({
    baseURL,
    colorScheme: 'dark',
    viewport: { width: 1440, height: 900 },
  });
  const peer = await ctx.newPage();
  await peer.goto(`/document/shared?s=${code}`);
  const join = peer.getByRole('button', { name: /^join$/i });
  await expect(join.or(peer.locator(READY))).toBeVisible({ timeout: 30_000 });
  if (await join.isVisible()) await join.click();
  await expect(peer.locator(READY)).toBeVisible();
  await expect(peer.locator(MARKER)).toHaveCount(1, { timeout: 15_000 });
  await select(peer, 'B2');
  const peerCard = peer.locator(CARD);
  await expect(peerCard.getByText('Is this the final figure?')).toBeVisible();
  await peerCard.getByRole('textbox', { name: 'Add a comment' }).fill('Yes, signed off.');
  await peerCard.getByRole('button', { name: 'Comment' }).click();
  await expect(peerCard.getByText('Yes, signed off.')).toBeVisible();
  // The Participant may edit only their own comment.
  await expect(peerCard.getByRole('button', { name: 'Edit comment' })).toHaveCount(1);
  await select(page, 'B2');
  await expect(card.getByText('Yes, signed off.')).toBeVisible({ timeout: 15_000 });

  // The thread stays across a reload.
  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  await expect(page.locator(MARKER)).toHaveCount(1);
  await select(page, 'B2');
  await expect(card.getByText('Yes, signed off.')).toBeVisible();

  // Resolve takes the marker away, for both.
  await card.getByRole('button', { name: 'Resolve' }).click();
  await expect(page.locator(MARKER)).toHaveCount(0);
  await expect(card).toHaveCount(0);
  await expect(peer.locator(MARKER)).toHaveCount(0, { timeout: 15_000 });

  await ctx.close();
  expectNoPageErrors(pageErrors);
});

// The Comments panel and the keys (review.md "In the grid"): two threads; Ctrl+Alt+N, C and Ctrl+Alt+P, C move between
// them in reading order; Ctrl+Alt+Shift+A opens the panel, each row labelled by its sheet and range; Resolved alone
// narrows it, Reopen brings a thread back, and a press on a row selects its anchor with its card open.
test('the comments panel lists, narrows, reopens and goes; the keys move between threads', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const comment = async (range: string, text: string) => {
    await select(page, range);
    await page.getByRole('grid').focus();
    await page.keyboard.press('Control+Alt+KeyM');
    const draft = page.getByRole('group', { name: 'New comment' });
    await expect(draft.getByRole('textbox', { name: 'Add a comment' })).toBeFocused();
    await page.keyboard.type(text);
    await draft.getByRole('button', { name: 'Comment' }).click();
    await expect(page.locator(CARD).getByText(text)).toBeVisible();
    await page.keyboard.press('Escape');
  };
  await comment('D6', 'Second in reading order');
  await comment('B2', 'First in reading order');
  await expect(page.locator(MARKER)).toHaveCount(2);

  // Ctrl+Alt held, a key then C (keyboard-shortcuts.md "Notation", a sequence).
  const chord = async (first: string) => {
    await page.keyboard.down('Control');
    await page.keyboard.down('Alt');
    await page.keyboard.press(first);
    await page.keyboard.press('KeyC');
    await page.keyboard.up('Alt');
    await page.keyboard.up('Control');
  };
  await select(page, 'A1');
  await page.getByRole('grid').focus();
  await chord('KeyN');
  await expect(page.locator(CARD).getByText('First in reading order')).toBeVisible();
  await expect(page.locator('[data-thread-card]')).toBeFocused();
  await page.keyboard.press('j');
  await expect(page.locator(CARD).getByText('Second in reading order')).toBeVisible();
  await page.keyboard.press('Escape');
  await chord('KeyP');
  await expect(page.locator(CARD).getByText('First in reading order')).toBeVisible();
  // E resolves the thread on its card.
  await page.keyboard.press('e');
  await expect(page.locator(MARKER)).toHaveCount(1);

  // The panel lists both by sheet and range; Resolved alone narrows it; Reopen brings the thread back.
  await page.getByRole('grid').focus();
  await page.keyboard.press('Control+Alt+Shift+KeyA');
  const panel = page.getByRole('complementary', { name: 'Comments' });
  await expect(panel).toBeVisible();
  const rows = panel.getByRole('list', { name: 'Threads' }).getByRole('listitem');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Sheet1!B2');
  await expect(rows.nth(1)).toContainText('Sheet1!D6');
  await page.screenshot({ path: test.info().outputPath('spreadsheet-comments-panel.png') });
  await panel.getByLabel('Which comments').selectOption('resolved');
  await expect(rows).toHaveCount(1);
  await panel.getByRole('button', { name: /^Reopen comment by / }).click();
  await expect(page.locator(MARKER)).toHaveCount(2);
  await panel.getByLabel('Which comments').selectOption('all');

  // A press on a row selects its anchor with its card open.
  await select(page, 'A1');
  await panel.getByRole('button', { name: /^Go to comment by .+ on “Sheet1!D6”$/ }).click();
  await expect(page.locator(CARD).getByText('Second in reading order')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Name box' })).toHaveValue('D6');
  expectNoPageErrors(pageErrors);
});

// View › Comments (review.md "In the grid", D802): Hide takes the thread's marker away, kept across a reload; Show
// All opens the Comments panel, ticked while it is open; Minimise closes it with the marker back.
test('View › Comments hides the threads, shows them all in the panel, and minimises them', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  await select(page, 'B2');
  await (await officeMenuItem(page, ['Insert', 'Comment'])).click();
  const draft = page.getByRole('group', { name: 'New comment' });
  await expect(draft.getByRole('textbox', { name: 'Add a comment' })).toBeFocused();
  await page.keyboard.type('Check this');
  await draft.getByRole('button', { name: 'Comment' }).click();
  await expect(page.locator(MARKER)).toHaveCount(1);
  await page.keyboard.press('Escape');
  await select(page, 'E8');

  const choose = async (label: string) =>
    (await officeMenuItem(page, ['View', 'Comments', label])).click();
  await choose('Hide Comments');
  await expect(page.locator(MARKER)).toHaveCount(0);
  await page.reload();
  await expect(page.locator(READY)).toBeVisible();
  await expect(page.locator(MARKER)).toHaveCount(0);
  await expect(page.getByRole('gridcell', { name: /^B2.*has comment/ })).toHaveCount(0);

  await choose('Show All Comments');
  const panel = page.getByRole('complementary', { name: 'Comments' });
  await expect(panel.getByText('Check this')).toBeVisible();
  await expect(page.locator(MARKER)).toHaveCount(1);
  const shown = await officeMenuItem(page, ['View', 'Comments', 'Show All Comments']);
  await expect(shown).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.screenshot({ path: test.info().outputPath('spreadsheet-comments-show-all.png') });

  await choose('Minimise Comments');
  await expect(panel).toHaveCount(0);
  await expect(page.locator(MARKER)).toHaveCount(1);
  expectNoPageErrors(pageErrors);
});

// spreadsheet.md "Sheets in the sheet bar" (D809): a sheet tab's View Comments opens the Comments panel on that sheet.
test('a sheet tab’s View Comments opens the panel on that sheet’s threads', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/new?kind=spreadsheet');
  await page.waitForURL(/\/document\//);
  await expect(page.locator(READY)).toBeVisible();
  const comment = async (range: string, words: string) => {
    await select(page, range);
    await (await officeMenuItem(page, ['Insert', 'Comment'])).click();
    const draft = page.getByRole('group', { name: 'New comment' });
    await expect(draft.getByRole('textbox', { name: 'Add a comment' })).toBeFocused();
    await page.keyboard.type(words);
    await draft.getByRole('button', { name: 'Comment' }).click();
    await expect(page.locator(MARKER)).toHaveCount(1);
    await page.keyboard.press('Escape');
  };
  await comment('B2', 'On the first sheet');
  await page.getByRole('button', { name: 'Add Sheet' }).click();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator(READY)).toBeVisible();
  await comment('C3', 'On the second sheet');

  await sheetTabArrow(page, 'Sheet1').click();
  await page
    .getByRole('menuitem', { name: 'View Comments' })
    .or(page.getByRole('button', { name: 'View Comments' }))
    .click();
  const panel = page.getByRole('complementary', { name: 'Comments' });
  await expect(panel.getByText('On the first sheet')).toBeVisible();
  await expect(panel.getByText('On the second sheet')).toHaveCount(0);
  await expect(
    panel.getByRole('combobox', { name: 'Which sheet' }).locator('option:checked'),
  ).toHaveText('Sheet1');
  await page.screenshot({ path: test.info().outputPath('spreadsheet-tab-view-comments.png') });
  expectNoPageErrors(pageErrors);
});
