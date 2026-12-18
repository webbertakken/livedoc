// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  BoxLayout,
  BoxText,
  type TextBox,
  type TextBoxLaidOut,
  type TextBoxShape,
} from '@livedoc/pdf-documents';
import { PdfTextCaretStore } from './pdf-text-caret-store';
import { usePdfLinkText } from './usePdfLinkText';

// objects.md "Links": Linking text, a selection in a text box or on the page.

const shape: TextBoxShape = {
  ...{ angle: 0, left: 100, width: 200, indent: 0 },
  ...{ firstBaseline: 700, leading: 12, align: 'left', size: 10 },
};
const TEXT = 'aa bb';
const laid: TextBoxLaidOut = {
  shape,
  layout: BoxLayout.lay(
    TEXT,
    [...TEXT].map(() => ({ advance: 10, size: 10 })),
    shape,
  ),
  ...{ missing: 0, sizes: {}, fonts: {}, styles: {}, pageFonts: [] },
};
const BOX = { fragments: [5], runs: BoxText.of([{ text: TEXT, look: 0 }]) } as unknown as TextBox;
const ON_PAGE = { page: 0, quads: [[1, 2, 3, 2, 1, 0, 3, 0] as const] };

function setUp() {
  const caret = PdfTextCaretStore.create();
  const clear = vi.fn();
  const view = renderHook(() =>
    usePdfLinkText({ caret, texts: new Map() }, { selected: ON_PAGE, clear }, null),
  );
  return { caret, clear, view };
}

describe('the text the Link tool links', () => {
  it('is the page’s text selected, let go once linked, with no selection in a box', () => {
    const { clear, view } = setUp();
    expect(view.result.current.selected).toBe(ON_PAGE);
    view.result.current.clear();
    expect(clear).toHaveBeenCalledOnce();
    expect(view.result.current.anchor()).toBeNull();
  });

  it('is the selection in the caret’s box first, a quad a line, kept once linked', () => {
    const { caret, clear, view } = setUp();
    act(() => caret.set({ page: 3, box: BOX, start: 0, end: 2, laid }));
    expect(view.result.current.selected).toMatchObject({ page: 3 });
    expect(view.result.current.selected!.quads).toHaveLength(1);
    view.result.current.clear();
    expect(clear).not.toHaveBeenCalled();
    // A caret alone selects nothing in its box: the page's selection stands.
    act(() => caret.set({ page: 3, box: BOX, start: 1, end: 1, laid }));
    expect(view.result.current.selected).toBe(ON_PAGE);
  });
});
