// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges, type PageLabelPlace } from '@livedoc/pdf-documents';
import { PAGES_LABELS } from './pdf-menus';
import { PdfFileLabels, pdfLabelsShown } from './pdf-page-labels';
import { pdfUndo } from './pdf-undo';
import { usePdfPageLabels } from './usePdfPageLabels';

// docs/specs/035-pdf-documents/organising-pages.md "Page labels", "Errors", "Telemetry and observability".

const { debugLog } = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const NAMES = [3, 5, 8, 13].map(PageName.ofObject);
const FILE: readonly PageLabelPlace[] = [
  { at: 0, range: { style: 'i', prefix: '', start: 1 } },
  { at: 2, range: { style: '1', prefix: 'A-', start: 1 } },
];

function readyOf(read = true) {
  const doc = PdfLiveChanges.load();
  if (read) PdfFileLabels.hold(doc, NAMES, FILE);
  const ready = {
    binding: { doc },
    undo: pdfUndo(doc),
    pages: NAMES.map((name) => ({ name, rotation: 0, width: 612, height: 792, label: null })),
  } as never;
  return { doc, ready, shown: () => pdfLabelsShown(doc, NAMES) };
}

const labels = (ready: never, { page = 0, editing = true, chosen = [] as PageName[] } = {}) =>
  renderHook(() => usePdfPageLabels({ ready, editing, page, chosen }));

describe('usePdfPageLabels', () => {
  it('opens on the page in view, as its range has it', () => {
    const { ready } = readyOf();
    const { result } = labels(ready, { page: 3 });
    act(() => result.current.actions[PAGES_LABELS]!.run());
    expect(result.current.asking).toEqual({
      count: 4,
      fields: { all: false, from: '4', to: '4', style: '1', prefix: 'A-', start: '1' },
    });
  });

  it('opens on the first and last pages selected', () => {
    const { ready } = readyOf();
    const { result } = labels(ready, { chosen: [NAMES[2]!, NAMES[0]!] });
    act(() => result.current.ask());
    expect(result.current.asking?.fields).toMatchObject({ from: '1', to: '3', style: 'i' });
  });

  it('applies the range as one step, said politely, and closes', () => {
    const { ready, shown } = readyOf();
    const { result } = labels(ready);
    act(() => result.current.ask());
    let answer: string | null = 'unset';
    act(() => {
      answer = result.current.apply({
        all: false,
        from: '1',
        to: '2',
        style: 'I',
        prefix: '',
        start: '3',
      });
    });
    expect(answer).toBeNull();
    expect(shown()).toEqual(['III', 'IV', 'A-1', 'A-2']);
    expect(result.current.said).toBe('Pages 1 to 2 labelled III to IV.');
    expect(result.current.asking).toBeNull();
  });

  it('says what it cannot take, logged, writing nothing', () => {
    const { ready, doc } = readyOf();
    const { result } = labels(ready);
    act(() => result.current.ask());
    let answer: string | null = null;
    act(() => {
      answer = result.current.apply({
        all: false,
        from: '1',
        to: '9',
        style: 'i',
        prefix: '',
        start: '1',
      });
    });
    expect(answer).toBe('There is no page 9. This PDF has 4 pages.');
    expect(debugLog).toHaveBeenCalledWith('[pdf] page-labels-refused reason=no-page');
    expect(PdfLiveChanges.isEmpty(doc)).toBe(true);
    expect(result.current.asking).not.toBeNull();
  });

  it('is offered to an Editor in Editing once the file’s ranges are read', () => {
    expect(labels(readyOf().ready, { editing: false }).result.current.actions).toEqual({});
    expect(labels(readyOf(false).ready).result.current.actions).toEqual({});
  });
});
