// @vitest-environment jsdom
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { afterEach, describe, expect, it } from 'vitest';
import { KeptPlace, placeAfter } from './text-document-place';
import { textDocumentSchema } from './text-document-schema';

// docs/specs/034-text-documents/live-editing-and-storage.md "Refused edits": the person stays where they were.

const docOf = (...lines: string[]) =>
  textDocumentSchema.node(
    'doc',
    null,
    lines.map((line) =>
      textDocumentSchema.node('paragraph', null, line ? [textDocumentSchema.text(line)] : []),
    ),
  );

describe('placeAfter', () => {
  it('keeps the caret with the words it stood at, before and after what is gone', () => {
    const before = docOf('One refused word', 'Two');
    const after = docOf('One word', 'Two');
    expect(placeAfter(before, after, 3)).toBe(3);
    expect(placeAfter(before, after, 13)).toBe(5);
    expect(placeAfter(before, after, 21)).toBe(13);
  });

  it('puts a caret inside what is gone where that stood', () => {
    expect(placeAfter(docOf('One refused'), docOf('One'), 9)).toBe(4);
  });

  it('counts letters that repeat around the difference once', () => {
    expect(placeAfter(docOf('aaaa'), docOf('aa'), 5)).toBe(3);
  });

  it('is the same place in the same writing, and never past its end', () => {
    expect(placeAfter(docOf('One'), docOf('One'), 2)).toBe(2);
  });
});

describe('KeptPlace', () => {
  const views: EditorView[] = [];
  const viewOf = (...lines: string[]) => {
    const mount = document.body.appendChild(document.createElement('div'));
    const state = EditorState.create({ schema: textDocumentSchema, doc: docOf(...lines) });
    views.push(new EditorView(mount, { state }));
    return views.at(-1)!;
  };
  afterEach(() => {
    for (const view of views.splice(0)) view.destroy();
    document.body.replaceChildren();
  });

  it('brings the selection, the focus and the scroll to the editor made anew', () => {
    const old = viewOf('One refused', 'Two words');
    old.dispatch(old.state.tr.setSelection(TextSelection.create(old.state.doc, 14, 17)));
    old.focus();
    const scroller = document.createElement('div');
    scroller.scrollTop = 120;
    const kept = KeptPlace.of(old, scroller);
    const next = viewOf('One', 'Two words');
    scroller.scrollTop = 0;
    KeptPlace.restore(kept, next, scroller);
    const { from, to } = next.state.selection;
    expect(next.state.doc.textBetween(from, to)).toBe('Two');
    expect(next.hasFocus()).toBe(true);
    expect(scroller.scrollTop).toBe(120);
  });
});
