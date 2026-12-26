// @vitest-environment jsdom
// docs/specs/035-pdf-documents/files-print-and-sync.md "Downloading": Download saves the bake, or the stored file
// itself where nobody changed it, under the document's name; a bake that cannot be made is said, and counted nowhere.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMENTS_LEFT, PdfLiveChanges } from '@livedoc/pdf-documents';
import { downloadBlob } from '@/lib/download-blob';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY, COMMENTS_LEFT_COPY, FACES_FAILED_COPY } from './download-pdf';
import { usePdfDownload } from './usePdfDownload';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/download-blob', () => ({ downloadBlob: vi.fn() }));

const STORED = Uint8Array.of(37, 80, 68, 70);

const NO_FLATTEN = async () => null;
const NO_COPIES = {
  withoutComments: async () => null,
  keepPages: async () => null,
  // A file without layers: merged as shown, it is itself.
  mergeLayers: async (bytes: Uint8Array) => new Uint8Array(bytes),
};

const changed = () => {
  const doc = PdfLiveChanges.load();
  doc.getMap('pages').set('changed', true);
  return doc;
};

function downloading(
  readStored: (() => Promise<Uint8Array<ArrayBuffer>>) | null = async () => STORED,
  engine = null as Parameters<typeof usePdfDownload>[0]['engine'],
  doc = PdfLiveChanges.load(),
  layersHidden: readonly string[] | null = null,
) {
  const onProblem = vi.fn();
  const { result } = renderHook(() =>
    usePdfDownload({ engine, doc, documentName: 'Lease', readStored, layersHidden, onProblem }),
  );
  return {
    run: (
      as?: Parameters<typeof result.current>[0],
      recognised?: boolean,
      pages?: readonly number[],
    ) => act(() => result.current(as, recognised, pages)),
    onProblem,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('usePdfDownload', () => {
  it('saves the stored file itself, under the document’s name, where nobody changed it', async () => {
    const { run, onProblem } = downloading();
    await run();
    expect(onProblem).toHaveBeenCalledWith(null);
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0]!;
    expect(name).toBe('Lease.pdf');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(STORED);
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'Pdf');
  });

  it('says a bake that cannot be made, or a file that cannot be read', async () => {
    // A change to bake: with no engine, or one that refuses, nothing is saved.
    for (const engine of [
      null,
      {
        bake: async () => ({ ok: false as const, refusal: 'reopen' as const }),
        flatten: NO_FLATTEN,
        ...NO_COPIES,
      },
    ]) {
      const refused = downloading(async () => STORED, engine, changed());
      await refused.run();
      expect(refused.onProblem).toHaveBeenLastCalledWith(BAKE_FAILED_COPY);
    }
    // marks.md "Loading": a mark's face that did not load is said by name.
    const faceless = downloading(
      async () => STORED,
      {
        bake: async () => ({ ok: false as const, refusal: 'faces-unavailable' as const }),
        flatten: NO_FLATTEN,
        ...NO_COPIES,
      },
      changed(),
    );
    await faceless.run();
    expect(faceless.onProblem).toHaveBeenLastCalledWith(FACES_FAILED_COPY);
    const unread = downloading(async () => {
      throw new Error('gone');
    });
    await unread.run();
    expect(unread.onProblem).toHaveBeenLastCalledWith(BAKE_FAILED_COPY);
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  // scans.md "Writing it into the file": the recognised words go in only where asked.
  it('bakes with the recognised words only where asked', async () => {
    const bake = vi.fn(async () => ({ ok: false as const, refusal: 'unreadable' as const }));
    const { run } = downloading(
      async () => STORED,
      { bake, flatten: NO_FLATTEN, ...NO_COPIES },
      changed(),
    );
    await run();
    expect(bake).toHaveBeenLastCalledWith(expect.any(Uint8Array), new Map(), { recognised: false });
    await run('pdf', true);
    expect(bake).toHaveBeenLastCalledWith(expect.any(Uint8Array), new Map(), { recognised: true });
  });

  it('does nothing without a stored file', async () => {
    const { run, onProblem } = downloading(null);
    await run();
    expect(onProblem).not.toHaveBeenCalled();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  // document-tools.md "Flattening": Download > PDF, flattened flattens a copy of the bake, marks and fields alike.
  it('saves a flattened copy of the bake, and counts it as flattened', async () => {
    const FLAT = Uint8Array.of(37, 80, 68, 70, 1);
    const withoutComments = vi.fn(async () => FLAT);
    const flatten = vi.fn(async () => ({ bytes: FLAT, marks: 2, fields: 3, markIds: [] }));
    const { run, onProblem } = downloading(async () => STORED, {
      bake: async () => ({ ok: false, refusal: 'unreadable' }),
      flatten,
      ...NO_COPIES,
      withoutComments,
    });
    await run('flattened');
    expect(flatten).toHaveBeenCalledWith(STORED, 'both');
    // A redaction not yet applied is still a mark: its comment is taken out of the copy.
    expect(withoutComments).toHaveBeenCalledWith(FLAT);
    expect(onProblem).toHaveBeenLastCalledWith(null);
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0]!;
    expect(name).toBe('Lease.pdf');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(FLAT);
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'Flattened');
  });

  // document-tools.md "Flattening": PDF, flattened merges the layers as this person sees them before it flattens.
  it('merges the layers as shown first, the ones hidden for this person going', async () => {
    const MERGED = Uint8Array.of(37, 80, 68, 70, 2);
    const mergeLayers = vi.fn(async () => MERGED);
    const flatten = vi.fn(async (bytes: Uint8Array) => ({
      bytes: new Uint8Array(bytes),
      marks: 0,
      fields: 0,
      markIds: [],
    }));
    const engine = {
      bake: async () => ({ ok: false as const, refusal: 'unreadable' as const }),
      flatten,
      ...NO_COPIES,
      mergeLayers,
    };
    const { run } = downloading(async () => STORED, engine, PdfLiveChanges.load(), ['7 0']);
    await run('flattened');
    expect(mergeLayers).toHaveBeenCalledWith(STORED, ['7 0']);
    expect(flatten).toHaveBeenCalledWith(MERGED, 'both');
    // Layers merging nothing else: PDF itself keeps them.
    await run('pdf');
    expect(mergeLayers).toHaveBeenCalledTimes(1);
  });

  it('says layers that cannot be merged, and saves nothing', async () => {
    const flatten = vi.fn(NO_FLATTEN);
    const { run, onProblem } = downloading(async () => STORED, {
      bake: async () => ({ ok: false, refusal: 'unreadable' }),
      flatten,
      ...NO_COPIES,
      mergeLayers: async () => null,
    });
    await run('flattened');
    expect(flatten).not.toHaveBeenCalled();
    expect(onProblem).toHaveBeenLastCalledWith(BAKE_FAILED_COPY);
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('says a flattening that cannot be written, and saves nothing', async () => {
    for (const engine of [
      null,
      {
        bake: async () => ({ ok: false as const, refusal: 'unreadable' as const }),
        flatten: NO_FLATTEN,
        ...NO_COPIES,
      },
    ]) {
      const { run, onProblem } = downloading(async () => STORED, engine);
      await run('flattened');
      expect(onProblem).toHaveBeenLastCalledWith(BAKE_FAILED_COPY);
    }
    expect(downloadBlob).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  // files-print-and-sync.md "Taken out of the file": a copy that still says a comment is not handed out, and says why.
  it.each(['flattened', 'without-comments'] as const)(
    'saves nothing of a copy as %s that still said a comment',
    async (as) => {
      const { run, onProblem } = downloading(async () => STORED, {
        bake: async () => ({ ok: false, refusal: 'unreadable' }),
        flatten: async () => COMMENTS_LEFT,
        ...NO_COPIES,
        mergeLayers: async (bytes) => bytes as Uint8Array<ArrayBuffer>,
        withoutComments: async () => COMMENTS_LEFT,
      });
      await run(as);
      expect(onProblem).toHaveBeenLastCalledWith(COMMENTS_LEFT_COPY);
      expect(downloadBlob).not.toHaveBeenCalled();
      expect(track).not.toHaveBeenCalled();
    },
  );

  // files-print-and-sync.md "PDF without comments": a copy of the bake with its comments taken out.
  it('saves the bake without comments, logs it and counts it', async () => {
    const LEFT = Uint8Array.of(37, 80, 68, 70, 2);
    const withoutComments = vi.fn(async () => LEFT);
    const { run } = downloading(async () => STORED, {
      bake: async () => ({ ok: false, refusal: 'unreadable' }),
      flatten: NO_FLATTEN,
      ...NO_COPIES,
      withoutComments,
    });
    await run('without-comments');
    expect(withoutComments).toHaveBeenCalledWith(STORED);
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0]!;
    expect(name).toBe('Lease.pdf');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(LEFT);
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'WithoutComments');
    expect(vi.mocked(debugLog).mock.calls.map(([line]) => line)).toContainEqual(
      expect.stringMatching(/^\[pdf\] download as=without-comments ms=\d+$/),
    );
  });

  // files-print-and-sync.md "PDF, pages": the pages chosen of the bake, kept as a new PDF.
  it('saves the pages chosen of the bake, and counts it as pages', async () => {
    const KEPT = Uint8Array.of(37, 80, 68, 70, 3);
    const keepPages = vi.fn(async () => KEPT);
    const { run } = downloading(async () => STORED, {
      bake: async () => ({ ok: false, refusal: 'unreadable' }),
      flatten: NO_FLATTEN,
      ...NO_COPIES,
      keepPages,
    });
    await run('pages', false, [0, 2]);
    expect(keepPages).toHaveBeenCalledWith(STORED, [0, 2]);
    const [blob] = vi.mocked(downloadBlob).mock.calls[0]!;
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(KEPT);
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'Pages');
  });

  it('says a copy without comments or of pages that cannot be written', async () => {
    for (const as of ['without-comments', 'pages'] as const) {
      const { run, onProblem } = downloading(async () => STORED, null);
      await run(as, false, [0]);
      expect(onProblem).toHaveBeenLastCalledWith(BAKE_FAILED_COPY);
    }
    expect(debugLog).toHaveBeenCalledWith('[pdf] download failed', 'pages');
    expect(downloadBlob).not.toHaveBeenCalled();
  });
});
