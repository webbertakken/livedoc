import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  Mark,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  TextBoxEntry,
  type PageName,
} from '@livedoc/pdf-documents';
import {
  fileAnnotationsOf,
  pageNamesOf,
  picturePdf,
  pngOf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import type { Locator, Page } from '@playwright/test';
import { expect, expectNoPageErrors, pageOwnerHeaders, test } from '../fixtures';
import { officeMenuItem } from './office-menus';
import { certificate, NOT_CHECKED, PASSWORD, readCertificate } from './pdf-document-certificates';
import {
  downloadedPdf,
  dropPdf,
  pageOneDrawn,
  peerOn,
  roomSocketUrl,
  sha256,
} from './pdf-document-pages';

// Signing with a certificate (docs/specs/035-pdf-documents/signing.md "Certificate signatures", "Errors"): the
// dialog reads a .p12 in the page and says a wrong password or an expired certificate in words; signed, the bake
// with its live changes becomes the stored file, the panel lists the signature intact, and the file downloaded
// passes poppler's check of its signature and qpdf's of its structure. "Visible or not", "Choosing the place": shown on
// a page, Sign asks where (Escape goes back), a press or a drag chooses it, and its appearance is real text. "What it
// covers": the details step lists the pages and the live changes about to be written in; "Its graphic": a picture
// chosen is drawn in the appearance, a file that is no picture refused in words.

const CHOOSE_PLACE = 'Drag a box for the signature, or choose a signature field. Esc goes back.';

const apiBase = process.env.NEXT_PUBLIC_API_BASE ?? '/api';

// The certificates' dates are midnight UTC: read in London, as the dialog says them there.
test.use({ timezoneId: 'Europe/London' });

/** A drag across page one between points given as fractions of its box. */
async function drag(page: Page, first: Locator, from: [number, number], to: [number, number]) {
  const box = (await first.boundingBox())!;
  const point = ([x, y]: [number, number]) =>
    [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...point(from));
  await page.mouse.down();
  await page.mouse.move(...point(to), { steps: 6 });
  await page.mouse.up();
}

test('signing with a certificate makes the signed bake the stored file, intact and valid', async ({
  page,
  pageErrors,
}) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  await dropPdf(page, 'Lease.pdf', await textPdf(2));
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  const first = await pageOneDrawn(page);

  // A live change, which the signature covers once the bake writes it in.
  await (await officeMenuItem(page, ['Insert', 'Shape', 'Rectangle'])).click();
  await drag(page, first, [0.6, 0.1], [0.85, 0.2]);
  await expect(page.locator('[data-pdf-page="1"] [data-pdf-mark-kind="rectangle"]')).toHaveCount(1);

  await (await officeMenuItem(page, ['Insert', 'Signature', 'Certificate signature'])).click();
  const dialog = page.getByRole('dialog', { name: 'Sign with a certificate' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Continue' })).toBeDisabled();

  // A wrong password, then an expired certificate: each said, the password emptied.
  await readCertificate(dialog, 'signer', 'not the password');
  await expect(dialog.getByRole('alert')).toHaveText(
    "That password didn't open this certificate file.",
  );
  await expect(dialog.getByLabel('Password')).toHaveValue('');
  await readCertificate(dialog, 'expired', PASSWORD);
  await expect(dialog.getByRole('alert')).toHaveText(
    'This certificate expired on 31 December 2020.',
  );

  await dialog.getByLabel('Certificate file').setInputFiles(certificate('signer'));
  await dialog.getByLabel('Password').fill(PASSWORD);
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('pdf-certificate-signing-file.png') });
  await dialog.getByRole('button', { name: 'Continue' }).click();

  await expect(
    dialog.getByText('Ada Lovelace, issued by Analytical Engines CA, expires 1 January 2076'),
  ).toBeVisible();
  await expect(
    dialog.getByText(/^Time from this computer: \d{1,2} \w+ \d{4}, \d\d:\d\d$/),
  ).toBeVisible();
  await dialog.getByLabel('Reason').fill('I approve');
  await dialog.getByLabel('Place').fill('London');
  await expect(dialog.getByRole('checkbox', { name: 'Show it on a page' })).toBeChecked();
  // What it covers: both pages, and the rectangle about to be written in, by whoever drew it.
  const covers = dialog.getByRole('list', { name: 'What it covers' }).getByRole('listitem');
  await expect(covers).toHaveText([
    'All 2 pages, as they show now.',
    'Written in as it is signed: 1 mark.',
    /^By .+\.$/,
  ]);
  // Its graphic: None at first; a file that is no picture refused in words, then a PNG taken.
  const graphic = dialog.getByRole('radiogroup', { name: 'Graphic' });
  await expect(graphic.getByRole('radio', { name: 'None' })).toBeChecked();
  const choosePicture = dialog.getByLabel('Choose a picture…');
  await choosePicture.setInputFiles({
    name: 'notes.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('not a picture'),
  });
  await expect(dialog.getByRole('alert')).toHaveText(
    'Choose a PNG or JPEG picture of at most 1 MB.',
  );
  await choosePicture.setInputFiles({
    name: 'signature.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngOf(60, 20, [20, 40, 120, 255])),
  });
  await expect(graphic.getByRole('radio', { name: 'signature.png' })).toBeChecked();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  // A file with no fields offers no lock.
  await expect(dialog.getByRole('checkbox', { name: 'Lock the fields after signing' })).toHaveCount(
    0,
  );
  await page.screenshot({ path: test.info().outputPath('pdf-certificate-signing-details.png') });

  // Sign asks where; Escape goes back to the dialog, nothing signed.
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  const notice = page.getByRole('status').filter({ hasText: CHOOSE_PLACE });
  await expect(notice).toBeVisible();
  await expect(dialog).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('pdf-certificate-signing-place.png') });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await expect(notice).toHaveCount(0);
  await expect(dialog.getByLabel('Reason')).toHaveValue('I approve');

  // A press on the page places the box there, and the dialog signs.
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(notice).toBeVisible();
  const at = (await first.boundingBox())!;
  await page.mouse.click(at.x + at.width * 0.3, at.y + at.height * 0.35);
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(notice).toHaveCount(0);

  // The stored file is the signed one: the panel lists its signature, intact, with what was given.
  const chip = page.getByRole('button', { name: 'Signed: open Signatures' });
  await expect(chip).toBeVisible({ timeout: 30_000 });
  await chip.click();
  const row = page.getByRole('list', { name: 'Signatures' }).locator('li[data-pdf-signature]');
  await expect(row).toHaveAccessibleName(
    `Not changed since it was signed. Signed by Ada Lovelace, Analytical Engines. ${NOT_CHECKED}`,
  );
  await expect(row).toContainText('The whole file');
  await expect(row).toContainText('Reason: I approve');
  await expect(row).toContainText('Time from the signer’s computer');
  // The rectangle is the signed file's own now, written in by the bake.
  await expect(
    page
      .getByRole('region', { name: 'Page 1 of 2' })
      .getByRole('button', { name: /^Rectangle by / }),
  ).toHaveCount(1);
  await page.screenshot({ path: test.info().outputPath('pdf-certificate-signing-panel.png') });
  // The appearance where the press placed it: the graphic left of the lines.
  await page
    .getByRole('region', { name: 'Page 1 of 2' })
    .screenshot({ path: test.info().outputPath('pdf-certificate-signing-graphic.png') });

  // The file downloaded: its signature valid to poppler and shown on page one as real text, its structure sound to
  // qpdf, the rectangle written in.
  const signed = Uint8Array.from(await downloadedPdf(page));
  expect((await fileAnnotationsOf(signed)).map((annotation) => annotation.kind)).toContain(
    'Square',
  );
  const text = Buffer.from(signed).toString('latin1');
  expect(text).toContain('(Signed by Ada Lovelace) Tj');
  expect(text).toContain('(Reason: I approve) Tj');
  expect(text).toContain('(Place: London) Tj');
  // The graphic, an image in the appearance with its see-through as a soft mask.
  expect(text).toContain('/Subtype /Image');
  expect(text).toContain('/SMask');
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-certificate-signed-')), 'signed.pdf');
  writeFileSync(file, signed);
  const checked = execFileSync('pdfsig', ['-nocert', file], { encoding: 'utf8' });
  expect(checked).toContain('Signature is Valid');
  expect(checked).toContain('Signature Field Name: Signature_1');
  execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });
  expectNoPageErrors(pageErrors);
});

/**
 * Sends the live changes `update` on the stored file `on` to the document's room over a socket of the page's own, as
 * an Editor's surface does; answers once the room has taken them.
 */
function sendLiveChanges(page: Page, url: string, frame: Record<string, unknown>): Promise<void> {
  return page.evaluate(
    ({ url, frame }) =>
      new Promise<void>((resolve, reject) => {
        const socket = new WebSocket(url);
        const giveUp = setTimeout(() => reject(new Error('the room did not answer')), 20_000);
        socket.onopen = () => {
          const participant = { id: 'marker', name: 'Marker', color: '#8ab4f8' };
          socket.send(JSON.stringify({ kind: 'hello', participant }));
          socket.send(JSON.stringify({ kind: 'op', op: frame, ref: 1 }));
        };
        socket.onmessage = ({ data }) => {
          const message = JSON.parse(String(data)) as {
            kind?: string;
            ref?: number;
            op?: { kind?: string };
          };
          if (message.kind === 'op' && message.op?.kind === 'pdf-refused')
            reject(new Error('refused'));
          if (message.kind !== 'cursor' || message.ref !== 1) return;
          clearTimeout(giveUp);
          socket.close();
          resolve();
        };
        socket.onerror = () => reject(new Error('the room refused the socket'));
      }),
    { url, frame },
  );
}

/**
 * What the room bakes and the browser bakes alike (signing.md "The signed file is checked by the room"): words set in
 * the mark faces (a chosen font, Japanese, Arabic), a drawn signature, a picture field's picture and plain marks.
 */
function liveChangesOn(page: PageName, signature: string, photo: string): PdfChange[] {
  const base = {
    page,
    colour: '#d93025',
    opacity: 1,
    author: 'Ada',
    createdAt: Date.UTC(2026, 11, 4),
  };
  return [
    PdfChange.addMark(
      Mark.text({
        ...base,
        id: 'lora',
        rect: [300, 720, 560, 760],
        words: 'Approved, 承認',
        size: 14,
        font: 'lora',
      })!,
    ),
    PdfChange.addMark(
      Mark.callout({
        ...base,
        id: 'arabic',
        rect: [300, 640, 560, 680],
        words: 'مرحبا بالعالم',
        size: 12,
        callout: [440, 560, 400, 600, 300, 660],
      })!,
    ),
    PdfChange.addMark(
      Mark.shape('ellipse', { ...base, id: 'ring', rect: [440, 300, 560, 380], width: 2 })!,
    ),
    PdfChange.addMark(
      Mark.stamp({
        ...base,
        id: 'drawn',
        colour: '#000000',
        rect: [300, 160, 480, 220],
        stamp: 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a',
        lines: ['Signature'],
        signing: 'signature',
        picture: { key: signature as never, type: 'png', width: 8, height: 4 },
      })!,
    ),
    PdfChange.fill({
      field: 'photo',
      value: '',
      by: 'Ada',
      at: base.createdAt,
      picture: { key: photo as never, type: 'png', width: 4, height: 2 },
    }),
  ];
}

// signing.md "The signed file is checked by the room": a Participant's signature is taken only where their browser's
// bake is the room's own, byte for byte; here the browser bakes in its engine and the room in the Worker runtime, over
// words shaped in the mark faces, a drawn signature and a picture field, so the two bakes agree or the signing fails.
test('a Participant signs with a certificate, the room baking what they signed as their browser did', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = picturePdf();
  await dropPdf(page, 'Badge form.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const origin = new URL(baseURL!).origin;
  const headers = await pageOwnerHeaders(page, { Origin: origin });
  const liveDoc = (await (
    await page.request.get(`${apiBase}/documents/${id}`, { headers })
  ).json()) as { document: { tabs: { id: string }[] } };
  const tabId = liveDoc.document.tabs[0]!.id;

  // The Editor's live changes: the pictures stored for the document, then the changes sent to the room.
  const pictures = [pngOf(8, 4, [20, 20, 120, 255]), pngOf(4, 2, [255, 0, 0, 255])];
  for (const picture of pictures) {
    const put = await page.request.put(`${apiBase}/files/${sha256(picture)}?document=${id}`, {
      headers: { ...headers, 'Content-Type': 'application/octet-stream' },
      data: Buffer.from(picture),
    });
    expect([200, 201]).toContain(put.status());
  }
  const doc = PdfLiveChanges.load();
  const [first] = await pageNamesOf(stored);
  const made = PdfChangeset.apply(
    doc,
    liveChangesOn(first!, sha256(pictures[0]!), sha256(pictures[1]!)),
  );
  expect(made.ok).toBe(true);
  const update = Buffer.from(PdfLiveChanges.encode(doc)).toString('base64');
  await sendLiveChanges(page, await roomSocketUrl(page, { origin, id, headers }), {
    kind: 'pdf',
    tabId,
    update,
    on: sha256(stored),
  });

  // A Participant, through a share link, signs: their browser bakes what the room holds and signs the bake.
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers,
    data: { role: 'participate' },
  });
  const code = ((await share.json()) as { link: { code: string } }).link.code;
  const peer = await peerOn(browser, baseURL!, code);
  await peer.setViewportSize({ width: 1280, height: 1000 });
  const peerFirst = await pageOneDrawn(peer);
  await expect(peer.locator('[data-pdf-page="1"] [data-pdf-mark-kind="ellipse"]')).toHaveCount(1);
  await (await officeMenuItem(peer, ['Insert', 'Signature', 'Certificate signature'])).click();
  const dialog = peer.getByRole('dialog', { name: 'Sign with a certificate' });
  await readCertificate(dialog, 'signer', PASSWORD);
  await dialog.getByLabel('Reason').fill('I approve');
  // A visible signature in a box they drag, the fields locked: the room takes the field, its appearance and its lock.
  await dialog.getByRole('checkbox', { name: 'Lock the fields after signing' }).check();
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(peer.getByRole('status').filter({ hasText: CHOOSE_PLACE })).toBeVisible();
  await drag(peer, peerFirst, [0.1, 0.3], [0.5, 0.4]);
  await expect(dialog).toBeHidden({ timeout: 60_000 });

  // The room took it: the stored file is the signed one, for the Participant and the Editor alike.
  for (const each of [peer, page]) {
    const chip = each.getByRole('button', { name: 'Signed: open Signatures' });
    await expect(chip).toBeVisible({ timeout: 30_000 });
  }
  await peer.screenshot({
    path: test.info().outputPath('pdf-certificate-signing-participant.png'),
  });
  const signed = Uint8Array.from(await downloadedPdf(page));
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-participant-signed-')), 'signed.pdf');
  writeFileSync(file, signed);
  expect(execFileSync('pdfsig', ['-nocert', file], { encoding: 'utf8' })).toContain(
    'Signature is Valid',
  );
  const text = Buffer.from(signed).toString('latin1');
  expect(text).toContain('(Signed by Ada Lovelace) Tj');
  expect(text).toContain('/SigFieldLock');
  execFileSync('qpdf', ['--check', file], { stdio: 'pipe' });
  await peer.context().close();
  expectNoPageErrors(pageErrors);
});

// editing-text.md "In the file": an edited text box is a rewrite the reader writes, the same bytes in the browser and
// in the room's Worker runtime; a Participant signs over one only where the two agree.
test('a Participant signs over an edited text box, the room rewriting it as their browser did', async ({
  page,
  browser,
  baseURL,
  pageErrors,
}) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto('/explorer/all');
  await expect(page.getByRole('heading', { name: 'My Documents' }).first()).toBeVisible();
  const stored = await textPdf(1);
  await dropPdf(page, 'Edited letter.pdf', stored);
  await page.waitForURL(/\/document\//, { timeout: 30_000 });
  await pageOneDrawn(page);
  const id = new URL(page.url()).pathname.split('/')[2]!;
  const origin = new URL(baseURL!).origin;
  const headers = await pageOwnerHeaders(page, { Origin: origin });
  const liveDoc = (await (
    await page.request.get(`${apiBase}/documents/${id}`, { headers })
  ).json()) as { document: { tabs: { id: string }[] } };
  const tabId = liveDoc.document.tabs[0]!.id;

  // The Editor's edit of the page's line, its first fragment's box, and a highlight on it.
  const doc = PdfLiveChanges.load();
  const [first] = await pageNamesOf(stored);
  const made = PdfChangeset.apply(doc, [
    PdfChange.editTextBox(
      first!,
      TextBoxEntry.of([[0]], [{ text: 'Rewritten in the room as typed', look: 0 }]),
    ),
    PdfChange.addMark(
      Mark.highlight({
        id: 'seen',
        page: first!,
        quads: [[72, 730, 300, 730, 72, 716, 300, 716]],
        text: 'Rewritten',
        colour: '#fdf1a9',
        opacity: 1,
        author: 'Ada',
        createdAt: Date.UTC(2026, 11, 5),
      })!,
    ),
  ]);
  expect(made.ok).toBe(true);
  await sendLiveChanges(page, await roomSocketUrl(page, { origin, id, headers }), {
    kind: 'pdf',
    tabId,
    update: Buffer.from(PdfLiveChanges.encode(doc)).toString('base64'),
    on: sha256(stored),
  });

  // A Participant signs: their browser rewrites the box and signs the bake; the room rewrites it too, and compares.
  const share = await page.request.post(`${apiBase}/documents/${id}/share`, {
    headers,
    data: { role: 'participate' },
  });
  const code = ((await share.json()) as { link: { code: string } }).link.code;
  const peer = await peerOn(browser, baseURL!, code);
  await peer.setViewportSize({ width: 1280, height: 1000 });
  const peerFirst = await pageOneDrawn(peer);
  await expect(peer.locator('[data-pdf-page="1"] [data-pdf-mark="seen"]')).toHaveCount(1);
  await (await officeMenuItem(peer, ['Insert', 'Signature', 'Certificate signature'])).click();
  const dialog = peer.getByRole('dialog', { name: 'Sign with a certificate' });
  await readCertificate(dialog, 'signer', PASSWORD);
  await dialog.getByRole('button', { name: 'Sign', exact: true }).click();
  await expect(peer.getByRole('status').filter({ hasText: CHOOSE_PLACE })).toBeVisible();
  await drag(peer, peerFirst, [0.1, 0.5], [0.5, 0.6]);
  await expect(dialog).toBeHidden({ timeout: 60_000 });
  for (const each of [peer, page])
    await expect(each.getByRole('button', { name: 'Signed: open Signatures' })).toBeVisible({
      timeout: 30_000,
    });
  await peer.screenshot({ path: test.info().outputPath('pdf-certificate-signing-edited.png') });

  // The stored file is the signed rewrite: valid, holding the words typed and not the line they replaced.
  const signed = Uint8Array.from(await downloadedPdf(page));
  const file = join(mkdtempSync(join(tmpdir(), 'pdf-edited-signed-')), 'signed.pdf');
  writeFileSync(file, signed);
  expect(execFileSync('pdfsig', ['-nocert', file], { encoding: 'utf8' })).toContain(
    'Signature is Valid',
  );
  const words = execFileSync('pdftotext', [file, '-'], { encoding: 'utf8' });
  expect(words).toContain('Rewritten in the room as typed');
  expect(words).not.toContain('quick brown fox');
  await peer.context().close();
  expectNoPageErrors(pageErrors);
});
