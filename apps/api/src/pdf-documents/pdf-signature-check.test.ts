// docs/specs/035-pdf-documents/signing.md "The signed file is checked by the room"; live-editing-and-storage.md
// "Replacing the stored file": a Participant's signed file must begin with the room's own bake of the live changes,
// byte for byte, and hold a signature and nothing else after it; what the room cannot bake, an Editor signs. The
// signer's bake here is the room's own function, which the package proves byte-equal to the engine's
// (packages/pdf-documents/src/engine/room-bake.test.ts), and the e2e proves equal in a browser and a Worker.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  Mark,
  PDF_PARTICIPANT_SIGNING_MAX_BYTES,
  PDF_SIGNATURE_ADDITION_MAX_BYTES,
  PdfLiveChanges,
  PdfChange,
  PdfChangeset,
  TextBoxEntry,
  type PageName,
} from '@livedoc/pdf-documents';
import { nodeReader } from '@livedoc/pdf-documents/node-reader';
import { markFaceFilesOfMarks } from '@livedoc/pdf-documents/mark-face-files';
import { roomBake } from '@livedoc/pdf-documents/room';
import { readCertificateFile, signWithCertificate } from '@livedoc/pdf-documents/signing';
import {
  annotationAppended,
  claimingPdf,
  markFaceFiles,
  pageNamesOf,
  pngOf,
  protectedPdf,
  scriptedPdf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import { base64OfBytes } from '@livedoc/text-documents';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { getTab } from '../db';
import { storedUpdates } from '../live-tabs/live-tab-store';
import type { PdfReader } from '../pdf-reader/pdf-reader';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { PDF_LIVE_TAB } from './pdf-live-tab';
import { inRoom, makePdfDocument, pdfRoom, refusedBy, storeBlob } from './pdf-room-test-kit';

const NOW = new Date(Date.UTC(2026, 11, 4, 17, 20));
const at = NOW.getTime();
let db: SqliteD1;
let signer: Extract<Awaited<ReturnType<typeof readCertificateFile>>, { ok: true }>['signer'];

beforeAll(async () => {
  const file = readFileSync(
    fileURLToPath(
      new URL(
        '../../../../packages/pdf-documents/src/testing/certificates/signer.p12',
        import.meta.url,
      ).href,
    ),
  );
  const read = await readCertificateFile(new Uint8Array(file), 'livedoc', NOW);
  if (!read.ok) throw new Error(read.reason);
  signer = read.signer;
});

beforeEach(() => {
  db = sqliteD1();
  db.env.FILES = testFilesBucket();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const participant = inRoom('participate');
const store = (bytes: Uint8Array<ArrayBuffer>) => storeBlob(db.env, bytes);

/** A Text in Lora, which sets its words in a mark face, as `colour` says. */
const typed = (page: PageName, colour = '#d93025') =>
  Mark.text({
    id: 'm1',
    page,
    colour,
    opacity: 1,
    author: 'Ada',
    createdAt: at,
    rect: [72, 600, 300, 640],
    words: 'Approved by Ada',
    size: 14,
    font: 'lora',
  })!;

/** A document whose PDF tab holds `stored`, and the stored file's first page, as the engine names it. */
async function documentOf(stored: Uint8Array<ArrayBuffer>) {
  const blob = await store(stored);
  expect(await makePdfDocument(db.env, blob, stored.byteLength)).toBe(201);
  const pages = await pageNamesOf(stored);
  return { blob, page: pages[0]!, pages: pages.length };
}

/** The live changes the room holds, sent by an Editor: `marks` and `changes` on the stored file `on`. */
async function liveChanges(
  on: BlobKey,
  pages: number,
  marks: readonly Mark[],
  fills = false,
  changes: readonly PdfChange[] = [],
) {
  const doc = PdfLiveChanges.load();
  PdfLiveChanges.setStored(doc, { blob: on, pages });
  for (const mark of marks) PdfLiveChanges.addMark(doc, mark);
  if (fills)
    PdfChangeset.apply(doc, [PdfChange.fill({ field: 'price', value: '12', by: 'Ada', at })]);
  PdfChangeset.apply(doc, changes);
  const update = PdfLiveChanges.encode(doc);
  const { tabs } = pdfRoom(db.env);
  const frame = { kind: 'pdf', tabId: 't1', update: base64OfBytes(update), on };
  expect(await tabs.accept(inRoom('edit'), frame)).toBe(true);
}

/** The faces the marks are set in, stored as the signer's browser stores them. */
async function storeFaces(marks: readonly Mark[]) {
  for (const file of (await markFaceFilesOfMarks(marks)) ?? [])
    await store(await markFaceFiles(file));
}

/** The signer's bake of `marks` and `changes` over `stored` on the stored file `on`, and the bake signed. */
async function signedBake(
  stored: Uint8Array<ArrayBuffer>,
  on: BlobKey,
  marks: readonly Mark[],
  changes: readonly PdfChange[] = [],
) {
  const doc = PdfLiveChanges.load();
  PdfLiveChanges.setStored(doc, { blob: on, pages: 1 });
  for (const mark of marks) PdfLiveChanges.addMark(doc, mark);
  PdfChangeset.apply(doc, changes);
  const baked = await roomBake({
    stored,
    liveChanges: PdfLiveChanges.encode(doc),
    pictures: new Map(),
    faces: markFaceFiles,
    reader: nodeReader,
    unclaimed: true,
  });
  if (!baked.ok) throw new Error(baked.refusal);
  const signed = await signWithCertificate(baked.bytes, signer, { reason: 'I approve', now: NOW });
  if (!signed.ok) throw new Error(signed.reason);
  return { bake: baked.bytes, signed: signed.bytes };
}

/** Asks the room, as a Participant, to make `signed` the stored file; answers whether it did and what it told. */
async function askSigned(from: BlobKey, signed: Uint8Array<ArrayBuffer>, pages: number) {
  const blob = await store(signed);
  const held = PdfLiveChanges.load(await storedUpdates(db.env, PDF_LIVE_TAB, 't1'));
  const { tabs, told } = pdfRoom(db.env);
  const replaced = await tabs.replace(participant, {
    kind: 'pdf-stored',
    tabId: 't1',
    from,
    blob,
    size: signed.byteLength,
    pages,
    reason: 'signed',
    at: await PdfLiveChanges.fingerprint(held),
  });
  return { replaced, told, blob };
}

const loggedRefusal = (reason: string, found: string) =>
  expect(console.warn).toHaveBeenCalledWith(
    `[pdf] signature-check-refused reason=${reason} found=${found}`,
  );

/** A drawn signature: a custom stamp whose picture is the document's blob `key`. */
const drawn = (page: PageName, key: BlobKey) =>
  Mark.stamp({
    id: 'drawn',
    page,
    colour: '#000000',
    opacity: 1,
    author: 'Ada',
    createdAt: at,
    rect: [300, 160, 480, 220],
    stamp: 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a',
    lines: ['Signature'],
    signing: 'signature',
    picture: { key, type: 'png', width: 8, height: 4 },
  })!;

describe('a Participant’s signed file', () => {
  it('is taken where it is the room’s own bake with a genuine signature after it', async () => {
    const stored = await textPdf(1);
    const { blob: from, page, pages } = await documentOf(stored);
    const marks = [typed(page)];
    await liveChanges(from, pages, marks);
    await storeFaces(marks);
    const { signed } = await signedBake(stored, from, marks);
    const asked = await askSigned(from, signed, pages);
    expect(asked.replaced).toBe(true);
    expect((await getTab(db.env, 'D', 't1'))?.blob).toBe(asked.blob);
    expect(console.log).toHaveBeenCalledWith(
      expect.stringMatching(
        new RegExp(`^\\[pdf\\] signature-checked bytes=${signed.byteLength} ms=\\d+$`),
      ),
    );
  });

  // saving.md "Conformance claims": the room takes the claims out of a file nobody changed, as the signer's browser.
  it('is taken over a file nobody changed that claims a conformance, signed claiming none', async () => {
    const stored = claimingPdf();
    const { blob: from, pages } = await documentOf(stored);
    await liveChanges(from, pages, []);
    const { bake, signed } = await signedBake(stored, from, []);
    expect(bake.byteLength).toBeGreaterThan(stored.byteLength);
    // Signed with its claims left in, it does not begin with the room's own bake.
    const claiming = await signWithCertificate(stored, signer, { reason: 'I approve', now: NOW });
    if (!claiming.ok) throw new Error(claiming.reason);
    const refused = await askSigned(from, claiming.bytes, pages);
    expect(refused.told).toEqual([refusedBy('not_the_bake')]);
    expect((await askSigned(from, signed, pages)).replaced).toBe(true);
  });

  // editing-text.md "In the file": the room writes an edited text box with the reader's own binary, as the browser.
  it('is taken over an edited text box, the room rewriting it as the signer did', async () => {
    const stored = await textPdf(1);
    const { blob: from, page, pages } = await documentOf(stored);
    const edited = [
      PdfChange.editTextBox(page, TextBoxEntry.of([[0]], [{ text: 'Agreed by Ada', look: 0 }])),
    ];
    const marks = [typed(page)];
    await liveChanges(from, pages, marks, false, edited);
    await storeFaces(marks);
    const { signed } = await signedBake(stored, from, marks, edited);
    const asked = await askSigned(from, signed, pages);
    expect(asked.replaced).toBe(true);
    expect(console.log).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] text-rewrite count=1 lost=0 ms=\d+$/),
    );
  });

  it('is taken over a drawn signature, its picture read from the document’s blobs, and refused without it', async () => {
    const stored = await textPdf(1);
    const { blob: from, page, pages } = await documentOf(stored);
    const picture = new Uint8Array(pngOf(8, 4, [20, 20, 120, 255]));
    const key = await blobKeyOf(picture);
    const marks = [drawn(page, key)];
    await liveChanges(from, pages, marks);
    const doc = PdfLiveChanges.load();
    PdfLiveChanges.setStored(doc, { blob: from, pages: 1 });
    for (const mark of marks) PdfLiveChanges.addMark(doc, mark);
    const baked = await roomBake({
      stored,
      liveChanges: PdfLiveChanges.encode(doc),
      pictures: new Map([[key, picture]]),
      faces: markFaceFiles,
    });
    if (!baked.ok) throw new Error(baked.refusal);
    const signed = await signWithCertificate(baked.bytes, signer, { now: NOW });
    if (!signed.ok) throw new Error(signed.reason);
    // The picture not yet stored: the room cannot bake what was signed.
    expect((await askSigned(from, signed.bytes, pages)).told).toEqual([refusedBy('not_the_bake')]);
    loggedRefusal('not_the_bake', 'pictures-unavailable');
    await store(picture);
    expect((await askSigned(from, signed.bytes, pages)).replaced).toBe(true);
  });

  it('is refused where the room cannot read the stored file, or what follows the bake', async () => {
    const stored = await textPdf(1);
    const { blob: from, page, pages } = await documentOf(stored);
    await liveChanges(from, pages, [typed(page)]);
    await storeFaces([typed(page)]);
    const { signed } = await signedBake(stored, from, [typed(page)]);
    const files = db.env.FILES!;
    const get = files.get.bind(files);
    // The stored file read whole goes missing.
    const whole = vi
      .spyOn(files, 'get')
      .mockImplementation(async (object, options) =>
        options === undefined ? null : get(object, options),
      );
    expect((await askSigned(from, signed, pages)).told).toEqual([refusedBy('not_the_bake')]);
    loggedRefusal('not_the_bake', 'stored-file-missing');
    whole.mockRestore();
    // What follows the bake goes missing once the bake is read.
    vi.spyOn(files, 'get').mockImplementation(async (object, options) => {
      const range = (options as { range?: { offset?: number } } | undefined)?.range;
      return range?.offset ? null : get(object, options);
    });
    expect((await askSigned(from, signed, pages)).told).toEqual([refusedBy('not_a_signature')]);
    loggedRefusal('not_a_signature', 'tail-missing');
  });

  it('is refused where the document’s owner no longer holds the stored file', async () => {
    const stored = await textPdf(1);
    const { blob: from, pages } = await documentOf(stored);
    const { signed } = await signedBake(stored, from, []);
    await db.env.DB.prepare('DELETE FROM blobs WHERE key = ?').bind(from).run();
    expect((await askSigned(from, signed, pages)).told).toEqual([refusedBy('not_the_bake')]);
    loggedRefusal('not_the_bake', 'stored-file-missing');
  });

  // performance.md "Where the engine runs": a file that ends the reader is no signed file that was checked.
  it('is refused, saying an Editor can sign it, where the check ends the reader', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const stored = await textPdf(1);
    const { blob: from, pages } = await documentOf(stored);
    const { signed } = await signedBake(stored, from, []);
    db.env.PDF_READER = {
      signature: () => Promise.reject(new Error('the reader ended')),
    } as unknown as PdfReader;
    const asked = await askSigned(from, signed, pages);
    expect(asked.replaced).toBe(false);
    expect(asked.told).toEqual([refusedBy('cannot_check_size')]);
    loggedRefusal('cannot_check_size', 'pdf_reader_failed');
  });

  it('is refused where more than PDF_SIGNATURE_ADDITION_MAX_BYTES follows the bake', async () => {
    const stored = await textPdf(1);
    const { blob: from, pages } = await documentOf(stored);
    const long = new Uint8Array(stored.byteLength + PDF_SIGNATURE_ADDITION_MAX_BYTES + 1);
    long.set(stored);
    expect((await askSigned(from, long, pages)).told).toEqual([refusedBy('not_a_signature')]);
    loggedRefusal('not_a_signature', 'too-large');
  });

  it('is refused where a held mark’s id stands with another appearance', async () => {
    const stored = await textPdf(1);
    const { blob: from, page, pages } = await documentOf(stored);
    await liveChanges(from, pages, [typed(page)]);
    await storeFaces([typed(page)]);
    const { signed } = await signedBake(stored, from, [typed(page, '#1a73e8')]);
    const asked = await askSigned(from, signed, pages);
    expect(asked.replaced).toBe(false);
    expect(asked.told).toEqual([refusedBy('not_the_bake')]);
    loggedRefusal('not_the_bake', 'prefix');
  });

  it('is refused where more than a signature follows the bake', async () => {
    const stored = await textPdf(1);
    const { blob: from, page, pages } = await documentOf(stored);
    const marks = [typed(page)];
    await liveChanges(from, pages, marks);
    await storeFaces(marks);
    const { bake } = await signedBake(stored, from, marks);
    const asked = await askSigned(from, annotationAppended(bake), pages);
    expect(asked.told).toEqual([refusedBy('not_a_signature')]);
  });

  it('is refused, saying an Editor can sign it, where the faces were not stored', async () => {
    const stored = await textPdf(1);
    const { blob: from, page, pages } = await documentOf(stored);
    const marks = [typed(page)];
    await liveChanges(from, pages, marks);
    const { signed } = await signedBake(stored, from, marks);
    expect((await askSigned(from, signed, pages)).told).toEqual([refusedBy('not_the_bake')]);
    loggedRefusal('not_the_bake', 'faces-unavailable');
  });

  it('is refused where the stored file is protected', async () => {
    const locked = await protectedPdf({ userPassword: '', ownerPassword: 'owner' });
    const one = await documentOf(locked);
    const lockedSigned = await signWithCertificate(locked, signer, { now: NOW });
    if (!lockedSigned.ok) throw new Error(lockedSigned.reason);
    expect((await askSigned(one.blob, lockedSigned.bytes, one.pages)).told).toEqual([
      refusedBy('cannot_check_protected'),
    ]);
  });

  it('is refused where the form calculates the values filled', async () => {
    const stored = scriptedPdf();
    const { blob: from, pages } = await documentOf(stored);
    await liveChanges(from, pages, [], true);
    const signed = await signWithCertificate(stored, signer, { now: NOW });
    if (!signed.ok) throw new Error(signed.reason);
    expect((await askSigned(from, signed.bytes, pages)).told).toEqual([
      refusedBy('cannot_check_calculated'),
    ]);
    loggedRefusal('cannot_check_calculated', 'reckons');
  });

  it('is refused where the stored file is larger than PDF_PARTICIPANT_SIGNING_MAX_BYTES', async () => {
    const large = new Uint8Array(PDF_PARTICIPANT_SIGNING_MAX_BYTES + 1);
    large.set(new TextEncoder().encode('%PDF-1.7\n'));
    const blob = await store(large);
    expect(await makePdfDocument(db.env, blob, large.byteLength)).toBe(201);
    const signed = new Uint8Array(large.byteLength + 1);
    signed.set(large);
    expect((await askSigned(blob, signed, 1)).told).toEqual([refusedBy('cannot_check_size')]);
    loggedRefusal('cannot_check_size', `bytes-${large.byteLength}`);
  });
});
