import { fillablePdf, scriptedPdf } from '@livedoc/pdf-documents/testing';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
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
