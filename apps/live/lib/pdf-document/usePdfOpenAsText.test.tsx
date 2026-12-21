// @vitest-environment jsdom
// docs/specs/035-pdf-documents/files-print-and-sync.md "Other kinds meeting a PDF": File > Open as a text document
// reads the PDF as Download writes it, recognised words in, into a text document copy that opens in this tab; This
// Browser makes no copy; refusals and a failed bake are said, and the document stays open.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfLiveChanges } from '@livedoc/pdf-documents';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY } from './download-pdf';
import { OPEN_AS_TEXT_DOCUMENT } from './pdf-menus';
import { AS_TEXT_IN_THIS_BROWSER, type ImportAsText, usePdfOpenAsText } from './usePdfOpenAsText';

const STORED = new Uint8Array([37, 80, 68, 70, 1]);
const BAKED = new Uint8Array([37, 80, 68, 70, 2]);

function setup(
  opts: {
    home?: 'room' | 'this-browser';
    read?: ImportAsText;
    changed?: boolean;
    bake?: () => Promise<unknown>;
    stored?: boolean;
  } = {},
) {
  const doc = PdfLiveChanges.load();
  if (opts.changed) doc.getMap('pages').set('changed', true);
  const bake = vi.fn<(...args: unknown[]) => Promise<unknown>>(
    opts.bake ?? (async () => ({ ok: true, kind: 'addition', bytes: BAKED })),
  );
  const read = vi.fn<ImportAsText>(opts.read ?? (async () => ({ ok: true, documentId: 'copy1' })));
  const go = vi.fn();
  const onProblem = vi.fn();
  const { result } = renderHook(() =>
    usePdfOpenAsText({
      ownerId: 'ada',
      home: opts.home ?? 'room',
      engine: { bake } as never,
      doc,
      documentName: 'Lease',
      readStored: opts.stored === false ? null : async () => STORED,
      onProblem,
      read,
      go,
    }),
  );
  const run = () => act(async () => result.current[OPEN_AS_TEXT_DOCUMENT]!.run());
  return { result, run, bake, read, go, onProblem };
}

beforeEach(() => vi.mocked(track).mockClear());

describe('usePdfOpenAsText', () => {
  it('reads the stored file of an unchanged PDF into a copy named as it, and opens the copy here', async () => {
    const s = setup();
    await s.run();
    const [owner, file, name] = s.read.mock.calls[0]!;
    expect([owner, name, file.name]).toEqual(['ada', 'Lease', 'Lease.pdf']);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(STORED);
    expect(s.go).toHaveBeenCalledWith('/document/copy1');
    expect(track).toHaveBeenCalledWith('Pdf', 'Exported', 'TextDocument');
  });

  it('reads the bake of a changed PDF, recognised words written in', async () => {
    const s = setup({ changed: true });
    await s.run();
    expect(s.bake.mock.calls[0]![2]).toEqual({ recognised: true });
    expect(new Uint8Array(await s.read.mock.calls[0]![1].arrayBuffer())).toEqual(BAKED);
  });

  it('makes no copy of a PDF document kept in This Browser, and says why', async () => {
    const s = setup({ home: 'this-browser' });
    await s.run();
    expect(s.onProblem).toHaveBeenLastCalledWith(AS_TEXT_IN_THIS_BROWSER);
    expect(s.read).not.toHaveBeenCalled();
  });

  it('says the import’s refusal in its own words, and stays', async () => {
    const s = setup({ read: async () => ({ ok: false, message: 'Too long.' }) });
    await s.run();
    expect(s.onProblem).toHaveBeenLastCalledWith('Too long.');
    expect(s.go).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it('says a bake that could not be made, or failed outright, in Download’s words', async () => {
    const refused = setup({
      changed: true,
      bake: async () => ({ ok: false, refusal: 'unreadable' }),
    });
    await refused.run();
    expect(refused.read).not.toHaveBeenCalled();
    expect(refused.onProblem).toHaveBeenLastCalledWith(expect.any(String));
    const failed = setup({
      read: async () => {
        throw new Error('gone');
      },
    });
    await failed.run();
    expect(failed.onProblem).toHaveBeenLastCalledWith(BAKE_FAILED_COPY);
  });

  it('offers nothing without a stored file', () => {
    expect(setup({ stored: false }).result.current).toEqual({});
  });
});
