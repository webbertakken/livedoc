// docs/specs/035-pdf-documents/scans.md "Writing it into the file": Tools > Include recognised text saves first, bakes
// every change with the recognised words, and asks the room to store it, reason recognised; a refusal is said by what
// it means, and with no page holding recognised words nothing is baked.
import { describe, expect, it, vi } from 'vitest';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import type { BlobKey } from '@livedoc/document';
import {
  PdfChange,
  PdfLiveChanges,
  RecognisedPage,
  type BakeResult,
  type PdfStoredAsking,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { includeRecognisedText } from './pdf-include-recognised';
import type { PdfRewriteDeps } from './pdf-rewrite';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const STORED = 'a'.repeat(64) as BlobKey;
const BAKED = Uint8Array.from([37, 80, 68, 70, 1]);
const words = RecognisedPage.of(
  [{ text: 'Scanned', box: [72, 700, 140, 714], confidence: 0.9, line: true }],
  ['eng'],
  150,
)!;

function including(over: Partial<PdfRewriteDeps> = {}, recognised = true) {
  const doc = PdfLiveChanges.load();
  if (recognised) PdfChange.apply(doc, PdfChange.recognise('p:3', words));
  let listener: ((refusal: PdfReplacementRefusalName) => void) | null = null;
  const engine = {
    bake: vi.fn(async (): Promise<BakeResult> => ({
      ok: true,
      bytes: BAKED,
      kind: 'addition',
      anchorsLost: 0,
      fieldsLost: 0,
      boxFaces: [],
    })),
  };
  const deps = {
    tabId: 't1',
    doc,
    storedFile: STORED,
    pages: 2,
    engine,
    isSaved: () => true,
    store: vi.fn(async () => {}),
    ask: vi.fn(async (_asking: PdfStoredAsking) => true),
    log: debugLog,
    onRefused: (heard: (refusal: PdfReplacementRefusalName) => void) => {
      listener = heard;
      return () => {
        listener = null;
      };
    },
    saveWaitMs: 50,
    saveStepMs: 5,
    ...over,
  };
  return { deps, engine, refuse: (name: PdfReplacementRefusalName) => listener?.(name) };
}

describe('includeRecognisedText', () => {
  it('bakes with the recognised words and asks for the bake as the stored file, reason recognised', async () => {
    const { deps, engine } = including();
    expect(await includeRecognisedText(deps)).toBe('included');
    expect(engine.bake).toHaveBeenCalledWith(expect.any(Uint8Array), new Map());
    const [asking] = vi.mocked(deps.ask).mock.calls[0]!;
    expect(asking).toMatchObject({ reason: 'recognised', from: STORED, pages: 2 });
    expect(asking.at).toBe(await PdfLiveChanges.fingerprint(deps.doc));
    expect(debugLog).toHaveBeenCalledWith('[pdf] recognised-included pages=1');
  });

  it('bakes nothing where no page holds recognised words', async () => {
    const { deps, engine } = including({}, false);
    expect(await includeRecognisedText(deps)).toBe('none');
    expect(engine.bake).not.toHaveBeenCalled();
  });

  it('fails where the room does not have every change, or the bake is refused', async () => {
    expect(await includeRecognisedText(including({ isSaved: () => false }).deps)).toBe('failed');
    const { deps, engine } = including();
    engine.bake.mockResolvedValueOnce({ ok: false, refusal: 'unreadable' });
    expect(await includeRecognisedText(deps)).toBe('failed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] recognised-include-failed', 'bake-unreadable');
    const unstored = including({ store: vi.fn(async () => Promise.reject(new Error('no'))) });
    expect(await includeRecognisedText(unstored.deps)).toBe('failed');
  });

  it.each([
    ['live_changes_moved', 'changed'],
    ['stored_file_changed', 'changed'],
    ['level_too_low', 'failed'],
  ] as const)('says a refusal %s as %s', async (name, outcome) => {
    const { deps, refuse } = including();
    deps.ask = vi.fn(async () => {
      refuse(name);
      return new Promise<boolean>(() => {});
    });
    expect(await includeRecognisedText(deps)).toBe(outcome);
  });
});
