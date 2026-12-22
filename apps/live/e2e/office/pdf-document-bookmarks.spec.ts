import {
  bookmarkLooksOf,
  bookmarksOf,
  headingsPdf,
  outlinePdf,
} from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { chooseEditing, downloadedPdf, dropPdf, pageOneDrawn } from './pdf-document-pages';

// Changing bookmarks (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks"): in Editing, Insert >
// Bookmark adds one under the bookmark focused, renamed at once; F2 renames; Delete asks first where bookmarks are under
// it; the downloaded file's outline is the one shown; one undo step takes the delete back.

test('bookmarks are added, renamed and deleted in Editing, and leave in the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Book.pdf', outlinePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  const outlineButton = page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Outline' });
  if ((await outlineButton.getAttribute('aria-pressed')) !== 'true') await outlineButton.click();
  const tree = page.getByRole('tree', { name: 'Bookmarks' });
  await expect(tree.getByRole('treeitem')).toHaveCount(4);

  // Insert > Bookmark under Chapter 1, focused: titled by the page, then renamed as it opens.
  await tree.getByRole('treeitem', { name: /Chapter 1/ }).focus();
  await (await officeMenuItem(page, ['Insert', 'Bookmark'])).click();
  const title = page.getByRole('textbox', { name: 'Bookmark title' });
  await expect(title).toHaveValue('Page 1');
  await title.fill('Terms');
  await title.press('Enter');
  await expect(tree.getByRole('treeitem')).toHaveText([
    'Chapter 1',
    'Section 1.1',
    'Terms',
    'Website',
    'Run it',
    'Elsewhere',
  ]);

  // F2 renames; Delete takes a leaf at once.
  await tree.getByRole('treeitem', { name: /Website/ }).focus();
  await page.keyboard.press('F2');
  await page.getByRole('textbox', { name: 'Bookmark title' }).fill('Our site');
  await page.keyboard.press('Enter');
  await tree.getByRole('treeitem', { name: /Elsewhere/ }).focus();
  await page.keyboard.press('Delete');
  await expect(tree.getByRole('treeitem')).toHaveText([
    'Chapter 1',
    'Section 1.1',
    'Terms',
    'Our site',
    'Run it',
  ]);
  await page.screenshot({
    path: test.info().outputPath('pdf-bookmarks-editing.png'),
    animations: 'disabled',
  });

  expect(await bookmarksOf(new Uint8Array(await downloadedPdf(page)))).toEqual([
    ['Chapter 1', 0],
    ['Section 1.1', 1],
    ['Terms', 1],
    ['Our site', 0],
    ['Run it', 0],
  ]);

  // Chapter 1 has bookmarks under it: asked first, then one undo step brings them all back.
  await tree.getByRole('treeitem', { name: /Chapter 1/ }).focus();
  await page.keyboard.press('Delete');
  const asking = page.getByRole('dialog', { name: 'Delete bookmark' });
  await expect(asking).toContainText('Delete “Chapter 1” and the 2 bookmarks under it?');
  await asking.getByRole('button', { name: 'Delete' }).click();
  await expect(tree.getByRole('treeitem')).toHaveText(['Our site', 'Run it']);
  await (await officeMenuItem(page, ['Edit', 'Undo'])).click();
  await expect(tree.getByRole('treeitem').first()).toHaveText('Chapter 1');
  expectNoPageErrors(pageErrors);
});

// Set web address… ("Changing bookmarks"): a bookmark led to an address typed as a link's; the file's bookmark leads
// there by a URI action.
test('a bookmark is led to a web address, and leads there in the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Address.pdf', outlinePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);
  const outlineButton = page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Outline' });
  if ((await outlineButton.getAttribute('aria-pressed')) !== 'true') await outlineButton.click();
  const tree = page.getByRole('tree', { name: 'Bookmarks' });

  await tree.getByRole('treeitem', { name: /Chapter 1/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Set web address…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Bookmark web address' });
  const field = dialog.getByRole('textbox', { name: 'Web address' });
  await field.fill('javascript:alert(1)');
  await field.press('Enter');
  await expect(dialog.getByRole('alert')).toHaveText(
    'Links can go to web addresses (http, https) and email addresses.',
  );
  await field.fill('example.com/terms');
  await page.screenshot({
    path: test.info().outputPath('pdf-bookmark-address.png'),
    animations: 'disabled',
  });
  await field.press('Enter');
  await expect(dialog).toBeHidden();

  const written = new TextDecoder('latin1').decode(new Uint8Array(await downloadedPdf(page)));
  expect(written).toContain('/URI (https://example.com/terms)');
  expectNoPageErrors(pageErrors);
});

// Moving bookmarks ("Changing bookmarks": Move, Drag, Expand all): ⌥→ indents the bookmark focused under the one
// before, which unfolds; a drag onto the top quarter of another puts it before; Collapse all folds every one; the
// downloaded file's outline is the one shown.
test('bookmarks are nested and reordered in Editing, and leave in the file so', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Moves.pdf', outlinePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  const outlineButton = page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Outline' });
  if ((await outlineButton.getAttribute('aria-pressed')) !== 'true') await outlineButton.click();
  const tree = page.getByRole('tree', { name: 'Bookmarks' });
  await expect(tree.getByRole('treeitem')).toHaveCount(4);

  // ⌥→ nests Website under Chapter 1, which unfolds; focus stays on Website.
  await tree.getByRole('treeitem', { name: /Website/ }).focus();
  await page.keyboard.press('Alt+ArrowRight');
  await expect(tree.getByRole('treeitem')).toHaveText([
    'Chapter 1',
    'Section 1.1',
    'Website',
    'Run it',
    'Elsewhere',
  ]);
  await expect(tree.getByRole('treeitem', { name: /Website/ })).toBeFocused();
  await expect(tree.getByRole('treeitem', { name: /Website/ })).toHaveAttribute('aria-level', '2');

  // A drag of Elsewhere onto the top of Chapter 1 puts it first.
  await tree
    .getByRole('treeitem', { name: /Elsewhere/ })
    .dragTo(tree.getByRole('treeitem', { name: /Chapter 1/ }), {
      targetPosition: { x: 40, y: 2 },
    });
  await expect(tree.getByRole('treeitem')).toHaveText([
    'Elsewhere',
    'Chapter 1',
    'Section 1.1',
    'Website',
    'Run it',
  ]);
  await page.screenshot({
    path: test.info().outputPath('pdf-bookmarks-moved.png'),
    animations: 'disabled',
  });

  expect(await bookmarksOf(new Uint8Array(await downloadedPdf(page)))).toEqual([
    ['Elsewhere', 0],
    ['Chapter 1', 0],
    ['Section 1.1', 1],
    ['Website', 1],
    ['Run it', 0],
  ]);

  // Collapse all folds Chapter 1; Expand all unfolds it again.
  await page.getByRole('button', { name: 'Collapse all' }).click();
  await expect(tree.getByRole('treeitem')).toHaveText(['Elsewhere', 'Chapter 1', 'Run it']);
  await page.getByRole('button', { name: 'Expand all' }).click();
  await expect(tree.getByRole('treeitem')).toHaveCount(5);
  expectNoPageErrors(pageErrors);
});

// A bookmark's look ("Changing bookmarks": Look): the file's own shows (Section 1.1 bold and red, Website italic);
// Look… on Chapter 1 ticks Bold and picks a red; the tree and the downloaded file hold it.
test('a bookmark’s look is shown, changed in Editing, and leaves in the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Looks.pdf', outlinePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  const outlineButton = page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Outline' });
  if ((await outlineButton.getAttribute('aria-pressed')) !== 'true') await outlineButton.click();
  const tree = page.getByRole('tree', { name: 'Bookmarks' });
  await page.getByRole('button', { name: 'Expand all' }).click();
  await expect(tree.getByRole('treeitem')).toHaveCount(5);
  await expect(
    tree.getByRole('treeitem', { name: /Section 1.1/ }).locator('[data-pdf-bookmark-colour]'),
  ).toHaveAttribute('data-pdf-bookmark-colour', '#cc0000');

  await tree.getByRole('treeitem', { name: /Chapter 1/ }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Look/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Bookmark look' });
  await dialog.getByRole('checkbox', { name: 'Bold' }).check();
  await dialog.getByRole('button', { name: 'Colour' }).click();
  await page
    .getByRole('group', { name: 'Colour' })
    .getByRole('group', { name: 'Dark' })
    .getByRole('button', { name: 'Red' })
    .click();
  await page.screenshot({
    path: test.info().outputPath('pdf-bookmark-look-dialog.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(dialog).toBeHidden();
  const chapter = tree.getByRole('treeitem', { name: /Chapter 1/ });
  await expect(chapter.locator('[data-pdf-bookmark-colour]')).toHaveCount(1);
  await page.screenshot({
    path: test.info().outputPath('pdf-bookmark-look.png'),
    animations: 'disabled',
  });

  const looks = await bookmarkLooksOf(new Uint8Array(await downloadedPdf(page)));
  expect(looks[0]![1]).toMatchObject({ bold: true, italic: false });
  expect(looks[0]![1].colour).toMatch(/^#[0-9a-f]{6}$/);
  expect(looks[1]).toEqual(['Section 1.1', { bold: true, italic: false, colour: '#cc0000' }, 2]);
  expect(looks[2]).toEqual(['Website', { bold: false, italic: true, colour: null }, 5]);
  expectNoPageErrors(pageErrors);
});

// Bookmarks from headings ("Making bookmarks from headings"): an untagged file's headings by size, each ticked; one
// unticked; Make bookmarks nests the rest by level, shows the Outline, and the downloaded file holds them.
test('bookmarks are made from an untagged file’s headings, and leave in the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Headings.pdf', headingsPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await chooseEditing(page);

  await (await officeMenuItem(page, ['Insert', 'Bookmarks from headings'])).click();
  const dialog = page.getByRole('dialog', { name: 'Bookmarks from headings' });
  await expect(dialog).toContainText('From text set larger than the body.');
  const list = dialog.getByRole('list', { name: 'Headings' });
  await expect(list.getByRole('checkbox')).toHaveCount(4);
  await list.getByRole('checkbox', { name: /Sample/ }).uncheck();
  await page.screenshot({
    path: test.info().outputPath('pdf-bookmarks-from-headings.png'),
    animations: 'disabled',
  });
  await dialog.getByRole('button', { name: 'Make bookmarks' }).click();
  await expect(dialog).toBeHidden();

  const tree = page.getByRole('tree', { name: 'Bookmarks' });
  await page.getByRole('button', { name: 'Expand all' }).click();
  await expect(tree.getByRole('treeitem')).toHaveText(['Introduction', 'Background', 'Method']);
  expect(await bookmarksOf(new Uint8Array(await downloadedPdf(page)))).toEqual([
    ['Introduction', 0],
    ['Background', 1],
    ['Method', 0],
  ]);
  expectNoPageErrors(pageErrors);
});
