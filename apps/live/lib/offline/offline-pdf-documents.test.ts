// docs/specs/035-pdf-documents/live-editing-and-storage.md "A PDF document in This Browser": each PDF tab's live
// changes ride its record, a tab with none reads as its stored file unchanged, and a save merges into what is stored.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges, PdfThreads } from '@livedoc/pdf-documents';
import { ApiError } from '../api/core';
import {
  offlinePdfStateRead,
  offlineReplacePdfStoredFile,
  offlineSavePdfState,
} from './offline-pdf-documents';
import { markIdsIn, OTHER_PDF_BLOB, PDF_BLOB, pdfStateWith, pdfTab } from './offline-pdf-testing';
import {
  __setOfflineBackend,
  offlineGetRecord,
  offlinePutRecord,
  recordToSummary,
} from './offline-store';
import { memBackend, testRecord, testTab } from './offline-test-utils';

beforeEach(() => __setOfflineBackend(memBackend()));
afterEach(() => __setOfflineBackend(null));

const codeOf = (act: Promise<unknown>) =>
  act.then(
    () => null,
    (error: unknown) => (error instanceof ApiError ? error.code : `threw ${String(error)}`),
  );

describe('the live changes of a PDF tab in a record', () => {
  // "a tab with none reads as its stored file unchanged"
  it('reads a tab never changed as nothing changed, on the file the tab names', async () => {
    await offlinePutRecord(testRecord({ id: 'D', tabs: [pdfTab('t1')] }));
    const read = await offlinePdfStateRead('D', 't1');
    expect(read.storedFile).toBe(PDF_BLOB);
    expect(PdfLiveChanges.isEmpty(PdfLiveChanges.load([read.update]))).toBe(true);
    expect(PdfLiveChanges.isStateVector(read.stateVector)).toBe(true);
  });

  it('reads what was saved, and when, and marks the document saved', async () => {
    await offlinePutRecord(testRecord({ id: 'D', tabs: [pdfTab('t1')] }));
    await offlineSavePdfState('D', 't1', pdfStateWith(['one']), 50);
    const read = await offlinePdfStateRead('D', 't1');
    expect(markIdsIn(read.update)).toEqual(['one']);
    expect(read.stateVector).toEqual(PdfLiveChanges.stateVectorOf(read.update));
    const rec = await offlineGetRecord('D');
    expect(rec?.savedAt).toBe(50);
    expect(rec?.pdfDocuments).toEqual([
      { tabId: 't1', state: expect.any(Uint8Array), savedAt: 50 },
    ]);
  });

  // "each save merges into what is stored in one transaction, so another browser tab's saves are never undone"
  it('keeps another browser tab’s saves: each save merges into what is stored', async () => {
    await offlinePutRecord(
      testRecord({ id: 'D', tabs: [pdfTab('t1'), pdfTab('t2', OTHER_PDF_BLOB)] }),
    );
    await offlineSavePdfState('D', 't1', pdfStateWith(['one']));
    await offlineSavePdfState('D', 't1', pdfStateWith(['two']));
    await offlineSavePdfState('D', 't2', pdfStateWith(['other'], OTHER_PDF_BLOB));
    expect(markIdsIn((await offlinePdfStateRead('D', 't1')).update)).toEqual(['one', 'two']);
    expect(markIdsIn((await offlinePdfStateRead('D', 't2')).update)).toEqual(['other']);
    expect((await offlineGetRecord('D'))?.pdfDocuments).toHaveLength(2);
  });

  it('answers the stored file the changes name, which is the tab’s own until a change names one', async () => {
    await offlinePutRecord(testRecord({ id: 'D', tabs: [pdfTab('t1')] }));
    await offlineSavePdfState('D', 't1', pdfStateWith(['one'], null));
    expect((await offlinePdfStateRead('D', 't1')).storedFile).toBe(PDF_BLOB);
    await offlineSavePdfState('D', 't1', pdfStateWith(['two'], OTHER_PDF_BLOB));
    expect((await offlinePdfStateRead('D', 't1')).storedFile).toBe(OTHER_PDF_BLOB);
  });

  it('answers a tab that is no PDF tab of a document here as the room does', async () => {
    await offlinePutRecord(testRecord({ id: 'D', tabs: [pdfTab('t1'), testTab('canvas')] }));
    await offlinePutRecord(testRecord({ id: 'T', tabs: [pdfTab('t1')], trashedAt: 9 }));
    for (const [documentId, tabId] of [
      ['D', 'canvas'],
      ['D', 'missing'],
      ['T', 't1'],
      ['nowhere', 't1'],
    ] as const) {
      expect(await codeOf(offlinePdfStateRead(documentId, tabId))).toBe('pdf_not_found');
      expect(await codeOf(offlineSavePdfState(documentId, tabId, pdfStateWith(['x'])))).toBe(
        'pdf_not_found',
      );
    }
    expect((await offlineGetRecord('T'))?.pdfDocuments).toBeUndefined();
  });

  // "In the Explorer's lists it always has content: a PDF tab holds a file"
  it('lists a PDF document as having content, changed or not', async () => {
    expect(recordToSummary(testRecord({ id: 'D', tabs: [pdfTab('t1')] })).empty).toBe(false);
  });
});

// "Flattening here replaces the stored file in this browser's own store"
describe('replacing a PDF tab’s stored file in a record', () => {
  const NEW = 'c'.repeat(64) as BlobKey;
  const author = { key: 'k-ada', name: 'Ada', colour: '#112233' };

  async function flattenedRecord() {
    await offlinePutRecord(
      testRecord({ id: 'D', tabs: [pdfTab('t1'), pdfTab('t2', OTHER_PDF_BLOB)] }),
    );
    const doc = PdfLiveChanges.load([pdfStateWith(['m1', 'm2'], null)]);
    PdfThreads.begin(doc, 'm1', { id: 'c1', text: 'Why?', at: 1, author }, null);
    PdfThreads.markFlattened(doc, ['m1'], null);
    await offlineSavePdfState('D', 't1', PdfLiveChanges.encode(doc));
    const asked = {
      tabId: 't1',
      from: PDF_BLOB,
      blob: NEW,
      size: 999,
      pages: 2,
      at: await PdfLiveChanges.fingerprint(doc),
    };
    return asked;
  }

  // "the record's PDF tab names the new key and size, and its live changes start again on the new file holding only
  // the comment threads"
  it('names the new file on the tab and keeps only the threads, the flattened ones marked so', async () => {
    const asked = await flattenedRecord();
    expect(await offlineReplacePdfStoredFile('D', asked, 70)).toBe('replaced');
    const rec = await offlineGetRecord('D');
    expect(rec?.tabs[0]).toMatchObject({ id: 't1', blob: NEW, size: 999 });
    expect(rec?.tabs[1]).toMatchObject({ id: 't2', blob: OTHER_PDF_BLOB });
    expect(rec?.savedAt).toBe(70);
    const read = await offlinePdfStateRead('D', 't1');
    expect(read.storedFile).toBe(NEW);
    const state = PdfLiveChanges.load([read.update]);
    expect(PdfLiveChanges.marks(state)).toEqual([]);
    expect(PdfThreads.read(state).map((t) => [t.mark, t.flattened])).toEqual([['m1', true]]);
    expect(PdfLiveChanges.stored(state)).toEqual({ blob: NEW, pages: 2 });
  });

  // "refuses, changing nothing, when the record's tab no longer stands on the file flattened"
  it('refuses a replacement from a file the tab no longer stands on', async () => {
    const asked = await flattenedRecord();
    expect(await offlineReplacePdfStoredFile('D', { ...asked, from: OTHER_PDF_BLOB })).toBe(
      'stored_file_changed',
    );
    expect((await offlineGetRecord('D'))?.tabs[0]).toMatchObject({ blob: PDF_BLOB });
  });

  // "or its live changes are not those the flattened file holds"
  it('refuses a replacement whose file lacks a change saved since', async () => {
    const asked = await flattenedRecord();
    await offlineSavePdfState('D', 't1', pdfStateWith(['later'], null));
    expect(await offlineReplacePdfStoredFile('D', asked)).toBe('live_changes_moved');
    expect(markIdsIn((await offlinePdfStateRead('D', 't1')).update)).toContain('later');
  });

  it('answers a record or tab gone as the room does', async () => {
    const asked = await flattenedRecord();
    expect(await codeOf(offlineReplacePdfStoredFile('nowhere', asked))).toBe('pdf_not_found');
    expect(await codeOf(offlineReplacePdfStoredFile('D', { ...asked, tabId: 'gone' }))).toBe(
      'pdf_not_found',
    );
  });

  // "A save made on the old file is refused, never merged into the new file's changes"
  it('refuses a save made on the file replaced, and takes one on the new file', async () => {
    const asked = await flattenedRecord();
    await offlineReplacePdfStoredFile('D', asked);
    expect(await codeOf(offlineSavePdfState('D', 't1', pdfStateWith(['old']), 1, PDF_BLOB))).toBe(
      'stored_file_changed',
    );
    await offlineSavePdfState('D', 't1', pdfStateWith(['new'], null), 2, NEW);
    expect(markIdsIn((await offlinePdfStateRead('D', 't1')).update)).toEqual(['new']);
  });
});
