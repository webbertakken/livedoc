import { columnsPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import {
  chooseEditing,
  dropPdf,
  joinOn,
  PAGE_ONE,
  pageOneDrawn,
  withEditing,
} from './pdf-document-pages';

// Text edited together (docs/specs/035-pdf-documents/editing-text.md "Together"): a box someone types in is theirs
// while they type, outlined in their colour with their name for the others, who place no caret in it; another box of
// the page is the others' to type in at once; once the typist's caret leaves, the box is anyone's again.

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';
const BOXES = `${PAGE_ONE} [data-pdf-text-box]`;
const FIELD = `${PAGE_ONE} [data-pdf-text-field]`;

test('a text box typed in is its typist’s, and another box of the page is anyone’s', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await withEditing(page);
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Two columns.pdf', await columnsPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const headers = await pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin });
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers,
    data: { role: 'edit' },
  });
  const code = ((await share.json()) as { link: { code: string } }).link.code;
  // Shared from outside the page: it learns so as it opens again, and then says where its person is.
  await page.reload();
  await pageOneDrawn(page);
  // A second Editor, through an edit link, in Editing too.
  const ctx = await browser.newContext({
    baseURL: baseURL!,
    colorScheme: 'dark',
    viewport: { width: 1280, height: 900 },
  });
  await ctx.addInitScript(() => sessionStorage.setItem('livedoc:test:pdf-editing', '1'));
  const peer = await joinOn(ctx, code);
  await pageOneDrawn(peer);
  await chooseEditing(page);
  await chooseEditing(peer);

  // The first person places a caret in the heading and types.
  const heading = page.locator(BOXES).first();
  await expect(heading).toHaveAttribute('role', 'textbox');
  const name = (await heading.getAttribute('data-pdf-text-box'))!;
  // A press near a box's end places the caret there ("Typing").
  const headingBox = (await heading.boundingBox())!;
  await heading.click({ position: { x: headingBox.width - 2, y: headingBox.height / 2 } });
  await expect(page.locator(FIELD)).toBeFocused();
  await page.keyboard.type(' today');

  // For the other, the heading is the typist's: outlined in their colour, with their name, unavailable.
  const theirs = peer.locator(`${PAGE_ONE} [data-pdf-text-box="${name}"]`);
  await expect(theirs).toHaveAttribute('data-pdf-text-box-taken', /.+/, { timeout: 30_000 });
  await expect(theirs).toHaveAttribute('aria-disabled', 'true');
  await expect(theirs).toHaveAttribute('aria-description', / is typing here\.$/);
  await expect(peer.locator(`${PAGE_ONE} [data-pdf-peer-typing="${name}"] span`)).not.toHaveText(
    '',
  );
  await peer.screenshot({ path: test.info().outputPath('pdf-text-box-held.png') });
  // A press in it places no caret: a key first holds it again, as the hold lasts PDF_TEXT_BOX_HOLD_MS from a key.
  await page.keyboard.type('!');
  await expect(theirs).toHaveAttribute('data-pdf-text-box-taken', /.+/);
  // Forced: Playwright waits for an element marked unavailable to become available; a person presses it anyway.
  await theirs.click({ force: true });
  await expect(peer.locator(FIELD)).not.toBeFocused();

  // Another box of the page is the other's to type in at once.
  const other = peer.locator(`${BOXES}:not([data-pdf-text-box="${name}"])[role="textbox"]`).first();
  const otherName = (await other.getAttribute('data-pdf-text-box'))!;
  const otherBox = (await other.boundingBox())!;
  await other.click({ position: { x: otherBox.width - 2, y: 4 } });
  await expect(peer.locator(FIELD)).toBeFocused();
  await peer.keyboard.type(' as well');
  await expect(page.locator(`${PAGE_ONE} [data-pdf-text-box="${otherName}"]`)).toHaveAttribute(
    'data-pdf-text-box-taken',
    /.+/,
    { timeout: 30_000 },
  );
  await page.screenshot({ path: test.info().outputPath('pdf-text-boxes-held-both.png') });

  // The typist's caret leaves: the heading is anyone's again, its words as typed.
  await page.keyboard.press('Backspace');
  await expect(theirs).toHaveAttribute('data-pdf-text-box-taken', /.+/);
  await page.keyboard.press('Escape');
  await expect(theirs).not.toHaveAttribute('data-pdf-text-box-taken', { timeout: 30_000 });
  await peer.keyboard.press('Escape');
  await theirs.click();
  await expect(peer.locator(FIELD)).toBeFocused();
  await expect(peer.locator(FIELD)).toHaveValue(/ today$/);
  await ctx.close();
  expectNoPageErrors(pageErrors);
});
