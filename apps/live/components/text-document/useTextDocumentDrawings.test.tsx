// @vitest-environment jsdom
// docs/specs/034-text-documents/objects.md "Inserting and editing", "Where it goes", "Its picture", "Telemetry":
// Insert > Drawing > New keeps the caret's place and opens a drawing tab; the drawing's picture, once made, is placed
// there at its drawn size, naming its drawing tab, and counted. "Opening it again", "Its picture again": a picture
// opens its drawing where it is; Save and close then puts the new PNG in the pictures naming it.
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { PICTURE, TextDocumentState } from '@livedoc/text-documents';
import { textDocumentSchema as schema } from '@/lib/text-document/text-document-schema';
import {
  drawingPending,
  drawingReady,
  putDrawingPending,
  takeDrawing,
} from '@/lib/text-document/text-document-drawing-pending';
import type { PicturePlacing } from '@/lib/text-document/text-document-picture-place';
import { anchorOf } from '@/lib/text-document/text-document-relative-positions';

const { track } = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track }));

const { useTextDocumentDrawings, DRAWING_NEW_ITEM, DRAWING_FROM_ITEM } =
  await import('./useTextDocumentDrawings');

// A 200 x 100 PNG's header: drawn at 100 x 75 points (twice its size, at 96 dpi).
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 200,
  0, 0, 0, 100, 8, 2, 0, 0, 0,
]);

let views: EditorView[] = [];
function setup(
  options: {
    canEdit?: boolean;
    shownTab?: string;
    create?: (from?: readonly unknown[]) => string | null;
    // The drawings the writing's pictures name, after its text.
    pictures?: string[];
    // Suggesting in the body, as this key (review.md "Drawings").
    suggester?: { key: string } | null;
    // The pictures' own attributes, by index.
    attrs?: Record<number, Record<string, unknown>>;
    // What drawing a drawing tab now draws.
    drawn?: Uint8Array | null;
  } = {},
) {
  const pictures = (options.pictures ?? []).map((drawing, i) =>
    schema.nodes[PICTURE]!.create({
      media: 'old',
      width: 60,
      height: 60,
      drawing,
      ...options.attrs?.[i],
    }),
  );
  const doc = schema.node('doc', null, [
    schema.nodes.paragraph!.create(null, [schema.text('Hello'), ...pictures]),
  ]);
  const view = new EditorView(document.createElement('div'), {
    state: EditorState.create({ doc, selection: TextSelection.create(doc, 3) }),
  });
  views.push(view);
  const liveDoc = TextDocumentState.load();
  const placing: PicturePlacing = {
    view: () => view,
    doc: () => liveDoc,
    room: () => ({ width: 468, height: 648 }),
    onRefused: vi.fn(),
  };
  const showTab = { current: vi.fn() };
  const openDrawing = vi.fn();
  const drawingTabs = {
    opens: (id: string) => id !== 'gone',
    open: openDrawing,
    drawingOf: (id: string) => (id === 'foreign' ? 'v' : 'w'),
    copy: vi.fn((_id: string, _of: string): string | null => 'copy'),
    ids: () => [],
    someoneIn: () => false,
    remove: vi.fn(),
    draw: vi.fn(async (_id: string) => options.drawn ?? null),
  };
  const create = options.create ?? vi.fn(() => 'd1');
  const hook = renderHook(() =>
    useTextDocumentDrawings({
      view,
      tabId: 'w',
      canEdit: options.canEdit ?? true,
      shownTab: options.shownTab ?? 't.0',
      showTab,
      placing,
      create,
      drawingTabs,
      suggester: options.suggester ?? null,
    }),
  );
  return { hook, view, showTab, create, liveDoc, openDrawing, drawingTabs };
}

beforeEach(() => {
  sessionStorage.clear();
  takeDrawing('d1');
  track.mockReset();
});
afterEach(() => {
  for (const view of views) view.destroy();
  views = [];
});

describe('useTextDocumentDrawings', () => {
  it('starts a drawing for an Editor, keeping where it goes', () => {
    const { hook, create } = setup();
    hook.result.current.actions[DRAWING_NEW_ITEM]!.run();
    expect(create).toHaveBeenCalledTimes(1);
    expect(drawingPending('d1')).toMatchObject({ textDocumentTabId: 'w', documentTab: 't.0' });
  });

  it('starts a drawing from a canvas’s elements, keeping where it goes', () => {
    const { hook, create } = setup();
    const from = [{ id: 'e1' }] as never;

    hook.result.current.start!(from);

    expect(create).toHaveBeenCalledWith(from);
    expect(drawingPending('d1')).toMatchObject({ textDocumentTabId: 'w', documentTab: 't.0' });
  });

  it('binds nothing for anyone who may not edit the body', () => {
    const { hook } = setup({ canEdit: false });
    expect(hook.result.current.actions).toEqual({});
    expect(hook.result.current.start).toBeNull();
  });

  it('keeps nothing when no drawing tab could be added', () => {
    const { hook } = setup({ create: () => null });
    hook.result.current.actions[DRAWING_NEW_ITEM]!.run();
    expect(drawingPending('d1')).toBeNull();
  });

  it('places a ready drawing at its drawn size, naming its tab, and counts it once', async () => {
    putDrawingPending('d1', { textDocumentTabId: 'w', documentTab: 't.0', anchor: null });
    drawingReady('d1', { bytes: PNG, stored: 'img-1' });
    const { view, liveDoc } = setup();
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith('Element', 'Added', 'TextDocumentDrawing'),
    );
    let picture: { attrs: Record<string, unknown> } | null = null;
    view.state.doc.descendants((node) => {
      if (node.type.name === PICTURE) picture = node;
    });
    expect(picture!.attrs).toMatchObject({ drawing: 'd1', width: 75, height: 37.5 });
    expect(TextDocumentState.media(liveDoc, picture!.attrs.media as string)).toMatchObject({
      image: 'img-1',
    });
    expect(drawingPending('d1')).toBeNull();
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('shows the drawing’s document tab first', () => {
    putDrawingPending('d1', { textDocumentTabId: 'w', documentTab: 't.1', anchor: null });
    drawingReady('d1', { bytes: PNG, stored: null });
    const { showTab } = setup();
    expect(showTab.current).toHaveBeenCalledWith('t.1');
  });

  it('opens a drawing from its picture, keeping where the picture is', () => {
    const { hook, view, openDrawing } = setup({ pictures: ['d1'] });
    hook.result.current.open!('d1', 6);
    expect(openDrawing).toHaveBeenCalledWith('d1');
    const where = drawingPending('d1')!;
    expect(where).toMatchObject({ textDocumentTabId: 'w', documentTab: 't.0' });
    expect(view.state.doc.nodeAt(6)!.type.name).toBe(PICTURE);
  });

  // objects.md "One drawing, one picture": a shared or another text document's drawing is copied for this picture first.
  it('copies a drawing another picture also names, the picture naming the copy, and opens the copy', () => {
    const names = vi.spyOn(TextDocumentState, 'drawingNames').mockReturnValue(new Map([['d1', 2]]));
    const { hook, view, openDrawing, drawingTabs } = setup({ pictures: ['d1'] });
    hook.result.current.open!('d1', 6);
    expect(drawingTabs.copy).toHaveBeenCalledWith('d1', 'w');
    expect(view.state.doc.nodeAt(6)!.attrs.drawing).toBe('copy');
    expect(openDrawing).toHaveBeenCalledWith('copy');
    expect(drawingPending('copy')).toMatchObject({ textDocumentTabId: 'w' });
    names.mockRestore();
    takeDrawing('copy');
  });

  it('copies a drawing that belongs to another text document tab', () => {
    const { hook, view, openDrawing } = setup({ pictures: ['foreign'] });
    hook.result.current.open!('foreign', 6);
    expect(view.state.doc.nodeAt(6)!.attrs.drawing).toBe('copy');
    expect(openDrawing).toHaveBeenCalledWith('copy');
    takeDrawing('copy');
  });

  it('opens the drawing as it is when no copy could be made, or the picture is not there', () => {
    const refused = setup({ pictures: ['foreign'] });
    refused.drawingTabs.copy.mockReturnValue(null);
    refused.hook.result.current.open!('foreign', 6);
    expect(refused.openDrawing).toHaveBeenCalledWith('foreign');
    expect(refused.view.state.doc.nodeAt(6)!.attrs.drawing).toBe('foreign');
    takeDrawing('foreign');
    const moved = setup({ pictures: ['foreign'] });
    moved.hook.result.current.open!('foreign', 1);
    expect(moved.openDrawing).toHaveBeenCalledWith('foreign');
    takeDrawing('foreign');
  });

  it('copies nothing for anyone who may not edit', () => {
    const { hook, openDrawing, drawingTabs } = setup({ pictures: ['foreign'], canEdit: false });
    hook.result.current.open!('foreign', 6);
    expect(drawingTabs.copy).not.toHaveBeenCalled();
    expect(openDrawing).toHaveBeenCalledWith('foreign');
  });

  it('opens nothing, keeping nothing, for a drawing whose tab is not there to open', () => {
    const { hook, openDrawing } = setup({ pictures: ['gone'] });
    hook.result.current.open!('gone', 6);
    expect(openDrawing).not.toHaveBeenCalled();
    expect(drawingPending('gone')).toBeNull();
  });

  it('opens a drawing to look, keeping nothing, for anyone who may not edit', () => {
    const { hook, openDrawing } = setup({ pictures: ['d1'], canEdit: false });
    hook.result.current.open!('d1', 6);
    expect(openDrawing).toHaveBeenCalledWith('d1');
    expect(drawingPending('d1')).toBeNull();
  });

  it('puts a drawing’s new picture in the pictures naming it, in place of placing another', async () => {
    putDrawingPending('d1', { textDocumentTabId: 'w', documentTab: 't.0', anchor: null });
    drawingReady('d1', { bytes: PNG, stored: null });
    const { view } = setup({ pictures: ['d1', 'd2', 'd1'] });
    await waitFor(() =>
      expect(track).toHaveBeenCalledWith('Element', 'Changed', 'TextDocumentImageDrawing'),
    );
    const found: Record<string, unknown>[] = [];
    view.state.doc.descendants((node) => {
      if (node.type.name === PICTURE) found.push(node.attrs);
    });
    expect(found).toHaveLength(3);
    expect(found[0]).toMatchObject({ drawing: 'd1', width: 60, height: 30 });
    expect(found[0]!.media).not.toBe('old');
    expect(found[1]).toMatchObject({ drawing: 'd2', media: 'old' });
    expect(found[2]).toMatchObject({ drawing: 'd1', media: found[0]!.media });
    expect(view.state.selection.from).toBe(6);
    expect(drawingPending('d1')).toBeNull();
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('leaves another text document’s drawing alone', () => {
    putDrawingPending('d1', { textDocumentTabId: 'v', documentTab: 't.0', anchor: null });
    drawingReady('d1', { bytes: PNG, stored: null });
    setup();
    expect(drawingPending('d1')).not.toBeNull();
  });

  // review.md "Drawings": while suggesting, an Editor's drawing is changed on a copy, suggested in its place.
  describe('while suggesting', () => {
    const ADA = { key: 'k-ada' };

    it('opens a copy of anyone else’s drawing, the picture still naming the old one', () => {
      const { hook, view, openDrawing, drawingTabs } = setup({ pictures: ['d1'], suggester: ADA });
      hook.result.current.open!('d1', 6);
      expect(drawingTabs.copy).toHaveBeenCalledWith('d1', 'w');
      expect(view.state.doc.nodeAt(6)!.attrs.drawing).toBe('d1');
      expect(openDrawing).toHaveBeenCalledWith('copy');
      expect(drawingPending('copy')).toMatchObject({ textDocumentTabId: 'w', replaces: 'd1' });
      takeDrawing('copy');
    });

    it('opens one’s own suggested drawing itself, as part of its suggestion', () => {
      const { hook, openDrawing, drawingTabs } = setup({
        pictures: ['d1'],
        suggester: ADA,
        attrs: {
          0: { insertion: { id: 's1', at: 1, author: { ...ADA, name: 'Ada', colour: '#000' } } },
        },
      });
      hook.result.current.open!('d1', 6);
      expect(drawingTabs.copy).not.toHaveBeenCalled();
      expect(openDrawing).toHaveBeenCalledWith('d1');
      expect(drawingPending('d1')?.replaces).toBeUndefined();
    });

    it('opens nothing when no copy could be made', () => {
      const { hook, openDrawing, drawingTabs } = setup({ pictures: ['d1'], suggester: ADA });
      drawingTabs.copy.mockReturnValue(null);
      hook.result.current.open!('d1', 6);
      expect(openDrawing).not.toHaveBeenCalled();
      expect(drawingPending('d1')).toBeNull();
    });

    it('puts the copy’s picture in the old one’s place, its width kept, once it is changed', async () => {
      const { view: first } = setup({ pictures: ['d1'] });
      const anchor = anchorOf(first.state, 6);
      putDrawingPending('copy', {
        textDocumentTabId: 'w',
        documentTab: 't.0',
        anchor,
        replaces: 'd1',
      });
      drawingReady('copy', { bytes: PNG, stored: null });
      const { view, drawingTabs } = setup({
        pictures: ['d1'],
        suggester: ADA,
        drawn: new Uint8Array([1]),
      });
      await waitFor(() => expect(drawingPending('copy')).toBeNull());
      expect(drawingTabs.draw).toHaveBeenCalledWith('d1');
      expect(view.state.doc.nodeAt(6)!.attrs).toMatchObject({
        drawing: 'copy',
        width: 60,
        height: 30,
      });
      expect(drawingTabs.remove).not.toHaveBeenCalled();
      expect(track).toHaveBeenCalledWith('Element', 'Changed', 'TextDocumentImageDrawing');
    });

    it('suggests nothing and removes the copy when the drawing is unchanged', async () => {
      const { view: first } = setup({ pictures: ['d1'] });
      const anchor = anchorOf(first.state, 6);
      putDrawingPending('copy', {
        textDocumentTabId: 'w',
        documentTab: 't.0',
        anchor,
        replaces: 'd1',
      });
      drawingReady('copy', { bytes: PNG, stored: null });
      const { view, drawingTabs } = setup({ pictures: ['d1'], suggester: ADA, drawn: PNG.slice() });
      await waitFor(() => expect(drawingTabs.remove).toHaveBeenCalledWith(['copy']));
      expect(view.state.doc.nodeAt(6)!.attrs.drawing).toBe('d1');
      expect(drawingPending('copy')).toBeNull();
    });

    it('dims Insert’s drawings for a Participant, saying an Editor adds one', () => {
      const { hook } = setup({ canEdit: false, suggester: { key: 'k-ben' } });
      for (const item of [DRAWING_NEW_ITEM, DRAWING_FROM_ITEM]) {
        expect(hook.result.current.actions[item]).toMatchObject({
          disabled: true,
          note: 'Editing only',
          hint: 'An Editor adds a drawing in Editing.',
        });
        hook.result.current.actions[item]!.run();
      }
      expect(hook.result.current.start).toBeNull();
    });

    it('starts a drawing for an Editor while suggesting', () => {
      const { hook, create } = setup({ suggester: ADA });
      hook.result.current.actions[DRAWING_NEW_ITEM]!.run();
      expect(create).toHaveBeenCalledTimes(1);
    });
  });
});
