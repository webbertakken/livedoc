// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { PDF_PLACE_DELETED } from './pdf-link';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { INSERT_LINK, LINK_PROPERTIES, LOCK_MARKS } from './pdf-menus';
import { NOT_FOLLOWED_COPY, goesToOf } from './usePdfLinkProperties';
import { ANCHOR, editorOf, FILE_LINK, PAGES, RECT, setUp, shownOf } from './usePdfLinkTool.testing';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// objects.md "Links": Locked, Look, Link properties; "Telemetry and observability".
const LOOK = { line: '#336699', lineWidth: 'medium', lineStyle: 'dashed' } as const;

afterEach(() => vi.clearAllMocks());

/** The Link tool in hand, a link to page 2 added on page one and pressed, so selected. */
function withAdded() {
  const set = setUp();
  const { view } = set;
  act(() => view.result.current.tool.actions[INSERT_LINK]!.run());
  act(() => view.result.current.tool.linking!.onDraw(0, [...RECT], ANCHOR));
  act(() => void editorOf(view.result.current.tool.editor).onApply(null, '#page=2'));
  const added = () => view.result.current.links.added.get(0)![0]!;
  const press = () =>
    act(() =>
      view.result.current.tool.linking!.onEdit(0, { kind: 'added', link: added() }, ANCHOR),
    );
  press();
  return { ...set, added, press, properties: () => view.result.current.tool.properties };
}

describe('Link properties', () => {
  it('opens and closes with Format > Link properties while the Link tool is in hand', () => {
    const { view } = setUp();
    expect(view.result.current.tool.actions[LINK_PROPERTIES]).toBeUndefined();
    act(() => view.result.current.tool.actions[INSERT_LINK]!.run());
    act(() => view.result.current.tool.actions[LINK_PROPERTIES]!.run());
    expect(view.result.current.tool.properties.open).toBe(true);
    expect(view.result.current.tool.properties.link).toBeNull();
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'PdfDocumentPanelLinkProperties');
    act(() => view.result.current.tool.actions[LINK_PROPERTIES]!.run());
    expect(view.result.current.tool.properties.open).toBe(false);
  });

  it('reads the selected link, then makes it visible and restyles it, each one step of undo', () => {
    const { properties, added, steps } = withAdded();
    expect(properties().link).toMatchObject({ goesTo: 'Page 2', look: null, locked: false });
    act(() => properties().setLook(LOOK));
    expect(added().look).toEqual(LOOK);
    expect(properties().link?.look).toEqual(LOOK);
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-restyled page=1 look=visible');
    act(() => properties().setLook({ ...LOOK, lineWidth: 'thick' }));
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-restyled page=1 look=width');
    act(() => properties().setLook(null));
    expect(added().look).toBeUndefined();
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-restyled page=1 look=invisible');
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Link.Restyled');
    // The add, then three restyles.
    expect(steps).toHaveLength(4);
  });

  it('locks with Format > Lock, then refuses a move, a retarget, a restyle and Delete, until unlocked', () => {
    const { view, properties, added, press } = withAdded();
    const lock = () => view.result.current.tool.actions[LOCK_MARKS]!;
    expect(lock().checked).toBe(false);
    act(() => lock().run());
    expect(added().locked).toBe(true);
    expect(lock().checked).toBe(true);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Link.Locked');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-locked page=1 locked=true');

    // A press selects it alone: no editor opens.
    press();
    expect(shownOf(view.result.current.tool.editor)[0]).toBeNull();
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-locked-refused page=1 change=retargeted');
    const pressed = { kind: 'added' as const, link: added() };
    act(() => view.result.current.tool.linking!.onPlace(0, pressed, [0, 0, 50, 20], 'moved'));
    act(() => view.result.current.tool.linking!.onRemove(0, pressed));
    act(() => properties().setLook(LOOK));
    expect(added()).toMatchObject({ rect: [...RECT], locked: true });
    expect(added().look).toBeUndefined();
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-locked-refused page=1 change=moved');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-locked-refused page=1 change=deleted');
    expect(debugLog).toHaveBeenCalledWith('[pdf] link-locked-refused page=1 change=restyled');
    expect(properties().link?.restylable).toBe(false);

    act(() => properties().setLocked(false));
    expect(added().locked).toBeUndefined();
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Link.Unlocked');
  });

  it('restyles a link of the file as one added in its place, still selected, its lock carried', () => {
    const { view, steps } = setUp();
    act(() => view.result.current.tool.actions[INSERT_LINK]!.run());
    const locked = { ...FILE_LINK, look: LOOK, locked: true };
    act(() => view.result.current.tool.linking!.onEdit(0, { kind: 'file', link: locked }, ANCHOR));
    const properties = () => view.result.current.tool.properties;
    expect(properties().link).toMatchObject({ look: LOOK, locked: true, restylable: false });
    act(() => properties().setLocked(false));
    expect(view.result.current.links.removed).toEqual(new Set(['o:7']));
    const [added] = view.result.current.links.added.get(0)!;
    expect(added).toMatchObject({ rect: FILE_LINK.rect, look: LOOK });
    expect(added!.locked).toBeUndefined();
    // Selected under its new name: the panel follows it.
    expect(view.result.current.tool.linking!.selected).toEqual({ index: 0, key: added!.name });
    act(() => properties().setLook(null));
    expect(view.result.current.links.added.get(0)![0]!.look).toBeUndefined();
    expect(steps).toEqual([PAGES[0]!.name, PAGES[0]!.name]);
  });

  it('offers no lock or look for a link of the file to a file or an action', () => {
    const { view } = setUp();
    act(() => view.result.current.tool.actions[INSERT_LINK]!.run());
    const toAction = {
      ...FILE_LINK,
      target: { kind: 'action' as const, action: 'launch' as const },
    };
    act(() =>
      view.result.current.tool.linking!.onEdit(0, { kind: 'file', link: toAction }, ANCHOR),
    );
    expect(view.result.current.tool.properties.link).toMatchObject({
      goesTo: NOT_FOLLOWED_COPY,
      restylable: false,
      lockable: false,
    });
    expect(view.result.current.tool.actions[LOCK_MARKS]).toBeUndefined();
  });

  it('names where a link goes: a page by its number, an address as written', () => {
    expect(goesToOf({ kind: 'file', link: FILE_LINK }, PAGES, [])).toBe('https://example.com/old');
    const toPage = { kind: 'place' as const, page: PAGES[1]!.name, x: null, y: null };
    expect(goesToOf({ kind: 'file', link: { ...FILE_LINK, target: toPage } }, PAGES, [])).toBe(
      'Page 2',
    );
    expect(
      goesToOf(
        {
          kind: 'file',
          link: { ...FILE_LINK, target: { kind: 'address', address: 'mailto:a@b.c' } },
        },
        PAGES,
        [],
      ),
    ).toBe('mailto:a@b.c');
  });

  // objects.md "Named places": Goes to names a place; a link whose place was deleted says so.
  it('names a link to a place by the place’s name, and says where its place was deleted', () => {
    const toPlace = {
      kind: 'place' as const,
      page: PAGES[1]!.name,
      x: null,
      y: null,
      place: 'f:intro' as const,
    };
    const listed = [{ id: 'f:intro' as const, name: 'Intro', page: PAGES[1]!.name, at: null }];
    const pressed = { kind: 'file' as const, link: { ...FILE_LINK, target: toPlace } };
    expect(goesToOf(pressed, PAGES, listed)).toBe('Intro');
    expect(goesToOf(pressed, PAGES, [])).toBe(PDF_PLACE_DELETED);
  });
});
