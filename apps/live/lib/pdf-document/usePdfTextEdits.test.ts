// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import {
  PDF_UNDO_GROUP_MS,
  PdfCertifiedChanges,
  PdfChange,
  PdfLiveChanges,
  TextBoxEntry,
  type PageName,
  type PdfEngine,
  type TextBox,
  type TextBoxEdit,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { pdfUndo } from './pdf-undo';
import { usePdfTextEdits, type PdfTextEdits, type PdfTextLive } from './usePdfTextEdits';
import { textEditKey } from './pdf-text-edit-changes';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);
const preferences = vi.hoisted(() => ({ pdfDefaultFont: undefined as string | undefined }));
vi.mock('@/lib/user-preferences', () => ({ readUserPreferences: () => ({ ...preferences }) }));

afterEach(() => {
  vi.useRealTimers();
  preferences.pdfDefaultFont = undefined;
});

// editing-text.md "Typing", "Together": each change tells the engine every box edited, whoever edited it; the pages
// whose edits changed are drawn again once the engine answers, and an answer overtaken by a later change is dropped.
// A box's words are written as one live change per pause in typing and as the caret leaves it, one step of undo.

const boxAt = (first: number): TextBox => ({
  fragments: [first],
  lines: [[first]],
  corners: [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: 1 },
    { x: 0, y: 1 },
  ],
  angle: 0,
  text: 'Words',
  runs: [{ text: 'Words', look: first }],
  readable: true,
});
const LAID = { missing: 0 } as TextBoxLaidOut;
const PAGES: readonly { name: PageName }[] = [
  { name: 'p:3' },
  { name: 'p:6' },
  { name: 'p:9' },
  { name: 'p:12' },
  { name: 'p:15' },
];

type Answer = (laid: readonly (TextBoxLaidOut | null)[]) => void;

function engineAnswering() {
  const answers: Answer[] = [];
  const told: (readonly TextBoxEdit[])[] = [];
  const engine: Pick<PdfEngine, 'showTextEdits'> = {
    showTextEdits: (edits) => {
      told.push(edits);
      return new Promise((resolve) => answers.push(resolve));
    },
  };
  return { engine, answers, told };
}

/** A file open: its engine, live changes and undo, hoisted so the hook sees one object. */
function liveOf(engine: Pick<PdfEngine, 'showTextEdits'>) {
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const live: PdfTextLive = { engine, binding: { doc }, pages: PAGES, undo };
  return { doc, undo, live };
}

const hookOf = (live: PdfTextLive | null, writable = true) =>
  renderHook<PdfTextEdits, { live: PdfTextLive | null }>(
    (props) => usePdfTextEdits(props.live, writable),
    { initialProps: { live } },
  );

describe('the text boxes edited', () => {
  it('tells the engine every edit, holds each box’s words and draws the page again once answered', async () => {
    const { engine, answers, told } = engineAnswering();
    const view = hookOf(liveOf(engine).live);
    const box = boxAt(3);
    act(() => view.result.current.edit(1, box, [{ text: 'Hi', look: 3 }]));
    expect(told.at(-1)).toEqual([{ page: 1, lines: [[3]], text: [{ text: 'Hi', look: 3 }] }]);
    expect(view.result.current.texts.get(textEditKey(1, box))).toEqual([{ text: 'Hi', look: 3 }]);
    expect(view.result.current.drawings.get(1)).toBeUndefined();
    await act(async () => answers.at(-1)!([LAID]));
    expect(view.result.current.laid.get('1:3')).toBe(LAID);
    expect(view.result.current.drawings.get(1)).toBe(1);
    act(() => view.result.current.edit(2, boxAt(5), [{ text: 'Yo', look: 5 }]));
    expect(told.at(-1)!.map((edit) => edit.page)).toEqual([1, 2]);
  });

  it('drops an answer a later change overtook, drawing every page changed with the later one', async () => {
    const { engine, answers } = engineAnswering();
    const view = hookOf(liveOf(engine).live);
    act(() => view.result.current.edit(0, boxAt(1), [{ text: 'a', look: 1 }]));
    act(() => view.result.current.edit(4, boxAt(2), [{ text: 'b', look: 2 }]));
    await act(async () => answers.at(-2)!([LAID]));
    expect(view.result.current.laid.size).toBe(0);
    await act(async () => answers.at(-1)!([LAID, LAID]));
    expect(view.result.current.laid.size).toBe(2);
    expect([...view.result.current.drawings]).toEqual([
      [0, 1],
      [4, 1],
    ]);
  });

  it('logs a box the engine could not lay out, and an engine that failed', async () => {
    const { engine, answers } = engineAnswering();
    const view = hookOf(liveOf(engine).live);
    act(() => view.result.current.edit(0, boxAt(1), [{ text: 'a', look: 1 }]));
    await act(async () => answers.at(-1)!([null]));
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-edit-failed page=1 reason=gone');
    const failing: Pick<PdfEngine, 'showTextEdits'> = {
      showTextEdits: () => Promise.reject(new Error('stopped')),
    };
    const other = hookOf(liveOf(failing).live);
    await act(async () => other.result.current.edit(2, boxAt(1), [{ text: 'a', look: 1 }]));
    expect(logged.debugLog).toHaveBeenCalledWith(
      '[pdf] text-edit-failed page=3 reason=engine',
      expect.any(Error),
    );
  });

  it('writes a box’s words once typing pauses, as one step undo takes back', async () => {
    vi.useFakeTimers();
    const { engine, answers, told } = engineAnswering();
    const { doc, undo, live } = liveOf(engine);
    const view = hookOf(live);
    act(() => view.result.current.edit(1, boxAt(3), [{ text: 'H', look: 3 }]));
    act(() => view.result.current.edit(1, boxAt(3), [{ text: 'Hi', look: 3 }]));
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
    act(() => {
      vi.advanceTimersByTime(PDF_UNDO_GROUP_MS);
    });
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([
      { page: 'p:6', object: 'o:3', edit: TextBoxEntry.of([[3]], [{ text: 'Hi', look: 3 }]) },
    ]);
    expect(undo.get()).toEqual({ canUndo: true, canRedo: false, replaced: false });
    await act(async () => answers.at(-1)!([LAID]));
    act(() => undo.undo());
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
    expect(view.result.current.texts.size).toBe(0);
    expect(told.at(-1)).toEqual([]);
    await act(async () => answers.at(-1)!([]));
    expect(view.result.current.drawings.get(1)).toBe(2);
  });

  it('writes at once as the caret leaves, and takes the edit away where the words are the box’s own again', () => {
    const { engine } = engineAnswering();
    const { doc, live } = liveOf(engine);
    const view = hookOf(live);
    act(() => view.result.current.edit(0, boxAt(2), [{ text: 'Other', look: 2 }]));
    act(() => view.result.current.settle());
    expect(PdfLiveChanges.textBoxEdits(doc)).toHaveLength(1);
    act(() => view.result.current.edit(0, boxAt(2), boxAt(2).runs));
    act(() => view.result.current.settle());
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
    // Words typed back without an edit written change nothing.
    act(() => view.result.current.edit(0, boxAt(2), boxAt(2).runs));
    act(() => view.result.current.settle());
    expect(doc.getMap('objects').size).toBe(0);
  });

  it('rewrites boxes across pages as one live change and one step, after what was typed is written', () => {
    // editing-text.md "Find and replace": Replace all is one undo step and one live change; words typed go first.
    const { engine } = engineAnswering();
    const { doc, undo, live } = liveOf(engine);
    const view = hookOf(live);
    act(() => view.result.current.edit(0, boxAt(2), [{ text: 'Typed', look: 2 }]));
    let updates = 0;
    doc.on('update', () => (updates += 1));
    let refusal: string | null = 'none';
    act(() => {
      refusal = view.result.current.rewrite([
        { page: 0, box: boxAt(2), text: [{ text: 'One', look: 2 }] },
        { page: 3, box: boxAt(7), text: [{ text: 'Two', look: 7 }] },
        { page: 9, box: boxAt(1), text: [{ text: 'Gone', look: 1 }] },
      ]);
    });
    expect(refusal).toBeNull();
    // The words typed, then the rewrite: two changes, the page this file lacks left out.
    expect(updates).toBe(2);
    expect(PdfLiveChanges.textBoxEdits(doc).map(({ page, edit }) => [page, edit.runs])).toEqual([
      ['p:12', [{ text: 'Two', look: 'o:7' }]],
      ['p:3', [{ text: 'One', look: 'o:2' }]],
    ]);
    act(() => undo.undo());
    expect(PdfLiveChanges.textBoxEdits(doc).map(({ edit }) => edit.runs)).toEqual([
      [{ text: 'Typed', look: 'o:2' }],
    ]);
  });

  it('rewrites nothing for no words, and refuses where page text may not change or the file forbids it', () => {
    const { engine } = engineAnswering();
    const { doc, live } = liveOf(engine);
    const words = [{ page: 0, box: boxAt(2), text: [{ text: 'One', look: 2 }] }];
    expect(hookOf(live).result.current.rewrite([])).toBeNull();
    expect(hookOf(live, false).result.current.rewrite(words)).toBe('pdf_unwritable');
    expect(hookOf(null).result.current.rewrite(words)).toBe('pdf_unwritable');
    PdfCertifiedChanges.hold(doc, 'no-changes');
    expect(hookOf(live).result.current.rewrite(words)).toBe('pdf_certified');
    expect(doc.getMap('objects').size).toBe(0);
    PdfCertifiedChanges.hold(doc, null);
    const unundone = { ...live, undo: null };
    expect(hookOf(unundone).result.current.rewrite(words)).toBeNull();
    expect(doc.getMap('objects').size).toBe(1);
  });

  it('writes nothing where page text may not change, still drawing what was typed', () => {
    const { engine, told } = engineAnswering();
    const { doc, live } = liveOf(engine);
    const view = hookOf(live, false);
    act(() => view.result.current.edit(0, boxAt(2), [{ text: 'Other', look: 2 }]));
    expect(told.at(-1)).toHaveLength(1);
    act(() => view.result.current.settle());
    expect(doc.getMap('objects').size).toBe(0);
  });

  it('draws another person’s edit as it lands, and words typed here over it until written', async () => {
    const { engine, answers, told } = engineAnswering();
    const { doc, live } = liveOf(engine);
    const view = hookOf(live);
    const theirs = PdfLiveChanges.load();
    PdfChange.apply(
      theirs,
      PdfChange.editTextBox('p:9', TextBoxEntry.of([[4]], [{ text: 'Theirs', look: 4 }])),
    );
    act(() => Y.applyUpdate(doc, PdfLiveChanges.encode(theirs)));
    expect(told.at(-1)).toEqual([{ page: 2, lines: [[4]], text: [{ text: 'Theirs', look: 4 }] }]);
    await act(async () => answers.at(-1)!([LAID]));
    expect(view.result.current.drawings.get(2)).toBe(1);
    act(() => view.result.current.edit(2, boxAt(4), [{ text: 'Mine', look: 4 }]));
    expect(view.result.current.texts.get('2:4')).toEqual([{ text: 'Mine', look: 4 }]);
    // An edit on a page this file does not hold is not drawn.
    PdfChange.apply(
      theirs,
      PdfChange.editTextBox('p:99', TextBoxEntry.of([[1]], [{ text: 'Away', look: 1 }])),
    );
    act(() => Y.applyUpdate(doc, PdfLiveChanges.encode(theirs)));
    expect(told.at(-1)!.map((edit) => edit.page)).toEqual([2]);
  });

  it('forgets every edit typed for another file, and edits nothing without one', () => {
    const first = engineAnswering();
    const second = engineAnswering();
    const one = liveOf(first.engine).live;
    const two = liveOf(second.engine).live;
    const view = hookOf(one);
    act(() => view.result.current.edit(0, boxAt(1), [{ text: 'a', look: 1 }]));
    view.rerender({ live: two });
    expect(view.result.current.texts.size).toBe(0);
    act(() => view.result.current.edit(0, boxAt(2), [{ text: 'b', look: 2 }]));
    expect(second.told.at(-1)).toHaveLength(1);
    const asked = second.told.length;
    view.rerender({ live: null });
    act(() => view.result.current.edit(0, boxAt(2), [{ text: 'c', look: 2 }]));
    expect(second.told).toHaveLength(asked);
  });
});

// editing-text.md "Formatting": a box's format is set with its words, kept as it is typed in, shown to everyone, and a
// box put back to its own words with no format holds no edit.
describe('a box’s format', () => {
  it('is told and written with its words, kept as typing goes on, and read back for everyone', () => {
    const { engine, told } = engineAnswering();
    const { doc, live } = liveOf(engine);
    const view = hookOf(live);
    const box = boxAt(3);
    act(() =>
      view.result.current.restyle(1, box, [{ text: 'Words', look: 3 }], { align: 'centre' }),
    );
    expect(told.at(-1)).toEqual([
      { page: 1, lines: [[3]], text: [{ text: 'Words', look: 3 }], format: { align: 'centre' } },
    ]);
    act(() => view.result.current.edit(1, box, [{ text: 'Words!', look: 3 }]));
    act(() => view.result.current.settle());
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([
      {
        page: 'p:6',
        object: 'o:3',
        edit: TextBoxEntry.of([[3]], [{ text: 'Words!', look: 3 }], { align: 'centre' }),
      },
    ]);
    // Another person's view of the same live changes.
    const other = hookOf({ ...live, undo: null });
    expect(other.result.current.formats.get(textEditKey(1, box))).toEqual({ align: 'centre' });
  });

  it('keeps an edit of a box whose words are its own but whose format is not, and none once both are', () => {
    const { engine } = engineAnswering();
    const { doc, live } = liveOf(engine);
    const view = hookOf(live);
    const box = boxAt(3);
    act(() => view.result.current.restyle(1, box, box.runs, { lineSpacing: 2 }));
    act(() => view.result.current.settle());
    expect(PdfLiveChanges.textBoxEdits(doc)).toHaveLength(1);
    act(() => view.result.current.restyle(1, box, box.runs, undefined));
    act(() => view.result.current.settle());
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
  });
});

// editing-text.md "The Default font is kept with the box": the first change by a person whose Default font is not
// Arimo holds it as the box's fallback; a box keeps its fallback; a fallback alone is no change to a box.
describe('a box’s fallback', () => {
  it('is the Default font of the person who first types in the box, kept after', () => {
    preferences.pdfDefaultFont = 'Lora';
    const { engine, told } = engineAnswering();
    const { live } = liveOf(engine);
    const view = hookOf(live);
    const box = boxAt(3);
    act(() => view.result.current.edit(1, box, [{ text: 'Words!', look: 3 }]));
    expect(told.at(-1)![0]!.format).toEqual({ fallback: 'Lora' });
    preferences.pdfDefaultFont = 'Roboto';
    act(() => view.result.current.edit(1, box, [{ text: 'Words!!', look: 3 }]));
    expect(told.at(-1)![0]!.format).toEqual({ fallback: 'Lora' });
  });

  it('is none for Arimo, or a family LiveDoc does not serve', () => {
    for (const font of [undefined, 'Arimo', 'Nonesuch']) {
      preferences.pdfDefaultFont = font;
      const { engine, told } = engineAnswering();
      const view = hookOf(liveOf(engine).live);
      act(() => view.result.current.edit(1, boxAt(3), [{ text: 'Words!', look: 3 }]));
      expect(told.at(-1)![0]!.format).toBeUndefined();
    }
  });

  it('alone is no change: words typed back take the box’s edit away', () => {
    preferences.pdfDefaultFont = 'Lora';
    const { engine } = engineAnswering();
    const { doc, live } = liveOf(engine);
    const view = hookOf(live);
    act(() => view.result.current.edit(0, boxAt(2), [{ text: 'Other', look: 2 }]));
    act(() => view.result.current.settle());
    act(() => view.result.current.edit(0, boxAt(2), boxAt(2).runs));
    act(() => view.result.current.settle());
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
  });
});
