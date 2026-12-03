// @vitest-environment jsdom
// fields.md "Filling" (a value filled read as it changes), "Share roles" (a session that reviews fills, in Reviewing
// and Editing; a Viewer and Viewing fill nothing).
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, PdfChange, PdfLiveChanges, type PageField } from '@livedoc/pdf-documents';
import type { PictureDrawing } from './custom-stamp-picture';
import { FIELD_PICTURE_COPY } from './pdf-field-picture';
import { pdfUndo } from './pdf-undo';
import { usePdfFieldFilling } from './usePdfFieldFilling';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// Highlight fields and the tab order, which these tests do not move through.
const MOVES = { highlight: true, tab: () => false, sendPicture: null, onProblem: () => {} };

const city = { name: 'city', type: 'text', value: '' } as PageField;

function readyOf() {
  const doc = PdfLiveChanges.load();
  return {
    doc,
    ready: {
      binding: { doc },
      undo: pdfUndo(doc),
      pages: [{ name: PageName.ofObject(3) }],
    } as never,
  };
}

describe('usePdfFieldFilling', () => {
  it('reads the values filled as anyone fills one', () => {
    const { ready, doc } = readyOf();
    const { result } = renderHook(() =>
      usePdfFieldFilling({
        ready,
        marking: true,
        author: 'Ada',
        authorKey: null,
        focusPages: () => {},
        ...MOVES,
      }),
    );
    expect(result.current!.filled.size).toBe(0);
    act(() => {
      PdfChange.apply(doc, PdfChange.fill({ field: 'city', value: 'Leiden', by: 'Grace', at: 1 }));
    });
    expect(result.current!.filled.get('city')).toMatchObject({ value: 'Leiden', by: 'Grace' });
  });

  it('fills as the session’s author while it marks', () => {
    const { ready, doc } = readyOf();
    const { result } = renderHook(() =>
      usePdfFieldFilling({
        ready,
        marking: true,
        author: 'Ada',
        authorKey: null,
        focusPages: () => {},
        ...MOVES,
      }),
    );
    act(() => {
      expect(result.current!.fill(0, city, 'Leiden', '')).toBe(true);
    });
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([
      expect.objectContaining({ field: 'city', value: 'Leiden', by: 'Ada' }),
    ]);
    expect(result.current!.filling).toBe(true);
  });

  it('fills nothing while the session does not mark', () => {
    const { ready, doc } = readyOf();
    const { result } = renderHook(() =>
      usePdfFieldFilling({
        ready,
        marking: false,
        author: 'Ada',
        authorKey: null,
        focusPages: () => {},
        ...MOVES,
      }),
    );
    expect(result.current!.filling).toBe(false);
    expect(result.current!.fill(0, city, 'Leiden', '')).toBe(false);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([]);
  });

  it('is nothing before the PDF is open', () => {
    const { result } = renderHook(() =>
      usePdfFieldFilling({
        ready: null,
        marking: true,
        author: 'Ada',
        authorKey: null,
        focusPages: () => {},
        ...MOVES,
      }),
    );
    expect(result.current).toBeNull();
  });
});

// fields.md "Picture fields": a picture chosen is kept, held for the document, then filled with empty text; "Errors".
describe('choosing a picture', () => {
  const photo = { name: 'photo', type: 'picture', value: '' } as PageField;
  const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const png = () => {
    const bytes = new Uint8Array(32);
    bytes.set(PNG);
    return bytes;
  };
  const drawing: PictureDrawing<unknown> = {
    read: async () => ({ width: 8, height: 6, held: null }),
    encode: async () => png(),
    page: async () => null,
  };

  it('fills the field with the picture once it is held for the document', async () => {
    const { ready, doc } = readyOf();
    const sendPicture = vi.fn(async () => {});
    const onProblem = vi.fn();
    const { result } = renderHook(() =>
      usePdfFieldFilling({
        ready,
        marking: true,
        author: 'Ada',
        authorKey: null,
        focusPages: () => {},
        ...MOVES,
        sendPicture,
        onProblem,
        drawing,
        choose: async () => png(),
      }),
    );
    await act(async () => result.current!.choosePicture!(0, photo));
    expect(onProblem.mock.calls).toEqual([[null]]);
    expect(sendPicture).toHaveBeenCalledTimes(1);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([
      {
        field: 'photo',
        value: '',
        picture: { key: expect.any(String), type: 'png', width: 8, height: 6 },
        by: 'Ada',
        at: expect.any(Number),
      },
    ]);
    expect(onProblem).toHaveBeenLastCalledWith(null);
  });

  it('says why a file is not kept, and fills nothing', async () => {
    const { ready, doc } = readyOf();
    const onProblem = vi.fn();
    const { result } = renderHook(() =>
      usePdfFieldFilling({
        ready,
        marking: true,
        author: 'Ada',
        authorKey: null,
        focusPages: () => {},
        ...MOVES,
        sendPicture: async () => {},
        onProblem,
        drawing,
        choose: async () => new TextEncoder().encode('GIF89a'),
      }),
    );
    await act(async () => result.current!.choosePicture!(0, photo));
    expect(onProblem).toHaveBeenCalledWith(FIELD_PICTURE_COPY.unreadable);
    expect(PdfLiveChanges.fieldValues(doc)).toEqual([]);
  });

  it('offers no choosing where no picture may be sent, nor to a session that does not fill', () => {
    const { ready } = readyOf();
    const offered = (marking: boolean, sendPicture: (() => Promise<void>) | null) =>
      renderHook(() =>
        usePdfFieldFilling({
          ready,
          marking,
          author: 'Ada',
          authorKey: null,
          focusPages: () => {},
          ...MOVES,
          sendPicture,
        }),
      ).result.current!.choosePicture;
    expect(offered(true, null)).toBeNull();
    expect(offered(false, async () => {})).toBeNull();
    expect(offered(true, async () => {})).not.toBeNull();
  });
});
