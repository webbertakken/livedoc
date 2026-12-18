// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { INSERT_LINK } from './pdf-menus';
import { PDF_LINK_REFUSED } from './pdf-link-editing';
import { usePdfAddedLinks } from './usePdfAddedLinks';
import { usePdfLinkTool, type PdfLinkLive } from './usePdfLinkTool';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// objects.md "Links": The Link tool, A link LiveDoc added; "Telemetry and observability".
const PAGES = [
  { name: PageName.ofObject(4), label: null },
  { name: PageName.ofObject(9), label: null },
];
const ANCHOR = { left: 10, top: 20, bottom: 40 };
const RECT = [72, 700, 216, 718] as const;

type EditorProps = { onApply: (text: string | null, link: string) => string | null; href: string };
const editorOf = (editor: unknown): EditorProps => (editor as ReactElement<EditorProps>).props;

function setUp(flags = { writable: true, editing: true }) {
  const doc = PdfLiveChanges.load();
  const steps: string[] = [];
  const live: PdfLinkLive = {
    binding: { doc },
    pages: PAGES,
    undo: {
      step: (place, act) => {
        steps.push(place.page);
        return act();
      },
    },
  };
  const view = renderHook(
    (props: { writable: boolean; editing: boolean }) => ({
      tool: usePdfLinkTool(live, { ...props, documents: [] }),
      added: usePdfAddedLinks(doc, PAGES),
    }),
    { initialProps: flags },
  );
  return { doc, steps, view };
}

afterEach(() => vi.clearAllMocks());

describe('the Link tool', () => {
  it('is offered in Editing to a session that may change the page, checked while in hand', () => {
    const { view } = setUp();
    const action = () => view.result.current.tool.actions[INSERT_LINK]!;
    expect(action().checked).toBe(false);
    act(() => action().run());
    expect(action().checked).toBe(true);
    expect(view.result.current.tool.linking?.tool.inHand()).toBe(true);
    act(() => action().run());
    expect(action().checked).toBe(false);
  });

  it('is not offered outside Editing, nor to a session that may not change the page, and leaving puts it down', () => {
    const { view } = setUp();
    act(() => view.result.current.tool.actions[INSERT_LINK]!.run());
    const { tool } = view.result.current.tool.linking!;
    view.rerender({ writable: true, editing: false });
    expect(view.result.current.tool.actions).toEqual({});
    expect(view.result.current.tool.linking).toBeNull();
    expect(tool.inHand()).toBe(false);
    view.rerender({ writable: false, editing: true });
    expect(view.result.current.tool.linking).toBeNull();
  });

  it('adds a link to a page from a rectangle drawn, one step of undo, counted by where it goes', () => {
    const { view, steps } = setUp();
    act(() => view.result.current.tool.linking!.onDraw(0, [...RECT], ANCHOR));
    expect(editorOf(view.result.current.tool.editor).href).toBe('');
    act(() => {
      expect(editorOf(view.result.current.tool.editor).onApply(null, '#page=2')).toBeNull();
    });
    expect(view.result.current.tool.editor).toBeNull();
    const [link] = view.result.current.added.get(0)!;
    expect(link).toMatchObject({ rect: [...RECT], to: { page: PAGES[1]!.name } });
    expect(link!.target).toEqual({ kind: 'place', page: PAGES[1]!.name, x: null, y: null });
    expect(steps).toEqual([PAGES[0]!.name]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Link.Page');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-added page=1 to=page');
  });

  it('refuses an address a reader never opens, saying why and making nothing', () => {
    const { view } = setUp();
    act(() => view.result.current.tool.linking!.onDraw(0, [...RECT], ANCHOR));
    let problem: string | null = null;
    act(() => {
      problem = editorOf(view.result.current.tool.editor).onApply(null, 'javascript:alert(1)');
    });
    expect(problem).toBe(PDF_LINK_REFUSED);
    expect(view.result.current.tool.editor).not.toBeNull();
    expect(view.result.current.added.size).toBe(0);
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-address-refused reason=scheme');
  });

  it('changes where an added link goes, and removes it with Link empty', () => {
    const { view } = setUp();
    act(() => view.result.current.tool.linking!.onDraw(1, [...RECT], ANCHOR));
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, '#page=1'));
    const link = view.result.current.added.get(1)![0]!;

    act(() => view.result.current.tool.linking!.onEdit(1, link, ANCHOR));
    expect(editorOf(view.result.current.tool.editor).href).toBe('#page=1');
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, 'example.com'));
    expect(view.result.current.added.get(1)![0]!.to).toEqual({ address: 'https://example.com/' });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Link.Address');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-changed page=2 to=address');

    const changed = view.result.current.added.get(1)![0]!;
    act(() => view.result.current.tool.linking!.onEdit(1, changed, ANCHOR));
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, ''));
    expect(view.result.current.added.get(1)).toBeUndefined();
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'Link');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-removed page=2');
  });

  it('closes on a rectangle drawn and applied empty, making nothing', () => {
    const { view } = setUp();
    act(() => view.result.current.tool.linking!.onDraw(0, [...RECT], ANCHOR));
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, ''));
    expect(view.result.current.tool.editor).toBeNull();
    expect(view.result.current.added.size).toBe(0);
    expect(track).not.toHaveBeenCalled();
  });
});
