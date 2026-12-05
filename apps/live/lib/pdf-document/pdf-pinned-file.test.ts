// docs/specs/035-pdf-documents/marks.md "Making a mark": A Pinned file, its file sent before any mark names it, its
// paperclip placed with its top left at the press in one change; "Errors": too large, files full, a send that fails;
// Save file under its name.
import { describe, expect, it, vi } from 'vitest';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  PDF_NOTE_SIZE_PT,
  PDF_PINNED_FILE_MAX_BYTES,
  PageName,
  PdfLiveChanges,
  PageReading,
} from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';
import {
  addPinnedFile,
  PINNED_FILE_LOOK,
  savePinnedFile,
  sendPinnedFile,
  type ChosenFile,
} from './pdf-pinned-file';
import { NOTE_LOOK } from './pdf-note';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

const BYTES = new TextEncoder().encode('The terms, as agreed.');
const chosen = (over: Partial<ChosenFile> = {}): ChosenFile => ({
  name: 'terms.txt',
  type: 'text/plain',
  size: BYTES.byteLength,
  bytes: () => Promise.resolve(BYTES),
  ...over,
});
const send = () => vi.fn<(key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => Promise<void>>();

describe('sendPinnedFile', () => {
  it('sends the bytes by their key and answers the file a Pinned file holds', async () => {
    const sending = send().mockResolvedValue();
    const sent = await sendPinnedFile(chosen(), sending);
    const key = await blobKeyOf(BYTES);
    expect(sent).toEqual({
      ok: true,
      file: { key, name: 'terms.txt', size: BYTES.byteLength, type: 'text/plain' },
    });
    expect(sending).toHaveBeenCalledWith(key, BYTES);
  });

  it('cleans the name as an embedded file’s, and drops a type not written as one', async () => {
    const sent = await sendPinnedFile(
      chosen({ name: 'a/b\u202Ec.txt', type: 'nonsense' }),
      send().mockResolvedValue(),
    );
    expect(sent).toMatchObject({ ok: true, file: { name: 'abc.txt', type: '' } });
  });

  it('refuses a file past the most a Pinned file holds before reading it', async () => {
    const bytes = vi.fn<() => Promise<Uint8Array<ArrayBuffer>>>();
    const sending = send();
    expect(
      await sendPinnedFile(chosen({ size: PDF_PINNED_FILE_MAX_BYTES + 1, bytes }), sending),
    ).toEqual({ ok: false, reason: 'too_large' });
    expect(bytes).not.toHaveBeenCalled();
    expect(sending).not.toHaveBeenCalled();
  });

  it('says files full, too large or failed as the store refuses', async () => {
    const refusing = (error: unknown) => send().mockRejectedValue(error);
    expect(
      await sendPinnedFile(chosen(), refusing(new ApiError('send', 413, 'usage_exceeded'))),
    ).toEqual({ ok: false, reason: 'files_full' });
    expect(
      await sendPinnedFile(chosen(), refusing(new ApiError('send', 413, 'file_too_large'))),
    ).toEqual({ ok: false, reason: 'too_large' });
    expect(await sendPinnedFile(chosen(), refusing(new Error('offline')))).toEqual({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('addPinnedFile', () => {
  const where = {
    page: PageName.ofObject(3),
    stored: { blob: 'a'.repeat(64) as BlobKey, pages: 1 },
    reading: PageReading.of([0, 0, 612, 792], 0),
  };
  const file = { key: 'b'.repeat(64) as BlobKey, name: 'terms.txt', size: 21, type: 'text/plain' };
  const by = { author: 'Ada', authorKey: 'k-ada', now: 5, id: 'p1' };

  it('places its paperclip with its top left at the press, in a Note’s look, in one change', () => {
    const doc = PdfLiveChanges.load();
    const origins: unknown[] = [];
    doc.on('afterTransaction', (t: { origin: unknown }) => origins.push(t.origin));
    expect(addPinnedFile(doc, where, { x: 100, y: 500 }, by, file)).toMatchObject({ ok: true });
    expect(PdfLiveChanges.mark(doc, 'p1')).toMatchObject({
      kind: 'pinned',
      rect: [100, 500 - PDF_NOTE_SIZE_PT, 100 + PDF_NOTE_SIZE_PT, 500],
      file,
      ...PINNED_FILE_LOOK,
      authorKey: 'k-ada',
    });
    expect(PINNED_FILE_LOOK).toEqual(NOTE_LOOK);
    expect(origins).toEqual([PDF_LOCAL_ORIGIN]);
  });

  it('makes nothing of what is no Pinned file, or past the most marks a PDF holds', () => {
    const doc = PdfLiveChanges.load();
    expect(addPinnedFile(doc, where, { x: 1, y: 1 }, { ...by, id: 'no id' }, file)).toEqual({
      ok: false,
      reason: 'no_pinned_file',
    });
    vi.spyOn(PdfLiveChanges, 'addMark').mockReturnValueOnce('pdf_too_many_marks');
    expect(addPinnedFile(doc, where, { x: 1, y: 1 }, by, file)).toEqual({
      ok: false,
      reason: 'pdf_too_many_marks',
    });
  });
});

describe('savePinnedFile', () => {
  const file = { key: 'b'.repeat(64) as BlobKey, name: 'terms.txt', size: 21, type: '' };

  it('saves the bytes read by its key under its name', async () => {
    const save = vi.fn<(blob: Blob, name: string) => void>();
    expect(await savePinnedFile(file, () => Promise.resolve(BYTES), save)).toBe(true);
    const [blob, name] = save.mock.calls[0]!;
    expect(name).toBe('terms.txt');
    expect(blob.type).toBe('application/octet-stream');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(BYTES);
  });

  it('answers false where the bytes cannot be read', async () => {
    const save = vi.fn<(blob: Blob, name: string) => void>();
    expect(await savePinnedFile(file, () => Promise.reject(new Error('gone')), save)).toBe(false);
    expect(save).not.toHaveBeenCalled();
  });
});
