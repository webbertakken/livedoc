// @vitest-environment jsdom
// docs/specs/035-pdf-documents/marks.md "Changing a mark": Arrange (The steps, Past a mark the file draws, Share
// roles): Format > Arrange orders the selected marks among their page's, one step of undo each, counted; an Editor's
// step takes the file's own marks it passes as LiveDoc's, a Participant's orders among LiveDoc's alone.
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Mark, PageName, PdfLiveChanges, type PageInfo } from '@livedoc/pdf-documents';
import { track } from '@/lib/telemetry';
import { pdfChangeableStore } from './pdf-changeable-marks';
import { pdfMarksStore } from './pdf-marks-store';
import { usePdfMarkOrder } from './usePdfMarkOrder';
import type { PdfMarksChosen } from './usePdfMarkSelection';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PAGES = [PageName.ofObject(3)].map((name) => ({ name }) as PageInfo);
const PAGE = PAGES[0]!.name;
const T = 1_795_000_000_000;
const BASE = { colour: '#ff0000', opacity: 1, author: 'Ada', page: PAGE };

const line = (id: string, made: number) =>
  Mark.line('arrow', { ...BASE, id, createdAt: T + made, line: [10, 10, 50, 60], width: 2 })!;

function arranging(chosen: PdfMarksChosen, takesFileMarks = true) {
  const doc = PdfLiveChanges.load();
  for (const mark of [line('a', 0), line('b', 1)]) PdfLiveChanges.addMark(doc, mark);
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
  };
  const marks = pdfChangeableStore(doc, pdfMarksStore(doc));
  const file = line('o:7', -5);
  const focusPages = vi.fn();
  const hook = renderHook(() =>
    usePdfMarkOrder({ ready, marks, chosen, marking: true, takesFileMarks, focusPages }),
  );
  act(() => marks.putFileMarks(PAGE, [file]));
  const order = () =>
    marks
      .get()
      .get(PAGE)!
      .marks.filter((mark) => !marks.get().get(PAGE)!.fileOwn.has(mark.id));
  return { doc, hook, steps, order, focusPages };
}

const run = (hook: ReturnType<typeof arranging>['hook'], item: string) =>
  act(() => hook.result.current[item]!.run());

describe('Format > Arrange on marks', () => {
  it('brings a mark to the front as one step, dimmed once there, counted', () => {
    const { hook, steps, order, focusPages } = arranging({ page: 0, ids: ['a'] });
    expect(hook.result.current['arrange-bring-to-front']?.disabled).toBe(false);
    run(hook, 'arrange-bring-to-front');
    expect(order().map(({ id }) => id)).toEqual(['b', 'a']);
    expect(steps).toEqual([{ page: PAGE }]);
    expect(hook.result.current['arrange-bring-to-front']?.disabled).toBe(true);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Mark.Arranged');
    expect(focusPages).toHaveBeenCalled();
  });

  it('takes the file’s own mark it passes as LiveDoc’s, for an Editor', () => {
    const { doc, hook, order } = arranging({ page: 0, ids: ['b'] });
    run(hook, 'arrange-send-to-back');
    expect(order().map(({ id }) => id)).toEqual(['b', 'o:7', 'a']);
    expect(PdfLiveChanges.removed(doc).get('o:7')).toBe('mark');
  });

  it('orders among LiveDoc’s marks alone for a Participant', () => {
    const { doc, hook, order } = arranging({ page: 0, ids: ['a'] }, false);
    expect(hook.result.current['arrange-send-to-back']?.disabled).toBe(true);
    act(() => hook.result.current['arrange-bring-forward']!.run());
    expect(order().map(({ id }) => id)).toEqual(['b', 'a']);
    expect(PdfLiveChanges.removed(doc).size).toBe(0);
  });

  it('refuses the step whole where a mark selected is locked', () => {
    const { doc, hook, order } = arranging({ page: 0, ids: ['a'] });
    act(() => {
      doc.getMap<import('yjs').Map<unknown>>('marks').get('a')!.set('locked', true);
    });
    run(hook, 'arrange-bring-to-front');
    expect(order().map(({ id }) => id)).toEqual(['a', 'b']);
  });

  it('offers nothing with no mark selected', () => {
    const { hook } = arranging(null as never);
    expect(hook.result.current).toEqual({});
  });
});
