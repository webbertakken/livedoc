// docs/specs/035-pdf-documents/signing.md "The signed file is checked by the room"; live-editing-and-storage.md
// "Replacing the stored file": a Participant's signed file must begin with the room's own bake of the live changes,
// byte for byte, and hold a signature and nothing else after it; what the room cannot bake, an Editor signs. The
// signer's bake here is the room's own function, which the package proves byte-equal to the engine's
// (packages/pdf-documents/src/engine/room-bake.test.ts), and the e2e proves equal in a browser and a Worker.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  Mark,
  PDF_PARTICIPANT_SIGNING_MAX_BYTES,
  PdfLiveChanges,
  PdfChange,
  PdfChangeset,
  type PageName,
} from '@livedoc/pdf-documents';
import { markFaceFilesOfMarks } from '@livedoc/pdf-documents/mark-face-files';
import { roomBake } from '@livedoc/pdf-documents/room';
import { readCertificateFile, signWithCertificate } from '@livedoc/pdf-documents/signing';
import {
  markFaceFiles,
  pageNamesOf,
  protectedPdf,
  scriptedPdf,
  textPdf,
} from '@livedoc/pdf-documents/testing';
import { base64OfBytes } from '@livedoc/text-documents';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { getTab } from '../db';
import { storedUpdates } from '../live-tabs/live-tab-store';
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

/** The live changes the room holds, sent by an Editor: `marks` on the stored file `on`. */
async function liveChanges(on: BlobKey, pages: number, marks: readonly Mark[], fills = false) {
  const doc = PdfLiveChanges.load();
  PdfLiveChanges.setStored(doc, { blob: on, pages });
  for (const mark of marks) PdfLiveChanges.addMark(doc, mark);
  if (fills)
    PdfChangeset.apply(doc, [PdfChange.fill({ field: 'price', value: '12', by: 'Ada', at })]);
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

/** The signer's bake of `marks` over `stored` on the stored file `on`, and the bake signed. */
async function signedBake(stored: Uint8Array<ArrayBuffer>, on: BlobKey, marks: readonly Mark[]) {
  const doc = PdfLiveChanges.load();
  PdfLiveChanges.setStored(doc, { blob: on, pages: 1 });
  for (const mark of marks) PdfLiveChanges.addMark(doc, mark);
  const baked = await roomBake({
    stored,
    liveChanges: PdfLiveChanges.encode(doc),
    pictures: new Map(),
    faces: markFaceFiles,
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
    // An annotation appended by hand after the bake, under the name of a signature.
    const tail = new TextEncoder().encode(
      '\n99 0 obj\n<< /Type /Annot /Subtype /Square /Rect [0 0 612 792] >>\nendobj\nxref\n0 1\n' +
        '0000000000 65535 f \n99 1\n' +
        `${String(bake.byteLength + 1).padStart(10, '0')} 00000 n \n` +
        `trailer\n<< /Size 100 /Root 1 0 R >>\nstartxref\n${bake.byteLength + 80}\n%%EOF\n`,
    );
    const crafted = new Uint8Array(bake.byteLength + tail.byteLength);
    crafted.set(bake);
    crafted.set(tail, bake.byteLength);
    const asked = await askSigned(from, crafted, pages);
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
