// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Quad } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { INSERT_LINK } from './pdf-menus';
import { PDF_LINK_REFUSED } from './pdf-link-editing';
import type { PdfLinkText } from './usePdfLinkTool';
import { ANCHOR, editorOf, PAGES, setUp, shownOf } from './usePdfLinkTool.testing';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// objects.md "Links": Linking text; "Telemetry and observability".
afterEach(() => vi.clearAllMocks());

const quad = (left: number, bottom: number, right: number, top: number): Quad => [
  left,
  top,
  right,
  top,
  left,
  bottom,
  right,
  bottom,
];

/** Two lines selected on page two, drawn beside ANCHOR unless `anchor` says otherwise. */
function textOf(anchor: PdfLinkText['anchor'] = () => ANCHOR) {
  const text: PdfLinkText = {
    selected: {
      page: 1,
      quads: [quad(72, 700, 216, 712), quad(72, 686, 100, 698)],
    },
    clear: vi.fn(),
    anchor,
  };
  return text;
}

/** The Link tool's hook with `text` selected, the tool taken up. */
async function takenUp(text: PdfLinkText) {
  const set = setUp();
  set.view.rerender({ writable: true, editing: true, text });
  await act(async () => set.view.result.current.tool.actions[INSERT_LINK]!.run());
  return set;
}

describe('linking text', () => {
  it('opens the link editor on the text selected as the tool is taken up, Link empty', async () => {
    const { view } = await takenUp(textOf());
    expect(view.result.current.tool.actions[INSERT_LINK]!.checked).toBe(true);
    expect(editorOf(view.result.current.tool.editor).href).toBe('');
  });

  it('links each line, one step of undo, lets the selection go and selects the first line’s link', async () => {
    const text = textOf();
    const { view, steps } = await takenUp(text);
    act(() => {
      expect(editorOf(view.result.current.tool.editor).onApply(null, '#page=1')).toBeNull();
    });
    const added = view.result.current.links.added.get(1)!;
    expect(added.map((link) => link.rect).sort()).toEqual([
      [72, 686, 100, 698],
      [72, 700, 216, 712],
    ]);
    expect(added.every((link) => 'page' in link.to && link.to.page === PAGES[0]!.name)).toBe(true);
    expect(steps).toEqual([PAGES[1]!.name]);
    expect(text.clear).toHaveBeenCalledOnce();
    expect(shownOf(view.result.current.tool.editor)[0]).toBeNull();
    const first = added.find((link) => link.rect[3] === 712)!;
    expect(view.result.current.tool.linking!.selected).toEqual({ index: 1, key: first.name });
    expect(track).toHaveBeenCalledOnce();
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Link.Page');
    expect(debugLog).toHaveBeenCalledWith('[pdf] text-linked page=2 lines=2 to=page');
  });

  it('makes nothing with Link empty, and refuses an address as for a rectangle drawn', async () => {
    const text = textOf();
    const { view } = await takenUp(text);
    act(() => {
      expect(editorOf(view.result.current.tool.editor).onApply(null, 'javascript:alert(1)')).toBe(
        PDF_LINK_REFUSED,
      );
    });
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, ''));
    expect(view.result.current.links.added.size).toBe(0);
    expect(shownOf(view.result.current.tool.editor)[0]).toBeNull();
    expect(text.clear).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it('closes on Escape making nothing, the selection kept and the tool in hand', async () => {
    const text = textOf();
    const { view } = await takenUp(text);
    const editor = shownOf(view.result.current.tool.editor)[0] as unknown as {
      props: { onClose: () => void };
    };
    act(() => editor.props.onClose());
    expect(shownOf(view.result.current.tool.editor)[0]).toBeNull();
    expect(view.result.current.tool.actions[INSERT_LINK]!.checked).toBe(true);
    expect(text.clear).not.toHaveBeenCalled();
  });

  it('takes the tool up alone where the selection is not drawn, and puts it down with no editor', async () => {
    const { view } = await takenUp(textOf(() => null));
    expect(view.result.current.tool.actions[INSERT_LINK]!.checked).toBe(true);
    expect(shownOf(view.result.current.tool.editor)[0]).toBeNull();
    await act(async () => view.result.current.tool.actions[INSERT_LINK]!.run());
    expect(view.result.current.tool.actions[INSERT_LINK]!.checked).toBe(false);
    expect(shownOf(view.result.current.tool.editor)[0]).toBeNull();
  });
});
