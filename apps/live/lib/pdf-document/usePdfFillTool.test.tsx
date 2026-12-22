// @vitest-environment jsdom
// docs/specs/035-pdf-documents/fields.md "Placing a fill mark": a press with a fill mark's tool in hand places it,
// sized to the page's box it lands in or centred on the press, one step of undo; a page's lines and boxes are read
// once; where they cannot be, the mark is placed as in no box; "Telemetry and observability"; marks.md "Limits".
import { act, renderHook } from '@testing-library/react';
import type * as Y from 'yjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  PageName,
  PDF_MAX_MARKS,
  PdfLiveChanges,
  type Box,
  type PageInfo,
  type PageRules,
  type TextLook,
  PageReading,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import { usePdfFillTool, type PdfRulesReader } from './usePdfFillTool';
import { usePdfPageRules } from './usePdfPageRules';
import type { PdfPageTool } from './usePdfMarkTools';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGES = [PageName.ofObject(3), PageName.ofObject(4)].map((name) => ({ name }) as PageInfo);
const PAGE_BOX: Box = [0, 0, 612, 792];
const RULES: PageRules = {
  lines: [[72, 500, 272, 500]],
  boxes: [[300, 600, 320, 620]],
  circles: [],
  cut: false,
};
const LOOK: TextLook = { size: 14, face: 'serif' };

function filling({
  inHand = 'fill-tick',
  doc = PdfLiveChanges.load(),
  engine = { pageRules: vi.fn(async () => RULES), textLookAt: vi.fn(async () => LOOK) },
}: { inHand?: PdfPageTool; doc?: Y.Doc; engine?: PdfRulesReader | null } = {}) {
  const steps: unknown[] = [];
  const onProblem = vi.fn();
  const ready = {
    pages: PAGES,
    storedPages: PAGES.map(({ name }) => name),
    storedFile: 'ab'.repeat(32) as BlobKey,
    binding: { doc } as never,
    undo: {
      step: <Made,>(place: unknown, made: () => Made) => {
        steps.push(place);
        return made();
      },
    } as never,
  };
  const hook = renderHook(() => {
    const rulesOf = usePdfPageRules(engine);
    return usePdfFillTool({
      ...{ ready, engine, rulesOf, author: 'Ada', authorKey: 'k-ada', inHand, onProblem },
    });
  });
  const press = async (index: number, x: number, y: number, turn = 0) => {
    let placed: string | null = null;
    await act(async () => {
      placed = await hook.result.current.stamping!.onStamp(
        index,
        { x, y },
        PageReading.of(PAGE_BOX, turn),
      );
    });
    return placed;
  };
  return { hook, doc, steps, onProblem, engine, press };
}

beforeEach(() => {
  vi.mocked(track).mockClear();
  vi.mocked(debugLog).mockClear();
});

describe('the fill marks’ tools', () => {
  it('places a Tick sized to the box the press lands in, a step of undo, logged and counted', async () => {
    const { doc, steps, onProblem, press } = filling();
    const placed = await press(0, 310, 610);
    const [mark] = PdfLiveChanges.marks(doc);
    // accessibility.md "Keyboard alone": the press answers the mark it made.
    expect(placed).toBe(mark!.id);
    expect(mark).toMatchObject({
      kind: 'drawing',
      subject: 'Tick',
      page: PAGES[0]!.name,
      author: 'Ada',
      authorKey: 'k-ada',
    });
    if (mark?.kind !== 'drawing') throw new Error('not a drawing');
    expect(mark.strokes[0]![0]).toBeCloseTo(303);
    expect(steps).toEqual([{ page: PAGES[0]!.name }]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] fill-mark-added kind=tick boxed=true');
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'FillMark.Tick');
    expect(onProblem).toHaveBeenLastCalledWith(null);
  });

  // marks.md "On a page the file turns": a Line runs across the box as the page reads.
  it('runs a Line across its box as a page the file turns reads it', async () => {
    const { doc, press } = filling({ inHand: 'fill-line' });
    await press(0, 310, 610, 90);
    const [mark] = PdfLiveChanges.marks(doc);
    if (mark?.kind !== 'line') throw new Error('not a line');
    // The page turned a quarter: across the box as it reads runs up the page as the file has it.
    mark.line.forEach((n, at) => expect(n).toBeCloseTo([310, 600, 310, 620][at]!, 9));
  });

  it('centres a mark on a press in no box, and reads a page’s lines and boxes once', async () => {
    const { doc, engine, press } = filling({ inHand: 'fill-line' });
    await press(1, 100, 100);
    await press(1, 310, 610);
    expect(PdfLiveChanges.marks(doc).map((mark) => 'line' in mark && mark.line)).toEqual(
      expect.arrayContaining([
        [82, 100, 118, 100],
        [300, 610, 320, 610],
      ]),
    );
    expect(PdfLiveChanges.marks(doc)).toHaveLength(2);
    expect(engine!.pageRules).toHaveBeenCalledTimes(1);
    expect(engine!.pageRules).toHaveBeenCalledWith(1);
    expect(debugLog).toHaveBeenCalledWith('[pdf] fill-mark-added kind=line boxed=false');
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'FillMark.Line');
  });

  it('places the mark as in no box where the page’s lines and boxes could not be read', async () => {
    const engine = {
      pageRules: vi.fn(async () => Promise.reject(new Error('gone'))),
      textLookAt: vi.fn(async () => LOOK),
    };
    const { doc, press } = filling({ inHand: 'fill-circle', engine });
    await press(0, 310, 610);
    expect(PdfLiveChanges.marks(doc)).toEqual([
      expect.objectContaining({ kind: 'ellipse', subject: 'Circle', rect: [292, 601, 328, 619] }),
    ]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] page-rules-failed page=1 Error: gone');
    const none = filling({ inHand: 'fill-dot', engine: null });
    await none.press(0, 310, 610);
    expect(PdfLiveChanges.marks(none.doc)).toHaveLength(1);
  });

  it('offers no press with another tool in hand, and places nothing on a page not there', async () => {
    expect(filling({ inHand: 'stamp' }).hook.result.current.stamping).toBeNull();
    const { doc, press } = filling();
    await press(7, 10, 10);
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(track).not.toHaveBeenCalled();
  });

  it('says so when the PDF holds the most marks it may', async () => {
    const doc = PdfLiveChanges.load();
    doc.transact(() => {
      const marks = doc.getMap('marks');
      for (let n = 0; n < PDF_MAX_MARKS; n += 1) marks.set(`m${n}`, 1);
    });
    const { onProblem, press } = filling({ inHand: 'fill-cross', doc });
    await press(0, 50, 50);
    expect(onProblem).toHaveBeenLastCalledWith(TOO_MANY_MARKS_COPY);
    expect(debugLog).toHaveBeenCalledWith('[pdf] limit-refused name=pdf_too_many_marks');
    expect(track).not.toHaveBeenCalled();
  });
});

describe('the fill marks 19 Text', () => {
  it('opens on the line under the press, in the nearest text 19s face and size, and logs how', async () => {
    const { hook, engine } = filling({ inHand: 'fill-text' });
    expect(hook.result.current.stamping).toBeNull();
    const opened = await hook.result.current.openText(
      0,
      { x: 100, y: 510 },
      PageReading.of(PAGE_BOX, 0),
    );
    expect(opened).toMatchObject({ at: 'line', left: 100, size: 14, font: 'Roboto Serif' });
    expect(engine!.textLookAt).toHaveBeenCalledWith(0, { x: 100, y: 510 });
    expect(debugLog).toHaveBeenCalledWith('[pdf] fill-text-opened at=line face=serif size=14');
  });

  it('opens at the press in Helvetica where the page 19s text and its lines cannot be read', async () => {
    const engine = {
      pageRules: vi.fn(async () => Promise.reject(new Error('gone'))),
      textLookAt: vi.fn(async () => Promise.reject(new Error('lost'))),
    };
    const { hook } = filling({ inHand: 'fill-text', engine });
    const opened = await hook.result.current.openText(
      1,
      { x: 100, y: 510 },
      PageReading.of(PAGE_BOX, 0),
    );
    expect(opened).toMatchObject({ at: 'press', size: 12 });
    expect(opened.font).toBeUndefined();
    expect(debugLog).toHaveBeenCalledWith('[pdf] text-look-failed page=2 Error: lost');
    expect(debugLog).toHaveBeenCalledWith('[pdf] fill-text-opened at=press face=none size=12');
    const none = filling({ inHand: 'fill-text', engine: null });
    expect(
      (await none.hook.result.current.openText(0, { x: 1, y: 1 }, PageReading.of(PAGE_BOX, 0))).at,
    ).toBe('press');
  });
});
