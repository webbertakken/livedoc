// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  ADDED_LOOK,
  AddedTextBox,
  PdfLiveChanges,
  type PageName,
  type PdfEngine,
  type TextBoxEdit,
  type TextBoxLaidOut,
} from '@livedoc/pdf-documents';
import { pdfUndo } from './pdf-undo';
import { usePdfTextEdits, type PdfTextEdits, type PdfTextLive } from './usePdfTextEdits';
import { firstLookOf, textBoxId, textEditKey } from './pdf-text-edit-changes';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);
const tracked = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('@/lib/telemetry', () => tracked);
vi.mock('@/lib/user-preferences', () => ({ readUserPreferences: () => ({}) }));

// editing-text.md "Boxes as objects": Add. A box added is typed in as any box is: the engine told its own look, its
// words written whole under its own name, counted once as added; one left empty is no box.

const LOOK = { at: { x: 72, y: 700 }, width: 200, size: 12, font: 'Arimo' };
const BOX = AddedTextBox.box('n:new', LOOK, []);
const PAGES: readonly { name: PageName }[] = [{ name: 'p:3' }, { name: 'p:6' }];

function liveOf() {
  const told: (readonly TextBoxEdit[])[] = [];
  const engine: Pick<PdfEngine, 'showTextEdits'> = {
    showTextEdits: async (edits) => {
      told.push(edits);
      return edits.map(() => ({ missing: 0 }) as TextBoxLaidOut);
    },
  };
  const doc = PdfLiveChanges.load();
  const undo = pdfUndo(doc);
  const live: PdfTextLive = { engine, binding: { doc }, pages: PAGES, undo };
  const view = renderHook<PdfTextEdits, { live: PdfTextLive }>(
    (props) => usePdfTextEdits(props.live, true),
    { initialProps: { live } },
  );
  return { doc, told, view, undo };
}

describe('a text box added', () => {
  it('is named by its own name, and takes its own look where nothing comes before', () => {
    expect(textBoxId(BOX)).toBe('n:new');
    expect(textEditKey(1, BOX)).toBe('1:n:new');
    expect(firstLookOf(BOX)).toBe(ADDED_LOOK);
  });

  it('tells the engine its own look, shows it on its page, and writes it whole once, counted', async () => {
    const { doc, told, view } = liveOf();
    const words = [{ text: 'Hello', look: ADDED_LOOK }];
    await act(async () => view.result.current.edit(1, BOX, words));
    expect(told.at(-1)).toEqual([{ page: 1, lines: [], text: words, added: LOOK }]);
    expect(view.result.current.added.get(1)).toEqual([BOX]);
    await act(async () => view.result.current.settle());
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([
      { page: 'p:6', object: 'n:new', edit: AddedTextBox.of(LOOK, words) },
    ]);
    expect(tracked.track).toHaveBeenCalledExactlyOnceWith('Pdf', 'Added', 'TextBox');
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] text-added page=2');
    // Typed in again, it is written again, not counted again; the live changes list it on its page.
    await act(async () =>
      view.result.current.edit(1, BOX, [{ text: 'Hello you', look: ADDED_LOOK }]),
    );
    await act(async () => view.result.current.settle());
    expect(tracked.track).toHaveBeenCalledOnce();
    expect(view.result.current.added.get(1)!.map(textBoxId)).toEqual(['n:new']);
  });

  it('writes nothing for a box left empty, and takes away one typed empty', async () => {
    const { doc, view, undo } = liveOf();
    await act(async () => view.result.current.edit(0, BOX, []));
    await act(async () => view.result.current.settle());
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
    await act(async () => view.result.current.edit(0, BOX, [{ text: 'a', look: ADDED_LOOK }]));
    await act(async () => view.result.current.settle());
    expect(PdfLiveChanges.textBoxEdits(doc)).toHaveLength(1);
    await act(async () => view.result.current.edit(0, BOX, []));
    await act(async () => view.result.current.settle());
    expect(PdfLiveChanges.textBoxEdits(doc)).toEqual([]);
    // Undo brings its words back.
    act(() => undo.undo());
    expect(PdfLiveChanges.textBoxEdits(doc)).toHaveLength(1);
  });
});
