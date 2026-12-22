// docs/specs/035-pdf-documents/signing.md "Certificate signatures": what is signed is the bake, once what was made
// here is saved; the signed file is asked of the room as the stored file (reason `signed`); a Participant's must be
// an addition, the mark faces its bake read stored for the room first ("The signed file is checked by the room"); a
// file that cannot take one is refused as damaged; a change meanwhile is said, and each of the room's refusals;
// "Telemetry and observability": [pdf] signed, [pdf] sign-refused.
import { describe, expect, it, vi } from 'vitest';
import type { PdfReplacementRefusalName } from '@livedoc/api-schema';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  Mark,
  PageName,
  PdfChange,
  PdfLiveChanges,
  TextBoxEntry,
  type BakeResult,
  type PdfStoredAsking,
} from '@livedoc/pdf-documents';
import { MARK_FACE_HASHES, markFaceFilesOfMarks } from '@livedoc/pdf-documents/mark-face-files';
import { debugLog } from '@/lib/debug-log';
import { signStoredFile, type PdfSigningDeps, type SignBaked } from './pdf-certificate-sign';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const STORED = 'a'.repeat(64) as BlobKey;
const BAKED = Uint8Array.from([37, 80, 68, 70, 1]);
const SIGNED = Uint8Array.from([37, 80, 68, 70, 1, 2, 3]);

function signing(over: Partial<PdfSigningDeps> = {}, bake?: BakeResult) {
  const doc = PdfLiveChanges.load();
  let listener: ((refusal: PdfReplacementRefusalName) => void) | null = null;
  const engine = {
    bake: vi.fn(
      async (): Promise<BakeResult> =>
        bake ?? {
          ok: true,
          bytes: BAKED,
          kind: 'addition',
          anchorsLost: 0,
          fieldsLost: 0,
          boxFaces: [],
        },
    ),
  };
  const deps: PdfSigningDeps = {
    tabId: 't1',
    doc,
    storedFile: STORED,
    pages: 2,
    engine,
    isSaved: () => true,
    participant: false,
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
  const sign = vi.fn<SignBaked>(async () => ({ ok: true, bytes: SIGNED, level: 'B-B' }));
  return { doc, deps, engine, sign, refuse: (name: PdfReplacementRefusalName) => listener?.(name) };
}

describe('signStoredFile', () => {
  it('signs the bake and asks the room to make it the stored file, for the signature', async () => {
    const { deps, sign } = signing();
    expect(await signStoredFile(deps, sign)).toBe('signed');
    expect(sign).toHaveBeenCalledWith(BAKED);
    const blob = await blobKeyOf(SIGNED);
    expect(deps.store).toHaveBeenCalledWith(blob, SIGNED);
    expect(deps.ask).toHaveBeenCalledWith({
      kind: 'pdf-stored',
      tabId: 't1',
      from: STORED,
      blob,
      size: SIGNED.byteLength,
      pages: 2,
      reason: 'signed',
      at: await PdfLiveChanges.fingerprint(deps.doc),
    });
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] signed level=B-B bytes=7 ms=\d+$/),
    );
  });

  // signing.md "A trusted time stamp": the level the engine signed at is logged; an authority not answering is said by
  // name, nothing replaced.
  it('logs the level signed at, and says a time stamp authority that did not answer', async () => {
    const { deps, sign } = signing();
    sign.mockResolvedValueOnce({ ok: true, bytes: SIGNED, level: 'B-T' });
    expect(await signStoredFile(deps, sign)).toBe('signed');
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] signed level=B-T bytes=7 /),
    );
    sign.mockResolvedValueOnce({ ok: true, bytes: SIGNED, level: 'time-stamp' });
    expect(await signStoredFile(deps, sign)).toBe('signed');
    expect(debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] time-stamped bytes=7 ms=\d+$/),
    );
    vi.mocked(deps.ask).mockClear();
    sign.mockResolvedValueOnce({ ok: false, reason: 'no_answer' });
    expect(await signStoredFile(deps, sign)).toBe('no_answer');
    expect(debugLog).toHaveBeenCalledWith('[pdf] time-stamp-failed reason=no_answer');
    expect(deps.ask).not.toHaveBeenCalled();
  });

  // signing.md "Fingerprints of time stamps": verification information added, or missing where no issuer answered.
  it('logs the verification information gathered, where it was asked for', async () => {
    const { deps, sign } = signing();
    sign.mockResolvedValueOnce({
      ok: true,
      bytes: SIGNED,
      level: 'B-LT',
      verification: { ocsp: 2, crls: 1, missing: 0 },
    });
    expect(await signStoredFile(deps, sign)).toBe('signed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] verification-added ocsp=2 crls=1');
    sign.mockResolvedValueOnce({
      ok: true,
      bytes: SIGNED,
      level: 'B-T',
      verification: { ocsp: 0, crls: 0, missing: 2 },
    });
    expect(await signStoredFile(deps, sign)).toBe('signed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] verification-missing count=2');
  });

  // signing.md 'Its button': verification information after signing is said by what it added; with none to add,
  // nothing is replaced and it is said as missing.
  it('says verification information after signing by what it added, and replaces nothing without any', async () => {
    const { deps, sign } = signing();
    sign.mockResolvedValueOnce({
      ok: true,
      bytes: SIGNED,
      level: 'verification',
      verification: { ocsp: 1, crls: 0, missing: 0 },
    });
    expect(await signStoredFile(deps, sign)).toBe('signed');
    expect(debugLog).toHaveBeenCalledWith('[pdf] verification-added ocsp=1 crls=0');
    expect(debugLog).not.toHaveBeenCalledWith(expect.stringMatching(/signed level=verification/));
    vi.mocked(deps.ask).mockClear();
    sign.mockResolvedValueOnce({ ok: false, reason: 'no_revocation', missing: 3 });
    expect(await signStoredFile(deps, sign)).toBe('no_revocation');
    expect(debugLog).toHaveBeenCalledWith('[pdf] verification-missing count=3');
    expect(deps.ask).not.toHaveBeenCalled();
  });

  it('signs nothing until what was made here is saved', async () => {
    const { deps, sign, engine } = signing({ isSaved: () => false });
    expect(await signStoredFile(deps, sign)).toBe('failed');
    expect(engine.bake).not.toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] sign-refused reason=failed', 'unsaved');
  });

  it('refuses a file that cannot take an addition, and a Participant’s bake written anew', async () => {
    const damaged = signing({}, { ok: false, refusal: 'cannot-append' });
    expect(await signStoredFile(damaged.deps, damaged.sign)).toBe('damaged');
    const refusedBySigner = signing();
    refusedBySigner.sign.mockResolvedValue({ ok: false, reason: 'damaged' });
    expect(await signStoredFile(refusedBySigner.deps, refusedBySigner.sign)).toBe('damaged');
    const rewrite = signing(
      { participant: true },
      { ok: true, bytes: BAKED, kind: 'rewrite', anchorsLost: 0, fieldsLost: 0, boxFaces: [] },
    );
    expect(await signStoredFile(rewrite.deps, rewrite.sign)).toBe('not_an_addition');
    expect(rewrite.sign).not.toHaveBeenCalled();
    // An Editor's rewrite is signed.
    const editors = signing(
      {},
      { ok: true, bytes: BAKED, kind: 'rewrite', anchorsLost: 0, fieldsLost: 0, boxFaces: [] },
    );
    expect(await signStoredFile(editors.deps, editors.sign)).toBe('signed');
  });

  // saving.md "Conformance claims": a signature changes a file nobody else changed, and it is a Participant's to sign.
  it('signs a file nobody changed, a Participant’s too, asking for it to claim nothing', async () => {
    const unchanged = signing(
      { participant: true },
      { ok: true, bytes: BAKED, kind: 'unchanged', anchorsLost: 0, fieldsLost: 0, boxFaces: [] },
    );
    expect(await signStoredFile(unchanged.deps, unchanged.sign)).toBe('signed');
    expect(unchanged.sign).toHaveBeenCalledWith(BAKED);
    expect(unchanged.engine.bake).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      unclaimed: true,
    });
  });

  // signing.md "The signed file is checked by the room": a rewrite the live changes ask for is the room's bake too.
  // editing-text.md "Missing glyphs": the faces its text boxes were set in are stored for the room too.
  it('signs a Participant’s rewrite where the live changes edit a text box, its faces stored', async () => {
    const arimo = 'arimo/files/arimo-latin-ext-400-normal.woff';
    const face = Uint8Array.from([4, 5, 6]);
    const edited = signing(
      { participant: true, readFace: vi.fn(async () => face) },
      { ok: true, bytes: BAKED, kind: 'rewrite', anchorsLost: 0, fieldsLost: 0, boxFaces: [arimo] },
    );
    PdfChange.apply(
      edited.deps.doc,
      PdfChange.editTextBox('p:4', TextBoxEntry.of([[0]], [{ text: 'Hi', look: 0 }])),
    );
    expect(await signStoredFile(edited.deps, edited.sign)).toBe('signed');
    expect(edited.sign).toHaveBeenCalled();
    expect(edited.deps.store).toHaveBeenCalledWith(MARK_FACE_HASHES[arimo], face);
    expect(debugLog).toHaveBeenCalledWith('[pdf] sign-faces-stored count=1');
  });

  it('stores, for a Participant, each mark face the bake reads under its key, before signing', async () => {
    const typed = Mark.text({
      id: 'm1',
      page: PageName.ofObject(4),
      colour: '#d93025',
      opacity: 1,
      author: 'Ada',
      createdAt: 1,
      rect: [72, 600, 300, 640],
      words: 'Approved',
      size: 14,
      font: 'lora',
    })!;
    const face = Uint8Array.from([1, 2, 3]);
    const readFace = vi.fn(async () => face);
    const { deps, sign, doc } = signing({ participant: true, readFace });
    PdfLiveChanges.addMark(doc, typed);
    expect(await signStoredFile(deps, sign)).toBe('signed');
    const files = (await markFaceFilesOfMarks([typed]))!;
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) expect(deps.store).toHaveBeenCalledWith(MARK_FACE_HASHES[file], face);
    expect(debugLog).toHaveBeenCalledWith(`[pdf] sign-faces-stored count=${files.length}`);
    // An Editor's signing is not checked by baking: no face is stored.
    const editors = signing({ readFace });
    PdfLiveChanges.addMark(editors.doc, typed);
    expect(await signStoredFile(editors.deps, editors.sign)).toBe('signed');
    expect(editors.deps.store).toHaveBeenCalledTimes(1);
    // A face that does not load signs nothing.
    const unread = signing({
      participant: true,
      readFace: vi.fn(async () => Promise.reject(new Error('no'))),
    });
    PdfLiveChanges.addMark(unread.doc, typed);
    expect(await signStoredFile(unread.deps, unread.sign)).toBe('failed');
    expect(unread.sign).not.toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] sign-refused reason=failed', 'faces');
  });

  it('says a change meanwhile, the room’s own refusals, and a file not stored', async () => {
    for (const [name, outcome] of [
      ['stored_file_changed', 'changed'],
      ['live_changes_moved', 'changed'],
      ['not_an_addition', 'not_an_addition'],
      ['not_the_bake', 'not_the_bake'],
      ['not_a_signature', 'not_a_signature'],
      ['cannot_check_size', 'cannot_check_size'],
      ['cannot_check_protected', 'cannot_check_protected'],
      ['cannot_check_calculated', 'cannot_check_calculated'],
      ['level_too_low', 'failed'],
    ] as const) {
      const { deps, sign, refuse } = signing({
        ask: vi.fn(async () => {
          refuse(name);
          return new Promise<boolean>(() => {});
        }),
      });
      expect(await signStoredFile(deps, sign)).toBe(outcome);
    }
    const unstored = signing({ store: vi.fn(async () => Promise.reject(new Error('no'))) });
    expect(await signStoredFile(unstored.deps, unstored.sign)).toBe('failed');
    const unsigned = signing();
    unsigned.sign.mockResolvedValue({ ok: false, reason: 'failed' });
    expect(await signStoredFile(unsigned.deps, unsigned.sign)).toBe('failed');
    expect(unsigned.deps.store).not.toHaveBeenCalled();
  });
});
