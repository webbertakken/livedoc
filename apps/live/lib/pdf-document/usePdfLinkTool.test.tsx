// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { INSERT_LINK, REMOVE_ALL_LINKS } from './pdf-menus';
import { NO_LINKS } from './usePdfRemoveAllLinks';
import { PDF_LINK_REFUSED } from './pdf-link-editing';
import {
  ANCHOR,
  dialogOf,
  editorOf,
  FILE_LINK,
  PAGES,
  RECT,
  setUp,
  shownOf,
} from './usePdfLinkTool.testing';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// objects.md "Links": The Link tool, A link LiveDoc added; "Telemetry and observability".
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
    expect(shownOf(view.result.current.tool.editor)[0]).toBeNull();
    const [link] = view.result.current.links.added.get(0)!;
    expect(link).toMatchObject({ rect: [...RECT], to: { page: PAGES[1]!.name } });
    expect(link!.target).toEqual({ kind: 'place', page: PAGES[1]!.name, x: null, y: null });
    expect(steps).toEqual([PAGES[0]!.name]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Link.Page');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-added page=1 to=page');
  });

  // objects.md "Named places": a link to a named place holds the place, counted as one.
  it('adds a link to a named place, holding its id, counted as a place', () => {
    const intro = { id: 'f:intro' as const, name: 'Intro', page: PAGES[1]!.name, at: null };
    const { view } = setUp(undefined, [intro]);
    act(() => view.result.current.tool.linking!.onDraw(0, [...RECT], ANCHOR));
    act(() => {
      expect(
        editorOf(view.result.current.tool.editor).onApply(null, '#nameddest=Intro'),
      ).toBeNull();
    });
    const [link] = view.result.current.links.added.get(0)!;
    expect(link).toMatchObject({ to: { place: 'f:intro' } });
    expect(link!.target).toMatchObject({ kind: 'place', page: PAGES[1]!.name, place: 'f:intro' });
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'Link.Place');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-added page=1 to=place');
  });

  it('refuses an address a reader never opens, saying why and making nothing', () => {
    const { view } = setUp();
    act(() => view.result.current.tool.linking!.onDraw(0, [...RECT], ANCHOR));
    let problem: string | null = null;
    act(() => {
      problem = editorOf(view.result.current.tool.editor).onApply(null, 'javascript:alert(1)');
    });
    expect(problem).toBe(PDF_LINK_REFUSED);
    expect(shownOf(view.result.current.tool.editor)[0]).not.toBeNull();
    expect(view.result.current.links.added.size).toBe(0);
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-address-refused reason=scheme');
  });

  it('changes where an added link goes, and removes it with Link empty', () => {
    const { view } = setUp();
    act(() => view.result.current.tool.linking!.onDraw(1, [...RECT], ANCHOR));
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, '#page=1'));
    const link = view.result.current.links.added.get(1)![0]!;

    act(() => view.result.current.tool.linking!.onEdit(1, { kind: 'added', link }, ANCHOR));
    expect(editorOf(view.result.current.tool.editor).href).toBe('#page=1');
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, 'example.com'));
    expect(view.result.current.links.added.get(1)![0]!.to).toEqual({
      address: 'https://example.com/',
    });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Link.Address');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-changed page=2 to=address');

    const changed = view.result.current.links.added.get(1)![0]!;
    act(() =>
      view.result.current.tool.linking!.onEdit(1, { kind: 'added', link: changed }, ANCHOR),
    );
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, ''));
    expect(view.result.current.links.added.get(1)).toBeUndefined();
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'Link');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-removed page=2');
  });

  it('closes on a rectangle drawn and applied empty, making nothing', () => {
    const { view } = setUp();
    act(() => view.result.current.tool.linking!.onDraw(0, [...RECT], ANCHOR));
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, ''));
    expect(shownOf(view.result.current.tool.editor)[0]).toBeNull();
    expect(view.result.current.links.added.size).toBe(0);
    expect(track).not.toHaveBeenCalled();
  });

  it('sends a link of the file elsewhere by putting one added in its place, one step of undo', () => {
    const { view, steps } = setUp();
    act(() =>
      view.result.current.tool.linking!.onEdit(0, { kind: 'file', link: FILE_LINK }, ANCHOR),
    );
    expect(editorOf(view.result.current.tool.editor).href).toBe('https://example.com/old');
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, '#page=2'));
    expect(view.result.current.links.removed).toEqual(new Set(['o:7']));
    expect(view.result.current.links.added.get(0)).toMatchObject([
      { rect: [72, 600, 216, 618], to: { page: PAGES[1]!.name } },
    ]);
    expect(steps).toEqual([PAGES[0]!.name]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Link.Page');
  });

  it('deletes a link of the file with Link empty', () => {
    const { view } = setUp();
    const link = {
      id: 'o:8',
      rect: [72, 600, 216, 618] as [number, number, number, number],
      target: { kind: 'action' as const, action: 'launch' as const },
      ...{ look: null, locked: false, drawn: false },
    };
    act(() => view.result.current.tool.linking!.onEdit(0, { kind: 'file', link }, ANCHOR));
    expect(editorOf(view.result.current.tool.editor).href).toBe('');
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, ''));
    expect(view.result.current.links.removed).toEqual(new Set(['o:8']));
    expect(view.result.current.links.added.size).toBe(0);
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'Link');
  });

  it('removes every link of the pages, the file’s and those added, asked first, one step of undo', async () => {
    const { view, steps } = setUp();
    act(() => view.result.current.tool.linking!.onDraw(1, [...RECT], ANCHOR));
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, '#page=1'));
    steps.length = 0;
    await act(async () => view.result.current.tool.actions[REMOVE_ALL_LINKS]!.run());
    const asked = dialogOf(view.result.current.tool.editor);
    expect(asked.open).toBe(true);
    expect(asked.message).toBe('Remove all 2 links from this PDF?');
    act(() => asked.onConfirm());
    expect(view.result.current.links.removed).toEqual(new Set(['o:7']));
    expect(view.result.current.links.added.size).toBe(0);
    expect(steps).toEqual([PAGES[0]!.name]);
    expect(dialogOf(view.result.current.tool.editor).open).toBe(false);
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'AllLinks');
    expect(debugLog).toHaveBeenCalledWith('[pdf] links-removed count=2');
  });

  it('says so where the pages hold no link, asking nothing', async () => {
    const { view, onProblem } = setUp();
    act(() =>
      view.result.current.tool.linking!.onEdit(0, { kind: 'file', link: FILE_LINK }, ANCHOR),
    );
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, ''));
    await act(async () => view.result.current.tool.actions[REMOVE_ALL_LINKS]!.run());
    expect(onProblem).toHaveBeenCalledWith(NO_LINKS);
    expect(dialogOf(view.result.current.tool.editor).open).toBe(false);
  });

  // objects.md "Links": Moving and resizing.
  it('moves an added link, selecting it, its target kept, one step of undo', () => {
    const { view, steps } = setUp();
    act(() => view.result.current.tool.actions[INSERT_LINK]!.run());
    act(() => view.result.current.tool.linking!.onDraw(0, [...RECT], ANCHOR));
    act(() => void editorOf(view.result.current.tool.editor).onApply(null, '#page=2'));
    const link = view.result.current.links.added.get(0)![0]!;
    steps.length = 0;
    act(() =>
      view.result.current.tool.linking!.onPlace(
        0,
        { kind: 'added', link },
        [80, 690, 224, 708],
        'moved',
      ),
    );
    expect(view.result.current.links.added.get(0)![0]).toMatchObject({
      name: link.name,
      rect: [80, 690, 224, 708],
      to: { page: PAGES[1]!.name },
    });
    expect(view.result.current.tool.linking!.selected).toEqual({ index: 0, key: link.name });
    expect(steps).toEqual([PAGES[0]!.name]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Link.Moved');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-placed page=1 change=moved');
  });

  it('resizes a link of the file by putting one added in its place, selected by its new name', () => {
    const { view } = setUp();
    act(() => view.result.current.tool.actions[INSERT_LINK]!.run());
    act(() =>
      view.result.current.tool.linking!.onPlace(
        0,
        { kind: 'file', link: FILE_LINK },
        [72, 600, 300, 618],
        'resized',
      ),
    );
    expect(view.result.current.links.removed).toEqual(new Set(['o:7']));
    const [added] = view.result.current.links.added.get(0)!;
    expect(added).toMatchObject({
      rect: [72, 600, 300, 618],
      to: { address: 'https://example.com/old' },
    });
    expect(view.result.current.tool.linking!.selected).toEqual({ index: 0, key: added!.name });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Link.Resized');
  });

  it('deletes a link with its key, the file’s or one added', () => {
    const { view } = setUp();
    act(() => view.result.current.tool.linking!.onRemove(0, { kind: 'file', link: FILE_LINK }));
    expect(view.result.current.links.removed).toEqual(new Set(['o:7']));
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'Link');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-removed page=1');
  });
});
