// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blobKeyOf } from '@livedoc/document';
import {
  ObjectClipboard,
  PdfLiveChanges,
  PDF_PASTE_OFFSET_PT,
  type AddedShapeEntry,
  type PageInfo,
  type PageObject,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { PdfClipboard, type SystemClipboard } from './pdf-clipboard';
import { PAGE_PICTURE_COPY } from './pdf-page-picture';
import { pdfUndo } from './pdf-undo';
import { COPY, CUT, DUPLICATE, PASTE } from './pdf-menus';
import { COPY_NOT_MADE, usePdfObjectClipboard } from './usePdfObjectClipboard';
import { COPY_IN_ITS_WINDOW, usePdfPaste } from './usePdfPaste';
import { objectKey, usePdfObjectEdits } from './usePdfObjectEdits';
import type { PdfObjectPage } from './usePdfObjectPage';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
const { track } = await import('@/lib/telemetry');

// objects.md "Arranging": Copy, Cut, Paste, Duplicate, Where a paste lands, What travels, A copy too large to leave its
// window, A shape of the file's own, What a paste refuses, Copying out of a file that asks not.

const PAGES = [
  { name: 'p:1', width: 612, height: 792 },
  { name: 'p:2', width: 612, height: 792 },
] as unknown as PageInfo[];
const FILE_PICTURE: PageObject = { name: 'o:4', kind: 'picture', bounds: [300, 300, 400, 350] };
const FILE_SHAPE: PageObject = { name: 'o:2', kind: 'shape', bounds: [0, 0, 10, 10] };
const FILE_PATH: PageObject = {
  ...FILE_SHAPE,
  look: { fill: '#00ff00', lineWidth: 1, opacity: 1 },
};
/** What the engine makes of FILE_PATH for a copy: its outline a point in from its bounds on the left. */
const COPIED_PATH: AddedShapeEntry = {
  kind: 'shape',
  shape: 'path',
  points: [2, 0, 10, 0, 10, 10],
  closed: false,
  path: { segments: 'MLLZ' },
  stroke: 'none',
  fill: '#00ff00',
  opacity: 1,
};
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const LINE: AddedShapeEntry = {
  kind: 'shape',
  shape: 'line',
  points: [100, 100, 200, 150],
  closed: false,
  stroke: '#ff0000',
};

/** A clipboard that keeps what is written. */
function clipboardOf(): SystemClipboard & { text: () => string | null } {
  let text: string | null = null;
  return {
    write: async (made) => {
      text = await made;
    },
    read: async () => text,
    text: () => text,
  };
}

function setUp({
  tab = 'tab-1',
  mayCopy = true,
  send = vi.fn(async () => {}),
  shape = COPIED_PATH,
}: {
  tab?: string;
  mayCopy?: boolean;
  send?: () => Promise<void>;
  shape?: AddedShapeEntry | null;
} = {}) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const engine: Pick<
    PdfEngine,
    'pageMatrix' | 'pageObjects' | 'objectPicture' | 'objectShape' | 'showObjectEdits'
  > = {
    objectShape: async () => shape,
    pageMatrix: async () => [1, 0, 0, -1, 0, 792],
    pageObjects: async () => ({ objects: [FILE_SHAPE, FILE_PICTURE], count: 5, cut: false }),
    objectPicture: async () => ({ type: 'image/jpeg', bytes: new Uint8Array(JPEG) }),
    showObjectEdits: async () => {},
  };
  const live = { engine, binding: { doc }, pages: PAGES, undo };
  const clipboard = clipboardOf();
  const onProblem = vi.fn();
  const readPicture = vi.fn(async () => new Uint8Array(JPEG));
  const keep = vi.fn(async (bytes: Uint8Array<ArrayBuffer>) => ({
    bytes,
    picture: { type: 'jpeg' as const, width: 4, height: 2 },
  }));
  const props = { tab, page: 0 };
  const view = renderHook(
    ({ tab: here, page }) => {
      const edits = usePdfObjectEdits(live, true, readPicture);
      const read: PdfObjectPage = {
        page: 0,
        names: ['o:2', 'o:4'],
        count: 5,
        box: [0, 0, 612, 792],
      };
      const objects = usePdfObjectClipboard({
        live,
        edits,
        read,
        tab: here,
        page,
        editing: true,
        mayCopy,
        send,
        readPicture,
        keep,
        onProblem,
        clipboard,
      });
      const paste = usePdfPaste({
        landing: { objects: objects.land, marks: null, boxes: null, fields: null },
        pagesElement: document.body,
        onProblem,
        clipboard,
      });
      return { edits, objects, paste };
    },
    { initialProps: props },
  );
  return { doc, undo, view, clipboard, onProblem, send, keep };
}

type View = ReturnType<typeof setUp>['view'];

const added = (doc: ReturnType<typeof PdfLiveChanges.load>) =>
  Object.values(doc.getMap('objects').toJSON()) as (AddedShapeEntry & { order?: number })[];

async function run(view: View, item: string) {
  await act(async () => {
    (view.result.current.objects.actions[item] ?? view.result.current.paste[item])!.run();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function addLine(view: View) {
  act(() => {
    view.result.current.edits.addShape(0, LINE);
  });
}

afterEach(() => PdfClipboard.forget());

describe('copying objects', () => {
  it('puts the selected on the clipboard as they stand, counted', async () => {
    const { view, clipboard } = setUp();
    addLine(view);
    await run(view, COPY);
    const read = ObjectClipboard.read(clipboard.text());
    expect(read?.kind === 'clip' && read.clip.objects).toEqual([LINE]);
    expect(read?.kind === 'clip' && read.clip.source).toEqual({ tab: 'tab-1', page: 0 });
    expect(track).toHaveBeenCalledWith('Pdf', 'Copied', 'Objects');
  });

  it('pastes on its own page a step on, above every object, selected, one step of undo each', async () => {
    const { doc, view, undo } = setUp();
    addLine(view);
    await run(view, COPY);
    await run(view, PASTE);
    await waitFor(() => expect(added(doc)).toHaveLength(2));
    expect(added(doc)[1]).toMatchObject({
      points: LINE.points,
      moveX: PDF_PASTE_OFFSET_PT,
      moveY: -10,
      order: 6,
    });
    await run(view, PASTE);
    await waitFor(() => expect(added(doc)).toHaveLength(3));
    expect(added(doc)[2]).toMatchObject({ moveX: 2 * PDF_PASTE_OFFSET_PT });
    const chosen = view.result.current.edits.selection.get();
    expect(chosen?.object.name).toBe(Object.keys(doc.getMap('objects').toJSON())[2]!.split('/')[1]);
    expect(view.result.current.edits.tool.inHand()).toBe(true);
    expect(track).toHaveBeenCalledWith('Pdf', 'Added', 'ObjectsPasted');
    act(() => undo.undo());
    expect(added(doc)).toHaveLength(2);
  });

  it('pastes on another page at its source’s place', async () => {
    const { doc, view } = setUp();
    addLine(view);
    await run(view, COPY);
    view.rerender({ tab: 'tab-1', page: 1 });
    await run(view, PASTE);
    await waitFor(() => expect(Object.keys(doc.getMap('objects').toJSON())).toHaveLength(2));
    const pasted = Object.entries(doc.getMap('objects').toJSON()).find(([key]) =>
      key.startsWith('p:2/'),
    );
    expect(pasted?.[1]).not.toHaveProperty('moveX');
  });

  it('cuts: copies, then deletes, and a paste lands at the same place', async () => {
    const { doc, view } = setUp();
    addLine(view);
    await run(view, CUT);
    await waitFor(() => expect(added(doc)).toHaveLength(0));
    await run(view, PASTE);
    await waitFor(() => expect(added(doc)).toHaveLength(1));
    expect(added(doc)[0]).not.toHaveProperty('moveX');
    expect(track).toHaveBeenCalledWith('Pdf', 'Deleted', 'Shape');
  });

  it('duplicates on its own page, offset, the clipboard untouched', async () => {
    const { doc, view, clipboard } = setUp();
    addLine(view);
    await run(view, DUPLICATE);
    await waitFor(() => expect(added(doc)).toHaveLength(2));
    expect(added(doc)[1]).toMatchObject({ moveX: PDF_PASTE_OFFSET_PT });
    expect(clipboard.text()).toBeNull();
    expect(track).toHaveBeenCalledWith('Pdf', 'Duplicated', 'Objects');
  });

  it('copies a picture of the file’s own as an added picture, sent once to another document', async () => {
    const { doc, view, send, keep } = setUp();
    act(() => view.result.current.edits.tool.set(true));
    act(() => view.result.current.edits.selection.set({ page: 0, object: FILE_PICTURE }));
    await run(view, COPY);
    expect(keep).toHaveBeenCalled();
    view.rerender({ tab: 'tab-2', page: 0 });
    await run(view, PASTE);
    await waitFor(() => expect(added(doc)).toHaveLength(1));
    const key = await blobKeyOf(new Uint8Array(JPEG));
    expect(added(doc)[0]).toMatchObject({
      kind: 'picture',
      box: FILE_PICTURE.bounds,
      picture: { key, type: 'jpeg' },
    });
    expect(send).toHaveBeenCalledTimes(1);
    await run(view, PASTE);
    await waitFor(() => expect(added(doc)).toHaveLength(2));
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('copies a shape of the file’s own as an added shape, a person’s look and place over it', async () => {
    const { doc, view } = setUp();
    act(() => {
      view.result.current.edits.selection.set({ page: 0, object: FILE_PATH });
      view.result.current.edits.tool.set(true);
      view.result.current.edits.place(0, FILE_PATH, { moveX: 40, scaleX: 2 }, 'moved');
      view.result.current.edits.restyle(0, FILE_PATH, { lineStyle: 'dashed' });
    });
    await run(view, CUT);
    await run(view, PASTE);
    const [copy] = added(doc).filter(({ kind }) => kind === 'shape');
    expect(copy).toMatchObject({
      ...COPIED_PATH,
      stroke: '#000000',
      lineStyle: 'dashed',
      scaleX: 2,
    });
    // Sized about the middle of its bounds with its line, 5 across; its outline's own middle is at 6.
    expect(copy!.moveX).toBeCloseTo(40 + 1, 6);
    expect([...PdfLiveChanges.removed(doc).values()]).toEqual(['object']);
    expect(copy!.order).toBeDefined();
  });

  it('leaves out a shape an added one cannot hold, dimming Cut and Duplicate with only such shapes', async () => {
    const { view } = setUp();
    const picked = (object: PageObject) => {
      act(() => {
        // Let go first: one name is one object, so another look under it is no new selection.
        view.result.current.edits.selection.set(null);
        view.result.current.edits.selection.set({ page: 0, object });
        view.result.current.edits.tool.set(true);
      });
      const { actions } = view.result.current.objects;
      return [actions[CUT]?.disabled, actions[DUPLICATE]?.disabled];
    };
    // One a form or a shading draws has no look; a pattern is no colour.
    expect(picked(FILE_SHAPE)).toEqual([true, true]);
    expect(picked({ ...FILE_PATH, look: { ...FILE_PATH.look!, fill: 'pattern' } })).toEqual([
      true,
      true,
    ]);
    expect(picked(FILE_PATH)).toEqual([false, false]);
    // Past an added shape's limits, which only the engine knows: nothing is copied, and said.
    const large = setUp({ shape: null });
    act(() => {
      large.view.result.current.edits.selection.set({ page: 0, object: FILE_PATH });
      large.view.result.current.edits.tool.set(true);
    });
    await run(large.view, COPY);
    expect(large.onProblem).toHaveBeenCalledWith(COPY_NOT_MADE);
  });

  it('cuts only what it copied: a shape too detailed to copy stays on its page', async () => {
    const { view } = setUp({ shape: null });
    act(() => {
      view.result.current.edits.selection.set({
        page: 0,
        object: FILE_PICTURE,
        objects: [FILE_PICTURE, FILE_PATH],
      });
      view.result.current.edits.tool.set(true);
    });
    await run(view, CUT);
    await waitFor(() => expect(view.result.current.edits.removed.size).toBeGreaterThan(0));
    expect([...view.result.current.edits.removed]).toEqual([objectKey(0, FILE_PICTURE.name)]);
    // What stayed is still selected.
    expect(view.result.current.edits.selection.get()?.object.name).toBe(FILE_PATH.name);
  });

  it('leaves out a picture of the file’s own where the file asks not to be copied', () => {
    const { view } = setUp({ mayCopy: false });
    act(() => view.result.current.edits.tool.set(true));
    act(() => view.result.current.edits.selection.set({ page: 0, object: FILE_PICTURE }));
    expect(view.result.current.objects.actions[CUT]?.disabled).toBe(true);
  });

  it('says a copy is not made where a picture is not read', async () => {
    const { view, onProblem, keep } = setUp();
    keep.mockResolvedValueOnce(null as never);
    act(() => view.result.current.edits.tool.set(true));
    act(() => view.result.current.edits.selection.set({ page: 0, object: FILE_PICTURE }));
    await run(view, CUT);
    expect(onProblem).toHaveBeenCalledWith(COPY_NOT_MADE);
  });

  it('refuses a paste whole where its pictures are not kept, in a picture’s words', async () => {
    const send = vi.fn(async () => {
      throw new Error('no');
    });
    const { doc, view, onProblem } = setUp({ send });
    act(() => view.result.current.edits.tool.set(true));
    act(() => view.result.current.edits.selection.set({ page: 0, object: FILE_PICTURE }));
    await run(view, COPY);
    await run(view, PASTE);
    await waitFor(() => expect(onProblem).toHaveBeenCalledWith(PAGE_PICTURE_COPY.failed));
    expect(added(doc)).toHaveLength(0);
  });

  it('says a copy kept in another window stays there', async () => {
    const { view, onProblem, clipboard } = setUp();
    await clipboard.write(
      Promise.resolve(
        JSON.stringify({ kind: 'livedoc.pdf-content', version: 1, id: 'x', inWindow: true }),
      ),
    );
    await run(view, PASTE);
    expect(onProblem).toHaveBeenCalledWith(COPY_IN_ITS_WINDOW);
  });

  it('pastes a copy of objects from ⌘V’s paste event', async () => {
    const { doc, view, clipboard } = setUp();
    addLine(view);
    await run(view, COPY);
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'clipboardData', { value: { getData: () => clipboard.text() } });
    await act(async () => {
      document.body.dispatchEvent(event);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await waitFor(() => expect(added(doc)).toHaveLength(2));
    expect(event.defaultPrevented).toBe(true);
  });

  it('copies with ⌘C and cuts with ⌘X while objects are selected', async () => {
    const { doc, view, clipboard } = setUp();
    addLine(view);
    const key = (key: string) =>
      ({
        key,
        metaKey: true,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        preventDefault: vi.fn(),
      }) as never;
    let taken = false;
    await act(async () => {
      taken = view.result.current.objects.onKey(key('c'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(taken).toBe(true);
    expect(clipboard.text()).toContain('livedoc.pdf-content');
    await act(async () => {
      view.result.current.objects.onKey(key('x'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await waitFor(() => expect(added(doc)).toHaveLength(0));
    expect(view.result.current.objects.onKey(key('c'))).toBe(false);
  });
});
