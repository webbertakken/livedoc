// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "Finding text to redact": the panel an Editor opens in
// Editing; a search lists every result ticked; Mark makes a redaction mark of each ticked result, one step of undo, the
// marked reading "Marked"; a press goes to a result; Find's results taking the right close it; telemetry and logs.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PageName, PdfLiveChanges, type PageInfo, type PageText } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { pdfChangeableStore } from './pdf-changeable-marks';
import { pdfMarksStore } from './pdf-marks-store';
import { REDACT_FIND } from './pdf-menus';
import type { PdfPageTexts } from './pdf-page-texts';
import { pdfUndo } from './pdf-undo';
import { usePdfRedactFind } from './usePdfRedactFind';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGES: PageInfo[] = [3, 5].map((object) => ({
  name: PageName.ofObject(object),
  width: 612,
  height: 792,
  rotation: 0,
  label: null,
}));

function pageText(text: string): PageText {
  const boxes = new Float32Array(text.length * 4);
  [...text].forEach((_, at) => boxes.set([at * 10, 700, at * 10 + 10, 712], at * 4));
  return { text, boxes, unmapped: [], cut: false, marked: null };
}

const TEXTS = [pageText('Ada Lovelace and Ada'), pageText('Dear Ada')];
const texts: PdfPageTexts = {
  read: async (index) => TEXTS[index] ?? null,
  tags: async () => null,
};
const ADA = { by: 'words', words: 'Ada', options: { wholeWords: true } } as const;

function findHook({ offered = true } = {}) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const ready = {
    pages: PAGES,
    storedPages: PAGES.map(({ name }) => name),
    storedFile: 'a'.repeat(64) as BlobKey,
    binding: { doc } as never,
    undo,
  };
  const marks = pdfChangeableStore(doc, pdfMarksStore(doc));
  // The surface's threads listen, so the store follows the live changes.
  marks.subscribe(() => undefined);
  const jump = vi.fn();
  const onOpen = vi.fn();
  const onProblem = vi.fn();
  const hook = renderHook(
    ({ covered }: { covered: boolean }) =>
      usePdfRedactFind({
        ready,
        offered,
        texts,
        marks,
        author: 'Ada',
        authorKey: 'k-ada',
        jump: { engine: null, turns: 0, jump },
        covered,
        onOpen,
        onProblem,
      }),
    { initialProps: { covered: false } },
  );
  const found = () => hook.result.current.finding;
  return { hook, doc, undo, jump, onOpen, found };
}

beforeEach(() => {
  vi.mocked(track).mockClear();
  vi.mocked(debugLog).mockClear();
});

describe('usePdfRedactFind', () => {
  it('opens from Tools > Redact, giving the right to it, and closes as Find’s results take it', () => {
    const { hook, onOpen, found } = findHook();
    act(() => hook.result.current.actions[REDACT_FIND]!.run());
    expect(found()).toMatchObject({ open: true, focusNonce: 1 });
    expect(onOpen).toHaveBeenCalledOnce();
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'PdfDocumentPanelFindToRedact');
    hook.rerender({ covered: true });
    expect(found().open).toBe(false);
  });

  it('lists every result ticked, and marks the ticked as one step of undo', async () => {
    const { doc, undo, found } = findHook();
    act(() => found().search(ADA));
    await waitFor(() => expect(found().progress?.searched).toBe(2));
    const ids = found().progress!.results.map(({ id }) => id);
    expect(ids).toEqual(['0:0', '0:17', '1:5']);
    expect([...found().ticked]).toEqual(ids);
    expect(debugLog).toHaveBeenCalledWith('[pdf] redaction-found results=3 pages=2 by=words');

    act(() => found().tick('0:17', false));
    act(() => found().mark());
    const marks = PdfLiveChanges.marks(doc);
    expect(marks).toHaveLength(2);
    expect(marks.every((mark) => mark.kind === 'redaction' && mark.text === 'Ada')).toBe(true);
    expect([...found().marked]).toEqual(['0:0', '1:5']);
    expect(found().ticked.size).toBe(0);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'RedactionMark.Found');
    expect(debugLog).toHaveBeenCalledWith('[pdf] mark-added kind=redaction how=found marks=2');

    act(() => found().tickAll());
    expect([...found().ticked]).toEqual(['0:17']);
    act(() => undo.undo());
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });

  it('reads a result a redaction mark covers already as marked, unticked', async () => {
    const { found } = findHook();
    act(() => found().search(ADA));
    await waitFor(() => expect(found().progress?.searched).toBe(2));
    act(() => found().mark());
    act(() => found().search(ADA));
    await waitFor(() => expect(found().progress?.results).toHaveLength(3));
    expect(found().progress!.results.every((result) => result.marked)).toBe(true);
    expect(found().ticked.size).toBe(0);
    act(() => found().tickNone());
    expect(found().ticked.size).toBe(0);
  });

  it('goes to a result’s page', async () => {
    const { jump, found } = findHook();
    act(() => found().search(ADA));
    await waitFor(() => expect(found().progress?.searched).toBe(2));
    act(() => found().go(found().progress!.results[2]!));
    expect(jump).toHaveBeenCalledWith(1);
  });

  it('offers nothing and marks nothing outside Editing, or for a session that does not edit', () => {
    const { hook, doc, found } = findHook({ offered: false });
    expect(hook.result.current.actions).toEqual({});
    act(() => found().mark());
    expect(found().open).toBe(false);
    expect(PdfLiveChanges.marks(doc)).toEqual([]);
  });
});
