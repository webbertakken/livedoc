// @vitest-environment jsdom
// docs/specs/035-pdf-documents/files-print-and-sync.md "Replacing": the item opens the file picker (choosing nothing
// changes nothing); a file that cannot replace is said; with nothing made here the file replaces the stored file
// straight away; with changes, LiveDoc's side is kept first and the file follows once the surface reopened on it; the
// notice runs while it works and says it is done; a refusal is said; counted once replaced.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import { track } from '@/lib/telemetry';
import type { ChosenFile } from './chosen-file';
import { REPLACE_FILE } from './pdf-menus';
import {
  holdsChanges,
  keepLiveDocSide,
  PdfReplaceFileCopy,
  readReplacement,
  storeReplacement,
  type PdfReplaceFileDeps,
} from './pdf-replace-file';
import { usePdfReplaceFile } from './usePdfReplaceFile';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('./pdf-replace-file', async (actual) => ({
  ...(await actual<typeof import('./pdf-replace-file')>()),
  holdsChanges: vi.fn(),
  keepLiveDocSide: vi.fn(),
  readReplacement: vi.fn(),
  storeReplacement: vi.fn(),
}));

const STORED = 'a'.repeat(64) as BlobKey;
const KEPT = 'b'.repeat(64) as BlobKey;
const depsOn = (storedFile: BlobKey) =>
  ({ tabId: 't1', doc: PdfLiveChanges.load(), storedFile }) as unknown as PdfReplaceFileDeps;
const FILE: ChosenFile = {
  name: 'v2.pdf',
  type: 'application/pdf',
  size: 9,
  bytes: async () => new Uint8Array(9),
};
const READ = { ok: true, name: 'v2.pdf', bytes: new Uint8Array(9), pages: 3 } as const;

function replacing(
  chosen: ChosenFile[] = [FILE],
  first: PdfReplaceFileDeps | null = depsOn(STORED),
) {
  const onProblem = vi.fn();
  const choose = vi.fn(async () => chosen);
  const { result, rerender } = renderHook(
    ({ deps }) => usePdfReplaceFile({ deps, onProblem, choose }),
    { initialProps: { deps: first } },
  );
  const run = () => act(() => result.current.actions[REPLACE_FILE]!.run());
  return { result, rerender, onProblem, choose, run };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(readReplacement).mockResolvedValue(READ);
  vi.mocked(holdsChanges).mockReturnValue(false);
  vi.mocked(storeReplacement).mockResolvedValue({ outcome: 'done', value: null });
});

describe('usePdfReplaceFile', () => {
  it('offers the item only where it may replace', () => {
    expect(Object.keys(replacing().result.current.actions)).toEqual([REPLACE_FILE]);
    expect(replacing([], null).result.current.actions).toEqual({});
  });

  it('changes nothing where no file is chosen', async () => {
    const r = replacing([]);
    r.run();
    await waitFor(() => expect(r.choose).toHaveBeenCalledWith(false));
    expect(readReplacement).not.toHaveBeenCalled();
    expect(r.result.current.replacing.phase).toBeNull();
  });

  it('says why a file chosen cannot replace, replacing nothing', async () => {
    vi.mocked(readReplacement).mockResolvedValueOnce({
      ok: false,
      said: PdfReplaceFileCopy.notAPdf,
    });
    const r = replacing();
    r.run();
    await waitFor(() => expect(r.onProblem).toHaveBeenCalledWith(PdfReplaceFileCopy.notAPdf));
    expect(storeReplacement).not.toHaveBeenCalled();
    expect(r.result.current.replacing.phase).toBeNull();
  });

  it('with nothing made here, makes the file the stored file, tells it, and counts it', async () => {
    let stored: (step: { outcome: 'done'; value: null }) => void = () => {};
    vi.mocked(storeReplacement).mockReturnValueOnce(new Promise((resolve) => (stored = resolve)));
    const r = replacing();
    r.run();
    await waitFor(() =>
      expect(r.result.current.replacing.phase).toEqual({ kind: 'replacing', name: 'v2.pdf' }),
    );
    expect(keepLiveDocSide).not.toHaveBeenCalled();
    await act(async () => stored({ outcome: 'done', value: null }));
    expect(r.result.current.replacing.phase).toEqual({ kind: 'replaced', name: 'v2.pdf' });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Replaced.File');
    act(() => r.result.current.replacing.dismiss());
    expect(r.result.current.replacing.phase).toBeNull();
  });

  it('with changes, keeps LiveDoc’s side first, then replaces once the surface reopened on it', async () => {
    vi.mocked(holdsChanges).mockReturnValue(true);
    vi.mocked(keepLiveDocSide).mockResolvedValueOnce({ outcome: 'done', value: KEPT });
    const r = replacing();
    r.run();
    await waitFor(() => expect(keepLiveDocSide).toHaveBeenCalled());
    await act(async () => {});
    expect(storeReplacement).not.toHaveBeenCalled();
    const reopened = depsOn(KEPT);
    r.rerender({ deps: reopened });
    await waitFor(() => expect(storeReplacement).toHaveBeenCalledWith(reopened, READ));
    await waitFor(() => expect(r.result.current.replacing.phase?.kind).toBe('replaced'));
    expect(storeReplacement).toHaveBeenCalledTimes(1);
  });

  it('replaces where the surface reopened on LiveDoc’s side before keeping it answered', async () => {
    vi.mocked(holdsChanges).mockReturnValue(true);
    let kept: (step: { outcome: 'done'; value: BlobKey }) => void = () => {};
    vi.mocked(keepLiveDocSide).mockReturnValueOnce(new Promise((resolve) => (kept = resolve)));
    const r = replacing();
    r.run();
    await waitFor(() => expect(keepLiveDocSide).toHaveBeenCalled());
    const reopened = depsOn(KEPT);
    r.rerender({ deps: reopened });
    expect(storeReplacement).not.toHaveBeenCalled();
    await act(async () => kept({ outcome: 'done', value: KEPT }));
    await waitFor(() => expect(storeReplacement).toHaveBeenCalledWith(reopened, READ));
  });

  it('says a document changed meanwhile, and any other failure, and tells nothing done', async () => {
    vi.mocked(storeReplacement).mockResolvedValueOnce({ outcome: 'changed' });
    const changed = replacing();
    changed.run();
    await waitFor(() => expect(changed.onProblem).toHaveBeenCalledWith(PdfReplaceFileCopy.changed));
    expect(changed.result.current.replacing.phase).toBeNull();
    vi.mocked(holdsChanges).mockReturnValue(true);
    vi.mocked(keepLiveDocSide).mockResolvedValueOnce({ outcome: 'failed' });
    const failed = replacing();
    failed.run();
    await waitFor(() => expect(failed.onProblem).toHaveBeenCalledWith(PdfReplaceFileCopy.failed));
    expect(storeReplacement).toHaveBeenCalledTimes(1);
    expect(track).not.toHaveBeenCalled();
  });

  it('runs one replacement at a time', async () => {
    const r = replacing();
    r.run();
    r.run();
    await waitFor(() => expect(r.result.current.replacing.phase?.kind).toBe('replaced'));
    expect(r.choose).toHaveBeenCalledTimes(1);
  });
});
