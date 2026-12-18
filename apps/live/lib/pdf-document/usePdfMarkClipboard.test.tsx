// @vitest-environment jsdom
// docs/specs/035-pdf-documents/marks.md "Changing a mark": What a copy takes, What travels, A pasted mark, Paste,
// Duplicate; "Errors".
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Mark,
  ObjectClipboard,
  PageName,
  PdfChangeset,
  PdfLiveChanges,
  PDF_PASTE_OFFSET_PT,
  type PageInfo,
} from '@livedoc/pdf-documents';
import { track } from '@/lib/telemetry';
import { pdfChangeableStore } from './pdf-changeable-marks';
import { PdfClipboard, type SystemClipboard } from './pdf-clipboard';
import { pdfMarksStore } from './pdf-marks-store';
import { COPY, CUT, DUPLICATE } from './pdf-menus';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import { usePdfMarkClipboard } from './usePdfMarkClipboard';
import type { PdfMarksChosen } from './usePdfMarkSelection';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGES = [PageName.ofObject(3), PageName.ofObject(4)].map(
  (name) => ({ name, width: 612, height: 792 }) as PageInfo,
);
const PAGE = PAGES[0]!.name;
const BASE = {
  colour: '#ff0000',
  opacity: 1,
  author: 'Ada',
  authorKey: 'ada',
  page: PAGE,
  createdAt: 1,
};
const rect = Mark.shape('rectangle', { ...BASE, id: 'r', rect: [100, 100, 200, 150], width: 2 })!;
const highlight = Mark.highlight({
  ...BASE,
  id: 'h',
  quads: [[0, 0, 1, 0, 0, 1, 1, 1]],
  text: 'x',
})!;

function setUp(chosen: PdfMarksChosen | null, { tab = 'tab-1', page = 0 } = {}) {
  const doc = PdfLiveChanges.load();
  for (const mark of [rect, highlight]) PdfLiveChanges.addMark(doc, mark);
  const steps: unknown[] = [];
  const ready = {
    pages: PAGES,
    binding: { doc } as never,
    undo: {
      step: <Made,>(place: unknown, made: () => Made) => {
        steps.push(place);
        return made();
      },
    } as never,
    engine: { pageMatrix: async () => [1, 0, 0, -1, 0, 792] } as never,
  };
  const marks = pdfChangeableStore(doc, pdfMarksStore(doc));
  let text: string | null = null;
  const clipboard: SystemClipboard = {
    write: async (made) => {
      text = await made;
    },
    read: async () => text,
  };
  const select = vi.fn();
  const takeSelect = vi.fn();
  const onProblem = vi.fn();
  const view = renderHook(() =>
    usePdfMarkClipboard({
      ready,
      marks,
      chosen,
      marking: true,
      ...{ tab, page, turns: 0, pagesElement: document.body },
      ...{ author: 'Grace', authorKey: 'grace', readPicture: vi.fn(), send: null },
      ...{ select, takeSelect, onProblem, clipboard },
    }),
  );
  const run = async (item: string) =>
    act(async () => {
      view.result.current.actions[item]!.run();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  const land = async () =>
    act(async () => {
      const read = ObjectClipboard.read(text);
      if (read?.kind === 'clip') await view.result.current.land!(read.clip);
    });
  const others = () => PdfLiveChanges.marks(doc).filter(({ id }) => id !== 'r' && id !== 'h');
  return { doc, view, run, land, steps, select, takeSelect, onProblem, others, text: () => text };
}

afterEach(() => PdfClipboard.forget());

describe('copying marks', () => {
  it('copies what a copy takes, leaving the page’s words out', async () => {
    const { run, text } = setUp({ page: 0, ids: ['r', 'h'] });
    await run(COPY);
    const read = ObjectClipboard.read(text());
    expect(read?.kind === 'clip' && read.clip.marks.map(({ id }) => id)).toEqual(['r']);
    expect(track).toHaveBeenCalledWith('Pdf', 'Copied', 'Marks');
  });

  it('dims Cut and Duplicate, and offers no Copy, where every mark selected is left out', () => {
    const { view } = setUp({ page: 0, ids: ['h'] });
    expect(view.result.current.actions[COPY]).toBeUndefined();
    expect(view.result.current.actions[CUT]?.disabled).toBe(true);
    expect(view.result.current.actions[DUPLICATE]?.disabled).toBe(true);
  });

  it('pastes a new mark of the paster’s a step on, selected with Select, one step of undo', async () => {
    const { run, land, others, select, takeSelect, steps } = setUp({ page: 0, ids: ['r'] });
    await run(COPY);
    await land();
    const [pasted] = others();
    expect(pasted).toMatchObject({
      kind: 'rectangle',
      author: 'Grace',
      authorKey: 'grace',
      rect: [
        100 + PDF_PASTE_OFFSET_PT,
        100 - PDF_PASTE_OFFSET_PT,
        200 + PDF_PASTE_OFFSET_PT,
        150 - PDF_PASTE_OFFSET_PT,
      ],
    });
    expect(pasted!.id).not.toBe('r');
    expect(select).toHaveBeenCalledWith(0, [pasted!.id]);
    expect(takeSelect).toHaveBeenCalled();
    expect(steps).toEqual([{ page: PAGE }]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'MarksPasted');
  });

  it('cuts: copies, then deletes, a paste landing at the same place', async () => {
    const { run, land, doc, others } = setUp({ page: 0, ids: ['r'] });
    await run(CUT);
    expect(PdfLiveChanges.mark(doc, 'r')).toBeNull();
    await land();
    expect(others()[0]).toMatchObject({ rect: [100, 100, 200, 150] });
  });

  it('duplicates on its own page a step on, the clipboard untouched', async () => {
    const { run, others, text } = setUp({ page: 0, ids: ['r'] });
    await run(DUPLICATE);
    expect(others()[0]).toMatchObject({ rect: [110, 90, 210, 140] });
    expect(text()).toBeNull();
    expect(track).toHaveBeenCalledWith('Pdf', 'Duplicated', 'Marks');
  });

  it('says the mark limit where the file holds the most marks', async () => {
    const { run, land, doc, onProblem } = setUp({ page: 0, ids: ['r'] });
    await run(COPY);
    const refusing = vi
      .spyOn(PdfChangeset, 'apply')
      .mockReturnValue({ ok: false, refusal: 'pdf_too_many_marks', at: 0 });
    await land();
    refusing.mockRestore();
    expect(onProblem).toHaveBeenCalledWith(TOO_MANY_MARKS_COPY);
    expect(PdfLiveChanges.marks(doc)).toHaveLength(2);
  });

  it('copies with ⌘C while marks are selected', async () => {
    const { view, text } = setUp({ page: 0, ids: ['r'] });
    const event = {
      key: 'c',
      metaKey: true,
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      preventDefault: vi.fn(),
    };
    await act(async () => {
      expect(view.result.current.onKey(event as never)).toBe(true);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(text()).toContain('livedoc.pdf-content');
  });
});
