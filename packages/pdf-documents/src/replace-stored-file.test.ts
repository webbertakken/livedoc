// Asking the room to replace a PDF document's stored file (live-editing-and-storage.md "Replacing the stored file"):
// the one module every trigger and caller goes through.
import { describe, expect, it, vi } from 'vitest';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  replaceHearingRefusal,
  replaceStoredFile,
  untilSaved,
  type PdfReplacement,
  type PdfStoredRoom,
} from './replace-stored-file';

const STORED = 'a'.repeat(64) as BlobKey;
const AT = 'f'.repeat(64);
const BYTES = new Uint8Array([37, 80, 68, 70, 45]);

const replacement = (over: Partial<PdfReplacement> = {}): PdfReplacement => ({
  tabId: 'tab-1',
  storedFile: STORED,
  pages: 3,
  reason: 'budget',
  bytes: BYTES,
  at: AT,
  ...over,
});

function room(over: Partial<PdfStoredRoom> = {}) {
  const listeners = new Set<(refusal: PdfReplacementRefusalName) => void>();
  const value: PdfStoredRoom = {
    store: vi.fn(async () => undefined),
    ask: vi.fn(async () => true),
    onRefused: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    log: vi.fn(),
    ...over,
  };
  return {
    room: value,
    listeners,
    refuse: (name: PdfReplacementRefusalName) => listeners.forEach((l) => l(name)),
  };
}

describe('replaceStoredFile', () => {
  it('stores the new file under its key, then asks the room with the asking it names', async () => {
    const { room: r } = room();
    const replaced = await replaceStoredFile(r, replacement());
    const blob = await blobKeyOf(BYTES);
    expect(r.store).toHaveBeenCalledWith(blob, BYTES);
    expect(replaced).toEqual({
      outcome: 'asked',
      stored: true,
      asking: {
        kind: 'pdf-stored',
        tabId: 'tab-1',
        from: STORED,
        blob,
        size: 5,
        pages: 3,
        reason: 'budget',
        at: AT,
      },
    });
  });

  it('answers store-failed, logged with the tab, and never asks when the bytes are not stored', async () => {
    const { room: r } = room({ store: vi.fn(async () => Promise.reject(new Error('offline'))) });
    expect(await replaceStoredFile(r, replacement())).toEqual({ outcome: 'store-failed' });
    expect(r.log).toHaveBeenCalledWith('[pdf] replace-store-failed tab=tab-1', 'Error: offline');
    expect(r.ask).not.toHaveBeenCalled();
  });

  it('answers changed, never asking, when something moved while the file was stored', async () => {
    const { room: r } = room();
    expect(await replaceStoredFile(r, replacement({ stillSo: () => false }))).toEqual({
      outcome: 'changed',
    });
    expect(r.ask).not.toHaveBeenCalled();
  });

  it('says the room did not make it the stored file', async () => {
    const { room: r } = room({ ask: vi.fn(async () => false) });
    expect(await replaceStoredFile(r, replacement())).toMatchObject({
      outcome: 'asked',
      stored: false,
    });
  });
});

describe('replaceHearingRefusal', () => {
  it('answers stored once the room makes it the stored file, and stops listening', async () => {
    const { room: r, listeners } = room();
    expect(await replaceHearingRefusal(r, replacement())).toEqual({ outcome: 'stored' });
    expect(listeners.size).toBe(0);
  });

  it('hears a refusal as the answer, by its name', async () => {
    const { room: r, refuse } = room();
    r.ask = vi.fn(() => {
      queueMicrotask(() => refuse('level_too_low'));
      return new Promise<boolean>(() => {});
    });
    expect(await replaceHearingRefusal(r, replacement())).toEqual({
      outcome: 'refused',
      refusal: 'level_too_low',
    });
  });

  it('answers refused with no name when the room says no without one', async () => {
    const { room: r } = room({ ask: vi.fn(async () => false) });
    expect(await replaceHearingRefusal(r, replacement())).toEqual({
      outcome: 'refused',
      refusal: null,
    });
  });

  it('passes a failed store through, still letting go of its listener', async () => {
    const { room: r, listeners } = room({
      store: vi.fn(async () => Promise.reject(new Error('x'))),
    });
    expect(await replaceHearingRefusal(r, replacement())).toEqual({ outcome: 'store-failed' });
    expect(listeners.size).toBe(0);
  });
});

describe('untilSaved', () => {
  it('settles true at once when saved', async () => {
    expect(await untilSaved(() => true, 10, 1)).toBe(true);
  });

  it('settles true once saved within the wait', async () => {
    let looks = 0;
    expect(await untilSaved(() => ++looks > 2, 50, 1)).toBe(true);
  });

  it('settles false when not saved within the wait', async () => {
    expect(await untilSaved(() => false, 2, 1)).toBe(false);
  });
});
