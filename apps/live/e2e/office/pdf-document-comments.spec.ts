import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileAnnotationsOf, reviewedPdf, textPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import {
  downloadedPdf,
  dragAcrossFirstLine,
  dropPdf,
  PAGE_ONE,
  pageOneDrawn,
  peerOn,
  replaceStoredFile,
} from './pdf-document-pages';

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

// A thread on selected text end to end (docs/specs/035-pdf-documents/comments.md "Anchors", "How a thread is kept",
// "Threads", "The comments panel"; keyboard-shortcuts.md ⌘⌥M, ⌘⌥⇧A): text selected and Comment pressed opens a
// draft in the margin; sent, it is a highlight in the comment colour with its thread's card beside the page; a reply
// lands in it; the comments panel lists it by its anchor; resolving takes the card away and the panel reopens it.

test('a comment on selected text is a highlight with its thread, in the margin and the comments panel', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const highlights = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="highlight"]`);

  // Text selected, ⌘⌥M (Ctrl+Alt+M here): the draft opens beside the page, its field focused.
  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await expect(page.locator(`${PAGE_ONE} [data-pdf-text-selection]`)).toHaveCount(1);
  await page.keyboard.press('Control+Alt+M');
  const draft = page.getByRole('group', { name: 'New comment' });
  await expect(draft).toBeVisible();
  const field = draft.getByRole('textbox', { name: 'Add a comment' });
  await expect(field).toBeFocused();
  // Beside the page where there is room, else over its right edge: inside the window either way.
  const pageBox = (await first.boundingBox())!;
  const draftBox = (await draft.boundingBox())!;
  expect(draftBox.x).toBeGreaterThan(pageBox.x);
  expect(draftBox.x + draftBox.width).toBeLessThanOrEqual(1400);
  await page.screenshot({ path: test.info().outputPath('pdf-comments-draft.png') });

  // Sent: one highlight, the selection gone, the thread's card beside it with the comment.
  await field.fill('Is this the latest figure?');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(draft).toHaveCount(0);
  await expect(highlights).toHaveCount(1);
  const card = page.getByRole('group', { name: /^Comment by .+ on '.+', page 1$/ });
  await expect(card).toBeVisible();
  await expect(card).toContainText('Is this the latest figure?');
  const markTop = (await highlights.first().boundingBox())!.y;
  expect(Math.abs((await card.boundingBox())!.y - markTop)).toBeLessThan(4);

  // A reply lands in the thread.
  const reply = card.getByRole('textbox', { name: 'Add a comment' });
  await reply.fill('Yes, from the March report.');
  await card.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(card).toContainText('Yes, from the March report.');
  await page.screenshot({ path: test.info().outputPath('pdf-comments-thread.png') });

  // Opened again, the thread already in it: its card stands in the margin once the page draws its mark.
  await page.reload();
  await pageOneDrawn(page);
  await expect(card).toBeVisible();
  await expect(card).toContainText('Yes, from the March report.');

  // ⌘⌥⇧A opens the comments panel: the thread by its anchor, with its reply counted.
  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('Control+Alt+Shift+KeyA');
  const panel = page.getByRole('complementary', { name: 'Comments' });
  await expect(panel).toBeVisible();
  const row = panel.getByRole('button', { name: /^Go to comment by .+ on “on '.+', page 1”$/ });
  await expect(row).toBeVisible();
  await expect(panel).toContainText('1 reply');
  await page.screenshot({ path: test.info().outputPath('pdf-comments-panel.png') });

  // Resolved: the card leaves the margin; the panel says Resolved and reopens it.
  await card.getByRole('button', { name: 'Resolve' }).click();
  await expect(card).toHaveCount(0);
  const reopen = panel.getByRole('button', { name: /^Reopen comment by / });
  await reopen.click();
  await expect(reopen).toHaveCount(0);
  await row.click();
  await expect(card).toBeVisible();

  expectNoPageErrors(pageErrors);
});

// comments.md "Anchors", "Threads": every open thread stands in the margin, stacked where two would overlap, each
// mark with a thread counted beside it; a press on a thread's mark raises its card level with it.
test('every open thread stands in the margin, stacked, and a press on a mark raises its card', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // Two comments on one line: their cards would overlap, so the second stacks under the first.
  for (const [range, words] of [
    [{ from: 2, to: 60 }, 'First'],
    [{ from: 70, to: 130 }, 'Second'],
  ] as const) {
    await dragAcrossFirstLine(page, first, range);
    await page.keyboard.press('Control+Alt+M');
    const draft = page.getByRole('group', { name: 'New comment' });
    await draft.getByRole('textbox', { name: 'Add a comment' }).fill(words);
    await draft.getByRole('button', { name: 'Comment', exact: true }).click();
    await expect(draft).toHaveCount(0);
  }
  const cards = page.locator('[data-pdf-thread-card]');
  await expect(cards).toHaveCount(2);
  const [one, two] = [(await cards.nth(0).boundingBox())!, (await cards.nth(1).boundingBox())!];
  const [upper, lower] = one.y < two.y ? [one, two] : [two, one];
  expect(lower.y).toBeGreaterThanOrEqual(upper.y + upper.height);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-thread-count]`)).toHaveCount(2);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-thread-count]`).first()).toHaveText('1');
  await page.screenshot({ path: test.info().outputPath('pdf-comments-stacked.png') });

  // A press on the first highlight raises its card, level with it, and rings its mark.
  await page.keyboard.press('Escape');
  const firstMark = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="highlight"]`).first();
  const markBox = (await firstMark.boundingBox())!;
  await page.mouse.click(markBox.x + 5, markBox.y + markBox.height / 2);
  const raised = page.locator('[data-pdf-thread-card] [aria-current="true"]');
  await expect(raised).toHaveCount(1);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-thread-selected]`)).toHaveCount(1);
  expect(Math.abs((await raised.boundingBox())!.y - markBox.y)).toBeLessThan(4);

  expectNoPageErrors(pageErrors);
});

// comments.md "Anchors": any mark may gain a thread. A press on a mark with none shows its composer's card, its field
// not focused, so the keys still move the mark; sent, the mark is counted. A Viewer's press on it opens the thread.
test('a mark with no thread gains one from its card, and a Viewer’s press opens it', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // A rectangle, then Select (V).
  await (await officeMenuItem(page, ['Insert', 'Shape', 'Rectangle'])).click();
  const box = (await first.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.15);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.25, { steps: 6 });
  await page.mouse.up();
  const rectangle = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="rectangle"]`);
  await expect(rectangle).toHaveCount(1);
  await page.locator('[data-pdf-pages]').focus();
  await page.keyboard.press('v');

  // A press on its line: the mark is chosen and keeps the keys; its card waits beside it, unfocused.
  const edge = async (): Promise<[number, number]> => {
    const at = (await rectangle.boundingBox())!;
    return [at.x + 1, at.y + at.height / 4];
  };
  await page.mouse.click(...(await edge()));
  await expect(page.getByRole('button', { name: /^Rectangle by / })).toBeFocused();
  const draft = page.getByRole('group', { name: 'New comment' });
  await expect(draft).toBeVisible();
  const field = draft.getByRole('textbox', { name: 'Add a comment' });
  await expect(field).not.toBeFocused();
  // Level with the mark as the pages hold it: its control, the reach around its line.
  const control = page.locator(`${PAGE_ONE} [data-pdf-mark-control]`);
  const markTop = (await control.boundingBox())!.y;
  expect(Math.abs((await draft.boundingBox())!.y - markTop)).toBeLessThan(4);
  await page.screenshot({ path: test.info().outputPath('pdf-comments-mark-draft.png') });

  // A press on empty page lets the untyped card go; a press on the mark brings it back.
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.4);
  await expect(draft).toHaveCount(0);
  await page.mouse.click(...(await edge()));
  await expect(draft).toBeVisible();

  // Typed and sent: the thread's card, and the mark counted.
  await field.fill('Should this box be bigger?');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  const card = page.getByRole('group', { name: /^Comment by .+ on an area, page 1$/ });
  await expect(card).toContainText('Should this box be bigger?');
  await expect(page.locator(`${PAGE_ONE} [data-pdf-thread-count]`)).toHaveText('1');
  await page.screenshot({ path: test.info().outputPath('pdf-comments-mark-thread.png') });

  // A Viewer reads the card; their press on the mark raises it, with no composer.
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const headers = await pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin });
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers,
    data: { role: 'view' },
  });
  const code = ((await share.json()) as { link: { code: string } }).link.code;
  const viewer = await peerOn(browser, baseURL!, code);
  await pageOneDrawn(viewer);
  const theirs = viewer.locator(`${PAGE_ONE} [data-pdf-mark-kind="rectangle"]`);
  await expect(theirs).toHaveCount(1);
  const at = (await theirs.boundingBox())!;
  await viewer.mouse.click(at.x + 1, at.y + at.height / 4);
  const raised = viewer.locator('[data-pdf-thread-card] [aria-current="true"]');
  await expect(raised).toHaveCount(1);
  await expect(raised).toContainText('Should this box be bigger?');
  await expect(viewer.getByRole('textbox', { name: 'Add a comment' })).toHaveCount(0);
  await viewer.screenshot({ path: test.info().outputPath('pdf-comments-viewer-press.png') });
  await viewer.context().close();

  expectNoPageErrors(pageErrors);
});

// marks.md "Making a mark" (a Note), comments.md "Anchors" (a point): Comment with nothing selected takes the Note tool;
// a press places its glyph and opens its draft, focused; sent, the Note and its thread stand on the page and Select is
// in hand again; its glyph changes in Properties.
test('a Note is placed by a press with its thread, and its glyph changes', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // Comment with nothing selected: the Note tool in hand.
  await (await officeMenuItem(page, ['Insert', 'Comment'])).click();
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'note');

  // A press: the glyph where it will stand, and its draft beside it, focused.
  const box = (await first.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.3);
  const ghost = page.locator(`${PAGE_ONE} [data-pdf-draft="note"]`);
  await expect(ghost).toHaveCount(1);
  const draft = page.getByRole('group', { name: 'New comment' });
  const field = draft.getByRole('textbox', { name: 'Add a comment' });
  await expect(field).toBeFocused();
  await page.screenshot({ path: test.info().outputPath('pdf-note-draft.png') });

  // Sent: the Note and its card, "on page 1"; Select in hand again.
  await field.fill('Sign here, please.');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind="note"]`)).toHaveCount(1);
  const card = page.getByRole('group', { name: /^Comment by .+ on page 1$/ });
  await expect(card).toContainText('Sign here, please.');
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'select');
  await page.screenshot({ path: test.info().outputPath('pdf-note-thread.png') });

  // S takes the tool again; Escape in the draft makes nothing and gives Select back.
  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('s');
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'note');
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.4);
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(draft).toHaveCount(0);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind="note"]`)).toHaveCount(1);
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'select');

  // Chosen and its Properties opened: its glyph changes.
  const note = page.getByRole('button', { name: /^Note by / });
  const at = (await page.locator(`${PAGE_ONE} [data-pdf-mark-kind="note"]`).boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(note).toHaveAttribute('aria-pressed', 'true');
  await (await officeMenuItem(page, ['Format', 'Properties'])).click();
  const glyph = page.getByRole('combobox', { name: 'Glyph' });
  await expect(glyph).toHaveValue('comment');
  await glyph.selectOption('help');
  await expect(glyph).toHaveValue('help');
  await page.screenshot({ path: test.info().outputPath('pdf-note-glyph.png') });

  expectNoPageErrors(pageErrors);
});

// marks.md "Making a mark": Insert text placed by a press between two characters, Replace text made on a selection,
// each with its thread; "Changing a mark": a group answered as one; "In the file": a Caret, and a StrikeOut grouped
// with it.
test('Insert text and Replace text are marks with their threads, written as carets', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const draft = page.getByRole('group', { name: 'New comment' });
  const field = draft.getByRole('textbox', { name: 'Add a comment' });
  const inserts = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="insert"]`);

  // Insert > Insert text, then a press on the first line: the caret where it will stand, its draft focused.
  await (await officeMenuItem(page, ['Insert', 'Insert text'])).click();
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'insert');
  const box = (await first.boundingBox())!;
  const scale = box.width / 612;
  await page.mouse.click(box.x + (72 + 40) * scale, box.y + (792 - 720 - 4) * scale);
  await expect(page.locator(`${PAGE_ONE} [data-pdf-draft="insert"]`)).toHaveCount(1);
  await expect(field).toBeFocused();
  await page.screenshot({ path: test.info().outputPath('pdf-insert-draft.png') });

  // Sent: the Insert text and its card, quoting the word before it; Select in hand again.
  await field.fill('really');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(inserts).toHaveCount(1);
  await expect(page.getByRole('group', { name: /^Comment by .+ on '.+', page 1$/ })).toContainText(
    'really',
  );
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'select');

  // Text selected, Insert > Replace text: a Strikethrough and an Insert text at its end, the thread on the insert.
  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await expect(page.locator(`${PAGE_ONE} [data-pdf-text-selection]`)).toHaveCount(1);
  await (await officeMenuItem(page, ['Insert', 'Replace text'])).click();
  await expect(field).toBeFocused();
  await field.fill('the revised terms');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  const struck = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="strikeout"]`);
  await expect(struck).toHaveCount(1);
  await expect(inserts).toHaveCount(2);
  const replaced = page.getByRole('group', { name: /^Comment by .+ on '.+', page 1$/ }).filter({
    hasText: 'the revised terms',
  });
  await expect(replaced).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-replace-thread.png') });

  // A press on the Strikethrough answers as the group: the Replace text's card is the one raised.
  await page.mouse.click(box.x + 10, box.y + box.height - 10);
  const at = (await struck.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(replaced).toHaveAttribute('aria-current', 'true');

  // Downloaded: each Insert text a Caret with its words; the Strikethrough answering the Replace text's caret.
  const written = await fileAnnotationsOf(await downloadedPdf(page));
  const carets = written.filter((annotation) => annotation.kind === 'Caret');
  expect(carets.map((caret) => caret.contents).toSorted()).toEqual(['really', 'the revised terms']);
  const replace = carets.find((caret) => caret.contents === 'the revised terms')!;
  expect(written.find((annotation) => annotation.kind === 'StrikeOut')?.answers).toBe(replace.name);

  expectNoPageErrors(pageErrors);
});

// marks.md "Making a mark": A Pinned file, a file chosen then placed by a press, saved again from Properties; "In the
// file": a FileAttachment embedding it.
test('A Pinned file is placed, saved again, and written into the file', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // Insert > Pinned file…: the file chosen and sent, then the tool in hand holding it.
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    (await officeMenuItem(page, ['Insert', 'Pinned file…'])).click(),
  ]);
  await chooser.setFiles({
    name: 'terms.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('The terms, as agreed.'),
  });
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'pinned');

  // A press: its paperclip there, Select in hand again.
  const box = (await first.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.3);
  const pinned = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="pinned"]`);
  await expect(pinned).toHaveCount(1);
  await expect(page.locator('[data-pdf-tool]')).toHaveAttribute('data-pdf-tool', 'select');

  // Chosen, its Properties read its file; Save file saves its bytes under its name.
  const at = (await pinned.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await (await officeMenuItem(page, ['Format', 'Properties'])).click();
  const panel = page.locator('[data-pdf-mark-properties]');
  await expect(panel).toContainText('terms.txt');
  await page.screenshot({ path: test.info().outputPath('pdf-pinned-file.png') });
  const [saved] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save terms.txt' }).click(),
  ]);
  expect(saved.suggestedFilename()).toBe('terms.txt');
  expect(await readFile(await saved.path(), 'utf8')).toBe('The terms, as agreed.');

  // Downloaded: a FileAttachment.
  const written = await fileAnnotationsOf(await downloadedPdf(page));
  expect(written.filter((annotation) => annotation.kind === 'FileAttachment')).toHaveLength(1);

  expectNoPageErrors(pageErrors);
});

// live-editing-and-storage.md "Replacing the stored file": a replacement keeps the comment threads, by their marks'
// ids, which the new file names its marks by; the mark is the file's own now, and its thread stands beside it.
test('a thread outlives a replacement of the stored file, on the mark the new file holds', async ({
  page,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = await textPdf(2);
  await dropPdf(page, 'Lease.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const origin = new URL(baseURL!).origin;
  const headers = await pageOwnerHeaders(page, { Origin: origin });
  const tabId = (
    (await (await page.request.get(`${apiBase}/documents/${id}`, { headers })).json()) as {
      document: { tabs: { id: string }[] };
    }
  ).document.tabs[0]!.id;

  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await page.keyboard.press('Control+Alt+M');
  const draft = page.getByRole('group', { name: 'New comment' });
  await draft.getByRole('textbox', { name: 'Add a comment' }).fill('Is this the latest figure?');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  const card = page.getByRole('group', { name: /^Comment by .+ on '.+', page 1$/ });
  await card.getByRole('textbox', { name: 'Add a comment' }).fill('Yes, from the March report.');
  await card.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(card).toContainText('Yes, from the March report.');

  await replaceStoredFile(page, {
    origin,
    id,
    tabId,
    headers,
    from: createHash('sha256').update(stored).digest('hex'),
    pages: 2,
  });
  // The highlight is the file's own now; its thread stays beside it, here and after a reload.
  await expect(page.locator(`${PAGE_ONE} [data-pdf-mark-kind="highlight"]`)).toHaveCount(0, {
    timeout: 30_000,
  });
  const kept = page.getByRole('group', { name: /^Comment by .+, page 1$/ });
  await expect(kept).toContainText('Is this the latest figure?');
  await page.reload();
  await pageOneDrawn(page);
  await expect(kept).toBeVisible();
  await expect(kept).toContainText('Yes, from the March report.');
  await page.screenshot({ path: test.info().outputPath('pdf-comments-after-replacement.png') });

  // comments.md "A bake over a file LiveDoc wrote": downloaded again, the file holds each comment once, the first in
  // its highlight's words and the reply answering it.
  const written = await fileAnnotationsOf(await downloadedPdf(page));
  const highlight = written.find((annotation) => annotation.kind === 'Highlight');
  expect(highlight?.contents).toBe('Is this the latest figure?');
  expect(written.filter((annotation) => annotation.kind === 'Text')).toEqual([
    expect.objectContaining({ contents: 'Yes, from the March report.', answers: highlight!.name }),
  ]);
  expectNoPageErrors(pageErrors);
});

// comments.md "In the file", "Authors": a file's own comments read as threads "From the file", each listed in the
// panel, a resolved one never reopened here; a thread only the file holds offers a reply and no Resolve, and the reply
// begins LiveDoc's thread on its mark, after the file's comments.
test("a file's own comments are threads from the file, and a reply joins one", async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Reviewed.pdf', await reviewedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('Control+Alt+Shift+KeyA');
  const panel = page.getByRole('complementary', { name: 'Comments' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Go to comment by / })).toHaveCount(4);
  await expect(panel).toContainText('From the file');
  await expect(panel).toContainText('Check this figure');
  await expect(panel.getByRole('button', { name: /^Reopen comment by / })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-file-threads-panel.png') });

  await panel.getByRole('button', { name: 'Go to comment by Kim on “on an area, page 1”' }).click();
  const card = page.getByRole('group', { name: /^Comment by Kim/ });
  await expect(card).toContainText('About the box');
  await expect(card).toContainText('From the file');
  await expect(card.getByRole('button', { name: 'Resolve' })).toHaveCount(0);
  await card.getByRole('textbox', { name: 'Add a comment' }).fill('Agreed, the box goes.');
  await card.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(card).toContainText('Agreed, the box goes.');
  await expect(card.getByRole('button', { name: 'Resolve' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-file-threads-reply.png') });

  // Opened again, the reply is LiveDoc's, after the file's comment, its card in the margin with every open thread.
  await page.reload();
  await pageOneDrawn(page);
  await expect(card).toContainText(/About the box[\s\S]*Agreed, the box goes\./);
  expectNoPageErrors(pageErrors);
});

// comments.md "The comments panel"; keyboard-shortcuts.md ⌘8: the search keeps the threads whose comments hold the
// words and says how many of how many; ⌘8 clears it; Filters opens Author, Kind and Pages; Clear all puts them back;
// the sort by Date puts the newest first; Expand all opens every thread's replies.
test('the comments panel searches, filters, sorts and expands', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Reviewed.pdf', await reviewedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('Control+Alt+Shift+KeyA');
  const panel = page.getByRole('complementary', { name: 'Comments' });
  const rows = panel.getByRole('button', { name: /^Go to comment by / });
  await expect(rows).toHaveCount(4);

  // Search: words in any comment, the count beside it; ⌘8 (Ctrl+8 here) in the field clears it.
  const search = panel.getByRole('searchbox', { name: 'Search comments' });
  await search.fill('BOX');
  await expect(rows).toHaveCount(1);
  await expect(panel).toContainText('1 of 4 comments');
  await page.screenshot({ path: test.info().outputPath('pdf-comments-search.png') });
  await page.keyboard.press('Control+8');
  await expect(search).toHaveValue('');
  await expect(rows).toHaveCount(4);

  // Filters: by a file's author, then the pages from 2; Clear all puts both back.
  await panel.getByRole('button', { name: 'Filters', exact: true }).click();
  await panel.getByLabel('Author').selectOption({ label: 'Lee (from the file)' });
  await expect(rows).toHaveCount(2);
  await panel.getByLabel('From page').fill('2');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAccessibleName(/page 2”$/);
  await expect(panel.getByRole('button', { name: 'Filters (2)' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-comments-filters.png') });
  await panel.getByRole('button', { name: 'Clear all' }).click();
  await expect(rows).toHaveCount(4);
  await panel.getByLabel('Kind').selectOption('Text');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAccessibleName(/on an area, page 1”$/);
  await panel.getByLabel('Kind').selectOption({ label: 'Any kind' });

  // Sort by Date: the newest comment first, the thread with no date last.
  await panel.getByRole('combobox', { name: 'Sort comments by' }).selectOption('date');
  await expect(rows.last()).toHaveAccessibleName(/page 2”$/);

  // Expand all: every listed thread's replies under its first comment; Collapse all closes them.
  await panel.getByRole('button', { name: 'Expand all' }).click();
  await expect(panel.getByRole('list', { name: 'Replies' }).first()).toContainText('Fixed now');
  await page.screenshot({ path: test.info().outputPath('pdf-comments-expanded.png') });
  await panel.getByRole('button', { name: 'Collapse all' }).click();
  await expect(panel.getByRole('list', { name: 'Replies' })).toHaveCount(0);
  expectNoPageErrors(pageErrors);
});

// comments.md "Threads" (Unread until opened; Mark as unread; kept in this browser) and "The comments panel" (A tick by
// ⇧K; Which: Unread, Ticked, Marks without comments).
test('a thread reads unread until opened, is ticked by ⇧K, and a mark without words is listed', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Reviewed.pdf', await reviewedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('Control+Alt+Shift+KeyA');
  const panel = page.getByRole('complementary', { name: 'Comments' });
  const rows = panel.getByRole('button', { name: /^Go to comment by / });
  const which = panel.getByLabel('Which comments');

  // Every comment the file holds is another's: each thread unread until opened.
  await which.selectOption('unread');
  await expect(rows).toHaveCount(4);
  await panel.getByRole('button', { name: 'Go to comment by Kim on “on an area, page 1”' }).click();
  const card = page.getByRole('group', { name: /^Comment by Kim/ });
  await expect(card).toBeVisible();
  await expect(rows).toHaveCount(3);

  // ⇧K on the selected card ticks it; Ticked lists it.
  await card.focus();
  await page.keyboard.press('Shift+K');
  await expect(card.getByRole('button', { name: 'Tick' })).toHaveAttribute('aria-pressed', 'true');
  await which.selectOption('ticked');
  await expect(rows).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('pdf-comments-ticked.png') });

  // Mark as unread puts it back among the unread.
  await card.getByRole('button', { name: 'Mark as unread' }).click();
  await which.selectOption('unread');
  await expect(rows).toHaveCount(4);

  // Opened again, this browser keeps the tick.
  await page.reload();
  await pageOneDrawn(page);
  await expect(panel).toBeVisible();
  await panel.getByLabel('Which comments').selectOption('ticked');
  await expect(rows).toHaveCount(1);

  // Marks without comments: the file's text boxes and its empty shape, each named by its kind.
  await panel.getByLabel('Which comments').selectOption('bare');
  const marks = panel.getByRole('button', { name: /^Go to (Text|Rectangle) on / });
  await expect(marks.first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-comments-bare.png') });
  await marks.first().click();
  expectNoPageErrors(pageErrors);
});

// comments.md "The comments panel": the panel's menu acts on the threads it lists. Resolve all resolves the listed
// open threads; Delete all, an Editor's, asks first and deletes LiveDoc's part, the file's comments staying.
test('Resolve all and Delete all act on the listed threads', async ({ page, pageErrors }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Reviewed.pdf', await reviewedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('Control+Alt+Shift+KeyA');
  const panel = page.getByRole('complementary', { name: 'Comments' });
  const rows = panel.getByRole('button', { name: /^Go to comment by / });
  await expect(rows).toHaveCount(4);

  // A reply begins LiveDoc's thread on the file's box thread: one thread LiveDoc holds a part of.
  await panel.getByRole('button', { name: 'Go to comment by Kim on “on an area, page 1”' }).click();
  const card = page.getByRole('group', { name: /^Comment by Kim/ });
  await card.getByRole('textbox', { name: 'Add a comment' }).fill('Agreed.');
  await card.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(card).toContainText('Agreed.');

  // Resolve all resolves it; the threads only the file holds stay as the file has them.
  const more = panel.getByRole('button', { name: 'More comment actions' });
  await more.click();
  await page.getByRole('menuitem', { name: 'Resolve all' }).click();
  const which = panel.getByLabel('Which comments');
  await which.selectOption('open');
  // The loose note and page two's square: open, and only the file holds them.
  await expect(rows).toHaveCount(2);
  await expect(panel).not.toContainText('About the box');
  await which.selectOption('all');

  // Delete all asks first, then deletes LiveDoc's reply; the file's comment stays.
  await more.click();
  await page.screenshot({ path: test.info().outputPath('pdf-comments-menu.png') });
  await page.getByRole('menuitem', { name: 'Delete all' }).click();
  const ask = page.getByRole('dialog', { name: 'Delete 1 comment thread?' });
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Delete' }).click();
  await expect(rows).toHaveCount(4);
  await expect(panel).not.toContainText('Agreed.');
  await expect(panel).toContainText('About the box');
  expectNoPageErrors(pageErrors);
});

// Export comments (docs/specs/035-pdf-documents/comments.md "Importing and exporting", "Export comments"): the panel's
// menu writes the listed threads from a bake as XFDF or FDF, named as the document is, each annotation naming its page
// and, for a reply, the mark it answers; LiveDoc's reply is written beside the file's own comments.
test('Export comments writes the listed threads as XFDF and as FDF', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Reviewed.pdf', await reviewedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('Control+Alt+Shift+KeyA');
  const panel = page.getByRole('complementary', { name: 'Comments' });
  await panel.getByRole('button', { name: 'Go to comment by Kim on “on an area, page 1”' }).click();
  const card = page.getByRole('group', { name: /^Comment by Kim/ });
  await card.getByRole('textbox', { name: 'Add a comment' }).fill('Agreed.');
  await card.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(card).toContainText('Agreed.');

  const more = panel.getByRole('button', { name: 'More comment actions' });
  await more.click();
  await page.screenshot({ path: test.info().outputPath('pdf-comments-export-menu.png') });
  const [xfdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Export comments as XFDF' }).click(),
  ]);
  expect(xfdf.suggestedFilename()).toBe('Reviewed.xfdf');
  const xml = await readFile(await xfdf.path(), 'utf8');
  expect(xml).toContain('<xfdf xmlns="http://ns.adobe.com/xfdf/" xml:space="preserve">');
  expect(xml).toContain('<f href="Reviewed.pdf"/>');
  expect(xml).toMatch(
    /<highlight page="0" [^>]*name="h1" title="Kim"[^>]*><contents>Check this figure<\/contents>/,
  );
  expect(xml).toMatch(
    /<text page="0" [^>]*inreplyto="box2" replyType="reply"[^>]*><contents>Agreed\.<\/contents>/,
  );
  expect(xml).toMatch(/<square page="1" [^>]*name="sq2"/);
  // Nothing narrows the list: the marks without comments are written too.
  expect(xml).toMatch(/<square page="0" [^>]*name="empty"/);

  // Narrowed to page two's thread, FDF holds it alone.
  await panel.getByRole('searchbox', { name: 'Search comments' }).fill('page two');
  await expect(panel.getByRole('button', { name: /^Go to comment by / })).toHaveCount(1);
  await more.click();
  const [fdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Export comments as FDF' }).click(),
  ]);
  expect(fdf.suggestedFilename()).toBe('Reviewed.fdf');
  const syntax = await readFile(await fdf.path(), 'latin1');
  expect(
    syntax.startsWith('%FDF-1.2\n1 0 obj\n<</FDF <</Annots [2 0 R] /F (Reviewed.pdf)>>>>'),
  ).toBe(true);
  expect(syntax).toContain('/NM (sq2)');
  expect(syntax).toContain('/Page 1>>');
  expect(syntax).not.toContain('Agreed.');
  expectNoPageErrors(pageErrors);
});

// Import comments (docs/specs/035-pdf-documents/comments.md "Import comments"): one PDF's comments exported as XFDF and
// imported by an Editor into another PDF become its marks and threads, every comment "From the file"; importing the
// same comments again, as FDF, adds nothing and says so.
test('Import comments reads an exported XFDF file onto another PDF', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Reviewed.pdf', await reviewedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  await page.locator('[data-pdf-pages]').first().focus();
  await page.keyboard.press('Control+Alt+Shift+KeyA');
  let panel = page.getByRole('complementary', { name: 'Comments' });
  await panel.getByRole('button', { name: 'More comment actions' }).click();
  const [xfdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Export comments as XFDF' }).click(),
  ]);
  const exported = await xfdf.path();
  await panel.getByRole('button', { name: 'More comment actions' }).click();
  const [fdf] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('menuitem', { name: 'Export comments as FDF' }).click(),
  ]);
  const exportedFdf = await fdf.path();

  // A fresh PDF of two pages, with no comments of its own.
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Fresh.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  // The panel stays open from the PDF before.
  panel = page.getByRole('complementary', { name: 'Comments' });
  await expect(panel).toBeVisible();
  const rows = panel.getByRole('button', { name: /^Go to comment by / });
  await expect(rows).toHaveCount(0);

  const more = panel.getByRole('button', { name: 'More comment actions' });
  await more.click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('menuitem', { name: 'Import comments…' }).click(),
  ]);
  await chooser.setFiles(exported);
  await expect(page.getByText(/^\d+ comments imported\.$/)).toBeVisible();
  // The box's thread, the loose note and page two's square; the highlight names no glyphs, so is not read.
  await expect(rows).toHaveCount(3);
  await expect(panel).toContainText('About the box');
  await expect(panel).toContainText('On page two');
  await expect(panel.getByText('From the file').first()).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-comments-imported.png') });

  await more.click();
  const [again] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('menuitem', { name: 'Import comments…' }).click(),
  ]);
  // The same comments as FDF: every one is here already.
  await again.setFiles(exportedFdf);
  await expect(page.getByText('Those comments are here already.')).toBeVisible();
  await expect(rows).toHaveCount(3);
  expectNoPageErrors(pageErrors);
});

// comments.md "Threads" (Review state), "How a thread is kept" (a thread's states), "In the file"; marks.md "Changing a
// mark" (Properties' History): a state given from the card's State menu shows as its chip, Accepted resolves the
// thread, each state is listed in the mark's History and written into the file as a state reply.
test('a thread’s state is given from its menu and listed in the mark’s history', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  await dragAcrossFirstLine(page, first, { from: 2, to: 120 });
  await page.keyboard.press('Control+Alt+M');
  const draft = page.getByRole('group', { name: 'New comment' });
  await draft.getByRole('textbox', { name: 'Add a comment' }).fill('Should this clause stay?');
  await draft.getByRole('button', { name: 'Comment', exact: true }).click();
  const card = page.getByRole('group', { name: /^Comment by .+ on '.+', page 1$/ });
  await expect(card).toBeVisible();

  // Rejected from the State menu: the chip names it, and the thread stays open.
  await card.getByRole('button', { name: 'State' }).click();
  const menu = page.getByRole('menu', { name: 'State' });
  await expect(menu.getByRole('menuitemradio')).toHaveText([
    'Accepted',
    'Rejected',
    'Cancelled',
    'Completed',
    'None',
  ]);
  await menu.getByRole('menuitemradio', { name: 'Rejected' }).click();
  await expect(card.locator('[data-pdf-thread-state="Rejected"]')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('pdf-thread-state-chip.png') });

  // Accepted resolves it: the card lets go.
  await card.getByRole('button', { name: 'State' }).click();
  await expect(menu.getByRole('menuitemradio', { name: 'Rejected' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await menu.getByRole('menuitemradio', { name: 'Accepted' }).click();
  await expect(card).toHaveCount(0);

  // The mark's Properties list both states, oldest first.
  const highlight = page.locator(`${PAGE_ONE} [data-pdf-mark-kind="highlight"]`).first();
  const box = (await highlight.boundingBox())!;
  await page.mouse.click(box.x + 5, box.y + box.height / 2);
  await (await officeMenuItem(page, ['Format', 'Properties'])).click();
  const properties = page.getByRole('complementary', { name: 'Properties' });
  const history = properties
    .locator('dt', { hasText: 'History' })
    .locator('xpath=following-sibling::dd[1]');
  await expect(history.getByRole('listitem')).toHaveText([
    /^Rejected · .+ · /,
    /^Accepted · .+ · /,
  ]);
  await page.screenshot({ path: test.info().outputPath('pdf-thread-state-history.png') });

  // Written into the file: a state reply for each, answering the highlight, in order.
  const written = await fileAnnotationsOf(await downloadedPdf(page));
  const mark = written.find((annotation) => annotation.kind === 'Highlight')!;
  expect(
    written
      .filter((annotation) => annotation.answers === mark.name && annotation.state)
      .map((a) => a.state),
  ).toEqual(['Rejected', 'Accepted']);

  expectNoPageErrors(pageErrors);
});
