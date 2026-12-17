// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_FONT_NOTICE_NONE, pdfFontNotices, usePdfFontNotice } from './usePdfFontNotice';

// editing-text.md "Missing glyphs": the notice is shown once as a message the first time the caret's box needs a face
// in place of a file's font, and is the box's description while it holds the caret.

const toast = vi.hoisted(() => ({ info: vi.fn(), error: vi.fn(), success: vi.fn() }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const ARIMO = 'Some characters use Arimo, because Helvetica in this file has no glyph for them.';

beforeEach(() => vi.clearAllMocks());

describe('the notice of a box set partly in a face of LiveDoc’s', () => {
  it('says each face once, and what no face holds', () => {
    expect(
      pdfFontNotices([
        { font: 'Helvetica', family: 'Arimo' },
        { font: 'Helvetica', family: 'Arimo' },
        { font: 'Helvetica', family: null },
      ]),
    ).toEqual([ARIMO, PDF_FONT_NOTICE_NONE]);
    expect(pdfFontNotices(undefined)).toEqual([]);
  });

  // editing-text.md "Missing glyphs": a font whose licence flags forbid editing is never written with; the notice
  // says why.
  it('says why where the file’s font may not be edited by its licence', () => {
    expect(pdfFontNotices([{ font: 'Lora', family: 'Lora', lock: 'licence' }])).toEqual([
      'This text uses Lora, because the licence of Lora in this file does not allow editing.',
    ]);
  });

  // editing-text.md "Missing glyphs": a Type 3 font draws pictures; the notice says so.
  it('says why where the file’s font draws pictures', () => {
    expect(pdfFontNotices([{ font: 'its font', family: 'Arimo', lock: 'drawings' }])).toEqual([
      'This text uses Arimo, because its font in this file draws pictures, not letters you can type.',
    ]);
  });

  it('is shown once a box, tracked and logged, and is its description', () => {
    const substitutes = [{ font: 'Helvetica', family: 'Arimo' }];
    const { result, rerender } = renderHook(({ key, subs }) => usePdfFontNotice(key, subs), {
      initialProps: { key: '0:4', subs: substitutes },
    });
    expect(result.current).toBe(ARIMO);
    expect(toast.info).toHaveBeenCalledWith(ARIMO);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'FontSubstituted');
    expect(debugLog).toHaveBeenCalledWith('[pdf] font-notice page=1');
    // Laid out again with the same faces: nothing more is said.
    rerender({ key: '0:4', subs: [{ font: 'Helvetica', family: 'Arimo' }] });
    expect(toast.info).toHaveBeenCalledTimes(1);
    // Another box needs the face: it is said for that box too.
    rerender({ key: '1:2', subs: substitutes });
    expect(toast.info).toHaveBeenCalledTimes(2);
  });

  it('says nothing with no caret in a box, or a box needing no face', () => {
    const { result, rerender } = renderHook(({ key, subs }) => usePdfFontNotice(key, subs), {
      initialProps: {
        key: null as string | null,
        subs: [{ font: 'Helvetica', family: 'Arimo' }] as
          readonly { font: string; family: string | null }[] | undefined,
      },
    });
    expect(toast.info).not.toHaveBeenCalled();
    rerender({ key: '0:4', subs: undefined });
    expect(result.current).toBeUndefined();
    expect(toast.info).not.toHaveBeenCalled();
  });
});
