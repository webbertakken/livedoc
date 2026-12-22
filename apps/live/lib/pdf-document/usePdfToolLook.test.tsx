// @vitest-environment jsdom
// docs/specs/035-pdf-documents/marks.md "Making a mark": A tool's look: with a mark tool in hand, Format > Opacity sets its
// opacity; with a line tool in hand, Format > Line width and Line style set that tool's, its step checked; with a
// Rectangle or Ellipse in hand the toolbar's Fill sets its fill, led by None; with a Line, an Arrow or Connected lines
// in hand Format > Line ends sets its last end; with a Text or a Callout in hand the toolbar's Font and size set its
// own; each kept for the kind, the pages given the keys; "Telemetry and observability": `ToolLine`, `ToolLook`,
// `[pdf] tool-look`.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PDF_TEXT_SIZE_MAX_PT } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { markLooks, resetMarkLooks, useMarkLooks } from './pdf-mark-looks';
import { FILL_COLOUR } from './pdf-toolbar';
import type { PdfPageTool } from './usePdfMarkTools';
import { usePdfToolLook } from './usePdfToolLook';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const focusPages = vi.fn();

function inHand(tool: PdfPageTool) {
  return renderHook(() => usePdfToolLook({ inHand: tool, looks: useMarkLooks(), focusPages }));
}

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  localStorage.clear();
  resetMarkLooks();
});

const NOTHING = { actions: {}, colours: {}, fontSize: null, fontFamily: null };

describe('a tool’s look', () => {
  it('binds nothing with Select, a Stamp, a redaction or a fill mark in hand', () => {
    for (const tool of ['select', 'stamp', 'redaction', 'erase', 'fill-tick'] as const)
      expect(inHand(tool).result.current).toEqual(NOTHING);
  });

  it('checks a text tool’s opacity and sets it for the kind alone, offering no line', () => {
    const { result } = inHand('highlight');
    expect(result.current.actions['opacity-100']?.checked).toBe(true);
    expect(result.current.actions['line-width-2-pt']).toBeUndefined();
    expect(result.current.actions['line-ends-none']).toBeUndefined();
    act(() => result.current.actions['opacity-50']!.run());
    expect(result.current.actions['opacity-50']?.checked).toBe(true);
    expect(markLooks().highlight.opacity).toBe(0.5);
    expect(markLooks().underline.opacity).toBe(1);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'ToolLook');
    expect(debugLog).toHaveBeenCalledWith('[pdf] tool-look kind=highlight look=opacity');
    expect(focusPages).toHaveBeenCalledOnce();
  });

  it('checks a Line’s, an Arrow’s and Connected lines’ own last end, and sets it for the kind alone', () => {
    const arrow = inHand('arrow').result;
    expect(arrow.current.actions['line-ends-open-arrow']?.checked).toBe(true);
    expect(inHand('line').result.current.actions['line-ends-none']?.checked).toBe(true);
    const poly = inHand('polyline').result;
    expect(poly.current.actions['line-ends-none']?.checked).toBe(true);
    act(() => poly.current.actions['line-ends-circle']!.run());
    expect(poly.current.actions['line-ends-circle']?.checked).toBe(true);
    expect(markLooks().polyline.lineEnd).toBe('circle');
    expect(markLooks().line.lineEnd).toBeUndefined();
    expect(inHand('rectangle').result.current.actions['line-ends-none']).toBeUndefined();
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'ToolLine');
  });

  it('gives a Text’s and a Callout’s tool a font and a size, Helvetica at 12 points first', () => {
    const { result } = inHand('callout');
    expect(inHand('drawing').result.current.fontSize).toBeNull();
    expect(result.current.fontFamily?.read()).toBe('Helvetica');
    expect(result.current.fontSize?.read()).toBe(12);
    act(() => result.current.fontFamily!.set('Lora'));
    act(() => result.current.fontSize!.set(9000));
    expect(result.current.fontFamily?.read()).toBe('Lora');
    expect(result.current.fontSize?.read()).toBe(PDF_TEXT_SIZE_MAX_PT);
    expect(markLooks().callout).toMatchObject({ font: 'Lora', size: PDF_TEXT_SIZE_MAX_PT });
    expect(markLooks().text.font).toBeUndefined();
    act(() => result.current.fontFamily!.set('Helvetica'));
    expect(markLooks().callout.font).toBeUndefined();
    expect(debugLog).toHaveBeenCalledWith('[pdf] tool-look kind=callout look=font');
    expect(debugLog).toHaveBeenCalledWith('[pdf] tool-look kind=callout look=size');
  });

  it('checks the tool’s width and style, and sets them for the kind alone', () => {
    const { result } = inHand('arrow');
    expect(result.current.actions['line-width-2-pt']?.checked).toBe(true);
    expect(result.current.actions['line-style-solid']?.checked).toBe(true);
    act(() => result.current.actions['line-width-8-pt']!.run());
    act(() => result.current.actions['line-style-dash-dot']!.run());
    expect(result.current.actions['line-width-8-pt']?.checked).toBe(true);
    expect(result.current.actions['line-width-2-pt']?.checked).toBe(false);
    expect(result.current.actions['line-style-dash-dot']?.checked).toBe(true);
    expect(markLooks().arrow).toMatchObject({ width: 8, lineStyle: 'dash-dot' });
    expect(markLooks().line.width).toBe(2);
    expect(focusPages).toHaveBeenCalledTimes(2);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'ToolLine');
    expect(debugLog).toHaveBeenCalledWith('[pdf] tool-look kind=arrow look=width');
    expect(debugLog).toHaveBeenCalledWith('[pdf] tool-look kind=arrow look=style');
  });

  it('offers a Drawing’s and a Line’s tool no fill', () => {
    expect(inHand('drawing').result.current.colours).toEqual({});
    expect(inHand('line').result.current.colours).toEqual({});
  });

  it('gives a Rectangle’s and an Ellipse’s tool a fill, led by None', () => {
    const { result } = inHand('ellipse');
    const fill = () => result.current.colours[FILL_COLOUR]!;
    expect(fill().leading).toBe('None');
    expect(fill().read()).toBeUndefined();
    act(() => fill().set('#FDE68A'));
    expect(fill().read()).toBe('#fde68a');
    expect(markLooks().rectangle.fill).toBeUndefined();
    act(() => fill().set(null));
    expect(fill().read()).toBeUndefined();
    expect(debugLog).toHaveBeenCalledWith('[pdf] tool-look kind=ellipse look=fill');
  });

  it('counts nothing that was not taken, and still gives the pages the keys', () => {
    const { result } = inHand('rectangle');
    act(() => result.current.colours[FILL_COLOUR]!.set('not a colour'));
    expect(track).not.toHaveBeenCalled();
    expect(focusPages).toHaveBeenCalledOnce();
  });
});
