// docs/specs/035-pdf-documents/redaction-and-protection.md "Writing it", "Changing and removing it": the bake rewritten
// as the dialog asks and made the stored file, reason protected or unprotected; the open password handed to the engine
// that opens the new file; a password that may not change the file said; a refusal said by what it means.
import { describe, expect, it, vi } from 'vitest';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  PdfLiveChanges,
  type BakeResult,
  type PdfStoredAsking,
  type ProtectionSettings,
  type ProtectWritten,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { PdfPasswordHandoff } from './pdf-password-handoff';
import { protectStoredFile, type PdfProtectDeps } from './pdf-protect';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const STORED = 'a'.repeat(64) as BlobKey;
const BAKED = Uint8Array.from([37, 80, 68, 70, 1]);
const WRITTEN = Uint8Array.from([37, 80, 68, 70, 2]);
const SETTINGS: ProtectionSettings = {
  open: 'sesame',
  permissions: null,
  choices: { printing: 'allowed', changes: 'any', copying: true },
  encrypts: 'everything',
};

function protecting(over: Partial<PdfProtectDeps> = {}) {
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
    protect: vi.fn(async (): Promise<ProtectWritten> => ({ ok: true, bytes: WRITTEN })),
    protection: vi.fn(async () => ({ protected: false }) as const),
  };
  const deps: PdfProtectDeps = {
    tabId: 't1',
    doc: PdfLiveChanges.load(),
    storedFile: STORED,
    pages: 2,
    engine,
    isSaved: () => true,
    store: vi.fn(async () => {}),
    ask: vi.fn(async (_asking: PdfStoredAsking) => true),
    log: debugLog,
    onRefused: (heard) => {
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

describe('protectStoredFile', () => {
  it('rewrites the bake as asked and makes it the stored file, reason protected, on the changes it holds', async () => {
    const { deps, engine } = protecting();
    expect(await protectStoredFile(deps, SETTINGS)).toBe('stored');
    expect(engine.protect).toHaveBeenCalledWith(BAKED, SETTINGS);
    const blob = await blobKeyOf(WRITTEN);
    expect(deps.ask).toHaveBeenCalledWith({
      kind: 'pdf-stored',
      tabId: 't1',
      from: STORED,
      blob,
      size: WRITTEN.byteLength,
      pages: 2,
      reason: 'protected',
      at: await PdfLiveChanges.fingerprint(deps.doc),
    });
    // The setter's engine opens the new file with the password set.
    expect(PdfPasswordHandoff.take(blob)).toBe('sesame');
  });

  it('removes protection as reason unprotected, handing no password', async () => {
    const { deps } = protecting();
    const plain = { ...SETTINGS, open: null };
    expect(await protectStoredFile(deps, plain)).toBe('stored');
    expect(vi.mocked(deps.ask).mock.calls[0]![0].reason).toBe('unprotected');
    expect(PdfPasswordHandoff.take(await blobKeyOf(WRITTEN))).toBeNull();
  });

  it('says a password that may not change the file, storing nothing', async () => {
    const { deps, engine } = protecting();
    engine.protect.mockResolvedValueOnce({ ok: false, why: 'owner' });
    expect(await protectStoredFile(deps, SETTINGS)).toBe('owner');
    expect(deps.store).not.toHaveBeenCalled();
  });

  it('fails where nothing was saved, the bake or the rewrite failed, logging why', async () => {
    const never = protecting({ isSaved: () => false });
    expect(await protectStoredFile(never.deps, SETTINGS)).toBe('failed');
    expect(never.engine.bake).not.toHaveBeenCalled();
    const unbaked = protecting();
    unbaked.engine.bake.mockResolvedValueOnce({ ok: false, refusal: 'reopen' });
    expect(await protectStoredFile(unbaked.deps, SETTINGS)).toBe('failed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] protection-failed why=bake-reopen');
    const unwritten = protecting();
    unwritten.engine.protect.mockResolvedValueOnce({ ok: false, why: 'unreadable' });
    expect(await protectStoredFile(unwritten.deps, SETTINGS)).toBe('failed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] protection-failed why=unreadable');
  });

  it('says the document changed where the room refused for that, and forgets the password', async () => {
    const { deps, refuse } = protecting();
    vi.mocked(deps.ask).mockImplementationOnce(async () => {
      refuse('live_changes_moved');
      return false;
    });
    expect(await protectStoredFile(deps, SETTINGS)).toBe('changed');
    expect(PdfPasswordHandoff.take(await blobKeyOf(WRITTEN))).toBeNull();
  });

  it('fails on any other refusal, or where the file could not be stored', async () => {
    const level = protecting();
    vi.mocked(level.deps.ask).mockImplementationOnce(async () => {
      level.refuse('level_too_low');
      return false;
    });
    expect(await protectStoredFile(level.deps, SETTINGS)).toBe('failed');
    const unstored = protecting({ store: vi.fn(async () => Promise.reject(new Error('down'))) });
    expect(await protectStoredFile(unstored.deps, SETTINGS)).toBe('failed');
  });
});
