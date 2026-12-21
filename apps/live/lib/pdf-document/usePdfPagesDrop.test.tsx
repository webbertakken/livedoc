// @vitest-environment jsdom
// docs/specs/035-pdf-documents/files-print-and-sync.md "From an open PDF document": a PDF dropped on the pages is
// asked about, by the page it fell on; of several files the first PDF is taken; a drop of files is never the
// browser's; Open as a new document makes it beside this one, Insert its pages here opens Insert with it read.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openPdfAsDocument } from './open-pdf-as-document';
import { usePdfPagesDrop } from './usePdfPagesDrop';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('./open-pdf-as-document', async (load) => ({
  ...(await load<object>()),
  openPdfAsDocument: vi.fn(async () => null),
}));

const FROM = { ownerId: 'owner', documentId: 'doc', thisBrowser: false };
const PDF = new File(['%PDF'], 'Scan.pdf', { type: 'application/pdf' });
const PICTURE = new File(['x'], 'logo.png', { type: 'image/png' });

/** The pages, with two pages drawn in them. */
function pagesOf(): { pages: HTMLElement; second: HTMLElement } {
  const pages = document.createElement('div');
  const first = document.createElement('div');
  first.dataset.pdfPage = '1';
  const second = document.createElement('div');
  second.dataset.pdfPage = '2';
  const inside = document.createElement('span');
  second.append(inside);
  pages.append(first, second);
  document.body.append(pages);
  return { pages, second: inside };
}

/** A drag event of files, dispatched on an element, answering whether the browser's own was stopped. */
function dragOn(target: HTMLElement, type: 'dragover' | 'drop', files: readonly File[]) {
  const event = new Event(type, { bubbles: true, cancelable: true }) as DragEvent;
  Object.defineProperty(event, 'dataTransfer', {
    value: { types: ['Files'], files, dropEffect: 'none' },
  });
  act(() => {
    target.dispatchEvent(event);
  });
  return event.defaultPrevented;
}

function dropping(offered = true) {
  const { pages, second } = pagesOf();
  const insert = { offered, insertDropped: vi.fn() };
  const onProblem = vi.fn();
  const hook = renderHook(() =>
    usePdfPagesDrop({ pagesElement: pages, from: FROM, insert, onProblem }),
  );
  return { hook, pages, second, insert, onProblem };
}

beforeEach(() => vi.clearAllMocks());

describe('usePdfPagesDrop', () => {
  it('takes every drag of files, and asks about the first PDF dropped, by its page', () => {
    const { hook, second } = dropping();
    expect(dragOn(second, 'dragover', [PDF])).toBe(true);
    expect(dragOn(second, 'drop', [PICTURE, PDF])).toBe(true);
    expect(hook.result.current.dropped).toEqual({ file: PDF, page: 1 });
    expect(hook.result.current.mayInsert).toBe(true);
  });

  it('asks nothing of a drop holding no PDF, yet keeps it from the browser', () => {
    const { hook, pages } = dropping();
    expect(dragOn(pages, 'drop', [PICTURE])).toBe(true);
    expect(hook.result.current.dropped).toBeNull();
  });

  it('opens it as a new document beside this one, and says a refusal', async () => {
    const { hook, pages, onProblem } = dropping();
    dragOn(pages, 'drop', [PDF]);
    await act(async () => hook.result.current.openAsDocument());
    expect(openPdfAsDocument).toHaveBeenCalledWith(PDF, FROM, 'drop');
    expect(hook.result.current.dropped).toBeNull();
    vi.mocked(openPdfAsDocument).mockResolvedValueOnce('Too large.');
    dragOn(pages, 'drop', [PDF]);
    await act(async () => hook.result.current.openAsDocument());
    expect(onProblem).toHaveBeenLastCalledWith('Too large.');
  });

  it('inserts its pages beside the page dropped on, a drop off any page beside the first', () => {
    const { hook, pages, insert } = dropping();
    dragOn(pages, 'drop', [PDF]);
    act(() => hook.result.current.insertHere());
    expect(insert.insertDropped).toHaveBeenCalledWith(0, PDF);
    expect(hook.result.current.dropped).toBeNull();
  });

  it('closes on cancel, doing nothing, and offers no insert where none may be made', () => {
    const { hook, pages, insert } = dropping(false);
    dragOn(pages, 'drop', [PDF]);
    expect(hook.result.current.mayInsert).toBe(false);
    act(() => hook.result.current.cancel());
    expect(hook.result.current.dropped).toBeNull();
    expect(insert.insertDropped).not.toHaveBeenCalled();
    expect(openPdfAsDocument).not.toHaveBeenCalled();
  });
});
