// @vitest-environment jsdom
// What a page that may only suggest sends the room, judged as the room judges it (docs/specs/034-text-documents/
// review.md "How a suggestion is kept"): what an honest person does there is always their own suggestion, whatever
// others do to the writing meanwhile, so the room never has a reason to refuse it.
import { afterEach, describe, expect, it } from 'vitest';
import { splitBlock } from 'prosemirror-commands';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { redo, undo, yUndoPluginKey, ySyncPlugin } from 'y-prosemirror';
import * as Y from 'yjs';
import {
  CELL_SPLIT,
  LiveSuggestions,
  TextDocument,
  textDocumentLevelAsked,
  TextDocumentState,
  type Block,
} from '@livedoc/text-documents';
import { ROOM_ORIGIN } from '@/lib/live-tab/live-tab-room-binding';
import { textDocumentSchema } from './text-document-schema';
import { dispatchWithSuggesting } from './text-document-suggesting-dispatch';
import { ADA } from './text-document-suggesting.test-kit';
import { tableCellsPlugin } from './text-document-table-cells';
import { insertColumns } from './text-document-table-insert';
import { unmergeTableCell } from './text-document-table-edits';
import { newTable } from './text-document-tables';
import { textDocumentUndoPlugins } from './text-document-undo';

const paragraph = (text: string): Block => ({
  type: 'paragraph',
  style: 'Normal',
  props: {},
  inlines: text ? [{ type: 'run', text, props: {} }] : [],
});

const views: EditorView[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
});

/** One text document, a page that suggests on it as Ada and one that edits, each hearing the other through the room. */
function together(...texts: string[]) {
  const stored = [
    TextDocumentState.fromDocument({
      ...TextDocument.blank({ format: 'ooxml' }),
      body: texts.map(paragraph),
    }),
  ];
  const asked: string[] = [];
  const docs: Y.Doc[] = [];
  const page = (mayEdit: boolean) => {
    const doc = TextDocumentState.load(stored);
    let ids = 0;
    const suggester = () =>
      mayEdit ? null : { ...ADA, now: 9, newId: () => `ada-${docs.length}-${++ids}` };
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === ROOM_ORIGIN) return;
      if (!mayEdit) asked.push(textDocumentLevelAsked(stored, update, ADA.key));
      stored.push(update);
      for (const other of docs) if (other !== doc) Y.applyUpdate(other, update, ROOM_ORIGIN);
    });
    docs.push(doc);
    const view = new EditorView(document.createElement('div'), {
      state: EditorState.create({
        schema: textDocumentSchema,
        plugins: [
          ySyncPlugin(TextDocumentState.body(doc)) as never,
          ...textDocumentUndoPlugins({ mayEdit: () => mayEdit }),
          tableCellsPlugin({ mayRepair: () => mayEdit }),
        ],
      }),
      dispatchTransaction(this: EditorView, tr) {
        dispatchWithSuggesting(this, tr, { suggester, onRefused: () => {}, onMade: () => {} });
      },
    });
    views.push(view);
    return { doc, view };
  };
  return { ada: page(false), editor: page(true), page, asked };
}

const ready = () => new Promise((resolve) => setTimeout(resolve, 5));
const caretAfter = (view: EditorView, text: string) => {
  let at = -1;
  view.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text!.includes(text))
      at = pos + node.text!.indexOf(text) + text.length;
  });
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
};
const typeAfter = (view: EditorView, after: string, text: string) => {
  caretAfter(view, after);
  view.dispatch(view.state.tr.insertText(text));
};
const undoSteps = (view: EditorView) =>
  yUndoPluginKey.getState(view.state)!.undoManager.undoStack.length;
const reads = (view: EditorView) => view.state.doc.textBetween(0, view.state.doc.content.size, '|');

describe('a page that may only suggest', () => {
  it('repairs no table: opened on one whose widths do not agree, it sends its suggestion alone', async () => {
    const { editor, page, asked } = together('Before', 'After');
    await ready();
    caretAfter(editor.view, 'Before');
    editor.view.dispatch(
      editor.view.state.tr.replaceSelectionWith(newTable({ rows: 2, columns: 2, width: 200 })),
    );
    // A cell without the width its column's others have, as two people at once may leave it.
    const [cell] = [
      ...TextDocumentState.body(editor.doc).createTreeWalker(
        (node) => node instanceof Y.XmlElement && node.nodeName === 'table_cell',
      ),
    ] as Y.XmlElement[];
    editor.doc.transact(() => cell!.removeAttribute('colwidth'), ROOM_ORIGIN);
    const late = page(false);
    Y.applyUpdate(late.doc, Y.encodeStateAsUpdate(editor.doc), ROOM_ORIGIN);
    await ready();
    asked.length = 0;
    typeAfter(late.view, 'After', '!');
    await ready();
    expect(asked).toEqual(['participate']);
  });

  it('undoes no break an Editor accepted meanwhile', async () => {
    const { ada, editor, asked } = together('One and two');
    await ready();
    caretAfter(ada.view, 'One');
    splitBlock(ada.view.state, (tr) => ada.view.dispatch(tr));
    await ready();
    const [suggestion] = LiveSuggestions.read(editor.doc);
    LiveSuggestions.accept(editor.doc, suggestion!.id, 'editor');
    await ready();
    undo(ada.view.state);
    await ready();
    expect(asked).toEqual(['participate']);
    expect(reads(editor.view)).toBe('One| and two');
    expect(undoSteps(ada.view)).toBe(0);
  });

  it('undoes no paragraph with what an Editor wrote in it, and redoes none', async () => {
    const { ada, editor, asked } = together('One and two');
    await ready();
    caretAfter(ada.view, 'One');
    splitBlock(ada.view.state, (tr) => ada.view.dispatch(tr));
    await ready();
    typeAfter(editor.view, 'two', ', theirs');
    await ready();
    undo(ada.view.state);
    redo(ada.view.state);
    await ready();
    expect(asked).toEqual(['participate']);
    expect(reads(editor.view)).toBe('One| and two, theirs');
  });

  it('undoes its own suggestion still when others wrote elsewhere', async () => {
    const { ada, editor, asked } = together('One', 'Two');
    await ready();
    typeAfter(ada.view, 'One', ' more');
    await ready();
    typeAfter(editor.view, 'Two', ' theirs');
    await ready();
    undo(ada.view.state);
    await ready();
    expect(asked).toEqual(['participate', 'participate']);
    expect(reads(editor.view)).toBe('One|Two theirs');
  });

  it('copies no split onto the cells of a column put in beside it', async () => {
    const { ada, editor, asked } = together('Before', 'After');
    await ready();
    caretAfter(editor.view, 'Before');
    const table = newTable({ rows: 2, columns: 2, width: 200 });
    const first = table.child(0);
    const wide = first
      .child(0)
      .type.create(
        { ...first.child(0).attrs, colspan: 2, colwidth: [100, 100] },
        first.child(0).content,
      );
    editor.view.dispatch(
      editor.view.state.tr.replaceSelectionWith(
        table.copy(table.content.replaceChild(0, first.type.create(first.attrs, wide))),
      ),
    );
    await ready();
    let cellAt = -1;
    ada.view.state.doc.descendants((node, pos) => {
      if (cellAt < 0 && node.type.name === 'table_cell') cellAt = pos;
    });
    const { state } = ada.view;
    ada.view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(cellAt + 1))));
    unmergeTableCell(ada.view.state, (tr) => ada.view.dispatch(tr));
    insertColumns('left', { keepWidths: true })(ada.view.state, (tr) => ada.view.dispatch(tr));
    await ready();
    const split: unknown[] = [];
    ada.view.state.doc.descendants((node) => {
      if (node.attrs[CELL_SPLIT]) split.push(node);
    });
    expect(split).toHaveLength(1);
    expect(asked.length).toBeGreaterThan(1);
    expect(new Set(asked)).toEqual(new Set(['participate']));
  });
});

describe('a page that edits', () => {
  it('keeps every undo step, whatever the room brings', async () => {
    const { ada, editor } = together('One and two');
    await ready();
    caretAfter(editor.view, 'One');
    splitBlock(editor.view.state, (tr) => editor.view.dispatch(tr));
    await ready();
    typeAfter(ada.view, 'two', ', theirs');
    await ready();
    expect(undoSteps(editor.view)).toBe(1);
  });
});
