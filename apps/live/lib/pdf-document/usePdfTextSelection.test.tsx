// @vitest-environment jsdom
// docs/specs/035-pdf-documents/reading-surface.md "The pages": Selecting text: a drag selects by character between
// caret places, Shift extends, Alt selects a column, a double press a word and a triple a line; a press without a
// drag clears; Select all is a page's text; a change of the pages clears; the text copied is the selection's.
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, PageText, type PageInfo } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { usePdfTextSelection } from './usePdfTextSelection';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// "Hello world" on page one, each character 6 points wide from x 100, 8 tall from y 700, then a generated break and
// "Bye" on the line below; page two has no text.
const TEXT = 'Hello world\r\nBye';
const boxes = [...TEXT].flatMap((character, at) => {
  if (character === ' ' || character === '\r' || character === '\n') return [0, 0, 0, 0];
  return at < 11
    ? [100 + at * 6, 700, 106 + at * 6, 708]
    : [100 + (at - 13) * 6, 688, 106 + (at - 13) * 6, 696];
});
const PAGE_ONE = PageText.of(
  [...TEXT].map((c) => c.codePointAt(0)!),
  boxes,
);

const pagesOf = (count: number): PageInfo[] =>
  Array.from({ length: count }, (_, at) => ({
    name: PageName.ofObject(at + 3),
    width: 612,
    height: 792,
    rotation: 0,
    label: null,
  }));

function selection(pages = pagesOf(2)) {
  const pageText = vi.fn(async (index: number) => (index === 0 ? PAGE_ONE : PageText.of([], [])));
  const engine = { pageText, pageTags: async () => null };
  const hook = renderHook(({ pages: shown }) => usePdfTextSelection(engine, shown), {
    initialProps: { pages },
  });
  return { hook, pageText };
}

const at = (x: number, y = 704) => ({ x, y });

describe('selecting a page’s text', () => {
  it('selects by character between where a drag starts and where it is', async () => {
    const { hook } = selection();
    act(() => {
      hook.result.current.gesture(0, { kind: 'press', at: at(101), shift: false, alt: false });
      hook.result.current.gesture(0, { kind: 'drag', at: at(128) });
    });
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('Hello'));
    expect(hook.result.current.selected).toMatchObject({ page: 0, spans: [[0, 5]] });
    expect(hook.result.current.selected?.quads).toEqual([[100, 708, 130, 708, 100, 700, 130, 700]]);
    // Dragged back past where it started: the selection runs the other way.
    act(() => hook.result.current.gesture(0, { kind: 'drag', at: at(90, 692) }));
    await waitFor(() => expect(hook.result.current.selected?.spans).toEqual([[0, 13]]));
  });

  it('clears the selection on a press without a drag, and on clear', async () => {
    const { hook } = selection();
    act(() => {
      hook.result.current.gesture(0, { kind: 'press', at: at(101), shift: false, alt: false });
      hook.result.current.gesture(0, { kind: 'drag', at: at(128) });
    });
    await waitFor(() => expect(hook.result.current.selected).not.toBeNull());
    act(() =>
      hook.result.current.gesture(0, { kind: 'press', at: at(140), shift: false, alt: false }),
    );
    await waitFor(() => expect(hook.result.current.selected).toBeNull());
    act(() => hook.result.current.selectAll(0));
    await waitFor(() => expect(hook.result.current.selected).not.toBeNull());
    act(() => hook.result.current.clear());
    expect(hook.result.current.selected).toBeNull();
  });

  it('extends from where the selection started with Shift', async () => {
    const { hook } = selection();
    act(() => {
      hook.result.current.gesture(0, { kind: 'press', at: at(101), shift: false, alt: false });
      hook.result.current.gesture(0, { kind: 'drag', at: at(128) });
      hook.result.current.gesture(0, { kind: 'press', at: at(165), shift: true, alt: false });
    });
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('Hello world'));
  });

  it('starts anew where Shift is held on another page or with nothing selected', async () => {
    const { hook } = selection();
    act(() => {
      hook.result.current.gesture(0, { kind: 'press', at: at(165), shift: true, alt: false });
      hook.result.current.gesture(0, { kind: 'drag', at: at(101) });
    });
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('Hello world'));
  });

  it('selects a column with Alt', async () => {
    const { hook } = selection();
    act(() => {
      hook.result.current.gesture(0, { kind: 'press', at: at(99, 710), shift: false, alt: true });
      hook.result.current.gesture(0, { kind: 'drag', at: at(113, 690) });
    });
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('He\nBy'));
  });

  it('selects a word on a double press and a line on a triple', async () => {
    const { hook } = selection();
    act(() => hook.result.current.gesture(0, { kind: 'presses', at: at(140), count: 2 }));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('world'));
    act(() => hook.result.current.gesture(0, { kind: 'presses', at: at(140), count: 3 }));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('Hello world'));
    // One press is the drag's: it changes nothing here.
    act(() => hook.result.current.gesture(0, { kind: 'presses', at: at(101), count: 1 }));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('Hello world'));
  });

  it('selects all of a page’s text', async () => {
    const { hook } = selection();
    act(() => hook.result.current.selectAll(0));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('Hello world Bye'));
  });

  it('selects nothing on a page with no text', async () => {
    const { hook, pageText } = selection();
    act(() => {
      hook.result.current.selectAll(1);
      hook.result.current.gesture(1, { kind: 'press', at: at(1), shift: false, alt: false });
      hook.result.current.gesture(1, { kind: 'drag', at: at(9) });
      hook.result.current.gesture(1, { kind: 'presses', at: at(1), count: 2 });
    });
    await waitFor(() => expect(pageText).toHaveBeenCalledWith(1));
    expect(hook.result.current.selected).toBeNull();
  });

  it('ignores a drag with no press before it', async () => {
    const { hook, pageText } = selection();
    act(() => hook.result.current.gesture(0, { kind: 'drag', at: at(128) }));
    await act(async () => {});
    expect(pageText).not.toHaveBeenCalled();
    expect(hook.result.current.selected).toBeNull();
  });

  it('clears the selection and reads again when the pages change', async () => {
    const { hook, pageText } = selection();
    act(() => hook.result.current.selectAll(0));
    await waitFor(() => expect(hook.result.current.selected).not.toBeNull());
    hook.rerender({ pages: pagesOf(3) });
    expect(hook.result.current.selected).toBeNull();
    act(() => hook.result.current.selectAll(0));
    await waitFor(() => expect(hook.result.current.selected).not.toBeNull());
    expect(pageText).toHaveBeenCalledTimes(2);
  });

  it('drops what a page answers after the pages changed', async () => {
    const { hook } = selection();
    act(() => hook.result.current.selectAll(0));
    hook.rerender({ pages: pagesOf(3) });
    await act(async () => {});
    expect(hook.result.current.selected).toBeNull();
  });
});

describe('selecting with nothing to select from', () => {
  it('does nothing before the engine and the pages are there', async () => {
    const hook = renderHook(() => usePdfTextSelection(null, null));
    act(() => {
      hook.result.current.selectAll(0);
      hook.result.current.gesture(0, { kind: 'presses', at: { x: 1, y: 1 }, count: 2 });
    });
    await act(async () => {});
    expect(hook.result.current.selected).toBeNull();
  });

  it('selects nothing on a page the engine answers no text for', async () => {
    const pageText = vi.fn(async () => null);
    const hook = renderHook(() =>
      usePdfTextSelection({ pageText, pageTags: async () => null }, pagesOf(1)),
    );
    act(() => hook.result.current.selectAll(0));
    await waitFor(() => expect(pageText).toHaveBeenCalled());
    expect(hook.result.current.selected).toBeNull();
  });
});

// "Phone and tablet": a long press selects the word under the finger, with handles that move its ends.
describe('a finger’s selection', () => {
  it('selects the word under a long press, made by a finger', async () => {
    const { hook } = selection();
    act(() => hook.result.current.gesture(0, { kind: 'long-press', at: at(140) }));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('world'));
    expect(hook.result.current.selected?.touch).toBe(true);
    expect(debugLog).toHaveBeenCalledWith('[pdf] text-long-pressed page=1 selected=yes');
  });

  it('selects nothing where a long press finds no character', async () => {
    const { hook } = selection();
    act(() => hook.result.current.gesture(1, { kind: 'long-press', at: at(140) }));
    await waitFor(() =>
      expect(debugLog).toHaveBeenCalledWith('[pdf] text-long-pressed page=2 selected=no'),
    );
    expect(hook.result.current.selected).toBeNull();
  });

  it('moves the end a handle is dragged from, the other staying, across the other too', async () => {
    const { hook } = selection();
    act(() => hook.result.current.gesture(0, { kind: 'long-press', at: at(140) }));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('world'));
    // The end handle onto "Bye": "world" then "By".
    act(() => hook.result.current.gesture(0, { kind: 'handle', end: 'end', at: at(110, 692) }));
    await waitFor(() => expect(hook.result.current.selected?.spans).toEqual([[6, 15]]));
    // The same handle dragged back before the start: the start stays held, the selection runs the other way.
    act(() => hook.result.current.gesture(0, { kind: 'handle', end: 'end', at: at(101) }));
    await waitFor(() => expect(hook.result.current.selected?.spans).toEqual([[0, 6]]));
    act(() => hook.result.current.gesture(0, { kind: 'handle', end: 'end', at: at(128) }));
    await waitFor(() => expect(hook.result.current.selected?.spans).toEqual([[5, 6]]));
    expect(hook.result.current.selected?.touch).toBe(true);
  });

  it('moves the start with the start handle, the end staying', async () => {
    const { hook } = selection();
    act(() => hook.result.current.gesture(0, { kind: 'long-press', at: at(140) }));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('world'));
    act(() => hook.result.current.gesture(0, { kind: 'handle', end: 'start', at: at(101) }));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('Hello world'));
  });

  it('leaves the selection where a handle lands on the other end, or on another page', async () => {
    const { hook } = selection();
    act(() => hook.result.current.gesture(0, { kind: 'long-press', at: at(140) }));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('world'));
    act(() => {
      hook.result.current.gesture(0, { kind: 'handle', end: 'end', at: at(137) });
      hook.result.current.gesture(1, { kind: 'handle', end: 'end', at: at(140) });
    });
    await act(async () => {});
    expect(hook.result.current.selected?.spans).toEqual([[6, 11]]);
    act(() => hook.result.current.clear());
    act(() => hook.result.current.gesture(0, { kind: 'handle', end: 'end', at: at(140) }));
    await act(async () => {});
    expect(hook.result.current.selected).toBeNull();
  });

  it('is no finger’s where a mouse made it', async () => {
    const { hook } = selection();
    act(() => hook.result.current.gesture(0, { kind: 'presses', at: at(140), count: 2 }));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('world'));
    expect(hook.result.current.selected?.touch).toBe(false);
  });
});

// accessibility.md "Keyboard alone": Enter or F7 places a text caret at the start of a page's text; the arrows move
// it by character and line, ⌥ by word; ⇧ extends a selection from where it began; Escape removes it; each move said.
describe('the text caret', () => {
  async function placed() {
    const { hook } = selection();
    act(() => hook.result.current.placeCaret(0));
    await waitFor(() => expect(hook.result.current.caret).toMatchObject({ page: 0, at: 0 }));
    return hook;
  }

  it('is placed at the start of the page’s text, drawn there and said, nothing selected', async () => {
    const hook = await placed();
    expect(hook.result.current.caret?.quad?.[0]).toBeCloseTo(100, 0);
    expect(hook.result.current.selected).toBeNull();
    expect(hook.result.current.said).toBe('Caret at the start of page 1: Hello world');
    expect(debugLog).toHaveBeenCalledWith('[pdf] caret-placed page=1 chars=16');
  });

  it('says so on a page with no text', async () => {
    const { hook } = selection();
    act(() => hook.result.current.placeCaret(1));
    await waitFor(() =>
      expect(hook.result.current.said).toBe('Caret on page 2, which has no text'),
    );
    expect(hook.result.current.caret).toMatchObject({ page: 1, at: 0, quad: null });
  });

  it('moves by character, word and line, saying what it passed', async () => {
    const hook = await placed();
    act(() => void hook.result.current.moveCaret('character', 1, false));
    await waitFor(() => expect(hook.result.current.caret?.at).toBe(1));
    expect(hook.result.current.said).toBe('H');
    act(() => void hook.result.current.moveCaret('word', 1, false));
    await waitFor(() => expect(hook.result.current.caret?.at).toBe(5));
    expect(hook.result.current.said).toBe('ello');
    act(() => void hook.result.current.moveCaret('line', 1, false));
    await waitFor(() => expect(hook.result.current.caret?.at).toBe(16));
    expect(hook.result.current.said).toBe('Bye');
    act(() => void hook.result.current.moveCaret('line', 1, false));
    await waitFor(() => expect(hook.result.current.said).toBe('End of page'));
    expect(hook.result.current.selected).toBeNull();
  });

  it('says the start of the page where it cannot go back', async () => {
    const hook = await placed();
    act(() => void hook.result.current.moveCaret('character', -1, false));
    await waitFor(() => expect(hook.result.current.said).toBe('Start of page'));
  });

  it('extends a selection from where it began with Shift, and says what is selected', async () => {
    const hook = await placed();
    act(() => void hook.result.current.moveCaret('word', 1, true));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('Hello'));
    expect(hook.result.current.said).toBe('Selected: Hello');
    act(() => void hook.result.current.moveCaret('word', 1, true));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('Hello world'));
    act(() => void hook.result.current.moveCaret('word', -1, true));
    act(() => void hook.result.current.moveCaret('word', -1, true));
    await waitFor(() => expect(hook.result.current.said).toBe('Nothing selected'));
    expect(hook.result.current.selected).toBeNull();
    // A move without Shift drops the selection and starts again from the caret.
    act(() => void hook.result.current.moveCaret('character', 1, true));
    await waitFor(() => expect(hook.result.current.selected?.text).toBe('H'));
    act(() => void hook.result.current.moveCaret('character', 1, false));
    await waitFor(() => expect(hook.result.current.selected).toBeNull());
    expect(hook.result.current.caret?.at).toBe(2);
  });

  it('is not moved where none is placed, and goes with Escape', async () => {
    const { hook } = selection();
    expect(hook.result.current.moveCaret('character', 1, false)).toBe(false);
    expect(hook.result.current.dropCaret()).toBe(false);
    act(() => hook.result.current.placeCaret(0));
    await waitFor(() => expect(hook.result.current.caret).not.toBeNull());
    let dropped = false;
    act(() => {
      dropped = hook.result.current.dropCaret();
    });
    expect(dropped).toBe(true);
    expect(hook.result.current.caret).toBeNull();
    expect(hook.result.current.said).toBe('Caret removed');
  });

  it('gives way to a pointer’s selection, and stays when the selection is cleared', async () => {
    const hook = await placed();
    act(() => hook.result.current.clear());
    expect(hook.result.current.caret).not.toBeNull();
    act(() =>
      hook.result.current.gesture(0, { kind: 'press', at: at(101), shift: false, alt: false }),
    );
    expect(hook.result.current.caret).toBeNull();
  });

  it('goes with the pages it was placed on', async () => {
    const { hook } = selection();
    act(() => hook.result.current.placeCaret(0));
    await waitFor(() => expect(hook.result.current.caret).not.toBeNull());
    hook.rerender({ pages: pagesOf(3) });
    expect(hook.result.current.caret).toBeNull();
    expect(hook.result.current.moveCaret('character', 1, false)).toBe(false);
  });
});
