// @vitest-environment jsdom
// docs/specs/035-pdf-documents/live-editing-and-storage.md "Flattening here replaces the stored file": the new bytes
// kept here, the record replaced in one transaction, the old file's parting copies and bytes gone, every surface told;
// a refusal told on its own and nothing changed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import { PdfLiveChanges, type BakeResult, type PdfStoredAsking } from '@livedoc/pdf-documents';
import { partingKey, type PartingStorage } from '@/lib/live-tab/live-tab-parting-keys';
import { pdfStateWith, pdfTab, PDF_BLOB } from '@/lib/offline/offline-pdf-testing';
import { offlinePdfStateRead, offlineSavePdfState } from '@/lib/offline/offline-pdf-documents';
import {
  __setOfflineBackend,
  offlineGetRecord,
  offlinePutRecord,
} from '@/lib/offline/offline-store';
import { memBackend, testRecord } from '@/lib/offline/offline-test-utils';
import { watchPdfBudget } from './pdf-budget-replacement';
import { PdfStoredFiles } from './pdf-document-bus';
import { pdfLocalStoredRoom } from './pdf-local-stored-room';

const NEW = 'c'.repeat(64) as BlobKey;

function memStorage(): PartingStorage & { keys: () => string[] } {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    key: (i) => [...items.keys()][i] ?? null,
    get length() {
      return items.size;
    },
    keys: () => [...items.keys()],
  };
}

beforeEach(async () => {
  __setOfflineBackend(memBackend());
  await offlinePutRecord(testRecord({ id: 'D', tabs: [pdfTab('t1')] }));
  await offlineSavePdfState('D', 't1', pdfStateWith(['m1'], null));
});
afterEach(() => __setOfflineBackend(null));

function setUp() {
  const blobs = { keepForDocument: vi.fn(async () => {}), forgetUnnamed: vi.fn(async () => {}) };
  const posted: unknown[] = [];
  const channel = { postMessage: (message: unknown) => posted.push(message), close: vi.fn() };
  const storage = memStorage();
  storage.setItem(partingKey('D', 't1', 'w1'), 'old');
  storage.setItem(partingKey('D', 't2', 'w1'), 'other tab');
  const room = pdfLocalStoredRoom({
    documentId: 'D',
    blobs: () => blobs,
    storage,
    channel: () => channel,
  });
  return { room, blobs, posted, channel, storage };
}

async function asking(over: Partial<PdfStoredAsking> = {}): Promise<PdfStoredAsking> {
  const read = await offlinePdfStateRead('D', 't1');
  return {
    kind: 'pdf-stored',
    tabId: 't1',
    from: PDF_BLOB,
    blob: NEW,
    size: 321,
    pages: 2,
    reason: 'flattened',
    at: await PdfLiveChanges.fingerprint(PdfLiveChanges.load([read.update])),
    ...over,
  };
}

describe('the stored room of a PDF in This Browser', () => {
  it('keeps the new bytes in this browser', async () => {
    const { room, blobs } = setUp();
    const bytes = Uint8Array.from([1, 2, 3]);
    await room.store(NEW, bytes);
    expect(blobs.keepForDocument).toHaveBeenCalledWith(NEW, bytes);
  });

  it('replaces the file, forgets the old one’s parting copies and bytes, and tells every surface', async () => {
    const { room, blobs, posted, channel, storage } = setUp();
    const heard = vi.fn();
    const off = PdfStoredFiles.onReplaced('t1', heard);
    expect(await room.ask(await asking())).toBe(true);
    off();
    expect((await offlineGetRecord('D'))?.tabs[0]).toMatchObject({ blob: NEW, size: 321 });
    expect(heard).toHaveBeenCalledOnce();
    expect(posted).toEqual([{ documentId: 'D', tabId: 't1', replaced: NEW }]);
    expect(channel.close).toHaveBeenCalled();
    expect(storage.keys()).toEqual([partingKey('D', 't2', 'w1')]);
    expect(blobs.forgetUnnamed).toHaveBeenCalledWith([PDF_BLOB]);
  });

  // live-editing-and-storage.md "Offline and This Browser": the stored file is replaced for the budget here too.
  it('replaces the file for the budget, as an idle Editor’s watch asks it', async () => {
    vi.useFakeTimers();
    try {
      const { room } = setUp();
      const read = await offlinePdfStateRead('D', 't1');
      const bytes = Uint8Array.from(new TextEncoder().encode('%PDF-1.7 with an addition'));
      const baked: BakeResult = {
        ...{ ok: true, bytes, kind: 'addition', anchorsLost: 0, fieldsLost: 0, boxFaces: [] },
      };
      const watch = watchPdfBudget({
        ...room,
        tabId: 't1',
        doc: PdfLiveChanges.load([read.update]),
        storedFile: PDF_BLOB,
        pages: 2,
        engine: { bake: async () => baked },
        canReplace: () => true,
        isSaved: () => true,
        atBytes: 1,
        idleMs: 10,
      });
      await vi.advanceTimersByTimeAsync(10);
      await watch.settled();
      watch.stop();
      expect((await offlineGetRecord('D'))?.tabs[0]).toMatchObject({
        blob: await blobKeyOf(bytes),
        size: bytes.byteLength,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells a refusal on its own, and changes nothing', async () => {
    const { room, posted, blobs } = setUp();
    const refusals: string[] = [];
    room.onRefused((name) => refusals.push(name));
    expect(await room.ask(await asking({ at: 'f'.repeat(64) }))).toBe(false);
    expect(refusals).toEqual(['live_changes_moved']);
    expect(posted).toEqual([]);
    expect(blobs.forgetUnnamed).not.toHaveBeenCalled();
    expect((await offlineGetRecord('D'))?.tabs[0]).toMatchObject({ blob: PDF_BLOB });
  });

  it('answers false, refusing nothing by name, when the record cannot be written', async () => {
    const { room } = setUp();
    const refusals: string[] = [];
    room.onRefused((name) => refusals.push(name));
    expect(await room.ask(await asking({ tabId: 'gone' }))).toBe(false);
    expect(refusals).toEqual([]);
  });

  it('is replaced still when the old bytes cannot be forgotten', async () => {
    const { room, blobs } = setUp();
    blobs.forgetUnnamed.mockRejectedValueOnce(new Error('busy'));
    expect(await room.ask(await asking())).toBe(true);
  });
});
