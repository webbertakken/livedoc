import type { Page } from '@playwright/test';
import {
  fillablePdf,
  picturePdf,
  pngOf,
  scriptedPdf,
  tabbedPdf,
} from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { downloadedPdf, dropPdf, PAGE_ONE, pageOneDrawn, peerOn } from './pdf-document-pages';

// A PDF's fields filled together (docs/specs/035-pdf-documents/fields.md "Filling", "Together", "Share roles"): in
// Reviewing each field is a real control over its place; a text field's value is sent when it is left, a tick, a
// radio button and a choice as they are pressed; a Participant on a share link sees each value and fills too; undo
// takes a value back; a list given several options is LiveDoc's own list over it; Viewing lays no controls.

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';
const field = (name: string) => `${PAGE_ONE} [data-pdf-field="${name}"]`;

test('an Editor and a Participant fill a PDF’s fields, each seeing the other’s values', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Application form.pdf', fillablePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // A text field: typed, accepted with Enter.
  const name = page.locator(field('name'));
  await expect(name).toHaveAccessibleName('Your name');
  await name.click();
  await name.fill('Ada Lovelace');
  await name.press('Enter');
  await expect(name).not.toBeFocused();

  // A tick, a radio button, a dropdown's option, a comb.
  await page.locator(field('agree')).check();
  await page.locator(`${field('size')}[value="Large"]`).check();
  await page.locator(field('country')).focus();
  await page.locator(field('country')).selectOption('Norway');
  const postcode = page.locator(field('postcode'));
  await postcode.click();
  await postcode.fill('2611AB');
  await postcode.press('Tab');
  // The page draws every value itself: the controls show through once left.
  await page.locator(PAGE_ONE).click({ position: { x: 5, y: 5 } });
  await page.waitForTimeout(500);
  await page
    .locator(PAGE_ONE)
    .screenshot({ path: test.info().outputPath('pdf-fields-filled.png') });

  // A Participant, through a share link, sees every value and fills a field of their own.
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const headers = await pageOwnerHeaders(page, { Origin: new URL(baseURL!).origin });
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers,
    data: { role: 'participate' },
  });
  const code = ((await share.json()) as { link: { code: string } }).link.code;
  const peer = await peerOn(browser, baseURL!, code);
  await pageOneDrawn(peer);
  await expect(peer.locator(field('name'))).toHaveValue('Ada Lovelace', { timeout: 15_000 });
  await expect(peer.locator(field('agree'))).toBeChecked();
  await expect(peer.locator(`${field('size')}[value="Large"]`)).toBeChecked();
  await expect(peer.locator(field('country'))).toHaveValue('Norway');
  await expect(peer.locator(field('postcode'))).toHaveValue('2611AB');
  const notes = peer.locator(field('notes'));
  await notes.click();
  // fields.md "Together": who is in a field shows by their colour on its outline. The Participant joined by the link,
  // so their place is live; the Editor's, whose link was made behind its back, is not.
  await expect(page.locator(`${PAGE_ONE} [data-pdf-peer-field="notes"]`)).toBeVisible({
    timeout: 15_000,
  });
  await page.locator(PAGE_ONE).screenshot({ path: test.info().outputPath('pdf-fields-peer.png') });
  await notes.fill('Arrives Tuesday');
  await notes.blur();
  await expect(page.locator(field('notes'))).toHaveValue('Arrives Tuesday', { timeout: 15_000 });
  // The page is drawn again once its values settle (reading-surface.md "The pages").
  await peer.waitForTimeout(1_500);
  await peer
    .locator(PAGE_ONE)
    .screenshot({ path: test.info().outputPath('pdf-fields-participant.png') });

  // A list given two options: LiveDoc's own list over it, since the page draws one chosen at most.
  await page.locator(field('languages')).selectOption(['Dutch', 'English']);
  await expect(peer.locator(field('languages'))).toHaveAttribute('data-pdf-field-undrawn', 'true');

  // Undo takes the Editor's last value back, for both.
  await page.locator(PAGE_ONE).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(peer.locator(field('languages'))).not.toHaveAttribute(
    'data-pdf-field-undrawn',
    'true',
  );

  // Viewing lays no controls: the page shows the values.
  await page.getByRole('button', { name: /^Mode: / }).click();
  await page.getByRole('menuitemradio', { name: /Viewing/ }).click();
  await expect(page.locator(`${PAGE_ONE} [data-pdf-field]`)).toHaveCount(0);

  await peer.context().close();
  expectNoPageErrors(pageErrors);
});

// fields.md "Formats and calculations" (F11): a value its field's own function refuses stays, outlined, with its
// reason; a date field's picker writes the date in its format; a calculated total reckoned from the values filled is
// written into the downloaded PDF, in its format.
test('a PDF’s own formats, checks and calculations answer as Acrobat’s do, and none of its scripts runs', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Order form.pdf', scriptedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  const price = page.locator(field('price'));
  await price.click();
  await price.fill('a lot');
  await price.press('Tab');
  const refusal = page.locator(`${PAGE_ONE} [data-pdf-field-refusal="price"]`);
  await expect(refusal).toHaveText('Enter a number.');
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await page
    .locator(PAGE_ONE)
    .screenshot({ path: test.info().outputPath('pdf-fields-refused.png') });
  await price.click();
  await price.fill('20');
  await price.press('Enter');
  await expect(refusal).toHaveCount(0);

  await page.locator(field('qty')).click();
  await page.locator(field('qty')).fill('3');
  await page.locator(field('qty')).press('Enter');
  await page.getByLabel('Choose a date for due').fill('2026-11-21');
  await expect(page.locator(field('due'))).toHaveValue('21/11/2026');
  await expect(page.locator(`${PAGE_ONE} [data-pdf-field-scripted="shout"]`)).toBeVisible();
  await page.waitForTimeout(1_500);
  await page
    .locator(PAGE_ONE)
    .screenshot({ path: test.info().outputPath('pdf-fields-reckoned.png') });

  const bytes = new TextDecoder('latin1').decode(await downloadedPdf(page));
  expect(bytes).toContain('$60.00');
  expectNoPageErrors(pageErrors);
});

// fields.md "Filling": the tab order is the page's (rows here, tops a point apart on one row), across pages, scrolling
// to each; a read-only field is said read-only and skipped; Highlight fields tints every fillable field, a required
// one edged twice as wide, and ⇧L turns it off and on.
test('Tab moves through a PDF’s fields in the page’s order, across pages, and ⇧L turns Highlight fields', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Contact form.pdf', tabbedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  // Highlight fields, on until turned off: the fillable fields tinted, the required one edged twice as wide.
  const tint = (name: string) => page.locator(`${PAGE_ONE} [data-pdf-field-tint="${name}"]`);
  await expect(tint('given')).toHaveClass(/outline-2/);
  await expect(tint('town')).toBeVisible();
  await expect(tint('ref')).toHaveCount(0);
  await expect(page.locator(field('ref'))).toHaveAttribute('aria-readonly', 'true');
  await page.waitForTimeout(1_500);
  await page
    .locator(PAGE_ONE)
    .screenshot({ path: test.info().outputPath('pdf-fields-highlighted.png') });

  // The page's rows: given, surname, town; the read-only reference skipped; then the next page's, as declared.
  await page.locator(field('given')).click();
  await page.keyboard.press('Tab');
  await expect(page.locator(field('surname'))).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator(field('town'))).toBeFocused();
  await page.keyboard.type('Delft');
  await page.keyboard.press('Tab');
  const email = page.locator('[data-pdf-page="2"] [data-pdf-field="email"]');
  await expect(email).toBeFocused();
  await expect(email).toBeInViewport();
  await page.keyboard.press('Home');
  await expect(email).toBeInViewport();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator(field('town'))).toBeFocused();
  await expect(page.locator(field('town'))).toHaveValue('Delft');

  // ⇧L on the pages turns the tint off, and on again.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Shift+L');
  await expect(tint('given')).toHaveCount(0);
  await page.keyboard.press('Shift+L');
  await expect(tint('given')).toBeVisible();
  expectNoPageErrors(pageErrors);
});

// fields.md "The Fields panel" (every field in tab order with its type and state; Still to fill while a required field
// is empty; a press gives a field the keys) and "Filling" (Clear all fields: asked first, one undo step).
test('the Fields panel lists a PDF’s fields, and Clear all fields empties them as one step', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Contact form.pdf', tabbedPdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);

  await page
    .getByRole('toolbar', { name: 'Panels' })
    .getByRole('button', { name: 'Fields' })
    .click();
  const all = page.getByRole('list', { name: 'All fields' });
  await expect(all.getByRole('button')).toHaveText([
    'givenText · Empty · Required',
    'surnameText · Empty',
    'townText · Empty',
    'refText · Read-only',
    'emailText · Empty',
    'phoneText · Empty',
  ]);
  const still = page.getByRole('list', { name: 'Still to fill, 1 field' });
  await expect(still).toBeVisible();
  await page.waitForTimeout(1_500);
  await page.screenshot({ path: test.info().outputPath('pdf-fields-panel.png') });

  // A press gives the field the keys, on the page it lies on.
  await all.getByRole('button', { name: /^email/ }).click();
  const email = page.locator('[data-pdf-page="2"] [data-pdf-field="email"]');
  await expect(email).toBeFocused();
  await page.keyboard.type('ada@example.com');
  await still.getByRole('button', { name: /^given/ }).click();
  await expect(page.locator(field('given'))).toBeFocused();
  await page.keyboard.type('Ada');
  await page.keyboard.press('Enter');
  await expect(still).toHaveCount(0);
  await expect(all.getByRole('button', { name: /^given/ })).toHaveText(/Filled by .*, \d/);

  // Clear all fields asks first, empties both values, and one undo brings both back.
  await (await officeMenuItem(page, ['Tools', 'Fill in', 'Clear all fields'])).click();
  const asked = page.getByRole('dialog', { name: 'Clear all fields?' });
  await expect(asked).toContainText('Every field you can fill is emptied for everyone.');
  await asked.getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator(field('given'))).toHaveValue('');
  await expect(all.getByRole('button', { name: /^email/ })).toHaveText('emailText · Empty');
  await expect(still).toBeVisible();
  await page.locator(PAGE_ONE).click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator(field('given'))).toHaveValue('Ada');
  await expect(all.getByRole('button', { name: /^email/ })).toHaveText(/Filled by/);
  expectNoPageErrors(pageErrors);
});

/** Page one's picture at a point of page space: its red, green and blue. */
async function colourAt(page: Page, x: number, y: number): Promise<number[]> {
  return page
    .locator(`${PAGE_ONE} canvas`)
    .first()
    .evaluate(
      (canvas: HTMLCanvasElement, [px, py]) => [
        ...canvas
          .getContext('2d')!
          .getImageData(Math.round(px * canvas.width), Math.round(py * canvas.height), 1, 1)
          .data.slice(0, 3),
      ],
      [x / 612, 1 - y / 792] as const,
    );
}

// fields.md "Picture fields": a picture field is a button that asks for a picture; the picture chosen is drawn in the
// field's box on the page (from the engine's copy), is in the downloaded PDF as the button's face and icon, and Delete
// empties it; "The Fields panel": its type says Picture.
test('a picture field takes a picture, drawn on the page and in the downloaded PDF', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Badge form.pdf', picturePdf());
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  // The file's own grey face, before a picture is chosen.
  await expect.poll(() => colourAt(page, 172, 630)).toEqual([153, 153, 153]);

  const photo = page.locator(field('photo'));
  await expect(photo).toHaveAccessibleName('photo');
  await expect(photo).toHaveAccessibleDescription('Choose a picture');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), photo.click()]);
  await chooser.setFiles({
    name: 'red.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngOf(40, 20, [220, 30, 30, 255])),
  });
  await expect.poll(() => colourAt(page, 172, 630), { timeout: 15_000 }).toEqual([220, 30, 30]);
  await page.waitForTimeout(1_500);
  await page
    .locator(PAGE_ONE)
    .screenshot({ path: test.info().outputPath('pdf-picture-field.png') });

  const bytes = new TextDecoder('latin1').decode(await downloadedPdf(page));
  expect(bytes).toMatch(/\/MK <<\s*\/TP 1\s*\/I \d+ 0 R/);

  await photo.focus();
  await photo.press('Delete');
  await expect.poll(() => colourAt(page, 172, 630), { timeout: 15_000 }).toEqual([255, 255, 255]);
  await page.keyboard.press('Control+z');
  await expect.poll(() => colourAt(page, 172, 630), { timeout: 15_000 }).toEqual([220, 30, 30]);
  expectNoPageErrors(pageErrors);
});
